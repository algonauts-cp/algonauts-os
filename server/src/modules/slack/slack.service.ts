import { z } from "zod"
import {
  type Prisma,
  SlackDispatchKind,
  SlackDispatchStatus,
  SlackWorkspaceKind,
} from "../../generated/prisma/client.js"
import { encryptSecret, tryDecryptSecret } from "../../lib/crypto.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import { slugifyLabel } from "../../lib/slug.js"
import type { AuthUser } from "../auth/auth.service.js"
import {
  fetchWorkspaceChannels,
  lookupSlackUserByEmail,
  postChannelMessage,
  sendDirectMessage,
  testBotToken,
} from "./slack-client.js"

const optionalUrlSchema = z
  .string()
  .trim()
  .max(400)
  .refine(
    (val) => {
      if (!val) {
        return true
      }
      try {
        const parsed = new URL(val)
        return parsed.protocol === "https:" || parsed.protocol === "http:"
      } catch {
        return false
      }
    },
    "Enter a valid http:// or https:// URL.",
  )
  .optional()
  .nullable()

const optionalWebhookSchema = z
  .string()
  .trim()
  .max(400)
  .refine(
    (val) => {
      if (!val) {
        return true
      }
      try {
        const parsed = new URL(val)
        return (
          parsed.protocol === "https:" &&
          parsed.hostname === "hooks.slack.com" &&
          parsed.pathname.startsWith("/services/")
        )
      } catch {
        return false
      }
    },
    "Webhook URL must be a valid https://hooks.slack.com/services/... URL.",
  )
  .optional()
  .nullable()

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(60),
  kind: z
    .enum([SlackWorkspaceKind.CLUB, SlackWorkspaceKind.YEAR_BATCH])
    .default(SlackWorkspaceKind.YEAR_BATCH),
  botToken: z.string().trim().min(10).max(255).optional().nullable(),
})

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  kind: z
    .enum([SlackWorkspaceKind.CLUB, SlackWorkspaceKind.YEAR_BATCH])
    .optional(),
  botToken: z.string().trim().min(10).max(255).optional().nullable(),
  isActive: z.boolean().optional(),
})

export const upsertChannelSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Channel name is required.")
    .max(80)
    .transform((name) => name.replace(/^#+/, "").toLowerCase()),
  slackChannelId: z.string().trim().max(40).optional().nullable(),
  webhookUrl: optionalWebhookSchema,
  purpose: z.string().trim().max(120).optional().nullable(),
  isAuditChannel: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
})

export const manualIdentitySchema = z.object({
  workspaceId: z.string().trim().min(1),
  slackUserId: z
    .string()
    .trim()
    .min(3, "Slack user ID is required.")
    .max(40),
  slackHandle: z.string().trim().max(80).optional().nullable(),
})

export const directPingSchema = z.object({
  targetUserId: z.string().trim().min(1),
  workspaceId: z.string().trim().optional().nullable(),
  message: z.string().trim().min(1, "Message cannot be empty.").max(1000),
  linkUrl: optionalUrlSchema,
})

export const broadcastSchema = z.object({
  channelIds: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one Slack channel.")
    .max(25),
  title: z.string().trim().min(2, "Title is required.").max(120),
  message: z.string().trim().min(2, "Message is required.").max(3000),
  linkUrl: optionalUrlSchema,
})

export interface SlackChannelRecord {
  id: string
  workspaceId: string
  name: string
  slackChannelId: string | null
  hasWebhook: boolean
  purpose: string | null
  isAuditChannel: boolean
  isActive: boolean
}

export interface SlackWorkspaceRecord {
  id: string
  slug: string
  name: string
  kind: SlackWorkspaceKind
  slackTeamId: string | null
  hasBotToken: boolean
  isActive: boolean
  identityCount: number
  channels: SlackChannelRecord[]
  createdAt: string
}

const workspaceInclude = {
  channels: {
    orderBy: { name: "asc" as const },
  },
  _count: {
    select: { identities: true },
  },
} satisfies Prisma.SlackWorkspaceInclude

type WorkspaceWithChannels = Prisma.SlackWorkspaceGetPayload<{
  include: typeof workspaceInclude
}>

function serializeChannel(channel: {
  id: string
  workspaceId: string
  name: string
  slackChannelId: string | null
  webhookUrlEnc: string | null
  purpose: string | null
  isAuditChannel: boolean
  isActive: boolean
}): SlackChannelRecord {
  return {
    id: channel.id,
    workspaceId: channel.workspaceId,
    name: channel.name,
    slackChannelId: channel.slackChannelId,
    hasWebhook: Boolean(channel.webhookUrlEnc),
    purpose: channel.purpose,
    isAuditChannel: channel.isAuditChannel,
    isActive: channel.isActive,
  }
}

function serializeWorkspace(
  workspace: WorkspaceWithChannels,
  includeInactiveChannels: boolean,
): SlackWorkspaceRecord {
  const channels = includeInactiveChannels
    ? workspace.channels
    : workspace.channels.filter((ch) => ch.isActive)

  return {
    id: workspace.id,
    slug: workspace.slug,
    name: workspace.name,
    kind: workspace.kind,
    slackTeamId: workspace.slackTeamId,
    hasBotToken: Boolean(workspace.botTokenEnc),
    isActive: workspace.isActive,
    identityCount: workspace._count.identities,
    channels: channels.map(serializeChannel),
    createdAt: workspace.createdAt.toISOString(),
  }
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function escapeSlackMrkdwnToken(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("|", "/")
    .replaceAll("\r", " ")
    .replaceAll("\n", " ")
}

function formatSlackLinkText(
  baseText: string,
  linkUrl: string | null | undefined,
  label = "Open in Algonauts OS",
): string {
  const normalizedUrl = normalizeOptionalText(linkUrl)
  if (!normalizedUrl) {
    return baseText
  }
  try {
    const parsed = new URL(normalizedUrl)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return baseText
    }
    const safeUrl = parsed.toString().replaceAll("|", "%7C").replaceAll(">", "%3E")
    return `${baseText}\n<${safeUrl}|${escapeSlackMrkdwnToken(label)}>`
  } catch {
    return baseText
  }
}

export async function listSlackWorkspaces(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const rows = await prisma.slackWorkspace.findMany({
    where: actor.isAdmin ? {} : { isActive: true },
    include: workspaceInclude,
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  })

  return {
    workspaces: rows.map((ws) => serializeWorkspace(ws, actor.isAdmin)),
  }
}

export async function createSlackWorkspace(params: {
  actor: AuthUser
  input: z.infer<typeof createWorkspaceSchema>
}): Promise<SlackWorkspaceRecord> {
  const name = params.input.name.trim()
  const slug = slugifyLabel(name)
  if (slug.length < 2) {
    throw new HttpError(
      400,
      "Workspace name must contain at least 2 alphanumeric characters.",
    )
  }

  const botToken = normalizeOptionalText(params.input.botToken)
  let slackTeamId: string | null = null
  let botTokenEnc: string | null = null

  if (botToken) {
    try {
      const info = await testBotToken(botToken)
      slackTeamId = info.teamId
      botTokenEnc = encryptSecret(botToken)
    } catch (error) {
      throw new HttpError(
        400,
        error instanceof Error
          ? error.message
          : "Could not verify Slack bot token.",
      )
    }
  }

  const prisma = requirePrismaClient()
  const conflict = await prisma.slackWorkspace.findFirst({
    where: {
      OR: [
        { slug },
        { name: { equals: name, mode: "insensitive" } },
        ...(slackTeamId ? [{ slackTeamId }] : []),
      ],
    },
  })
  if (conflict) {
    throw new HttpError(
      409,
      "A Slack workspace with this name or Slack Team ID already exists.",
    )
  }

  const created = await prisma.$transaction(async (tx) => {
    const ws = await tx.slackWorkspace.create({
      data: {
        name,
        slug,
        kind: params.input.kind,
        slackTeamId,
        botTokenEnc,
        isActive: true,
        createdByUserId: params.actor.id,
      },
      include: workspaceInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SLACK_WORKSPACE_CREATED",
        metadata: {
          workspaceId: ws.id,
          name: ws.name,
          kind: ws.kind,
          hasBotToken: Boolean(botTokenEnc),
        },
      },
    })

    return ws
  })

  return serializeWorkspace(created, true)
}

export async function updateSlackWorkspace(params: {
  actor: AuthUser
  workspaceId: string
  input: z.infer<typeof updateWorkspaceSchema>
}): Promise<SlackWorkspaceRecord> {
  const prisma = requirePrismaClient()
  const existing = await prisma.slackWorkspace.findUnique({
    where: { id: params.workspaceId },
  })
  if (!existing) {
    throw new HttpError(404, "Slack workspace not found.")
  }

  let nextName = existing.name
  let nextSlug = existing.slug
  if (params.input.name !== undefined) {
    nextName = params.input.name.trim()
    nextSlug = slugifyLabel(nextName)
    if (nextSlug.length < 2) {
      throw new HttpError(
        400,
        "Workspace name must contain at least 2 alphanumeric characters.",
      )
    }
  }

  let nextBotTokenEnc = existing.botTokenEnc
  let nextSlackTeamId = existing.slackTeamId

  if (params.input.botToken !== undefined) {
    const raw = normalizeOptionalText(params.input.botToken)
    if (!raw) {
      nextBotTokenEnc = null
      nextSlackTeamId = null
    } else {
      try {
        const info = await testBotToken(raw)
        nextBotTokenEnc = encryptSecret(raw)
        nextSlackTeamId = info.teamId
      } catch (error) {
        throw new HttpError(
          400,
          error instanceof Error
            ? error.message
            : "Could not verify Slack bot token.",
        )
      }
    }
  }

  const conflict = await prisma.slackWorkspace.findFirst({
    where: {
      id: { not: existing.id },
      OR: [
        { slug: nextSlug },
        { name: { equals: nextName, mode: "insensitive" } },
        ...(nextSlackTeamId ? [{ slackTeamId: nextSlackTeamId }] : []),
      ],
    },
  })
  if (conflict) {
    throw new HttpError(
      409,
      "Another workspace already uses that name or Slack Team ID.",
    )
  }

  const updated = await prisma.$transaction(async (tx) => {
    const ws = await tx.slackWorkspace.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        slug: nextSlug,
        ...(params.input.kind !== undefined ? { kind: params.input.kind } : {}),
        ...(params.input.isActive !== undefined
          ? { isActive: params.input.isActive }
          : {}),
        botTokenEnc: nextBotTokenEnc,
        slackTeamId: nextSlackTeamId,
      },
      include: workspaceInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SLACK_WORKSPACE_UPDATED",
        metadata: {
          workspaceId: ws.id,
          name: ws.name,
          isActive: ws.isActive,
          hasBotToken: Boolean(ws.botTokenEnc),
        },
      },
    })

    return ws
  })

  return serializeWorkspace(updated, true)
}

export async function deleteSlackWorkspace(params: {
  actor: AuthUser
  workspaceId: string
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.slackWorkspace.findUnique({
    where: { id: params.workspaceId },
  })
  if (!existing) {
    throw new HttpError(404, "Slack workspace not found.")
  }

  await prisma.$transaction(async (tx) => {
    await tx.slackWorkspace.delete({ where: { id: existing.id } })
    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SLACK_WORKSPACE_DELETED",
        metadata: { workspaceId: existing.id, name: existing.name },
      },
    })
  })
}

export async function discoverRemoteSlackChannels(workspaceId: string) {
  const prisma = requirePrismaClient()
  const ws = await prisma.slackWorkspace.findUnique({
    where: { id: workspaceId },
  })
  if (!ws) {
    throw new HttpError(404, "Slack workspace not found.")
  }
  if (!ws.botTokenEnc) {
    throw new HttpError(
      400,
      "Connect a Slack Bot Token on this workspace before fetching channels.",
    )
  }

  const botToken = tryDecryptSecret(ws.botTokenEnc)
  if (!botToken) {
    throw new HttpError(
      409,
      "Stored Slack Bot Token could not be decrypted. Re-enter the token in Slack Hub → Workspaces.",
    )
  }
  try {
    const channels = await fetchWorkspaceChannels(botToken)
    return { channels }
  } catch (error) {
    throw new HttpError(
      502,
      error instanceof Error
        ? error.message
        : "Failed to query Slack channels.",
    )
  }
}

export async function upsertSlackChannel(params: {
  actor: AuthUser
  workspaceId: string
  input: z.infer<typeof upsertChannelSchema>
}): Promise<SlackChannelRecord> {
  const prisma = requirePrismaClient()
  const ws = await prisma.slackWorkspace.findUnique({
    where: { id: params.workspaceId },
  })
  if (!ws) {
    throw new HttpError(404, "Slack workspace not found.")
  }

  const slackChannelId = normalizeOptionalText(params.input.slackChannelId)
  const webhookUrl = normalizeOptionalText(params.input.webhookUrl)
  const existing = await prisma.slackChannel.findUnique({
    where: {
      workspaceId_name: {
        workspaceId: ws.id,
        name: params.input.name,
      },
    },
  })

  const nextWebhookEnc =
    params.input.webhookUrl === undefined
      ? existing?.webhookUrlEnc ?? null
      : webhookUrl
        ? encryptSecret(webhookUrl)
        : null
  const nextChannelId =
    params.input.slackChannelId === undefined
      ? existing?.slackChannelId ?? null
      : slackChannelId

  const hasBotRoute = Boolean(ws.botTokenEnc && nextChannelId)
  const hasWebhookRoute = Boolean(nextWebhookEnc)
  if (!hasBotRoute && !hasWebhookRoute) {
    throw new HttpError(
      400,
      "Provide an Incoming Webhook URL or a Slack Channel ID on a bot-connected workspace.",
    )
  }

  const saved = await prisma.$transaction(async (tx) => {
    const channel = await tx.slackChannel.upsert({
      where: {
        workspaceId_name: {
          workspaceId: ws.id,
          name: params.input.name,
        },
      },
      create: {
        workspaceId: ws.id,
        name: params.input.name,
        slackChannelId: nextChannelId,
        webhookUrlEnc: nextWebhookEnc,
        purpose: normalizeOptionalText(params.input.purpose),
        isAuditChannel: params.input.isAuditChannel,
        isActive: params.input.isActive,
      },
      update: {
        slackChannelId: nextChannelId,
        webhookUrlEnc: nextWebhookEnc,
        ...(params.input.purpose !== undefined
          ? { purpose: normalizeOptionalText(params.input.purpose) }
          : {}),
        isAuditChannel: params.input.isAuditChannel,
        isActive: params.input.isActive,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SLACK_CHANNEL_UPSERTED",
        metadata: {
          workspace: ws.name,
          channel: channel.name,
          isAuditChannel: channel.isAuditChannel,
        },
      },
    })

    return channel
  })

  return serializeChannel(saved)
}

export async function deleteSlackChannel(params: {
  actor: AuthUser
  channelId: string
}) {
  const prisma = requirePrismaClient()
  const channel = await prisma.slackChannel.findUnique({
    where: { id: params.channelId },
    include: { workspace: { select: { name: true } } },
  })
  if (!channel) {
    throw new HttpError(404, "Slack channel not found.")
  }

  await prisma.$transaction(async (tx) => {
    await tx.slackChannel.delete({ where: { id: channel.id } })
    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SLACK_CHANNEL_DELETED",
        metadata: {
          workspace: channel.workspace.name,
          channel: channel.name,
        },
      },
    })
  })
}

export async function syncSlackIdentities(params: {
  actor: AuthUser
  userId?: string
}) {
  const prisma = requirePrismaClient()

  const workspaces = await prisma.slackWorkspace.findMany({
    where: { isActive: true, botTokenEnc: { not: null } },
    orderBy: [{ kind: "asc" }, { name: "asc" }],
  })
  if (workspaces.length === 0) {
    throw new HttpError(
      400,
      "No active Slack workspaces with a Bot Token connected.",
    )
  }

  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      ...(params.userId ? { id: params.userId } : {}),
    },
    select: { id: true, email: true, name: true },
    orderBy: { name: "asc" },
  })

  if (params.userId && users.length === 0) {
    throw new HttpError(404, "Active member not found.")
  }

  let linkedCount = 0
  const errors: { workspace: string; email: string; error: string }[] = []

  for (const ws of workspaces) {
    const botToken = ws.botTokenEnc ? tryDecryptSecret(ws.botTokenEnc) : null
    if (!botToken) {
      continue
    }
    for (const user of users) {
      try {
        const match = await lookupSlackUserByEmail(botToken, user.email)
        if (!match) {
          continue
        }

        await prisma.memberSlackIdentity.upsert({
          where: {
            userId_workspaceId: {
              userId: user.id,
              workspaceId: ws.id,
            },
          },
          create: {
            userId: user.id,
            workspaceId: ws.id,
            slackUserId: match.slackUserId,
            slackHandle: match.slackHandle,
            verifiedByEmail: user.email,
            lastSyncedAt: new Date(),
          },
          update: {
            slackUserId: match.slackUserId,
            slackHandle: match.slackHandle,
            verifiedByEmail: user.email,
            lastSyncedAt: new Date(),
          },
        })
        linkedCount += 1
      } catch (error) {
        errors.push({
          workspace: ws.name,
          email: user.email,
          error: error instanceof Error ? error.message : "Lookup failed",
        })
      }
    }
  }

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      ...(params.userId ? { targetUserId: params.userId } : {}),
      action: "SLACK_IDENTITIES_SYNCED",
      metadata: {
        usersScanned: users.length,
        workspacesScanned: workspaces.length,
        linkedCount,
        errorCount: errors.length,
      },
    },
  })

  return {
    usersScanned: users.length,
    workspacesScanned: workspaces.length,
    linkedCount,
    errors: errors.slice(0, 20),
  }
}

export async function upsertManualSlackIdentity(params: {
  actor: AuthUser
  targetUserId: string
  input: z.infer<typeof manualIdentitySchema>
}) {
  const prisma = requirePrismaClient()

  const [user, workspace] = await Promise.all([
    prisma.user.findUnique({ where: { id: params.targetUserId } }),
    prisma.slackWorkspace.findUnique({
      where: { id: params.input.workspaceId },
    }),
  ])

  if (!user) {
    throw new HttpError(404, "Member not found.")
  }
  if (!workspace) {
    throw new HttpError(404, "Slack workspace not found.")
  }

  const slackHandle = normalizeOptionalText(params.input.slackHandle)
  const identity = await prisma.$transaction(async (tx) => {
    const saved = await tx.memberSlackIdentity.upsert({
      where: {
        userId_workspaceId: {
          userId: user.id,
          workspaceId: workspace.id,
        },
      },
      create: {
        userId: user.id,
        workspaceId: workspace.id,
        slackUserId: params.input.slackUserId.trim(),
        slackHandle,
        verifiedByEmail: "manual",
        lastSyncedAt: new Date(),
      },
      update: {
        slackUserId: params.input.slackUserId.trim(),
        slackHandle,
        verifiedByEmail: "manual",
        lastSyncedAt: new Date(),
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: user.id,
        action: "SLACK_IDENTITY_SET_MANUAL",
        metadata: {
          workspace: workspace.name,
          slackUserId: saved.slackUserId,
        },
      },
    })

    return saved
  })

  return identity
}

export async function listSlackPingTargets() {
  const prisma = requirePrismaClient()
  const members = await prisma.user.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      email: true,
      graduationYear: true,
      batch: true,
      slackIdentities: {
        where: { workspace: { isActive: true } },
        select: {
          id: true,
          workspaceId: true,
          slackUserId: true,
          slackHandle: true,
          workspace: {
            select: {
              name: true,
              kind: true,
              botTokenEnc: true,
            },
          },
        },
      },
    },
    orderBy: { name: "asc" },
  })

  return {
    targets: members.map((m) => ({
      id: m.id,
      name: m.name,
      email: m.email,
      graduationYear: m.graduationYear,
      batch: m.batch,
      slackIdentities: m.slackIdentities.map((idRow) => ({
        id: idRow.id,
        workspaceId: idRow.workspaceId,
        workspaceName: idRow.workspace.name,
        workspaceKind: idRow.workspace.kind,
        slackUserId: idRow.slackUserId,
        slackHandle: idRow.slackHandle,
        canDm: Boolean(idRow.workspace.botTokenEnc),
      })),
    })),
  }
}

export async function sendDirectSlackPing(params: {
  actor: AuthUser
  input: z.infer<typeof directPingSchema>
}) {
  const prisma = requirePrismaClient()
  const targetUser = await prisma.user.findUnique({
    where: { id: params.input.targetUserId },
    include: {
      slackIdentities: {
        include: { workspace: true },
      },
    },
  })

  if (!targetUser || !targetUser.isActive) {
    throw new HttpError(404, "Active member not found.")
  }

  const dmIdentities = targetUser.slackIdentities
    .filter(
      (item) =>
        item.workspace.isActive && Boolean(item.workspace.botTokenEnc),
    )
    .sort((a, b) => {
      if (a.workspace.kind === b.workspace.kind) {
        return a.workspace.name.localeCompare(b.workspace.name)
      }
      return a.workspace.kind === SlackWorkspaceKind.CLUB ? -1 : 1
    })

  const chosenWorkspaceId = params.input.workspaceId?.trim() || null
  const chosen = chosenWorkspaceId
    ? dmIdentities.find((item) => item.workspaceId === chosenWorkspaceId)
    : dmIdentities[0]

  if (!chosen) {
    throw new HttpError(
      422,
      chosenWorkspaceId
        ? `${targetUser.name} is not linked to that DM-capable Slack workspace.`
        : `No DM-capable Slack workspace is linked for ${targetUser.name}. Sync Slack identities or configure a Bot Token first.`,
    )
  }

  const botToken = tryDecryptSecret(chosen.workspace.botTokenEnc)
  if (!botToken) {
    throw new HttpError(
      409,
      "Stored Slack Bot Token could not be decrypted. Re-enter the token in Slack Hub → Workspaces.",
    )
  }
  const text = formatSlackLinkText(
    `*Ping from ${params.actor.name}* via Algonauts OS:\n${params.input.message}`,
    params.input.linkUrl,
  )

  const result = await sendDirectMessage({
    botToken,
    slackUserId: chosen.slackUserId,
    text,
  })

  await prisma.slackDispatchLog.create({
    data: {
      kind: SlackDispatchKind.DIRECT_PING,
      status: result.ok
        ? SlackDispatchStatus.SENT
        : SlackDispatchStatus.FAILED,
      actorUserId: params.actor.id,
      targetUserId: targetUser.id,
      workspaceId: chosen.workspace.id,
      title: `DM to ${targetUser.name}`,
      messagePreview: params.input.message.slice(0, 200),
      errorMessage: result.ok ? null : result.error,
    },
  })

  if (!result.ok) {
    throw new HttpError(502, `Slack DM failed: ${result.error}`)
  }

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      targetUserId: targetUser.id,
      action: "SLACK_DIRECT_PING_SENT",
      metadata: {
        workspace: chosen.workspace.name,
        slackUserId: chosen.slackUserId,
      },
    },
  })

  return {
    workspaceName: chosen.workspace.name,
    targetName: targetUser.name,
    slackUserId: chosen.slackUserId,
  }
}

interface WorkspaceIdentityMention {
  slackUserId: string
  slackHandle: string | null
  user: {
    id: string
    name: string
    email: string
  }
}

export function formatSlackMentionsForWorkspace(
  text: string,
  identities: WorkspaceIdentityMention[],
): string {
  const byExactLookup = new Map<string, string>()
  const handleLookup = new Map<string, string>()
  const firstNameMatches = new Map<string, string[]>()

  for (const identity of identities) {
    const uid = identity.slackUserId.trim()
    if (!uid) continue

    const fullName = identity.user.name.trim().toLowerCase()
    if (fullName) {
      byExactLookup.set(fullName, uid)
      const collapsed = fullName.replace(/\s+/g, "")
      handleLookup.set(collapsed, uid)
      handleLookup.set(fullName.replace(/\s+/g, "."), uid)
      handleLookup.set(fullName.replace(/\s+/g, "_"), uid)

      const first = fullName.split(/\s+/)[0]
      if (first && first.length >= 2) {
        const list = firstNameMatches.get(first) ?? []
        list.push(uid)
        firstNameMatches.set(first, list)
      }
    }

    const emailLocal = identity.user.email.split("@")[0]?.trim().toLowerCase()
    if (emailLocal) {
      byExactLookup.set(emailLocal, uid)
      handleLookup.set(emailLocal, uid)
    }

    const rawHandle = identity.slackHandle?.replace(/^@+/, "").trim().toLowerCase()
    if (rawHandle) {
      byExactLookup.set(rawHandle, uid)
      handleLookup.set(rawHandle, uid)
      handleLookup.set(rawHandle.replace(/\s+/g, ""), uid)
      handleLookup.set(rawHandle.replace(/\s+/g, "."), uid)
      handleLookup.set(rawHandle.replace(/\s+/g, "_"), uid)
    }
  }

  for (const [first, ids] of firstNameMatches.entries()) {
    if (ids.length === 1 && !handleLookup.has(first)) {
      handleLookup.set(first, ids[0])
    }
  }

  let formatted = text

  // 1. Convert special channel-wide mentions at word/start boundaries (skips emails & already-escaped <!channel>)
  formatted = formatted
    .replace(/(^|[\s(["'])@channel(?![a-zA-Z0-9._-])/gi, "$1<!channel>")
    .replace(/(^|[\s(["'])@here(?![a-zA-Z0-9._-])/gi, "$1<!here>")
    .replace(/(^|[\s(["'])@everyone(?![a-zA-Z0-9._-])/gi, "$1<!everyone>")

  // 2. Convert bracketed member mentions @[Member Name]
  formatted = formatted.replace(
    /(^|[\s(["'])@\[([^\]]+)\]/g,
    (_full, prefix: string, label: string) => {
      const cleanLabel = label.trim()
      const uid =
        byExactLookup.get(cleanLabel.toLowerCase()) ??
        handleLookup.get(cleanLabel.toLowerCase().replace(/\s+/g, ""))
      return uid ? `${prefix}<@${uid}>` : `${prefix}@${cleanLabel}`
    },
  )

  // 3. Convert raw Slack ID mentions @U0123ABCD -> <@U0123ABCD>
  formatted = formatted.replace(
    /(^|[\s(["'])@([UW][A-Z0-9]{6,})(?![a-zA-Z0-9._-])/g,
    "$1<@$2>",
  )

  // 4. Convert single-token @handle / @username / @emailPrefix mentions
  formatted = formatted.replace(
    /(^|[\s(["'])@([a-zA-Z0-9._-]{2,64})(?![a-zA-Z0-9._-])/g,
    (full, prefix: string, token: string) => {
      const key = token.toLowerCase()
      if (key === "channel" || key === "here" || key === "everyone") {
        return full
      }
      const uid = byExactLookup.get(key) ?? handleLookup.get(key)
      return uid ? `${prefix}<@${uid}>` : full
    },
  )

  return formatted
}

export async function dispatchTextToSlackChannels(params: {
  channelIds: string[]
  kind: SlackDispatchKind
  actorUserId?: string | null
  title: string
  messagePreview: string
  fullText: string
}) {
  const uniqueChannelIds = Array.from(new Set(params.channelIds))
  const prisma = requirePrismaClient()

  const channels = await prisma.slackChannel.findMany({
    where: {
      id: { in: uniqueChannelIds },
      isActive: true,
      workspace: { isActive: true },
    },
    include: {
      workspace: {
        include: {
          identities: {
            include: {
              user: { select: { id: true, name: true, email: true } },
            },
          },
        },
      },
    },
  })

  if (channels.length === 0) {
    throw new HttpError(400, "No active Slack channels matched your selection.")
  }

  const results = await Promise.all(
    channels.map(async (channel) => {
      const botToken = channel.workspace.botTokenEnc
        ? tryDecryptSecret(channel.workspace.botTokenEnc)
        : null
      const webhookUrl = channel.webhookUrlEnc
        ? tryDecryptSecret(channel.webhookUrlEnc)
        : null

      const resolvedText = formatSlackMentionsForWorkspace(
        params.fullText,
        channel.workspace.identities ?? [],
      )

      const outcome = await postChannelMessage({
        botToken,
        slackChannelId: channel.slackChannelId,
        webhookUrl,
        text: resolvedText,
      })

      await prisma.slackDispatchLog.create({
        data: {
          kind: params.kind,
          status: outcome.ok
            ? SlackDispatchStatus.SENT
            : SlackDispatchStatus.FAILED,
          actorUserId: params.actorUserId ?? null,
          workspaceId: channel.workspaceId,
          channelId: channel.id,
          title: params.title,
          messagePreview: params.messagePreview.slice(0, 200),
          errorMessage: outcome.ok ? null : outcome.error,
        },
      })

      return {
        channelId: channel.id,
        channelName: channel.name,
        workspaceName: channel.workspace.name,
        status: outcome.ok ? ("sent" as const) : ("failed" as const),
        ...(outcome.ok ? {} : { error: outcome.error }),
      }
    }),
  )

  const sentCount = results.filter((r) => r.status === "sent").length
  const failedCount = results.length - sentCount

  return {
    sentCount,
    failedCount,
    results,
  }
}

export async function broadcastToSlackChannels(params: {
  actor: AuthUser
  input: z.infer<typeof broadcastSchema>
}) {
  const prisma = requirePrismaClient()
  const baseBody = `*${params.input.title}*\n${params.input.message}`
  const withLink = formatSlackLinkText(baseBody, params.input.linkUrl)
  const fullText = `${withLink}\n_Sent by ${params.actor.name} · Algonauts OS_`

  const dispatchResult = await dispatchTextToSlackChannels({
    channelIds: params.input.channelIds,
    kind: SlackDispatchKind.BROADCAST,
    actorUserId: params.actor.id,
    title: params.input.title,
    messagePreview: params.input.message,
    fullText,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "SLACK_BROADCAST_SENT",
      metadata: {
        title: params.input.title,
        sentCount: dispatchResult.sentCount,
        failedCount: dispatchResult.failedCount,
        targets: dispatchResult.results.map(
          (r) => `${r.workspaceName}/#${r.channelName}`,
        ),
      },
    },
  })

  return dispatchResult
}

export const createSlackTemplateSchema = z.object({
  name: z.string().trim().min(2, "Template name is required.").max(120),
  title: z.string().trim().min(2, "Announcement title is required.").max(140),
  message: z.string().trim().min(2, "Slack message is required.").max(3500),
  linkUrl: optionalUrlSchema,
})

export interface SlackTemplateRecord {
  id: string
  slug: string
  name: string
  title: string
  message: string
  linkUrl: string | null
  isBuiltIn: boolean
  createdBy: { id: string; name: string } | null
  updatedAt: string | null
}

const STARTER_SLACK_TEMPLATES: ReadonlyArray<{
  id: string
  slug: string
  name: string
  title: string
  message: string
  linkUrl: string | null
}> = [
  {
    id: "builtin:slack-onboarding",
    slug: "builtin-slack-onboarding",
    name: "Algonauts OS Onboarding",
    title: "🚀 Algonauts OS Is Live — Member Onboarding",
    message:
      "Hey team! 👋\n\n*Algonauts OS* is now live for club operations, Academy tracking, events, and coordination.\n\n*Get started in 2 minutes:*\n1. Open the portal and sign in with your *@adypu.edu.in* Google account.\n2. Head to *My Profile* and link your *Codeforces*, *LeetCode*, *CodeChef*, and *GitHub* handles.\n3. Explore your workspace tabs (*Academy*, *Meetings*, *Events & Logistics*, *Forms*, etc.).\n\n_Note: If the server was asleep, the first page load may take ~30s._",
    linkUrl: "https://algonauts-os.onrender.com",
  },
  {
    id: "builtin:slack-contest-tonight",
    slug: "builtin-slack-contest-tonight",
    name: "Codeforces Contest Reminder",
    title: "⚡ Codeforces Contest Reminder · Tonight",
    message:
      "Heads up everyone! Rated round kicks off shortly.\n\n• Register before the lock window closes.\n• Make sure your *CF Handle* is linked in *Algonauts OS → My Profile* so your rating delta updates automatically.\n• Drop tricky problems in thread afterward for upsolving!",
    linkUrl: "https://codeforces.com/contests",
  },
  {
    id: "builtin:slack-event-launch",
    slug: "builtin-slack-event-launch",
    name: "Event Launch & Registrations",
    title: "📣 Registrations Open — Upcoming Algonauts Event",
    message:
      "We're excited to announce our next campus session with *Algonauts*!\n\n• Limited seats — register early to lock in your *ALG-XXX Check-In Pass*.\n• Venue rooms and schedule details are live on the registration page.\n\nShare with your batchmates and grab your seat via the link below.",
    linkUrl: null,
  },
  {
    id: "builtin:slack-last-call",
    slug: "builtin-slack-last-call",
    name: "Last-Chance Registration Call",
    title: "⏳ Final Few Hours — Registration Closing Soon",
    message:
      "Last call for everyone who hasn't registered yet!\n\nForms lock tonight and passes will be finalized for room capacity. Complete your registration now so you don't miss out.",
    linkUrl: null,
  },
  {
    id: "builtin:slack-meeting-reminder",
    slug: "builtin-slack-meeting-reminder",
    name: "Club / Department Sync Heads-Up",
    title: "🗓️ Team Sync & Operations Check-In",
    message:
      "Quick reminder for our upcoming team sync.\n\n*Agenda:*\n• Upcoming event readiness & logistics blockers\n• Department handoffs & deadlines\n• Open Q&A\n\nCheck *Algonauts OS → Meetings* for the room number or Google Meet link.",
    linkUrl: null,
  },
  {
    id: "builtin:slack-crew-briefing",
    slug: "builtin-slack-crew-briefing",
    name: "Event Crew & Logistics Call",
    title: "🛠️ Crew & Logistics Setup Call",
    message:
      "Attention Event Crew & Department Heads!\n\n• Review your assigned room on *Events → Floor & Room Map*.\n• Verify all required equipment & cables under *Events → Logistics* (mark packed/ready).\n• Report to the setup floor *45 mins before* doors open.",
    linkUrl: null,
  },
  {
    id: "builtin:slack-checkin-open",
    slug: "builtin-slack-checkin-open",
    name: "Check-In Desk Live",
    title: "✅ Registration & QR Check-In Now Open",
    message:
      "Doors are open! 🎟️\n\nParticipants can head to the registration desk with their *ALG-XXX* check-in pass or QR code. Room allocations are displayed at the entrance.",
    linkUrl: null,
  },
  {
    id: "builtin:slack-session-recap",
    slug: "builtin-slack-session-recap",
    name: "Session Recap & Resources Drop",
    title: "📚 Session Recap, Slides & Editorial Links",
    message:
      "Thanks for showing up in full force today! 🔥\n\nHere are the slides, practice sheet links, and editorial notes from the session. Drop any follow-up questions in thread!",
    linkUrl: null,
  },
  {
    id: "builtin:slack-academy-standings",
    slug: "builtin-slack-academy-standings",
    name: "Academy Weekly Leaderboard",
    title: "🏆 Weekly Academy & CP Standings Update",
    message:
      "Weekly Codeforces & problem-solving stats have been synced on *Algonauts OS → Academy*!\n\nCheck where your batch ranks this week and keep the 7-day solve streak moving. 💪",
    linkUrl: "https://algonauts-os.onrender.com/?tab=academy",
  },
]

export async function listSlackDispatchLogs(limit = 50) {
  const prisma = requirePrismaClient()
  const rows = await prisma.slackDispatchLog.findMany({
    take: Math.min(Math.max(limit, 1), 100),
    orderBy: { createdAt: "desc" },
    include: {
      actor: { select: { id: true, name: true, email: true } },
      target: { select: { id: true, name: true, email: true } },
      workspace: { select: { id: true, name: true, kind: true } },
      channel: { select: { id: true, name: true } },
    },
  })

  return {
    logs: rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      status: row.status,
      title: row.title,
      messagePreview: row.messagePreview,
      errorMessage: row.errorMessage,
      actor: row.actor,
      target: row.target,
      workspace: row.workspace,
      channel: row.channel,
      createdAt: row.createdAt.toISOString(),
    })),
  }
}

export async function notifyCoordinatorAuditChannels(params: {
  actorUserId?: string
  targetUserId?: string
  title: string
  message: string
}): Promise<void> {
  try {
    const prisma = requirePrismaClient()
    const auditChannels = await prisma.slackChannel.findMany({
      where: {
        isAuditChannel: true,
        isActive: true,
        workspace: { isActive: true },
      },
      include: { workspace: true },
    })

    if (auditChannels.length === 0) {
      return
    }

    const text = `*[Algonauts OS Audit]* ${params.title}\n${params.message}`

    await Promise.all(
      auditChannels.map(async (channel) => {
        const botToken = channel.workspace.botTokenEnc
          ? tryDecryptSecret(channel.workspace.botTokenEnc)
          : null
        const webhookUrl = channel.webhookUrlEnc
          ? tryDecryptSecret(channel.webhookUrlEnc)
          : null

        const outcome = await postChannelMessage({
          botToken,
          slackChannelId: channel.slackChannelId,
          webhookUrl,
          text,
        })

        await prisma.slackDispatchLog.create({
          data: {
            kind: SlackDispatchKind.AUDIT_ALERT,
            status: outcome.ok
              ? SlackDispatchStatus.SENT
              : SlackDispatchStatus.FAILED,
            actorUserId: params.actorUserId ?? null,
            targetUserId: params.targetUserId ?? null,
            workspaceId: channel.workspaceId,
            channelId: channel.id,
            title: params.title,
            messagePreview: params.message.slice(0, 200),
            errorMessage: outcome.ok ? null : outcome.error,
          },
        })
      }),
    )
  } catch {
    // Audit Slack notifications are best-effort and must never fail database writes.
  }
}

export async function listSlackTemplates(): Promise<{
  templates: SlackTemplateRecord[]
}> {
  const prisma = requirePrismaClient()
  const customRows = await prisma.slackTemplate.findMany({
    include: {
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: [{ updatedAt: "desc" }],
  })

  return {
    templates: [
      ...STARTER_SLACK_TEMPLATES.map((t) => ({
        ...t,
        isBuiltIn: true,
        createdBy: null,
        updatedAt: null,
      })),
      ...customRows.map((t) => ({
        id: t.id,
        slug: t.slug,
        name: t.name,
        title: t.title,
        message: t.message,
        linkUrl: t.linkUrl,
        isBuiltIn: false,
        createdBy: t.createdBy,
        updatedAt: t.updatedAt.toISOString(),
      })),
    ],
  }
}

export async function createSlackTemplate(params: {
  actor: AuthUser
  input: z.infer<typeof createSlackTemplateSchema>
}): Promise<{ templates: SlackTemplateRecord[] }> {
  if (!params.actor.isAdmin && !params.actor.permissions.includes("slack:broadcast")) {
    throw new HttpError(
      403,
      "Creating Slack templates requires slack:broadcast permission.",
    )
  }

  const prisma = requirePrismaClient()
  const baseSlug = slugifyLabel(params.input.name) || "slack-template"
  let candidate = baseSlug
  let idx = 2
  while (
    await prisma.slackTemplate.findUnique({
      where: { slug: candidate },
      select: { id: true },
    })
  ) {
    candidate = `${baseSlug}-${idx}`
    idx += 1
  }

  await prisma.slackTemplate.create({
    data: {
      slug: candidate,
      name: params.input.name.trim(),
      title: params.input.title.trim(),
      message: params.input.message.trim(),
      linkUrl: params.input.linkUrl?.trim() || null,
      createdByUserId: params.actor.id,
    },
  })

  return listSlackTemplates()
}

export async function deleteSlackTemplate(params: {
  actor: AuthUser
  templateId: string
}): Promise<{ templates: SlackTemplateRecord[] }> {
  if (!params.actor.isAdmin && !params.actor.permissions.includes("slack:broadcast")) {
    throw new HttpError(
      403,
      "Deleting Slack templates requires slack:broadcast permission.",
    )
  }
  if (params.templateId.startsWith("builtin:")) {
    throw new HttpError(400, "Built-in starter templates cannot be deleted.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.slackTemplate.findUnique({
    where: { id: params.templateId },
    select: { id: true },
  })
  if (!existing) {
    throw new HttpError(404, "Slack template not found.")
  }

  await prisma.slackTemplate.delete({ where: { id: existing.id } })
  return listSlackTemplates()
}
