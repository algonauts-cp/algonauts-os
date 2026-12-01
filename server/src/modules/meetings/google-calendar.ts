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

const CALENDAR_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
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

export function createGoogleCalendarAuthUrl(actorUserId: string): string {
  return createSignedGoogleOAuthUrl({
    actorUserId,
    purpose: "google_calendar_oauth",
    redirectUri: getGoogleOAuthRedirectUri(),
    scopes: CALENDAR_OAUTH_SCOPES,
    loginHint: env.GOOGLE_CALENDAR_CLUB_EMAIL,
  })
}

export function verifyGoogleCalendarOAuthState(
  token: string,
): { actorUserId: string } | null {
  return verifySignedGoogleOAuthState(token, "google_calendar_oauth")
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
}): Promise<{
  eventId: string
  htmlLink: string | null
  meetUrl: string | null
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
      if (!event.id) {
        throw new Error("Google Calendar response omitted event ID.")
      }
      return {
        eventId: event.id,
        htmlLink: event.htmlLink ?? null,
        meetUrl: extractMeetUrl(event) ?? params.existingMeetUrl ?? null,
      }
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
  if (!created.id) {
    throw new Error("Google Calendar response omitted event ID.")
  }

  return {
    eventId: created.id,
    htmlLink: created.htmlLink ?? null,
    meetUrl: extractMeetUrl(created),
  }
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
