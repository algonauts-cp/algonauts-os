import { type Request, type Response, Router } from "express"
import { env } from "../../config/env.js"
import { getSignedGoogleOAuthPurpose } from "../../lib/google-oauth.js"
import {
  authorizeCronOrPermission,
  getParam,
  handleRouteError,
} from "../../lib/route-helpers.js"
import {
  optionalAuth,
  requireAdmin,
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import { completeGmailOAuth } from "../mail/mail.service.js"
import {
  announceMeetingOnSlack,
  announceMeetingSchema,
  cancelMeeting,
  clearMeetingHistory,
  completeGoogleCalendarOAuth,
  createMeeting,
  createMeetingSchema,
  deleteMeeting,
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

function buildTabRedirectUrl(
  tab: "meetings" | "mail",
  query: Record<string, string>,
): string {
  const base = new URL(env.CLIENT_ORIGIN)
  base.searchParams.set("tab", tab)
  for (const [key, value] of Object.entries(query)) {
    base.searchParams.set(key, value)
  }
  return base.toString()
}

meetingsRouter.get(
  "/google/callback",
  optionalAuth,
  async (req: Request, res: Response) => {
    const errorParam =
      typeof req.query["error"] === "string" ? req.query["error"] : ""
    const codeParam =
      typeof req.query["code"] === "string" ? req.query["code"] : ""
    const stateParam =
      typeof req.query["state"] === "string" ? req.query["state"] : ""

    const oauthPurpose = stateParam
      ? getSignedGoogleOAuthPurpose(stateParam)
      : null
    const isGmailOAuth = oauthPurpose === "google_gmail_oauth"
    const redirectTab = isGmailOAuth ? "mail" : "meetings"
    const syncKey = isGmailOAuth ? "gmailSync" : "googleSync"

    if (errorParam) {
      res.redirect(
        buildTabRedirectUrl(redirectTab, {
          [syncKey]: "error",
          reason: errorParam,
        }),
      )
      return
    }

    if (!codeParam || !stateParam) {
      res.redirect(
        buildTabRedirectUrl(redirectTab, {
          [syncKey]: "error",
          reason: "Missing authorization code or state parameter.",
        }),
      )
      return
    }

    try {
      if (isGmailOAuth) {
        const result = await completeGmailOAuth({
          code: codeParam,
          state: stateParam,
          sessionId: req.authSessionId ?? null,
        })
        res.redirect(
          buildTabRedirectUrl("mail", {
            gmailSync: "connected",
            account: result.accountEmail,
          }),
        )
        return
      }

      const result = await completeGoogleCalendarOAuth({
        code: codeParam,
        state: stateParam,
        sessionId: req.authSessionId ?? null,
      })
      res.redirect(
        buildTabRedirectUrl("meetings", {
          googleSync: "connected",
          account: result.accountEmail,
        }),
      )
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : isGmailOAuth
            ? "Gmail connection failed."
            : "Google Calendar connection failed."
      res.redirect(
        buildTabRedirectUrl(redirectTab, {
          [syncKey]: "error",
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
      const auth = await authorizeCronOrPermission(
        req,
        res,
        "meetings:schedule",
      )
      if (!auth.authorized) {
        return
      }
      const result = await dispatchDueMeetingReminders({ actor: auth.actor })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.use(requireAuth)
meetingsRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.meetings,
    "Meetings workspace access required.",
  ),
)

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
      const data = startGoogleCalendarOAuth({
        actor: req.authUser!,
        sessionId: req.authSessionId ?? "",
      })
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

meetingsRouter.delete(
  "/history",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      const result = await clearMeetingHistory({ actor: req.authUser! })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

meetingsRouter.delete(
  "/:id",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      const result = await deleteMeeting({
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
        openMeetAccess: parsed.data.openMeetAccess,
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
