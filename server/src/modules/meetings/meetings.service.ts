import { z } from "zod"
import {
  GoogleCalendarStatus,
  MeetingAudienceKind,
  MeetingRsvpStatus,
  MeetingStatus,
  type Prisma,
  SlackDispatchKind,
} from "../../generated/prisma/client.js"
import { env } from "../../config/env.js"
import { encryptSecret, tryDecryptSecret } from "../../lib/crypto.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import {
  type AuthUser,
  isAdminRole,
  serializeAuthUser,
  userWithRolesInclude,
} from "../auth/auth.service.js"
import { dispatchTextToSlackChannels } from "../slack/slack.service.js"
import {
  createGoogleCalendarAuthUrl,
  deleteGoogleCalendarEvent,
  exchangeGoogleCalendarAuthCode,
  getGoogleOAuthRedirectUri,
  isGoogleCalendarOAuthConfigured,
  listGoogleCalendars,
  resolveGoogleAccessToken,
  upsertGoogleCalendarEvent,
  verifyGoogleCalendarOAuthState,
} from "./google-calendar.js"

const MIN_DURATION_MS = 5 * 60_000
const MAX_DURATION_MS = 12 * 60 * 60_000
const ONE_HOUR_WINDOW_MS = 75 * 60_000
const TWENTY_FOUR_HOUR_WINDOW_MS = 24 * 60 * 60_000 + 30 * 60_000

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

export const createMeetingSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters.").max(140),
  description: z.string().trim().max(2000).optional().nullable(),
  agenda: z.string().trim().max(4000).optional().nullable(),
  audienceKind: z
    .enum([
      MeetingAudienceKind.CLUB_WIDE,
      MeetingAudienceKind.DEPARTMENT,
      MeetingAudienceKind.CUSTOM,
    ])
    .default(MeetingAudienceKind.CLUB_WIDE),
  departmentId: z.string().trim().optional().nullable(),
  attendeeIds: z.array(z.string().trim().min(1)).max(200).optional().default([]),
  startsAt: z.string().trim().min(1, "Start time is required."),
  endsAt: z.string().trim().min(1, "End time is required."),
  timezone: z.string().trim().min(2).max(64).default("Asia/Kolkata"),
  location: z.string().trim().max(200).optional().nullable(),
  meetUrl: optionalUrlSchema,
  syncToGoogle: z.boolean().optional().default(false),
  sendGoogleInvites: z.boolean().optional().default(true),
  openMeetAccess: z.boolean().optional().default(true),
  reminderChannelIds: z
    .array(z.string().trim().min(1))
    .max(20)
    .optional()
    .default([]),
})

export const updateMeetingSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  agenda: z.string().trim().max(4000).optional().nullable(),
  notesSummary: z.string().trim().max(4000).optional().nullable(),
  status: z
    .enum([MeetingStatus.SCHEDULED, MeetingStatus.COMPLETED])
    .optional(),
  audienceKind: z
    .enum([
      MeetingAudienceKind.CLUB_WIDE,
      MeetingAudienceKind.DEPARTMENT,
      MeetingAudienceKind.CUSTOM,
    ])
    .optional(),
  departmentId: z.string().trim().optional().nullable(),
  attendeeIds: z.array(z.string().trim().min(1)).max(200).optional(),
  startsAt: z.string().trim().min(1).optional(),
  endsAt: z.string().trim().min(1).optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  location: z.string().trim().max(200).optional().nullable(),
  meetUrl: optionalUrlSchema,
  syncToGoogle: z.boolean().optional(),
  sendGoogleInvites: z.boolean().optional().default(true),
  openMeetAccess: z.boolean().optional().default(true),
  reminderChannelIds: z.array(z.string().trim().min(1)).max(20).optional(),
})

export const rsvpMeetingSchema = z.object({
  rsvpStatus: z.enum([
    MeetingRsvpStatus.GOING,
    MeetingRsvpStatus.MAYBE,
    MeetingRsvpStatus.DECLINED,
  ]),
})

export const updateAttendanceSchema = z.object({
  updates: z
    .array(
      z.object({
        userId: z.string().trim().min(1),
        attended: z.boolean(),
      }),
    )
    .min(1, "Provide at least one attendee attendance update.")
    .max(250),
})

export const announceMeetingSchema = z.object({
  channelIds: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one Slack channel.")
    .max(20),
  customNote: z.string().trim().max(1000).optional().nullable(),
})

export const syncMeetingGoogleSchema = z.object({
  sendGoogleInvites: z.boolean().optional().default(true),
  openMeetAccess: z.boolean().optional().default(true),
})

export const selectGoogleCalendarSchema = z.object({
  calendarId: z.string().trim().min(1).max(255),
})

function validateTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date())
    return timeZone
  } catch {
    throw new HttpError(400, `Invalid timezone: ${timeZone}`)
  }
}

function parseTimeRange(startsAtRaw: string, endsAtRaw: string): {
  startsAt: Date
  endsAt: Date
} {
  const startsAt = new Date(startsAtRaw)
  const endsAt = new Date(endsAtRaw)

  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    throw new HttpError(400, "Enter valid start and end timestamps.")
  }

  const duration = endsAt.getTime() - startsAt.getTime()
  if (duration < MIN_DURATION_MS) {
    throw new HttpError(400, "Meeting duration must be at least 5 minutes.")
  }
  if (duration > MAX_DURATION_MS) {
    throw new HttpError(400, "Meeting duration cannot exceed 12 hours.")
  }

  return { startsAt, endsAt }
}

function buildGoogleEventDescription(params: {
  description?: string | null
  agenda?: string | null
  audienceLabel: string
  organizerName: string
}): string {
  const sections: string[] = []
  if (params.description?.trim()) {
    sections.push(params.description.trim())
  }
  if (params.agenda?.trim()) {
    sections.push(`Agenda:\n${params.agenda.trim()}`)
  }
  sections.push(
    `Audience: ${params.audienceLabel}\nScheduled via Algonauts OS by ${params.organizerName}`,
  )
  return sections.join("\n\n")
}

function formatMeetingWindowText(
  startsAt: Date,
  endsAt: Date,
  timezone: string,
): string {
  try {
    const startFmt = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    }).format(startsAt)
    const endFmt = new Intl.DateTimeFormat("en-IN", {
      timeStyle: "short",
      timeZone: timezone,
    }).format(endsAt)
    return `${startFmt} – ${endFmt} (${timezone})`
  } catch {
    return `${startsAt.toISOString()} – ${endsAt.toISOString()}`
  }
}

function formatMeetingSlackText(params: {
  heading: string
  title: string
  startsAt: Date
  endsAt: Date
  timezone: string
  location?: string | null
  meetUrl?: string | null
  htmlLink?: string | null
  note?: string | null
  footer: string
}): string {
  const lines = [
    `*${params.heading}: ${params.title}*`,
    `*When:* ${formatMeetingWindowText(params.startsAt, params.endsAt, params.timezone)}`,
  ]
  if (params.location?.trim()) {
    lines.push(`*Location:* ${params.location.trim()}`)
  }
  if (params.meetUrl?.trim()) {
    lines.push(`*Google Meet:* ${params.meetUrl.trim()}`)
  }
  if (params.htmlLink?.trim()) {
    lines.push(`*Calendar Event:* ${params.htmlLink.trim()}`)
  }
  if (params.note?.trim()) {
    lines.push("", params.note.trim())
  }
  lines.push("", `_${params.footer}_`)
  return lines.join("\n")
}

const meetingInclude = {
  department: {
    select: { id: true, slug: true, name: true },
  },
  createdBy: {
    select: { id: true, name: true, email: true },
  },
  attendees: {
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          graduationYear: true,
          batch: true,
          isActive: true,
        },
      },
    },
    orderBy: [{ user: { name: "asc" as const } }],
  },
} satisfies Prisma.MeetingInclude

type MeetingWithRelations = Prisma.MeetingGetPayload<{
  include: typeof meetingInclude
}>

function formatMeetingRecord(meeting: MeetingWithRelations, actorId: string) {
  let invited = 0
  let going = 0
  let maybe = 0
  let declined = 0
  let attended = 0
  let myRsvp: MeetingRsvpStatus | null = null

  const attendees = meeting.attendees.map((row) => {
    if (row.userId === actorId) {
      myRsvp = row.rsvpStatus
    }
    switch (row.rsvpStatus) {
      case MeetingRsvpStatus.INVITED:
        invited += 1
        break
      case MeetingRsvpStatus.GOING:
        going += 1
        break
      case MeetingRsvpStatus.MAYBE:
        maybe += 1
        break
      case MeetingRsvpStatus.DECLINED:
        declined += 1
        break
    }
    if (row.attended) {
      attended += 1
    }

    return {
      userId: row.userId,
      name: row.user.name,
      email: row.user.email,
      avatarUrl: row.user.avatarUrl,
      graduationYear: row.user.graduationYear,
      batch: row.user.batch,
      rsvpStatus: row.rsvpStatus,
      attended: row.attended,
      respondedAt: row.respondedAt ? row.respondedAt.toISOString() : null,
    }
  })

  return {
    id: meeting.id,
    title: meeting.title,
    description: meeting.description,
    agenda: meeting.agenda,
    status: meeting.status,
    audienceKind: meeting.audienceKind,
    departmentId: meeting.departmentId,
    department: meeting.department,
    startsAt: meeting.startsAt.toISOString(),
    endsAt: meeting.endsAt.toISOString(),
    timezone: meeting.timezone,
    location: meeting.location,
    meetUrl: meeting.meetUrl,
    googleCalendarEventId: meeting.googleCalendarEventId,
    googleCalendarHtmlLink: meeting.googleCalendarHtmlLink,
    googleCalendarId: meeting.googleCalendarId,
    googleSyncStatus: meeting.googleSyncStatus,
    googleSyncError: meeting.googleSyncError,
    reminderChannelIds: meeting.reminderChannelIds,
    reminder24hSentAt: meeting.reminder24hSentAt
      ? meeting.reminder24hSentAt.toISOString()
      : null,
    reminder1hSentAt: meeting.reminder1hSentAt
      ? meeting.reminder1hSentAt.toISOString()
      : null,
    notesSummary: meeting.notesSummary,
    createdBy: meeting.createdBy,
    createdAt: meeting.createdAt.toISOString(),
    updatedAt: meeting.updatedAt.toISOString(),
    myRsvp,
    counts: {
      total: attendees.length,
      invited,
      going,
      maybe,
      declined,
      attended,
    },
    attendees,
  }
}

async function resolveAudienceUsers(params: {
  audienceKind: MeetingAudienceKind
  departmentId?: string | null
  attendeeIds?: string[]
}): Promise<{
  audienceLabel: string
  departmentId: string | null
  users: Array<{ id: string; name: string; email: string }>
}> {
  const prisma = requirePrismaClient()

  if (params.audienceKind === MeetingAudienceKind.CLUB_WIDE) {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    })
    return {
      audienceLabel: "Club-wide (all active members)",
      departmentId: null,
      users,
    }
  }

  if (params.audienceKind === MeetingAudienceKind.DEPARTMENT) {
    const departmentId = params.departmentId?.trim()
    if (!departmentId) {
      throw new HttpError(400, "Select a department for department meetings.")
    }

    const department = await prisma.department.findUnique({
      where: { id: departmentId },
      include: {
        members: {
          where: { user: { isActive: true } },
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
        },
      },
    })

    if (!department || !department.isActive) {
      throw new HttpError(404, "Selected department was not found or is inactive.")
    }

    return {
      audienceLabel: `Department: ${department.name}`,
      departmentId: department.id,
      users: department.members.map((m) => m.user),
    }
  }

  const uniqueIds = Array.from(new Set(params.attendeeIds ?? []))
  if (uniqueIds.length === 0) {
    throw new HttpError(
      400,
      "Select at least one active member for a custom-audience meeting.",
    )
  }

  const users = await prisma.user.findMany({
    where: { id: { in: uniqueIds }, isActive: true },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  })

  if (users.length === 0) {
    throw new HttpError(400, "No active members matched the selected attendees.")
  }

  return {
    audienceLabel: `Selected members (${users.length})`,
    departmentId: null,
    users,
  }
}

async function sanitizeReminderChannelIds(channelIds: string[]): Promise<string[]> {
  const uniqueIds = Array.from(new Set(channelIds))
  if (uniqueIds.length === 0) {
    return []
  }

  const prisma = requirePrismaClient()
  const activeChannels = await prisma.slackChannel.findMany({
    where: {
      id: { in: uniqueIds },
      isActive: true,
      workspace: { isActive: true },
    },
    select: { id: true },
  })

  if (activeChannels.length !== uniqueIds.length) {
    throw new HttpError(
      400,
      "One or more selected Slack reminder channels are missing or inactive.",
    )
  }

  return activeChannels.map((channel) => channel.id)
}

async function getActiveGoogleConnectionWithToken() {
  const prisma = requirePrismaClient()
  const connection = await prisma.googleCalendarConnection.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
  })

  if (!connection) {
    return null
  }

  const refreshToken = tryDecryptSecret(connection.refreshTokenEnc)
  if (!refreshToken) {
    throw new HttpError(
      409,
      "Stored Google Calendar credentials could not be decrypted (APP_ENCRYPTION_KEY changed). Disconnect and reconnect Google Calendar in Meetings.",
    )
  }
  const currentAccessToken = tryDecryptSecret(connection.accessTokenEnc)

  const tokenInfo = await resolveGoogleAccessToken({
    refreshToken,
    accessToken: currentAccessToken,
    accessTokenExpiresAt: connection.accessTokenExpiresAt,
  })

  if (tokenInfo.refreshed) {
    await prisma.googleCalendarConnection.update({
      where: { id: connection.id },
      data: {
        accessTokenEnc: encryptSecret(tokenInfo.accessToken),
        accessTokenExpiresAt: tokenInfo.accessTokenExpiresAt,
      },
    })
  }

  return {
    connection,
    accessToken: tokenInfo.accessToken,
  }
}

async function syncMeetingRecordWithGoogle(params: {
  meeting: MeetingWithRelations
  organizerName: string
  audienceLabel: string
  sendInvites: boolean
  openMeetAccess?: boolean
}): Promise<{ syncWarning: string | null }> {
  const prisma = requirePrismaClient()

  let activeGoogle: Awaited<ReturnType<typeof getActiveGoogleConnectionWithToken>>
  try {
    activeGoogle = await getActiveGoogleConnectionWithToken()
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to refresh Google Calendar access token."
    await prisma.meeting.update({
      where: { id: params.meeting.id },
      data: {
        googleSyncStatus: GoogleCalendarStatus.SYNC_FAILED,
        googleSyncError: message,
      },
    })
    return { syncWarning: message }
  }

  if (!activeGoogle) {
    throw new HttpError(
      400,
      "Club Google Calendar is not connected yet. Connect algonautscp@gmail.com under Google Sync first.",
    )
  }

  try {
    const targetCalendarId =
      params.meeting.googleCalendarId || activeGoogle.connection.calendarId || "primary"
    const result = await upsertGoogleCalendarEvent({
      accessToken: activeGoogle.accessToken,
      calendarId: targetCalendarId,
      existingEventId: params.meeting.googleCalendarEventId,
      existingMeetUrl: params.meeting.meetUrl,
      requestId: params.meeting.id,
      title: params.meeting.title,
      description: buildGoogleEventDescription({
        description: params.meeting.description,
        agenda: params.meeting.agenda,
        audienceLabel: params.audienceLabel,
        organizerName: params.organizerName,
      }),
      location: params.meeting.location,
      startsAt: params.meeting.startsAt,
      endsAt: params.meeting.endsAt,
      timezone: params.meeting.timezone,
      attendees: params.meeting.attendees.map((row) => ({
        email: row.user.email,
        name: row.user.name,
      })),
      sendInvites: params.sendInvites,
      openMeetAccess: params.openMeetAccess ?? true,
    })

    await prisma.$transaction([
      prisma.meeting.update({
        where: { id: params.meeting.id },
        data: {
          googleCalendarEventId: result.eventId,
          googleCalendarHtmlLink: result.htmlLink,
          googleCalendarId: targetCalendarId,
          meetUrl: result.meetUrl ?? params.meeting.meetUrl,
          googleSyncStatus: GoogleCalendarStatus.SYNCED,
          googleSyncError: result.meetAccessWarning,
        },
      }),
      prisma.googleCalendarConnection.update({
        where: { id: activeGoogle.connection.id },
        data: {
          lastSyncedAt: new Date(),
          lastError: null,
        },
      }),
    ])

    return { syncWarning: result.meetAccessWarning }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Google Calendar API rejected the event sync."
    await prisma.$transaction([
      prisma.meeting.update({
        where: { id: params.meeting.id },
        data: {
          googleSyncStatus: GoogleCalendarStatus.SYNC_FAILED,
          googleSyncError: message,
        },
      }),
      prisma.googleCalendarConnection.update({
        where: { id: activeGoogle.connection.id },
        data: { lastError: message },
      }),
    ])
    return { syncWarning: message }
  }
}

export async function getGoogleCalendarIntegrationStatus() {
  const prisma = requirePrismaClient()
  const connection = await prisma.googleCalendarConnection.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
    include: {
      connectedBy: {
        select: { id: true, name: true, email: true },
      },
    },
  })

  return {
    oauthConfigured: isGoogleCalendarOAuthConfigured(),
    redirectUri: getGoogleOAuthRedirectUri(),
    clubEmailHint: env.GOOGLE_CALENDAR_CLUB_EMAIL,
    cronConfigured: Boolean(env.CRON_SECRET),
    connected: Boolean(connection),
    connection: connection
      ? {
          id: connection.id,
          accountEmail: connection.accountEmail,
          accountName: connection.accountName,
          calendarId: connection.calendarId,
          scopes: connection.scopes,
          connectedBy: connection.connectedBy,
          lastSyncedAt: connection.lastSyncedAt
            ? connection.lastSyncedAt.toISOString()
            : null,
          lastError: connection.lastError,
          updatedAt: connection.updatedAt.toISOString(),
        }
      : null,
  }
}

export function startGoogleCalendarOAuth(params: {
  actor: AuthUser
  sessionId: string
}) {
  return {
    authUrl: createGoogleCalendarAuthUrl({
      actorUserId: params.actor.id,
      sessionId: params.sessionId,
    }),
    redirectUri: getGoogleOAuthRedirectUri(),
  }
}

export async function completeGoogleCalendarOAuth(params: {
  code: string
  state: string
  sessionId: string | null | undefined
}): Promise<{ accountEmail: string }> {
  const verifiedState = await verifyGoogleCalendarOAuthState({
    token: params.state,
    currentSessionId: params.sessionId,
  })
  if (!verifiedState) {
    throw new HttpError(
      400,
      "Invalid, expired, or session-mismatched Google OAuth state token.",
    )
  }

  const prisma = requirePrismaClient()
  const actor = await prisma.user.findUnique({
    where: { id: verifiedState.actorUserId },
    include: userWithRolesInclude,
  })

  if (
    !actor ||
    !actor.isActive ||
    (!isAdminRole(actor.baseRole) && !serializeAuthUser(actor).isAdmin)
  ) {
    throw new HttpError(
      403,
      "Only active club administrators can connect the Google Calendar integration.",
    )
  }

  const exchanged = await exchangeGoogleCalendarAuthCode(params.code)
  const existing = await prisma.googleCalendarConnection.findUnique({
    where: { accountEmail: exchanged.email },
  })

  const reusableExistingRefresh = tryDecryptSecret(existing?.refreshTokenEnc)
    ? existing?.refreshTokenEnc
    : undefined
  const refreshTokenEnc = exchanged.refreshToken
    ? encryptSecret(exchanged.refreshToken)
    : reusableExistingRefresh

  if (!refreshTokenEnc) {
    throw new HttpError(
      400,
      "Google did not return an offline refresh token. Revoke Algonauts OS access in your Google Account security settings and connect again.",
    )
  }

  const accessTokenEnc = exchanged.accessToken
    ? encryptSecret(exchanged.accessToken)
    : null

  await prisma.$transaction(async (tx) => {
    await tx.googleCalendarConnection.updateMany({
      where: { accountEmail: { not: exchanged.email }, isActive: true },
      data: { isActive: false },
    })

    await tx.googleCalendarConnection.upsert({
      where: { accountEmail: exchanged.email },
      create: {
        accountEmail: exchanged.email,
        accountName: exchanged.name,
        calendarId: "primary",
        refreshTokenEnc,
        accessTokenEnc,
        accessTokenExpiresAt: exchanged.accessTokenExpiresAt,
        scopes: exchanged.scope,
        isActive: true,
        connectedByUserId: actor.id,
        lastSyncedAt: new Date(),
        lastError: null,
      },
      update: {
        accountName: exchanged.name,
        refreshTokenEnc,
        accessTokenEnc,
        accessTokenExpiresAt: exchanged.accessTokenExpiresAt,
        scopes: exchanged.scope,
        isActive: true,
        connectedByUserId: actor.id,
        lastSyncedAt: new Date(),
        lastError: null,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "MEETING_GOOGLE_CONNECTED",
        metadata: {
          accountEmail: exchanged.email,
        },
      },
    })
  })

  return { accountEmail: exchanged.email }
}

export async function listConnectedGoogleCalendars() {
  const active = await getActiveGoogleConnectionWithToken()
  if (!active) {
    throw new HttpError(400, "Club Google Calendar is not connected.")
  }

  const calendars = await listGoogleCalendars(active.accessToken)
  return {
    selectedCalendarId: active.connection.calendarId,
    calendars,
  }
}

export async function updateSelectedGoogleCalendar(params: {
  actor: AuthUser
  calendarId: string
}) {
  const prisma = requirePrismaClient()
  const active = await prisma.googleCalendarConnection.findFirst({
    where: { isActive: true },
    orderBy: { updatedAt: "desc" },
  })
  if (!active) {
    throw new HttpError(400, "Club Google Calendar is not connected.")
  }

  const updated = await prisma.googleCalendarConnection.update({
    where: { id: active.id },
    data: { calendarId: params.calendarId },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "MEETING_GOOGLE_CALENDAR_SELECTED",
      metadata: {
        accountEmail: updated.accountEmail,
        calendarId: updated.calendarId,
      },
    },
  })

  return getGoogleCalendarIntegrationStatus()
}

export async function disconnectGoogleCalendar(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const active = await prisma.googleCalendarConnection.findFirst({
    where: { isActive: true },
  })
  if (!active) {
    throw new HttpError(404, "No active Google Calendar connection found.")
  }

  await prisma.$transaction([
    prisma.googleCalendarConnection.delete({ where: { id: active.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "MEETING_GOOGLE_DISCONNECTED",
        metadata: { accountEmail: active.accountEmail },
      },
    }),
  ])
}

export async function listMeetingSchedulerOptions() {
  const prisma = requirePrismaClient()
  const [departments, members, channels] = await Promise.all([
    prisma.department.findMany({
      where: { isActive: true },
      select: { id: true, slug: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        email: true,
        graduationYear: true,
        batch: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.slackChannel.findMany({
      where: { isActive: true, workspace: { isActive: true } },
      include: {
        workspace: { select: { id: true, name: true, kind: true } },
      },
      orderBy: [{ workspace: { kind: "asc" } }, { name: "asc" }],
    }),
  ])

  return {
    departments,
    members,
    slackChannels: channels.map((channel) => ({
      id: channel.id,
      name: channel.name,
      purpose: channel.purpose,
      workspaceId: channel.workspace.id,
      workspaceName: channel.workspace.name,
      workspaceKind: channel.workspace.kind,
    })),
  }
}

export async function listMeetings(params: {
  actor: AuthUser
  filter?: "upcoming" | "past" | "all"
}) {
  const prisma = requirePrismaClient()
  const filter = params.filter ?? "upcoming"
  const now = new Date()
  const canManage =
    params.actor.isAdmin || params.actor.permissions.includes("meetings:schedule")

  const deptIds = params.actor.departments.map((d) => d.id)
  const visibilityWhere: Prisma.MeetingWhereInput = canManage
    ? {}
    : {
        OR: [
          { audienceKind: MeetingAudienceKind.CLUB_WIDE },
          { createdByUserId: params.actor.id },
          { attendees: { some: { userId: params.actor.id } } },
          ...(deptIds.length > 0
            ? [
                {
                  audienceKind: MeetingAudienceKind.DEPARTMENT,
                  departmentId: { in: deptIds },
                },
              ]
            : []),
        ],
      }

  const timeWhere: Prisma.MeetingWhereInput =
    filter === "upcoming"
      ? {
          status: MeetingStatus.SCHEDULED,
          endsAt: { gte: now },
        }
      : filter === "past"
        ? {
            OR: [
              { status: { not: MeetingStatus.SCHEDULED } },
              { endsAt: { lt: now } },
            ],
          }
        : {}

  const orderBy: Prisma.MeetingOrderByWithRelationInput =
    filter === "upcoming" ? { startsAt: "asc" } : { startsAt: "desc" }

  const rows = await prisma.meeting.findMany({
    where: { AND: [visibilityWhere, timeWhere] },
    include: meetingInclude,
    orderBy,
    take: 100,
  })

  return {
    meetings: rows.map((row) => formatMeetingRecord(row, params.actor.id)),
  }
}

export async function createMeeting(params: {
  actor: AuthUser
  input: z.infer<typeof createMeetingSchema>
}) {
  const timezone = validateTimeZone(params.input.timezone)
  const { startsAt, endsAt } = parseTimeRange(
    params.input.startsAt,
    params.input.endsAt,
  )
  const prisma = requirePrismaClient()

  if (params.input.syncToGoogle) {
    const activeConnection = await prisma.googleCalendarConnection.findFirst({
      where: { isActive: true },
      select: { id: true },
    })
    if (!activeConnection) {
      throw new HttpError(
        400,
        "Club Google Calendar is not connected yet. Connect algonautscp@gmail.com under Google Sync or uncheck Google Calendar Sync.",
      )
    }
  }

  const audience = await resolveAudienceUsers({
    audienceKind: params.input.audienceKind,
    departmentId: params.input.departmentId,
    attendeeIds: params.input.attendeeIds,
  })
  const reminderChannelIds = await sanitizeReminderChannelIds(
    params.input.reminderChannelIds,
  )

  const created = await prisma.meeting.create({
    data: {
      title: params.input.title,
      description: params.input.description?.trim() || null,
      agenda: params.input.agenda?.trim() || null,
      status: MeetingStatus.SCHEDULED,
      audienceKind: params.input.audienceKind,
      departmentId: audience.departmentId,
      startsAt,
      endsAt,
      timezone,
      location: params.input.location?.trim() || null,
      meetUrl: params.input.meetUrl?.trim() || null,
      reminderChannelIds,
      createdByUserId: params.actor.id,
      attendees: {
        createMany: {
          data: audience.users.map((user) => ({
            userId: user.id,
            rsvpStatus:
              user.id === params.actor.id
                ? MeetingRsvpStatus.GOING
                : MeetingRsvpStatus.INVITED,
            respondedAt: user.id === params.actor.id ? new Date() : null,
          })),
        },
      },
    },
    include: meetingInclude,
  })

  let syncWarning: string | null = null
  if (params.input.syncToGoogle) {
    const syncOutcome = await syncMeetingRecordWithGoogle({
      meeting: created,
      organizerName: params.actor.name,
      audienceLabel: audience.audienceLabel,
      sendInvites: params.input.sendGoogleInvites,
      openMeetAccess: params.input.openMeetAccess,
    })
    syncWarning = syncOutcome.syncWarning
  }

  const latest = await prisma.meeting.findUniqueOrThrow({
    where: { id: created.id },
    include: meetingInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "MEETING_CREATED",
      metadata: {
        meetingId: latest.id,
        title: latest.title,
        audienceKind: latest.audienceKind,
        attendeeCount: latest.attendees.length,
        googleSyncStatus: latest.googleSyncStatus,
      },
    },
  })

  return {
    meeting: formatMeetingRecord(latest, params.actor.id),
    syncWarning,
  }
}

export async function updateMeeting(params: {
  actor: AuthUser
  meetingId: string
  input: z.infer<typeof updateMeetingSchema>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.meeting.findUnique({
    where: { id: params.meetingId },
    include: meetingInclude,
  })

  if (!existing) {
    throw new HttpError(404, "Meeting not found.")
  }

  if (existing.status === MeetingStatus.CANCELLED) {
    throw new HttpError(400, "Cancelled meetings cannot be modified.")
  }

  const nextTimezone = params.input.timezone
    ? validateTimeZone(params.input.timezone)
    : existing.timezone
  const nextRange =
    params.input.startsAt || params.input.endsAt
      ? parseTimeRange(
          params.input.startsAt ?? existing.startsAt.toISOString(),
          params.input.endsAt ?? existing.endsAt.toISOString(),
        )
      : { startsAt: existing.startsAt, endsAt: existing.endsAt }

  const nextAudienceKind = params.input.audienceKind ?? existing.audienceKind
  const audienceChanged =
    params.input.audienceKind !== undefined ||
    params.input.departmentId !== undefined ||
    params.input.attendeeIds !== undefined

  const reminderChannelIds =
    params.input.reminderChannelIds !== undefined
      ? await sanitizeReminderChannelIds(params.input.reminderChannelIds)
      : existing.reminderChannelIds

  let audienceLabel =
    nextAudienceKind === MeetingAudienceKind.CLUB_WIDE
      ? "Club-wide (all active members)"
      : nextAudienceKind === MeetingAudienceKind.DEPARTMENT
        ? `Department: ${existing.department?.name ?? "Department"}`
        : `Selected members (${existing.attendees.length})`

  let nextDepartmentId = existing.departmentId
  const resolvedAudience = audienceChanged
    ? await resolveAudienceUsers({
        audienceKind: nextAudienceKind,
        departmentId:
          params.input.departmentId !== undefined
            ? params.input.departmentId
            : existing.departmentId,
        attendeeIds:
          params.input.attendeeIds ??
          existing.attendees.map((row) => row.userId),
      })
    : null

  await prisma.$transaction(async (tx) => {
    if (resolvedAudience) {
      audienceLabel = resolvedAudience.audienceLabel
      nextDepartmentId = resolvedAudience.departmentId

      const nextUserIds = new Set(resolvedAudience.users.map((u) => u.id))
      const existingUserIds = new Set(existing.attendees.map((row) => row.userId))

      const toRemove = existing.attendees
        .filter((row) => !nextUserIds.has(row.userId))
        .map((row) => row.userId)
      const toAdd = resolvedAudience.users.filter((u) => !existingUserIds.has(u.id))

      if (toRemove.length > 0) {
        await tx.meetingAttendee.deleteMany({
          where: { meetingId: existing.id, userId: { in: toRemove } },
        })
      }

      if (toAdd.length > 0) {
        await tx.meetingAttendee.createMany({
          data: toAdd.map((user) => ({
            meetingId: existing.id,
            userId: user.id,
            rsvpStatus: MeetingRsvpStatus.INVITED,
          })),
        })
      }
    }

    await tx.meeting.update({
      where: { id: existing.id },
      data: {
        ...(params.input.title !== undefined ? { title: params.input.title } : {}),
        ...(params.input.description !== undefined
          ? { description: params.input.description?.trim() || null }
          : {}),
        ...(params.input.agenda !== undefined
          ? { agenda: params.input.agenda?.trim() || null }
          : {}),
        ...(params.input.notesSummary !== undefined
          ? { notesSummary: params.input.notesSummary?.trim() || null }
          : {}),
        ...(params.input.status !== undefined
          ? { status: params.input.status }
          : {}),
        audienceKind: nextAudienceKind,
        departmentId: nextDepartmentId,
        startsAt: nextRange.startsAt,
        endsAt: nextRange.endsAt,
        timezone: nextTimezone,
        ...(params.input.location !== undefined
          ? { location: params.input.location?.trim() || null }
          : {}),
        ...(params.input.meetUrl !== undefined
          ? { meetUrl: params.input.meetUrl?.trim() || null }
          : {}),
        reminderChannelIds,
      },
    })
  })

  const updated = await prisma.meeting.findUniqueOrThrow({
    where: { id: existing.id },
    include: meetingInclude,
  })

  let syncWarning: string | null = null
  const shouldSyncGoogle =
    params.input.syncToGoogle === true ||
    Boolean(updated.googleCalendarEventId)

  if (shouldSyncGoogle && updated.status === MeetingStatus.SCHEDULED) {
    const activeConnection = await prisma.googleCalendarConnection.findFirst({
      where: { isActive: true },
      select: { id: true },
    })
    if (activeConnection) {
      const syncOutcome = await syncMeetingRecordWithGoogle({
        meeting: updated,
        organizerName: params.actor.name,
        audienceLabel,
        sendInvites: params.input.sendGoogleInvites,
        openMeetAccess: params.input.openMeetAccess,
      })
      syncWarning = syncOutcome.syncWarning
    } else if (params.input.syncToGoogle === true) {
      throw new HttpError(
        400,
        "Club Google Calendar is not connected yet.",
      )
    }
  }

  const latest = await prisma.meeting.findUniqueOrThrow({
    where: { id: existing.id },
    include: meetingInclude,
  })

  const action =
    existing.status !== MeetingStatus.COMPLETED &&
    latest.status === MeetingStatus.COMPLETED
      ? "MEETING_COMPLETED"
      : "MEETING_UPDATED"

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action,
      metadata: {
        meetingId: latest.id,
        title: latest.title,
        status: latest.status,
      },
    },
  })

  return {
    meeting: formatMeetingRecord(latest, params.actor.id),
    syncWarning,
  }
}

export async function cancelMeeting(params: {
  actor: AuthUser
  meetingId: string
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.meeting.findUnique({
    where: { id: params.meetingId },
    include: meetingInclude,
  })

  if (!existing) {
    throw new HttpError(404, "Meeting not found.")
  }

  if (existing.status === MeetingStatus.CANCELLED) {
    throw new HttpError(400, "Meeting is already cancelled.")
  }

  let syncWarning: string | null = null
  let nextSyncStatus: GoogleCalendarStatus = existing.googleSyncStatus

  if (existing.googleCalendarEventId) {
    try {
      const activeGoogle = await getActiveGoogleConnectionWithToken()
      if (activeGoogle) {
        await deleteGoogleCalendarEvent({
          accessToken: activeGoogle.accessToken,
          calendarId:
            existing.googleCalendarId || activeGoogle.connection.calendarId || "primary",
          eventId: existing.googleCalendarEventId,
        })
        nextSyncStatus = GoogleCalendarStatus.CANCELLED
      }
    } catch (error) {
      syncWarning =
        error instanceof Error
          ? error.message
          : "Cancelled locally, but failed to remove event from Google Calendar."
      nextSyncStatus = GoogleCalendarStatus.SYNC_FAILED
    }
  } else {
    nextSyncStatus = GoogleCalendarStatus.CANCELLED
  }

  const updated = await prisma.meeting.update({
    where: { id: existing.id },
    data: {
      status: MeetingStatus.CANCELLED,
      googleSyncStatus: nextSyncStatus,
      googleSyncError: syncWarning,
    },
    include: meetingInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "MEETING_CANCELLED",
      metadata: {
        meetingId: updated.id,
        title: updated.title,
      },
    },
  })

  return {
    meeting: formatMeetingRecord(updated, params.actor.id),
    syncWarning,
  }
}

export async function deleteMeeting(params: {
  actor: AuthUser
  meetingId: string
}) {
  if (!params.actor.isAdmin) {
    throw new HttpError(403, "Only club administrators can delete meetings.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.meeting.findUnique({
    where: { id: params.meetingId },
    select: {
      id: true,
      title: true,
      status: true,
      googleCalendarEventId: true,
      googleCalendarId: true,
    },
  })

  if (!existing) {
    throw new HttpError(404, "Meeting not found.")
  }

  let syncWarning: string | null = null
  if (
    existing.googleCalendarEventId &&
    existing.status !== MeetingStatus.CANCELLED
  ) {
    try {
      const activeGoogle = await getActiveGoogleConnectionWithToken()
      if (activeGoogle) {
        await deleteGoogleCalendarEvent({
          accessToken: activeGoogle.accessToken,
          calendarId:
            existing.googleCalendarId ||
            activeGoogle.connection.calendarId ||
            "primary",
          eventId: existing.googleCalendarEventId,
        })
      }
    } catch (error) {
      syncWarning =
        error instanceof Error
          ? error.message
          : "Deleted from Algonauts OS, but failed to remove event from Google Calendar."
    }
  }

  await prisma.meeting.delete({ where: { id: existing.id } })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "MEETING_DELETED",
      metadata: {
        meetingId: existing.id,
        title: existing.title,
      },
    },
  })

  return {
    deletedId: existing.id,
    title: existing.title,
    syncWarning,
  }
}

export async function clearMeetingHistory(params: { actor: AuthUser }) {
  if (!params.actor.isAdmin) {
    throw new HttpError(
      403,
      "Only club administrators can clear meeting history.",
    )
  }

  const prisma = requirePrismaClient()
  const now = new Date()
  const historyRows = await prisma.meeting.findMany({
    where: {
      OR: [
        { status: { in: [MeetingStatus.COMPLETED, MeetingStatus.CANCELLED] } },
        { endsAt: { lt: now } },
      ],
    },
    select: {
      id: true,
      title: true,
      status: true,
      googleCalendarEventId: true,
      googleCalendarId: true,
    },
  })

  if (historyRows.length === 0) {
    return { deletedCount: 0, syncWarning: null }
  }

  let syncFailedCount = 0
  const calendarBacked = historyRows.filter(
    (m) => m.googleCalendarEventId && m.status !== MeetingStatus.CANCELLED,
  )
  if (calendarBacked.length > 0) {
    try {
      const activeGoogle = await getActiveGoogleConnectionWithToken()
      if (activeGoogle) {
        for (const item of calendarBacked) {
          try {
            await deleteGoogleCalendarEvent({
              accessToken: activeGoogle.accessToken,
              calendarId:
                item.googleCalendarId ||
                activeGoogle.connection.calendarId ||
                "primary",
              eventId: item.googleCalendarEventId!,
            })
          } catch {
            syncFailedCount += 1
          }
        }
      }
    } catch {
      syncFailedCount = calendarBacked.length
    }
  }

  const ids = historyRows.map((row) => row.id)
  const deleted = await prisma.meeting.deleteMany({
    where: { id: { in: ids } },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "MEETING_HISTORY_CLEARED",
      metadata: {
        deletedCount: deleted.count,
        titles: historyRows.slice(0, 15).map((r) => r.title),
      },
    },
  })

  return {
    deletedCount: deleted.count,
    syncWarning:
      syncFailedCount > 0
        ? `Cleared meeting history locally, but ${syncFailedCount} Google Calendar event(s) could not be removed.`
        : null,
  }
}

export async function syncMeetingToGoogle(params: {
  actor: AuthUser
  meetingId: string
  sendGoogleInvites: boolean
  openMeetAccess?: boolean
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.meeting.findUnique({
    where: { id: params.meetingId },
    include: meetingInclude,
  })

  if (!existing) {
    throw new HttpError(404, "Meeting not found.")
  }
  if (existing.status !== MeetingStatus.SCHEDULED) {
    throw new HttpError(
      400,
      "Only scheduled meetings can be synced with Google Calendar.",
    )
  }

  const audienceLabel =
    existing.audienceKind === MeetingAudienceKind.CLUB_WIDE
      ? "Club-wide (all active members)"
      : existing.audienceKind === MeetingAudienceKind.DEPARTMENT
        ? `Department: ${existing.department?.name ?? "Department"}`
        : `Selected members (${existing.attendees.length})`

  const outcome = await syncMeetingRecordWithGoogle({
    meeting: existing,
    organizerName: params.actor.name,
    audienceLabel,
    sendInvites: params.sendGoogleInvites,
    openMeetAccess: params.openMeetAccess,
  })

  const latest = await prisma.meeting.findUniqueOrThrow({
    where: { id: existing.id },
    include: meetingInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "MEETING_GOOGLE_SYNCED",
      metadata: {
        meetingId: latest.id,
        title: latest.title,
        googleSyncStatus: latest.googleSyncStatus,
        error: outcome.syncWarning,
      },
    },
  })

  return {
    meeting: formatMeetingRecord(latest, params.actor.id),
    syncWarning: outcome.syncWarning,
  }
}

function canActorViewOrRsvpMeeting(
  meeting: MeetingWithRelations,
  actor: AuthUser,
): boolean {
  if (actor.isAdmin || actor.permissions.includes("meetings:schedule")) {
    return true
  }
  if (meeting.audienceKind === MeetingAudienceKind.CLUB_WIDE) {
    return true
  }
  if (meeting.createdByUserId === actor.id) {
    return true
  }
  if (
    meeting.audienceKind === MeetingAudienceKind.DEPARTMENT &&
    meeting.departmentId &&
    actor.departments.some((d) => d.id === meeting.departmentId)
  ) {
    return true
  }
  return meeting.attendees.some((row) => row.userId === actor.id)
}

export async function rsvpToMeeting(params: {
  actor: AuthUser
  meetingId: string
  rsvpStatus: MeetingRsvpStatus
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.meeting.findUnique({
    where: { id: params.meetingId },
    include: meetingInclude,
  })

  if (!existing) {
    throw new HttpError(404, "Meeting not found.")
  }

  if (!canActorViewOrRsvpMeeting(existing, params.actor)) {
    throw new HttpError(403, "You are not invited to this meeting.")
  }

  if (existing.status !== MeetingStatus.SCHEDULED) {
    throw new HttpError(
      400,
      "RSVP can only be updated for scheduled meetings.",
    )
  }

  await prisma.meetingAttendee.upsert({
    where: {
      meetingId_userId: {
        meetingId: existing.id,
        userId: params.actor.id,
      },
    },
    create: {
      meetingId: existing.id,
      userId: params.actor.id,
      rsvpStatus: params.rsvpStatus,
      respondedAt: new Date(),
    },
    update: {
      rsvpStatus: params.rsvpStatus,
      respondedAt: new Date(),
    },
  })

  const latest = await prisma.meeting.findUniqueOrThrow({
    where: { id: existing.id },
    include: meetingInclude,
  })

  return {
    meeting: formatMeetingRecord(latest, params.actor.id),
  }
}

export async function updateMeetingAttendance(params: {
  actor: AuthUser
  meetingId: string
  updates: Array<{ userId: string; attended: boolean }>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.meeting.findUnique({
    where: { id: params.meetingId },
    include: meetingInclude,
  })

  if (!existing) {
    throw new HttpError(404, "Meeting not found.")
  }

  const deduped = new Map<string, boolean>()
  for (const item of params.updates) {
    deduped.set(item.userId, item.attended)
  }

  const targetIds = Array.from(deduped.keys())
  const validUsers = await prisma.user.findMany({
    where: { id: { in: targetIds }, isActive: true },
    select: { id: true },
  })
  const validUserIdSet = new Set(validUsers.map((u) => u.id))

  await prisma.$transaction(
    targetIds
      .filter((id) => validUserIdSet.has(id))
      .map((userId) =>
        prisma.meetingAttendee.upsert({
          where: {
            meetingId_userId: {
              meetingId: existing.id,
              userId,
            },
          },
          create: {
            meetingId: existing.id,
            userId,
            rsvpStatus: MeetingRsvpStatus.GOING,
            attended: Boolean(deduped.get(userId)),
          },
          update: {
            attended: Boolean(deduped.get(userId)),
          },
        }),
      ),
  )

  const latest = await prisma.meeting.findUniqueOrThrow({
    where: { id: existing.id },
    include: meetingInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "MEETING_ATTENDANCE_UPDATED",
      metadata: {
        meetingId: latest.id,
        title: latest.title,
        updatedCount: targetIds.filter((id) => validUserIdSet.has(id)).length,
      },
    },
  })

  return {
    meeting: formatMeetingRecord(latest, params.actor.id),
  }
}

export async function announceMeetingOnSlack(params: {
  actor: AuthUser
  meetingId: string
  channelIds: string[]
  customNote?: string | null
}) {
  const prisma = requirePrismaClient()
  const meeting = await prisma.meeting.findUnique({
    where: { id: params.meetingId },
    include: meetingInclude,
  })

  if (!meeting) {
    throw new HttpError(404, "Meeting not found.")
  }

  const fullText = formatMeetingSlackText({
    heading: "Meeting Notice",
    title: meeting.title,
    startsAt: meeting.startsAt,
    endsAt: meeting.endsAt,
    timezone: meeting.timezone,
    location: meeting.location,
    meetUrl: meeting.meetUrl,
    htmlLink: meeting.googleCalendarHtmlLink,
    note: params.customNote ?? meeting.agenda ?? meeting.description,
    footer: `Sent by ${params.actor.name} · Algonauts OS`,
  })

  const dispatchResult = await dispatchTextToSlackChannels({
    channelIds: params.channelIds,
    kind: SlackDispatchKind.BROADCAST,
    actorUserId: params.actor.id,
    title: `Meeting: ${meeting.title}`,
    messagePreview:
      params.customNote?.trim() ||
      formatMeetingWindowText(
        meeting.startsAt,
        meeting.endsAt,
        meeting.timezone,
      ),
    fullText,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "MEETING_ANNOUNCED",
      metadata: {
        meetingId: meeting.id,
        title: meeting.title,
        sentCount: dispatchResult.sentCount,
        failedCount: dispatchResult.failedCount,
      },
    },
  })

  return dispatchResult
}

export async function dispatchDueMeetingReminders(params?: {
  actor?: AuthUser | null
}) {
  const prisma = requirePrismaClient()
  const now = new Date()
  const oneHourHorizon = new Date(now.getTime() + ONE_HOUR_WINDOW_MS)
  const twentyFourHourHorizon = new Date(
    now.getTime() + TWENTY_FOUR_HOUR_WINDOW_MS,
  )

  const candidates = await prisma.meeting.findMany({
    where: {
      status: MeetingStatus.SCHEDULED,
      startsAt: {
        gt: now,
        lte: twentyFourHourHorizon,
      },
      reminderChannelIds: { isEmpty: false },
      OR: [{ reminder1hSentAt: null }, { reminder24hSentAt: null }],
    },
    orderBy: { startsAt: "asc" },
  })

  const processed: Array<{
    meetingId: string
    title: string
    window: "1h" | "24h"
    sentCount: number
    failedCount: number
  }> = []

  for (const meeting of candidates) {
    const startsSoon1h = meeting.startsAt <= oneHourHorizon
    const window: "1h" | "24h" | null =
      startsSoon1h && !meeting.reminder1hSentAt
        ? "1h"
        : !startsSoon1h && !meeting.reminder24hSentAt
          ? "24h"
          : null

    if (!window) {
      continue
    }

    const heading =
      window === "1h" ? "Meeting Reminder (Starts < 1h)" : "Meeting Reminder (24h)"
    const fullText = formatMeetingSlackText({
      heading,
      title: meeting.title,
      startsAt: meeting.startsAt,
      endsAt: meeting.endsAt,
      timezone: meeting.timezone,
      location: meeting.location,
      meetUrl: meeting.meetUrl,
      htmlLink: meeting.googleCalendarHtmlLink,
      note: meeting.agenda,
      footer: "Automated reminder · Algonauts OS",
    })

    try {
      const dispatch = await dispatchTextToSlackChannels({
        channelIds: meeting.reminderChannelIds,
        kind: SlackDispatchKind.BROADCAST,
        actorUserId: params?.actor?.id ?? null,
        title: `${heading}: ${meeting.title}`,
        messagePreview: formatMeetingWindowText(
          meeting.startsAt,
          meeting.endsAt,
          meeting.timezone,
        ),
        fullText,
      })

      if (dispatch.sentCount > 0) {
        await prisma.meeting.update({
          where: { id: meeting.id },
          data:
            window === "1h"
              ? {
                  reminder1hSentAt: now,
                  reminder24hSentAt: meeting.reminder24hSentAt ?? now,
                }
              : { reminder24hSentAt: now },
        })
      }

      processed.push({
        meetingId: meeting.id,
        title: meeting.title,
        window,
        sentCount: dispatch.sentCount,
        failedCount: dispatch.failedCount,
      })
    } catch {
      processed.push({
        meetingId: meeting.id,
        title: meeting.title,
        window,
        sentCount: 0,
        failedCount: meeting.reminderChannelIds.length,
      })
    }
  }

  if (processed.length > 0 || params?.actor) {
    await prisma.auditLog.create({
      data: {
        actorUserId: params?.actor?.id ?? null,
        action: "MEETING_REMINDERS_DISPATCHED",
        metadata: {
          triggeredBy: params?.actor ? "manual" : "cron",
          processedCount: processed.length,
          sentMeetings: processed.filter((item) => item.sentCount > 0).length,
        },
      },
    })
  }

  return {
    checkedAt: now.toISOString(),
    processedCount: processed.length,
    processed,
  }
}
