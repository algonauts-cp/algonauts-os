import { type Request, type Response, Router } from "express"
import { z } from "zod"
import { env } from "../../config/env.js"
import { requireAuth } from "../../middleware/require-auth.js"
import {
  AuthHttpError,
  getSessionCookieOptions,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
  verifyGoogleLogin,
} from "./auth.service.js"

const googleLoginSchema = z.object({
  idToken: z.string().trim().min(1, "Google ID token is required."),
})

export const authRouter = Router()

authRouter.get("/config", (_req: Request, res: Response) => {
  res.json({
    googleClientId: env.GOOGLE_CLIENT_ID ?? null,
    allowedDomain: env.ALLOWED_GOOGLE_DOMAIN,
  })
})

authRouter.post("/google", async (req: Request, res: Response, next) => {
  const parsed = googleLoginSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid Google login request payload." })
    return
  }

  try {
    const userAgent = req.get("user-agent")
    const result = await verifyGoogleLogin({
      idToken: parsed.data.idToken,
      ...(userAgent ? { userAgent } : {}),
      ...(req.ip ? { ipAddress: req.ip } : {}),
    })

    res.cookie(
      SESSION_COOKIE_NAME,
      result.rawToken,
      getSessionCookieOptions(result.expiresAt),
    )

    res.json({ user: result.user })
  } catch (error) {
    if (error instanceof AuthHttpError) {
      res.status(error.statusCode).json({ error: error.message })
      return
    }
    next(error)
  }
})

authRouter.get("/me", requireAuth, (req: Request, res: Response) => {
  res.json({ user: req.authUser })
})

authRouter.post("/logout", async (req: Request, res: Response, next) => {
  try {
    const rawToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === "string"
        ? req.cookies[SESSION_COOKIE_NAME]
        : ""
    if (rawToken) {
      await revokeSessionToken(rawToken)
    }
    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions())
    res.json({ ok: true })
  } catch (error) {
    next(error)
  }
})
