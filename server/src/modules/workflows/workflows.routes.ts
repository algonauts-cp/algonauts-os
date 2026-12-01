import { type Request, type Response, Router } from "express"
import type { z } from "zod"
import { getParam, handleRouteError } from "../../lib/route-helpers.js"
import {
  requireAnyPermission,
  requireAuth,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import {
  addWorkflowDependency,
  createAssetSchema,
  createEventAsset,
  createTaskSchema,
  createWorkflowTask,
  deleteEventAsset,
  deleteWorkflowTask,
  dependencyEdgeSchema,
  getEventWorkflowWorkspace,
  listMyWorkflowTasks,
  removeWorkflowDependency,
  seedWorkflowPlaybook,
  updateAssetSchema,
  updateEventAsset,
  updateTaskSchema,
  updateWorkflowTask,
} from "./workflows.service.js"

function parseOr400<T>(
  schema: z.ZodType<T>,
  body: unknown,
  res: Response,
  fallbackMessage: string,
): T | null {
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? fallbackMessage,
    })
    return null
  }
  return parsed.data
}

export const workflowsRouter = Router()

workflowsRouter.use(requireAuth)
workflowsRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.events,
    "Events workflow access required.",
  ),
)

workflowsRouter.get("/my-tasks", async (req: Request, res: Response, next) => {
  try {
    const data = await listMyWorkflowTasks(req.authUser!)
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

workflowsRouter.get(
  "/events/:eventId",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await getEventWorkflowWorkspace({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.post(
  "/events/:eventId/seed-playbook",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await seedWorkflowPlaybook({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.post(
  "/events/:eventId/tasks",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      createTaskSchema,
      req.body,
      res,
      "Invalid workflow task payload.",
    )
    if (!input) return

    try {
      const workspace = await createWorkflowTask({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        input,
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.patch(
  "/events/:eventId/tasks/:taskId",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      updateTaskSchema,
      req.body,
      res,
      "Invalid task update payload.",
    )
    if (!input) return

    try {
      const workspace = await updateWorkflowTask({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        taskId: getParam(req, "taskId"),
        input,
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.delete(
  "/events/:eventId/tasks/:taskId",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await deleteWorkflowTask({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        taskId: getParam(req, "taskId"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.post(
  "/events/:eventId/dependencies",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      dependencyEdgeSchema,
      req.body,
      res,
      "Invalid task dependency payload.",
    )
    if (!input) return

    try {
      const workspace = await addWorkflowDependency({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        input,
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.delete(
  "/events/:eventId/dependencies/:dependencyId",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await removeWorkflowDependency({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        dependencyId: getParam(req, "dependencyId"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.post(
  "/events/:eventId/assets",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      createAssetSchema,
      req.body,
      res,
      "Invalid event asset payload.",
    )
    if (!input) return

    try {
      const workspace = await createEventAsset({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        input,
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.patch(
  "/events/:eventId/assets/:assetId",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      updateAssetSchema,
      req.body,
      res,
      "Invalid asset update payload.",
    )
    if (!input) return

    try {
      const workspace = await updateEventAsset({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        assetId: getParam(req, "assetId"),
        input,
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

workflowsRouter.delete(
  "/events/:eventId/assets/:assetId",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await deleteEventAsset({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        assetId: getParam(req, "assetId"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
