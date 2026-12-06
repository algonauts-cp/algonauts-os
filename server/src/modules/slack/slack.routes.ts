import { type Request, type Response, Router } from "express"
import { HttpError } from "../../lib/http-error.js"
import { createUserRateLimiter } from "../../lib/route-helpers.js"

const slackDispatchLimiter = createUserRateLimiter({
  prefix: "slack-dispatch",
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: "Slack dispatch rate limit exceeded. Wait a moment and retry.",
})
import {
  requireAdmin,
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import type { AuthUser } from "../auth/auth.service.js"
import {
  type PermissionKey,
  WORKSPACE_PERMISSIONS,
} from "../roles/permissions.js"
import {
  broadcastSchema,
  broadcastToSlackChannels,
  createSlackTemplate,
  createSlackTemplateSchema,
  createSlackWorkspace,
  createWorkspaceSchema,
  deleteSlackChannel,
  deleteSlackTemplate,
  deleteSlackWorkspace,
  directPingSchema,
  discoverRemoteSlackChannels,
  listSlackDispatchLogs,
  listSlackPingTargets,
  listSlackTemplates,
  listSlackWorkspaces,
  sendDirectSlackPing,
  syncSlackIdentities,
  updateSlackWorkspace,
  updateWorkspaceSchema,
  upsertChannelSchema,
  upsertSlackChannel,
} from "./slack.service.js"

const PING_ALLOWED_PERMISSIONS: PermissionKey[] = [
  "team:manage_members",
  "academy:manage_contests",
  "academy:manage_curriculum",
  "events:create",
  "events:manage_roles",
  "forms:manage",
  "tasks:manage",
  "docs:approve_lock",
  "logistics:manage",
  "meetings:schedule",
  "slack:broadcast",
  "mail:send",
  "finance:manage",
]

function hasPingPermission(actor: AuthUser): boolean {
  return (
    actor.isAdmin ||
    PING_ALLOWED_PERMISSIONS.some((perm) => actor.permissions.includes(perm))
  )
}

function handleRouteError(
  error: unknown,
  res: Response,
  next: (err?: unknown) => void,
) {
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ error: error.message })
    return
  }
  next(error)
}

function getParam(req: Request, key: string): string {
  const raw = req.params[key]
  return typeof raw === "string" ? raw : ""
}

export const slackRouter = Router()

slackRouter.use(requireAuth)

slackRouter.get(
  "/workspaces",
  requireAnyPermission(WORKSPACE_PERMISSIONS.slack, "Slack Hub access required."),
  async (req: Request, res: Response, next) => {
    try {
      const data = await listSlackWorkspaces(req.authUser!)
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.post(
  "/workspaces",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    const parsed = createWorkspaceSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid workspace payload.",
      })
      return
    }

    try {
      const workspace = await createSlackWorkspace({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json({ workspace })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.patch(
  "/workspaces/:id",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    const parsed = updateWorkspaceSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid workspace update payload.",
      })
      return
    }

    try {
      const workspace = await updateSlackWorkspace({
        actor: req.authUser!,
        workspaceId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json({ workspace })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.delete(
  "/workspaces/:id",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      await deleteSlackWorkspace({
        actor: req.authUser!,
        workspaceId: getParam(req, "id"),
      })
      res.json({ ok: true })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.get(
  "/workspaces/:id/remote-channels",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      const data = await discoverRemoteSlackChannels(getParam(req, "id"))
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.post(
  "/workspaces/:id/channels",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    const parsed = upsertChannelSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid channel payload.",
      })
      return
    }

    try {
      const channel = await upsertSlackChannel({
        actor: req.authUser!,
        workspaceId: getParam(req, "id"),
        input: parsed.data,
      })
      res.status(201).json({ channel })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.delete(
  "/channels/:channelId",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      await deleteSlackChannel({
        actor: req.authUser!,
        channelId: getParam(req, "channelId"),
      })
      res.json({ ok: true })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.post(
  "/sync-identities",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      const userId =
        typeof req.body?.userId === "string" && req.body.userId.trim()
          ? req.body.userId.trim()
          : undefined
      const summary = await syncSlackIdentities({
        actor: req.authUser!,
        ...(userId ? { userId } : {}),
      })
      res.json(summary)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.get("/ping-targets", async (req: Request, res: Response, next) => {
  const actor = req.authUser!
  if (!hasPingPermission(actor)) {
    res.status(403).json({
      error: "You do not have operational permission to ping members on Slack.",
    })
    return
  }

  try {
    const data = await listSlackPingTargets()
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

slackRouter.post("/ping", slackDispatchLimiter, async (req: Request, res: Response, next) => {
  const actor = req.authUser!
  if (!hasPingPermission(actor)) {
    res.status(403).json({
      error: "You do not have operational permission to ping members on Slack.",
    })
    return
  }

  const parsed = directPingSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid ping payload.",
    })
    return
  }

  try {
    const result = await sendDirectSlackPing({
      actor,
      input: parsed.data,
    })
    res.json(result)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

slackRouter.post(
  "/broadcast",
  slackDispatchLimiter,
  requirePermission("slack:broadcast"),
  async (req: Request, res: Response, next) => {
    const parsed = broadcastSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid broadcast payload.",
      })
      return
    }

    try {
      const result = await broadcastToSlackChannels({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.get(
  "/logs",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      const rawLimit =
        typeof req.query["limit"] === "string" ? Number(req.query["limit"]) : 50
      const limit = Number.isInteger(rawLimit) ? rawLimit : 50
      const data = await listSlackDispatchLogs(limit)
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.get(
  "/templates",
  requireAnyPermission(WORKSPACE_PERMISSIONS.slack, "Slack Hub access required."),
  async (_req: Request, res: Response, next) => {
    try {
      const data = await listSlackTemplates()
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.post(
  "/templates",
  requirePermission("slack:broadcast"),
  async (req: Request, res: Response, next) => {
    const parsed = createSlackTemplateSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid Slack template payload.",
      })
      return
    }
    try {
      const data = await createSlackTemplate({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

slackRouter.delete(
  "/templates/:id",
  requirePermission("slack:broadcast"),
  async (req: Request, res: Response, next) => {
    try {
      const data = await deleteSlackTemplate({
        actor: req.authUser!,
        templateId: getParam(req, "id"),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
