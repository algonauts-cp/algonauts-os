import { z } from "zod"
import { env } from "../../config/env.js"
import { InsightEngineMode, InsightScope } from "../../generated/prisma/client.js"
import { decryptSecret, encryptSecret } from "../../lib/crypto.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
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
] as const

export const generateInsightSchema = z.object({
  scope: z.enum(SCOPE_VALUES).default(InsightScope.CLUB_PULSE),
  eventId: z.string().trim().optional().nullable(),
  focusQuestion: z.string().trim().max(400).optional().nullable(),
  preferLocalOnly: z.boolean().default(false),
})

export const updateAiSettingSchema = z.object({
  enabled: z.boolean().optional(),
  modelName: z.string().trim().min(3).max(80).optional(),
  apiKey: z.string().trim().max(300).optional(),
  clearStoredKey: z.boolean().optional(),
})

function canGenerateInsights(actor: AuthUser): boolean {
  if (actor.isAdmin) return true
  return (
    actor.permissions.includes("events:create") ||
    actor.permissions.includes("tasks:manage") ||
    actor.permissions.includes("academy:manage_contests") ||
    actor.permissions.includes("logistics:manage") ||
    actor.permissions.includes("audit:view")
  )
}

async function resolveProviderConfig(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const stored = await prisma.aiProviderSetting.findUnique({
    where: { id: "default" },
    include: {
      updatedBy: { select: { id: true, name: true, email: true } },
    },
  })

  const enabled = stored ? stored.enabled : true
  const modelName = stored?.modelName ?? env.GEMINI_MODEL
  const hasStoredKey = Boolean(stored?.apiKeyEnc)
  const hasEnvKey = Boolean(env.GEMINI_API_KEY)

  let activeApiKey: string | null = null
  let activeSource: "stored" | "env" | "none" = "none"

  if (enabled) {
    if (stored?.apiKeyEnc) {
      try {
        activeApiKey = decryptSecret(stored.apiKeyEnc)
        activeSource = "stored"
      } catch {
        activeApiKey = null
      }
    }
    if (!activeApiKey && env.GEMINI_API_KEY) {
      activeApiKey = env.GEMINI_API_KEY
      activeSource = "env"
    }
  }

  return {
    enabled,
    modelName,
    hasStoredKey,
    hasEnvKey,
    activeSource,
    activeApiKey,
    updatedBy: stored?.updatedBy ?? null,
    updatedAt: stored ? stored.updatedAt.toISOString() : null,
    canConfigure: actor.isAdmin,
    canGenerate: canGenerateInsights(actor),
  }
}

export async function getInsightsWorkspace(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const [providerConfig, reports, events] = await Promise.all([
    resolveProviderConfig(actor),
    prisma.aiInsightReport.findMany({
      include: {
        event: { select: { id: true, title: true, status: true } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.event.findMany({
      select: { id: true, title: true, status: true, startsAt: true },
      orderBy: { startsAt: "desc" },
      take: 40,
    }),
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
    reports: reports.map((r) => ({
      id: r.id,
      scope: r.scope,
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
  if (!canGenerateInsights(params.actor)) {
    throw new HttpError(
      403,
      "Officer, lead, or admin permission required to generate club insight reports.",
    )
  }

  const providerConfig = await resolveProviderConfig(params.actor)
  const localDraft = await synthesizeInsightDraft({
    scope: params.input.scope,
    eventId: params.input.eventId,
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

  const prisma = requirePrismaClient()
  await prisma.$transaction(async (tx) => {
    const created = await tx.aiInsightReport.create({
      data: {
        scope: params.input.scope,
        engineMode,
        modelUsed,
        title: finalDraft.title,
        summary: finalDraft.summary,
        highlights: finalDraft.highlights,
        risks: finalDraft.risks as unknown as object,
        recommendations: finalDraft.recommendations as unknown as object,
        metricsSnapshot: finalDraft.metricsSnapshot as object,
        fallbackReason,
        eventId:
          params.input.scope === InsightScope.EVENT_RETROSPECTIVE
            ? params.input.eventId ?? null
            : null,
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
          ...(params.input.eventId ? { eventId: params.input.eventId } : {}),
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
