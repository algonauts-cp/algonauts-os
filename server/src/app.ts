import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import compression from "compression"
import cookieParser from "cookie-parser"
import cors from "cors"
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express"
import rateLimit from "express-rate-limit"
import helmet from "helmet"
import { env } from "./config/env.js"
import { checkDatabaseHealth } from "./lib/prisma.js"
import { PostgresRateLimitStore } from "./lib/rate-limit-store.js"
import { resolveKnownHttpError } from "./lib/route-helpers.js"
import { requireAuth, requireSuperAdmin } from "./middleware/require-auth.js"
import { academyRouter } from "./modules/academy/academy.routes.js"
import { aiRouter } from "./modules/ai/ai.routes.js"
import { auditRouter } from "./modules/audit/audit.routes.js"
import { authRouter } from "./modules/auth/auth.routes.js"
import { certificatesRouter } from "./modules/certificates/certificates.routes.js"
import { departmentsRouter } from "./modules/departments/departments.routes.js"
import { eventsRouter } from "./modules/events/events.routes.js"
import { executionRouter } from "./modules/execution/execution.routes.js"
import { financeRouter } from "./modules/finance/finance.routes.js"
import { formsRouter } from "./modules/forms/forms.routes.js"
import { inboxRouter } from "./modules/inbox/inbox.routes.js"
import { insightsRouter } from "./modules/insights/insights.routes.js"
import { logisticsRouter } from "./modules/logistics/logistics.routes.js"
import { mailRouter } from "./modules/mail/mail.routes.js"
import { meetingsRouter } from "./modules/meetings/meetings.routes.js"
import { membersRouter } from "./modules/members/members.routes.js"
import { realtimeRouter } from "./modules/realtime/realtime.routes.js"
import { rolesRouter } from "./modules/roles/roles.routes.js"
import { slackRouter } from "./modules/slack/slack.routes.js"
import { workflowsRouter } from "./modules/workflows/workflows.routes.js"

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const clientDistDir = path.resolve(currentDir, "../../client/dist")

export function createApp() {
  const app = express()

  app.set("trust proxy", 1)

  app.use(
    helmet({
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
      contentSecurityPolicy:
        env.NODE_ENV === "production"
          ? {
              directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'", "https://accounts.google.com/gsi/client"],
                styleSrc: [
                  "'self'",
                  "'unsafe-inline'",
                  "https://accounts.google.com/gsi/style",
                ],
                frameSrc: ["'self'", "https://accounts.google.com/gsi/"],
                connectSrc: ["'self'", "https://accounts.google.com/gsi/"],
                imgSrc: [
                  "'self'",
                  "data:",
                  "https://lh3.googleusercontent.com",
                ],
              },
            }
          : false,
    }),
  )

  app.use(
    cors({
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    }),
  )

  app.use(cookieParser())
  app.use(
    compression({
      filter: (req, res) => {
        if (
          req.path === "/api/realtime/stream" ||
          req.headers.accept?.includes("text/event-stream")
        ) {
          return false
        }
        return compression.filter(req, res)
      },
    }),
  )
  app.use(express.json({ limit: "1mb" }))

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 600,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: (req) => env.NODE_ENV === "test" || req.path === "/realtime/stream",
    message: { error: "Too many requests. Please wait a moment and try again." },
  })

  const authSignInLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    passOnStoreError: true,
    store: new PostgresRateLimitStore({ prefix: "rl:auth-google" }),
    skip: () => env.NODE_ENV === "test",
    message: { error: "Too many sign-in attempts. Please wait and retry." },
  })

  const publicFormLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 240,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    passOnStoreError: true,
    store: new PostgresRateLimitStore({ prefix: "rl:public-forms" }),
    skip: () => env.NODE_ENV === "test",
    message: { error: "Too many form requests. Please try again shortly." },
  })

  const publicVerifyLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 80,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    passOnStoreError: true,
    store: new PostgresRateLimitStore({ prefix: "rl:cert-verify" }),
    skip: () => env.NODE_ENV === "test",
    message: {
      error: "Too many certificate verification requests. Please try again shortly.",
    },
  })

  app.use("/api", apiLimiter)
  app.use("/api/auth/google", authSignInLimiter)
  app.use("/api/forms/public", publicFormLimiter)
  app.use("/api/certificates/verify", publicVerifyLimiter)

  app.get("/api/health", async (_req: Request, res: Response) => {
    const database = await checkDatabaseHealth()
    const isHealthy = database.status === "connected"

    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? "ok" : "degraded",
    })
  })

  app.get(
    "/api/health/system",
    requireAuth,
    requireSuperAdmin,
    async (_req: Request, res: Response) => {
      const database = await checkDatabaseHealth()
      const isHealthy = database.status === "connected"

      res.status(isHealthy ? 200 : 503).json({
        status: isHealthy ? "ok" : "degraded",
        service: "algonauts-os-server",
        environment: env.NODE_ENV,
        timestamp: new Date().toISOString(),
        database,
      })
    },
  )

  app.use("/api/auth", authRouter)
  app.use("/api/members", membersRouter)
  app.use("/api/roles", rolesRouter)
  app.use("/api/departments", departmentsRouter)
  app.use("/api/meetings", meetingsRouter)
  app.use("/api/academy", academyRouter)
  app.use("/api/logistics", logisticsRouter)
  app.use("/api/events", eventsRouter)
  app.use("/api/certificates", certificatesRouter)
  app.use("/api/forms", formsRouter)
  app.use("/api/workflows", workflowsRouter)
  app.use("/api/execution", executionRouter)
  app.use("/api/inbox", inboxRouter)
  app.use("/api/ai", aiRouter)
  app.use("/api/insights", insightsRouter)
  app.use("/api/slack", slackRouter)
  app.use("/api/mail", mailRouter)
  app.use("/api/finance", financeRouter)
  app.use("/api/audit-logs", auditRouter)
  app.use("/api/realtime", realtimeRouter)

  if (env.NODE_ENV === "production" && fs.existsSync(clientDistDir)) {
    const indexHtmlPath = path.join(clientDistDir, "index.html")
    const privacyHtmlPath = path.join(clientDistDir, "privacy.html")
    const termsHtmlPath = path.join(clientDistDir, "terms.html")

    app.use(express.static(clientDistDir))
    app.get(["/privacy", "/privacy/"], (_req: Request, res: Response, next: NextFunction) => {
      if (fs.existsSync(privacyHtmlPath)) {
        res.sendFile(privacyHtmlPath)
        return
      }
      next()
    })
    app.get(["/terms", "/terms/"], (_req: Request, res: Response, next: NextFunction) => {
      if (fs.existsSync(termsHtmlPath)) {
        res.sendFile(termsHtmlPath)
        return
      }
      next()
    })
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) {
        next()
        return
      }
      res.sendFile(indexHtmlPath)
    })
  }

  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "Not found" })
  })

  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      void _next
      const known = resolveKnownHttpError(err)
      if (known) {
        res.status(known.statusCode).json({ error: known.message })
        return
      }
      const message =
        env.NODE_ENV === "production"
          ? "Internal server error"
          : err instanceof Error
            ? err.message
            : "Internal server error"
      res.status(500).json({ error: message })
    },
  )

  return app
}
