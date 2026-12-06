import { type NextFunction, type Request, type Response, Router } from "express"
import { env } from "../../config/env.js"
import {
  createUserRateLimiter,
  getParam,
  handleRouteError,
} from "../../lib/route-helpers.js"

const mailSendLimiter = createUserRateLimiter({
  prefix: "mail-send",
  windowMs: 15 * 60 * 1000,
  limit: 15,
  message: "Mail dispatch rate limit exceeded. Wait a few minutes before sending again.",
})
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
} from "../../middleware/require-auth.js"
import {
  audienceFilterSchema,
  completeGmailOAuth,
  createMailTemplate,
  createMailTemplateSchema,
  deleteMailTemplate,
  disconnectGmailOAuth,
  getMailWorkspace,
  previewMailAudience,
  sendMailBlast,
  sendMailBlastSchema,
  sendTestMail,
  sendTestMailSchema,
  startGmailOAuth,
  updateMailSettings,
  updateMailSettingsSchema,
} from "./mail.service.js"

export const mailRouter = Router()

function buildMailRedirectUrl(query: Record<string, string>): string {
  const base = new URL(env.CLIENT_ORIGIN)
  base.searchParams.set("tab", "mail")
  for (const [key, value] of Object.entries(query)) {
    base.searchParams.set(key, value)
  }
  return base.toString()
}

mailRouter.get(
  "/google/callback",
  optionalAuth,
  async (req: Request, res: Response) => {
    const errorParam =
      typeof req.query["error"] === "string" ? req.query["error"] : ""
    const codeParam =
      typeof req.query["code"] === "string" ? req.query["code"] : ""
    const stateParam =
      typeof req.query["state"] === "string" ? req.query["state"] : ""

    if (errorParam) {
      res.redirect(
        buildMailRedirectUrl({ gmailSync: "error", reason: errorParam }),
      )
      return
    }
    if (!codeParam || !stateParam) {
      res.redirect(
        buildMailRedirectUrl({
          gmailSync: "error",
          reason: "missing_oauth_parameters",
        }),
      )
      return
    }

    try {
      const result = await completeGmailOAuth({
        code: codeParam,
        state: stateParam,
        sessionId: req.authSessionId ?? null,
      })
      res.redirect(
        buildMailRedirectUrl({
          gmailSync: "connected",
          account: result.accountEmail,
        }),
      )
    } catch (err) {
      res.redirect(
        buildMailRedirectUrl({
          gmailSync: "error",
          reason: err instanceof Error ? err.message : "oauth_failed",
        }),
      )
    }
  },
)

mailRouter.use(requireAuth)

mailRouter.get(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await getMailWorkspace(req.authUser!)
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

mailRouter.patch(
  "/settings",
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = updateMailSettingsSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid mail settings payload.",
      })
      return
    }
    try {
      const data = await updateMailSettings({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

mailRouter.post(
  "/google/connect",
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(
        startGmailOAuth({
          actor: req.authUser!,
          sessionId: req.authSessionId ?? "",
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

mailRouter.post(
  "/google/disconnect",
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await disconnectGmailOAuth(req.authUser!))
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

mailRouter.post(
  "/preview-audience",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = audienceFilterSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid audience filter.",
      })
      return
    }
    try {
      const data = await previewMailAudience({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

mailRouter.post(
  "/send",
  mailSendLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = sendMailBlastSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid email blast payload.",
      })
      return
    }
    try {
      const data = await sendMailBlast({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

mailRouter.post(
  "/test",
  mailSendLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = sendTestMailSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid test email payload.",
      })
      return
    }
    try {
      const data = await sendTestMail({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

mailRouter.post(
  "/templates",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = createMailTemplateSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid mail template payload.",
      })
      return
    }
    try {
      const data = await createMailTemplate({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

mailRouter.delete(
  "/templates/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deleteMailTemplate({
        actor: req.authUser!,
        templateId: getParam(req, "id"),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
