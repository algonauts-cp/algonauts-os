import { env } from "../../config/env.js"
import {
  createSignedGoogleOAuthUrl,
  exchangeGoogleCodeForProfile,
  fetchGoogleWithTimeout as fetchWithTimeout,
  isGoogleOAuthConfigured,
  refreshGoogleOAuthAccessToken,
  verifySignedGoogleOAuthState,
} from "../../lib/google-oauth.js"

const GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3"
const GOOGLE_MEET_API_BASE = "https://meet.googleapis.com/v2"

export const CALENDAR_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/meetings.space.created",
  "https://www.googleapis.com/auth/meetings.space.settings",
  "openid",
  "email",
  "profile",
]

interface GoogleCalendarEntryPoint {
  entryPointType?: string
  uri?: string
}

interface GoogleCalendarApiEvent {
  id?: string
  htmlLink?: string
  hangoutLink?: string
  conferenceData?: {
    conferenceId?: string
    entryPoints?: GoogleCalendarEntryPoint[]
  }
}

export interface GoogleCalendarSummary {
  id: string
  summary: string
  primary: boolean
  timeZone: string | null
}

export function isGoogleCalendarOAuthConfigured(): boolean {
  return isGoogleOAuthConfigured()
}

export function getGoogleOAuthRedirectUri(): string {
  if (env.GOOGLE_OAUTH_REDIRECT_URI) {
    return env.GOOGLE_OAUTH_REDIRECT_URI
  }
  return `${env.CLIENT_ORIGIN.replace(/\/+$/, "")}/api/meetings/google/callback`
}

export function createGoogleCalendarAuthUrl(params: {
  actorUserId: string
  sessionId: string
}): string {
  return createSignedGoogleOAuthUrl({
    actorUserId: params.actorUserId,
    sessionId: params.sessionId,
    purpose: "google_calendar_oauth",
    redirectUri: getGoogleOAuthRedirectUri(),
    scopes: CALENDAR_OAUTH_SCOPES,
    loginHint: env.GOOGLE_CALENDAR_CLUB_EMAIL,
  })
}

export async function verifyGoogleCalendarOAuthState(params: {
  token: string
  currentSessionId: string | null | undefined
}): Promise<{ actorUserId: string } | null> {
  return verifySignedGoogleOAuthState({
    token: params.token,
    expectedPurpose: "google_calendar_oauth",
    currentSessionId: params.currentSessionId,
  })
}

export async function exchangeGoogleCalendarAuthCode(code: string) {
  return exchangeGoogleCodeForProfile({
    code,
    redirectUri: getGoogleOAuthRedirectUri(),
  })
}

export async function resolveGoogleAccessToken(params: {
  refreshToken: string
  accessToken: string | null
  accessTokenExpiresAt: Date | null
}) {
  return refreshGoogleOAuthAccessToken({
    redirectUri: getGoogleOAuthRedirectUri(),
    ...params,
  })
}

async function parseGoogleApiError(res: globalThis.Response): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: { message?: string } | string
    }
    if (typeof data.error === "string") {
      return data.error
    }
    if (data.error?.message) {
      return data.error.message
    }
  } catch {
    // Fall back to HTTP status text.
  }
  return `Google Calendar API error (${res.status})`
}

export async function listGoogleCalendars(
  accessToken: string,
): Promise<GoogleCalendarSummary[]> {
  const res = await fetchWithTimeout(
    `${GOOGLE_CALENDAR_API_BASE}/users/me/calendarList?minAccessRole=writer`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  )

  if (!res.ok) {
    throw new Error(await parseGoogleApiError(res))
  }

  const body = (await res.json()) as {
    items?: Array<{
      id?: string
      summary?: string
      primary?: boolean
      timeZone?: string
    }>
  }

  return (body.items ?? [])
    .filter((item): item is Required<Pick<typeof item, "id">> & typeof item =>
      Boolean(item.id),
    )
    .map((item) => ({
      id: item.id,
      summary: item.summary ?? item.id,
      primary: Boolean(item.primary),
      timeZone: item.timeZone ?? null,
    }))
}

function extractMeetUrl(event: GoogleCalendarApiEvent): string | null {
  if (event.hangoutLink) {
    return event.hangoutLink
  }
  const videoEntry = event.conferenceData?.entryPoints?.find(
    (entry) => entry.entryPointType === "video" && entry.uri,
  )
  return videoEntry?.uri ?? null
}

function extractMeetCode(
  event: GoogleCalendarApiEvent,
  fallbackUrl?: string | null,
): string | null {
  if (event.conferenceData?.conferenceId) {
    return event.conferenceData.conferenceId
  }
  const url = extractMeetUrl(event) ?? fallbackUrl ?? ""
  const match = url.match(/meet\.google\.com\/([a-z0-9-]+)/i)
  return match?.[1] ?? null
}

export async function ensureGoogleMeetOpenAccess(params: {
  accessToken: string
  meetCode: string
}): Promise<{ openApplied: boolean; warning: string | null }> {
  try {
    const getRes = await fetchWithTimeout(
      `${GOOGLE_MEET_API_BASE}/spaces/${encodeURIComponent(params.meetCode)}`,
      {
        headers: { Authorization: `Bearer ${params.accessToken}` },
      },
    )

    if (!getRes.ok) {
      const msg = await parseGoogleApiError(getRes)
      return {
        openApplied: false,
        warning: `Meet link created, but Open-Access setting could not be verified (${msg}). Reconnect Google Sync with Meet permissions & ensure Google Meet REST API is enabled, or set Host Controls → Open in Meet.`,
      }
    }

    const space = (await getRes.json()) as {
      name?: string
      config?: { accessType?: string; entryPointAccess?: string }
    }

    if (
      space.config?.accessType === "OPEN" &&
      space.config?.entryPointAccess === "ALL"
    ) {
      return { openApplied: true, warning: null }
    }

    const spacePath = space.name?.startsWith("spaces/")
      ? space.name
      : `spaces/${encodeURIComponent(params.meetCode)}`

    const patchRes = await fetchWithTimeout(
      `${GOOGLE_MEET_API_BASE}/${spacePath}?updateMask=config.accessType,config.entryPointAccess`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          config: {
            accessType: "OPEN",
            entryPointAccess: "ALL",
          },
        }),
      },
    )

    if (!patchRes.ok) {
      const msg = await parseGoogleApiError(patchRes)
      return {
        openApplied: false,
        warning: `Meet link created, but auto-setting Open access failed (${msg}). Ensure Google Meet REST API is enabled & reconnect Google Sync, or set Host Controls → Open in Meet.`,
      }
    }

    return { openApplied: true, warning: null }
  } catch (err) {
    return {
      openApplied: false,
      warning: `Meet link created, but Open-Access check errored (${err instanceof Error ? err.message : "network error"}).`,
    }
  }
}

export async function upsertGoogleCalendarEvent(params: {
  accessToken: string
  calendarId: string
  existingEventId?: string | null
  existingMeetUrl?: string | null
  requestId: string
  title: string
  description?: string | null
  location?: string | null
  startsAt: Date
  endsAt: Date
  timezone: string
  attendees: Array<{ email: string; name?: string | null }>
  sendInvites: boolean
  openMeetAccess?: boolean
}): Promise<{
  eventId: string
  htmlLink: string | null
  meetUrl: string | null
  meetAccessWarning: string | null
}> {
  const seenEmails = new Set<string>()
  const uniqueAttendees = params.attendees
    .map((item) => ({
      email: item.email.trim().toLowerCase(),
      ...(item.name ? { displayName: item.name } : {}),
    }))
    .filter((item) => {
      if (!item.email || seenEmails.has(item.email)) {
        return false
      }
      seenEmails.add(item.email)
      return true
    })
    .slice(0, 150)

  const body: Record<string, unknown> = {
    summary: params.title,
    description: params.description ?? "",
    location: params.location ?? undefined,
    start: {
      dateTime: params.startsAt.toISOString(),
      timeZone: params.timezone,
    },
    end: {
      dateTime: params.endsAt.toISOString(),
      timeZone: params.timezone,
    },
    attendees: uniqueAttendees,
    guestsCanInviteOthers: true,
    guestsCanSeeOtherGuests: true,
  }

  const shouldRequestMeet = !params.existingEventId || !params.existingMeetUrl
  if (shouldRequestMeet) {
    body.conferenceData = {
      createRequest: {
        requestId: `${params.requestId}-${Date.now()}`,
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    }
  }

  const sendUpdates = params.sendInvites ? "all" : "none"
  const calendarEncoded = encodeURIComponent(params.calendarId || "primary")

  const finalizeEvent = async (event: GoogleCalendarApiEvent) => {
    if (!event.id) {
      throw new Error("Google Calendar response omitted event ID.")
    }
    const meetUrl = extractMeetUrl(event) ?? params.existingMeetUrl ?? null
    const meetCode = extractMeetCode(event, meetUrl)
    let meetAccessWarning: string | null = null
    if ((params.openMeetAccess ?? true) && meetCode) {
      const outcome = await ensureGoogleMeetOpenAccess({
        accessToken: params.accessToken,
        meetCode,
      })
      meetAccessWarning = outcome.warning
    }
    return {
      eventId: event.id,
      htmlLink: event.htmlLink ?? null,
      meetUrl,
      meetAccessWarning,
    }
  }

  if (params.existingEventId) {
    const patchUrl =
      `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarEncoded}/events/${encodeURIComponent(params.existingEventId)}` +
      `?conferenceDataVersion=1&sendUpdates=${sendUpdates}`
    const patchRes = await fetchWithTimeout(patchUrl, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    })

    if (patchRes.ok) {
      const event = (await patchRes.json()) as GoogleCalendarApiEvent
      return finalizeEvent(event)
    }

    if (patchRes.status !== 404 && patchRes.status !== 410) {
      throw new Error(await parseGoogleApiError(patchRes))
    }
  }

  if (!body.conferenceData) {
    body.conferenceData = {
      createRequest: {
        requestId: `${params.requestId}-${Date.now()}`,
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    }
  }

  const createUrl =
    `${GOOGLE_CALENDAR_API_BASE}/calendars/${calendarEncoded}/events` +
    `?conferenceDataVersion=1&sendUpdates=${sendUpdates}`
  const createRes = await fetchWithTimeout(createUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })

  if (!createRes.ok) {
    throw new Error(await parseGoogleApiError(createRes))
  }

  const created = (await createRes.json()) as GoogleCalendarApiEvent
  return finalizeEvent(created)
}

export async function deleteGoogleCalendarEvent(params: {
  accessToken: string
  calendarId: string
  eventId: string
}): Promise<void> {
  const url =
    `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(params.calendarId || "primary")}/events/${encodeURIComponent(params.eventId)}` +
    "?sendUpdates=all"

  const res = await fetchWithTimeout(url, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${params.accessToken}` },
  })

  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(await parseGoogleApiError(res))
  }
}
