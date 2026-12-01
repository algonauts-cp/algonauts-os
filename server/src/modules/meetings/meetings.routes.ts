import crypto from "node:crypto"
import { type Request, type Response, Router } from "express"
import { env } from "../../config/env.js"
import {
  getSessionCookieOptions,
  getSessionContext,
  SESSION_COOKIE_NAME,
} from "../auth/auth.service.js"
import { getParam, handleRouteError } from "../../lib/route-helpers.js"
import {
  requireAdmin,
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import {
  announceMeetingOnSlack,
  announceMeetingSchema,
  cancelMeeting,
  completeGoogleCalendarOAuth,
  createMeeting,
  createMeetingSchema,
  disconnectGoogleCalendar,
  dispatchDueMeetingReminders,
  getGoogleCalendarIntegrationStatus,
  listConnectedGoogleCalendars,
  listMeetings,
  listMeetingSchedulerOptions,
  rsvpMeetingSchema,
  rsvpToMeeting,
  selectGoogleCalendarSchema,
  startGoogleCalendarOAuth,
  syncMeetingGoogleSchema,
  syncMeetingToGoogle,
  updateAttendanceSchema,
  updateMeeting,
  updateMeetingAttendance,
  updateMeetingSchema,
  updateSelectedGoogleCalendar,
} from "./meetings.service.js"

export const meetingsRouter = Router()

function isValidCronBearer(req: Request): boolean {
  if (!env.CRON_SECRET) {
    return false
  }
  const authHeader = req.get("authorization") ?? ""
  if (!authHeader.startsWith("Bearer ")) {
    return false
  }
  const token = authHeader.slice("Bearer ".length).trim()
  const expected = env.CRON_SECRET
  const tokenBuf = Buffer.from(token, "utf8")
  const expectedBuf = Buffer.from(expected, "utf8")
  return (
    tokenBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(tokenBuf, expectedBuf)
  )
}

function buildMeetingsRedirectUrl(
  query: Record<string, string>,
): string {
  const base = new URL(env.CLIENT_ORIGIN)
  base.searchParams.set("tab", "meetings")
  for (const [key, value] of Object.entries(query)) {
    base.searchParams.set(key, value)
  }
  return base.toString()
}

meetingsRouter.get(
  "/google/callback",
  async (req: Request, res: Response) => {
    const errorParam =
      typeof req.query["error"] === "string" ? req.query["error"] : ""
    const codeParam =
      typeof req.query["code"] === "string" ? req.query["code"] : ""
    const stateParam =
      typeof req.query["state"] === "string" ? req.query["state"] : ""

    if (errorParam) {
      res.redirect(
        buildMeetingsRedirectUrl({
          googleSync: "error",
          reason: errorParam,
        }),
      )
      return
    }

    if (!codeParam || !stateParam) {
      res.redirect(
        buildMeetingsRedirectUrl({
          googleSync: "error",
          reason: "Missing authorization code or state parameter.",
        }),
      )
      return
    }

    try {
      const result = await completeGoogleCalendarOAuth({
        code: codeParam,
        state: stateParam,
      })
      res.redirect(
        buildMeetingsRedirectUrl({
          googleSync: "connected",
          account: result.accountEmail,
        }),
      )
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Google Calendar connection failed."
      res.redirect(
        buildMeetingsRedirectUrl({
          googleSync: "error",
          reason: message,
        }),
      )
    }
  },
)

meetingsRouter.post(
  "/reminders/dispatch",
  async (req: Request, res: Response, next) => {
    try {
      if (isValidCronBearer(req)) {
        const result = await dispatchDueMeetingReminders({ actor: null })
        res.json(result)
        return
      }

      const rawToken =
        typeof req.cookies?.[SESSION_COOKIE_NAME] === "string"
          ? req.cookies[SESSION_COOKIE_NAME]
          : ""

      if (!rawToken) {
        res.status(401).json({ error: "Authentication or CRON_SECRET required." })
        return
      }

      const context = await getSessionContext(rawToken)
      if (!context) {
        res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions())
        res.status(401).json({ error: "Session expired or invalid." })
        return
      }

      const canSchedule =
        context.user.isAdmin ||
        context.user.permissions.includes("meetings:schedule")
      if (!canSchedule) {
        res.status(403).json({
          error: "Missing required permission: meetings:schedule",
        })
        return
      }

      const result = await dispatchDueMeetingReminders({ actor: context.user })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.use(requireAuth)

meetingsRouter.get(
  "/google/status",
  async (_req: Request, res: Response, next) => {
    try {
      const status = await getGoogleCalendarIntegrationStatus()
      res.json(status)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.get(
  "/google/auth-url",
  requireAdmin,
  (req: Request, res: Response, next) => {
    try {
      const data = startGoogleCalendarOAuth(req.authUser!)
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.get(
  "/google/calendars",
  requireAdmin,
  async (_req: Request, res: Response, next) => {
    try {
      const data = await listConnectedGoogleCalendars()
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.patch(
  "/google/calendar",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    const parsed = selectGoogleCalendarSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid calendar selection.",
      })
      return
    }

    try {
      const status = await updateSelectedGoogleCalendar({
        actor: req.authUser!,
        calendarId: parsed.data.calendarId,
      })
      res.json(status)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.delete(
  "/google/connection",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      await disconnectGoogleCalendar(req.authUser!)
      res.json({ ok: true })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.get(
  "/options",
  requirePermission("meetings:schedule"),
  async (_req: Request, res: Response, next) => {
    try {
      const data = await listMeetingSchedulerOptions()
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.get("/", async (req: Request, res: Response, next) => {
  try {
    const rawFilter =
      typeof req.query["filter"] === "string" ? req.query["filter"] : "upcoming"
    const filter =
      rawFilter === "past" || rawFilter === "all" ? rawFilter : "upcoming"
    const data = await listMeetings({ actor: req.authUser!, filter })
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

meetingsRouter.post(
  "/",
  requirePermission("meetings:schedule"),
  async (req: Request, res: Response, next) => {
    const parsed = createMeetingSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid meeting payload.",
      })
      return
    }

    try {
      const result = await createMeeting({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.patch(
  "/:id",
  requirePermission("meetings:schedule"),
  async (req: Request, res: Response, next) => {
    const parsed = updateMeetingSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid meeting update payload.",
      })
      return
    }

    try {
      const result = await updateMeeting({
        actor: req.authUser!,
        meetingId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.post(
  "/:id/cancel",
  requirePermission("meetings:schedule"),
  async (req: Request, res: Response, next) => {
    try {
      const result = await cancelMeeting({
        actor: req.authUser!,
        meetingId: getParam(req, "id"),
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.post(
  "/:id/sync-google",
  requirePermission("meetings:schedule"),
  async (req: Request, res: Response, next) => {
    const parsed = syncMeetingGoogleSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid Google sync request." })
      return
    }

    try {
      const result = await syncMeetingToGoogle({
        actor: req.authUser!,
        meetingId: getParam(req, "id"),
        sendGoogleInvites: parsed.data.sendGoogleInvites,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.post("/:id/rsvp", async (req: Request, res: Response, next) => {
  const parsed = rsvpMeetingSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid RSVP payload.",
    })
    return
  }

  try {
    const result = await rsvpToMeeting({
      actor: req.authUser!,
      meetingId: getParam(req, "id"),
      rsvpStatus: parsed.data.rsvpStatus,
    })
    res.json(result)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

meetingsRouter.put(
  "/:id/attendance",
  requirePermission("meetings:schedule"),
  async (req: Request, res: Response, next) => {
    const parsed = updateAttendanceSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid attendance update payload.",
      })
      return
    }

    try {
      const result = await updateMeetingAttendance({
        actor: req.authUser!,
        meetingId: getParam(req, "id"),
        updates: parsed.data.updates,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.post(
  "/:id/announce",
  requirePermission("meetings:schedule"),
  async (req: Request, res: Response, next) => {
    const parsed = announceMeetingSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid Slack announcement payload.",
      })
      return
    }

    try {
      const result = await announceMeetingOnSlack({
        actor: req.authUser!,
        meetingId: getParam(req, "id"),
        channelIds: parsed.data.channelIds,
        customNote: parsed.data.customNote,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
