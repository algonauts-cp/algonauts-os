import { z } from "zod"
import {
  type Prisma,
  SlackDispatchKind,
  SlackDispatchStatus,
  SlackWorkspaceKind,
} from "../../generated/prisma/client.js"
import { decryptSecret, encryptSecret } from "../../lib/crypto.js"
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
          parsed.hostname.endsWith("slack.com")
        )
      } catch {
        return false
      }
    },
    "Webhook URL must be a valid https://hooks.slack.com/... URL.",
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

function formatSlackLinkText(
  baseText: string,
  linkUrl: string | null | undefined,
  label = "Open in Algonauts OS",
): string {
  const normalizedUrl = normalizeOptionalText(linkUrl)
  if (!normalizedUrl) {
    return baseText
  }
  return `${baseText}\n<${normalizedUrl}|${label}>`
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

  const botToken = decryptSecret(ws.botTokenEnc)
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
    const botToken = decryptSecret(ws.botTokenEnc!)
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

  const botToken = decryptSecret(chosen.workspace.botTokenEnc!)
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
    include: { workspace: true },
  })

  if (channels.length === 0) {
    throw new HttpError(400, "No active Slack channels matched your selection.")
  }

  const results = await Promise.all(
    channels.map(async (channel) => {
      const botToken = channel.workspace.botTokenEnc
        ? decryptSecret(channel.workspace.botTokenEnc)
        : null
      const webhookUrl = channel.webhookUrlEnc
        ? decryptSecret(channel.webhookUrlEnc)
        : null

      const outcome = await postChannelMessage({
        botToken,
        slackChannelId: channel.slackChannelId,
        webhookUrl,
        text: params.fullText,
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
          ? decryptSecret(channel.workspace.botTokenEnc)
          : null
        const webhookUrl = channel.webhookUrlEnc
          ? decryptSecret(channel.webhookUrlEnc)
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
