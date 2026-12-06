import { type Request, type Response, Router } from "express"
import {
  createUserRateLimiter,
  getParam,
  handleRouteError,
} from "../../lib/route-helpers.js"

const insightsGenerateLimiter = createUserRateLimiter({
  prefix: "insights-generate",
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: "Too many insight generation requests. Wait a moment before generating again.",
})
import {
  requireAdmin,
  requireAnyPermission,
  requireAuth,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import {
  deleteInsightReport,
  generateInsightReport,
  generateInsightSchema,
  getInsightsWorkspace,
  updateAiProviderSettings,
  updateAiSettingSchema,
} from "./insights.service.js"

export const insightsRouter = Router()

insightsRouter.use(requireAuth)
insightsRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.insights,
    "AI Insights workspace access required.",
  ),
)

insightsRouter.get("/", async (req: Request, res: Response, next) => {
  try {
    const workspace = await getInsightsWorkspace(req.authUser!)
    res.json(workspace)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

insightsRouter.patch(
  "/settings",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    const parsed = updateAiSettingSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid AI settings payload.",
      })
      return
    }

    try {
      const workspace = await updateAiProviderSettings({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

insightsRouter.post(
  "/generate",
  insightsGenerateLimiter,
  async (req: Request, res: Response, next) => {
  const parsed = generateInsightSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid insight generation request.",
    })
    return
  }

  try {
    const workspace = await generateInsightReport({
      actor: req.authUser!,
      input: parsed.data,
    })
    res.status(201).json(workspace)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

insightsRouter.delete(
  "/:id",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await deleteInsightReport({
        actor: req.authUser!,
        reportId: getParam(req, "id"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
