import { z } from "zod"
import { env } from "../../config/env.js"
import { InsightEngineMode, InsightScope } from "../../generated/prisma/client.js"
import { encryptSecret } from "../../lib/crypto.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import { resolveActiveGeminiProvider } from "../ai/ai-provider.js"
import type { AuthUser } from "../auth/auth.service.js"
import { actorCanAccessWorkspace } from "../roles/permissions.js"
import {
  type InsightRecommendationItem,
  type InsightRiskItem,
  synthesizeInsightDraft,
  tryEnhanceWithGemini,
} from "./insights.synthesizer.js"

const SCOPE_VALUES = [
  InsightScope.CLUB_PULSE,
  InsightScope.EVENT_RETROSPECTIVE,
  InsightScope.ACADEMY_COACHING,
  InsightScope.STORE_FORECAST,
  InsightScope.MEMBER_COACHING,
  InsightScope.CUSTOM,
] as const

const CUSTOM_CONTEXT_VALUES = [
  "CLUB",
  "EVENTS",
  "ACADEMY",
  "STORE_FINANCE",
  "MEMBER_CP",
] as const

export const generateInsightSchema = z.object({
  scope: z.enum(SCOPE_VALUES).default(InsightScope.CLUB_PULSE),
  eventId: z.string().trim().optional().nullable(),
  targetUserId: z.string().trim().optional().nullable(),
  customScopeLabel: z.string().trim().max(80).optional().nullable(),
  customContexts: z.array(z.enum(CUSTOM_CONTEXT_VALUES)).max(5).optional(),
  focusQuestion: z.string().trim().max(400).optional().nullable(),
  preferLocalOnly: z.boolean().default(false),
})

export const updateAiSettingSchema = z.object({
  enabled: z.boolean().optional(),
  modelName: z.string().trim().min(3).max(80).optional(),
  apiKey: z.string().trim().max(300).optional(),
  clearStoredKey: z.boolean().optional(),
})

function getAllowedInsightScopes(actor: AuthUser): InsightScope[] {
  const scopes: InsightScope[] = []
  if (
    actor.isAdmin ||
    actorCanAccessWorkspace(actor, "events") ||
    actorCanAccessWorkspace(actor, "departments")
  ) {
    scopes.push(InsightScope.CLUB_PULSE)
  }
  if (actorCanAccessWorkspace(actor, "events")) {
    scopes.push(InsightScope.EVENT_RETROSPECTIVE)
  }
  scopes.push(InsightScope.ACADEMY_COACHING)
  if (actorCanAccessWorkspace(actor, "logistics")) {
    scopes.push(InsightScope.STORE_FORECAST)
  }
  if (
    actor.isAdmin ||
    actorCanAccessWorkspace(actor, "members") ||
    actorCanAccessWorkspace(actor, "departments") ||
    actor.permissions.includes("academy:manage_contests")
  ) {
    scopes.push(InsightScope.MEMBER_COACHING)
  }
  if (
    actor.isAdmin ||
    actorCanAccessWorkspace(actor, "members") ||
    actorCanAccessWorkspace(actor, "events") ||
    actorCanAccessWorkspace(actor, "departments") ||
    actor.permissions.includes("academy:manage_contests")
  ) {
    scopes.push(InsightScope.CUSTOM)
  }
  return scopes
}

async function resolveProviderConfig(actor: AuthUser) {
  const provider = await resolveActiveGeminiProvider()
  const allowedScopes = getAllowedInsightScopes(actor)
  const canConfigure = actor.isAdmin

  return {
    enabled: provider.enabled,
    modelName: provider.modelName,
    hasStoredKey: canConfigure ? provider.hasStoredKey : false,
    hasEnvKey: canConfigure ? provider.hasEnvKey : false,
    activeSource: canConfigure
      ? provider.activeSource
      : provider.activeApiKey
        ? ("env" as const)
        : ("none" as const),
    activeApiKey: provider.activeApiKey,
    updatedBy: canConfigure ? provider.updatedBy : null,
    updatedAt: canConfigure ? provider.updatedAt : null,
    canConfigure,
    canGenerate: true,
    canDeleteReports: actor.isAdmin,
    allowedScopes,
  }
}

export async function getInsightsWorkspace(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const providerConfig = await resolveProviderConfig(actor)
  const canSelectEvents = providerConfig.allowedScopes.includes(
    InsightScope.EVENT_RETROSPECTIVE,
  )
  const canSelectMembers =
    providerConfig.allowedScopes.includes(InsightScope.MEMBER_COACHING) ||
    providerConfig.allowedScopes.includes(InsightScope.CUSTOM)

  const [reports, events, members] = await Promise.all([
    prisma.aiInsightReport.findMany({
      where: {
        scope: { in: providerConfig.allowedScopes },
      },
      include: {
        event: { select: { id: true, title: true, status: true } },
        targetUser: { select: { id: true, name: true, email: true } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    canSelectEvents || providerConfig.allowedScopes.includes(InsightScope.CUSTOM)
      ? prisma.event.findMany({
          where:
            actor.isAdmin ||
            actor.permissions.includes("events:create") ||
            actor.permissions.includes("tasks:manage")
              ? undefined
              : { status: { not: "DRAFT" } },
          select: { id: true, title: true, status: true, startsAt: true },
          orderBy: { startsAt: "desc" },
          take: 40,
        })
      : Promise.resolve([]),
    canSelectMembers
      ? prisma.user.findMany({
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            email: true,
            graduationYear: true,
            batch: true,
            cfHandle: true,
            leetcodeHandle: true,
            codechefHandle: true,
            githubHandle: true,
          },
          orderBy: { name: "asc" },
          take: 150,
        })
      : Promise.resolve([]),
  ])

  const { activeApiKey: _omitSecret, ...safeConfig } = providerConfig
  void _omitSecret

  return {
    providerConfig: safeConfig,
    eventsForSelection: events.map((ev) => ({
      id: ev.id,
      title: ev.title,
      status: ev.status,
      startsAt: ev.startsAt.toISOString(),
    })),
    membersForSelection: members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      graduationYear: m.graduationYear,
      batch: m.batch,
      cfHandle: m.cfHandle,
      leetcodeHandle: m.leetcodeHandle,
      codechefHandle: m.codechefHandle,
      githubHandle: m.githubHandle,
    })),
    reports: reports.map((r) => ({
      id: r.id,
      scope: r.scope,
      customScopeLabel: r.customScopeLabel,
      engineMode: r.engineMode,
      modelUsed: r.modelUsed,
      title: r.title,
      summary: r.summary,
      highlights: (Array.isArray(r.highlights) ? r.highlights : []) as string[],
      risks: (Array.isArray(r.risks)
        ? r.risks
        : []) as unknown as InsightRiskItem[],
      recommendations: (Array.isArray(r.recommendations)
        ? r.recommendations
        : []) as unknown as InsightRecommendationItem[],
      metricsSnapshot:
        r.metricsSnapshot && typeof r.metricsSnapshot === "object"
          ? (r.metricsSnapshot as Record<string, unknown>)
          : {},
      fallbackReason: r.fallbackReason,
      event: r.event,
      targetUser: r.targetUser,
      createdBy: r.createdBy,
      createdAt: r.createdAt.toISOString(),
    })),
  }
}

export async function updateAiProviderSettings(params: {
  actor: AuthUser
  input: z.infer<typeof updateAiSettingSchema>
}) {
  if (!params.actor.isAdmin) {
    throw new HttpError(403, "Only club administrators can configure AI settings.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.aiProviderSetting.findUnique({
    where: { id: "default" },
  })

  let nextApiKeyEnc = existing?.apiKeyEnc ?? null
  if (params.input.clearStoredKey) {
    nextApiKeyEnc = null
  } else if (params.input.apiKey !== undefined && params.input.apiKey.trim()) {
    nextApiKeyEnc = encryptSecret(params.input.apiKey.trim())
  }

  await prisma.$transaction([
    prisma.aiProviderSetting.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        enabled: params.input.enabled ?? true,
        modelName: params.input.modelName ?? env.GEMINI_MODEL,
        apiKeyEnc: nextApiKeyEnc,
        updatedByUserId: params.actor.id,
      },
      update: {
        ...(params.input.enabled !== undefined
          ? { enabled: params.input.enabled }
          : {}),
        ...(params.input.modelName !== undefined
          ? { modelName: params.input.modelName }
          : {}),
        apiKeyEnc: nextApiKeyEnc,
        updatedByUserId: params.actor.id,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "INSIGHT_PROVIDER_UPDATED",
        metadata: {
          enabled: params.input.enabled ?? existing?.enabled ?? true,
          modelName:
            params.input.modelName ?? existing?.modelName ?? env.GEMINI_MODEL,
          keyAction: params.input.clearStoredKey
            ? "cleared"
            : params.input.apiKey?.trim()
              ? "updated"
              : "unchanged",
        },
      },
    }),
  ])

  return getInsightsWorkspace(params.actor)
}

export async function generateInsightReport(params: {
  actor: AuthUser
  input: z.infer<typeof generateInsightSchema>
}) {
  const providerConfig = await resolveProviderConfig(params.actor)
  if (!providerConfig.allowedScopes.includes(params.input.scope)) {
    throw new HttpError(
      403,
      "You do not have workspace permission to generate briefings for that scope.",
    )
  }

  if (
    params.input.eventId &&
    (params.input.scope === InsightScope.EVENT_RETROSPECTIVE ||
      params.input.scope === InsightScope.CUSTOM)
  ) {
    const canViewDrafts =
      params.actor.isAdmin ||
      params.actor.permissions.includes("events:create") ||
      params.actor.permissions.includes("tasks:manage")
    if (!canViewDrafts) {
      const prismaCheck = requirePrismaClient()
      const ev = await prismaCheck.event.findUnique({
        where: { id: params.input.eventId },
        select: { status: true, leadUserId: true },
      })
      if (ev && ev.status === "DRAFT" && ev.leadUserId !== params.actor.id) {
        throw new HttpError(
          403,
          "Draft event insights are restricted to event leads and creators.",
        )
      }
    }
  }

  const { draft: localDraft, resolvedTargetUserId } =
    await synthesizeInsightDraft({
      scope: params.input.scope,
      eventId: params.input.eventId,
      targetUserId: params.input.targetUserId,
      customScopeLabel: params.input.customScopeLabel,
      customContexts: params.input.customContexts,
      focusQuestion: params.input.focusQuestion,
      allowedScopes: providerConfig.allowedScopes,
      canReadFinance: actorCanAccessWorkspace(params.actor, "finance"),
      canReadLogistics: actorCanAccessWorkspace(params.actor, "logistics"),
      canReadDraftEvents:
        params.actor.isAdmin ||
        params.actor.permissions.includes("events:create") ||
        params.actor.permissions.includes("tasks:manage"),
    })

  let finalDraft = localDraft
  let engineMode: InsightEngineMode = InsightEngineMode.LOCAL_SYNTHESIS
  let modelUsed: string | null = "local-heuristic-v1"
  let fallbackReason: string | null = null

  if (
    !params.input.preferLocalOnly &&
    providerConfig.enabled &&
    providerConfig.activeApiKey
  ) {
    const geminiResult = await tryEnhanceWithGemini({
      apiKey: providerConfig.activeApiKey,
      modelName: providerConfig.modelName,
      scope: params.input.scope,
      customScopeLabel: params.input.customScopeLabel,
      focusQuestion: params.input.focusQuestion,
      draft: localDraft,
    })

    if (geminiResult.enhanced) {
      finalDraft = geminiResult.enhanced
      engineMode = InsightEngineMode.GEMINI_ENHANCED
      modelUsed = providerConfig.modelName
    } else {
      fallbackReason = geminiResult.fallbackReason
    }
  }

  const persistedEventId =
    params.input.scope === InsightScope.EVENT_RETROSPECTIVE ||
    params.input.scope === InsightScope.CUSTOM
      ? params.input.eventId?.trim() || null
      : null
  const persistedTargetUserId =
    params.input.scope === InsightScope.MEMBER_COACHING ||
    params.input.scope === InsightScope.CUSTOM
      ? resolvedTargetUserId
      : null
  const persistedCustomLabel =
    params.input.scope === InsightScope.CUSTOM
      ? params.input.customScopeLabel?.trim() || null
      : null

  const prisma = requirePrismaClient()
  await prisma.$transaction(async (tx) => {
    const created = await tx.aiInsightReport.create({
      data: {
        scope: params.input.scope,
        customScopeLabel: persistedCustomLabel,
        targetUserId: persistedTargetUserId,
        engineMode,
        modelUsed,
        title: finalDraft.title,
        summary: finalDraft.summary,
        highlights: finalDraft.highlights,
        risks: finalDraft.risks as unknown as object,
        recommendations: finalDraft.recommendations as unknown as object,
        metricsSnapshot: finalDraft.metricsSnapshot as object,
        fallbackReason,
        eventId: persistedEventId,
        createdByUserId: params.actor.id,
      },
      select: { id: true, scope: true, engineMode: true, title: true },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "INSIGHT_REPORT_GENERATED",
        metadata: {
          reportId: created.id,
          scope: created.scope,
          engineMode: created.engineMode,
          ...(persistedEventId ? { eventId: persistedEventId } : {}),
          ...(persistedTargetUserId
            ? { targetUserId: persistedTargetUserId }
            : {}),
          ...(persistedCustomLabel
            ? { customScopeLabel: persistedCustomLabel }
            : {}),
        },
      },
    })
  })

  return getInsightsWorkspace(params.actor)
}

export async function deleteInsightReport(params: {
  actor: AuthUser
  reportId: string
}) {
  if (!params.actor.isAdmin) {
    throw new HttpError(403, "Administrator access required.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.aiInsightReport.findUnique({
    where: { id: params.reportId },
    select: { id: true, title: true, scope: true },
  })
  if (!existing) {
    throw new HttpError(404, "Insight report not found.")
  }

  await prisma.$transaction([
    prisma.aiInsightReport.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "INSIGHT_REPORT_DELETED",
        metadata: {
          reportId: existing.id,
          title: existing.title,
          scope: existing.scope,
        },
      },
    }),
  ])

  return getInsightsWorkspace(params.actor)
}
