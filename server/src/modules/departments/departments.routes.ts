import { type Request, type Response, Router } from "express"
import { HttpError } from "../../lib/http-error.js"
import {
  requireAdmin,
  requireAnyPermission,
  requireAuth,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import {
  addDepartmentMember,
  addDepartmentMemberSchema,
  createDepartment,
  createDepartmentSchema,
  listDepartmentCandidates,
  listDepartments,
  removeDepartmentMember,
  updateDepartment,
  updateDepartmentMemberRole,
  updateDepartmentMemberRoleSchema,
  updateDepartmentSchema,
} from "./departments.service.js"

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

export const departmentsRouter = Router()

departmentsRouter.use(requireAuth)
departmentsRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.departments,
    "Departments workspace access required.",
  ),
)

departmentsRouter.get("/", async (req: Request, res: Response, next) => {
  try {
    const data = await listDepartments(req.authUser!)
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

departmentsRouter.get(
  "/:id/candidates",
  async (req: Request, res: Response, next) => {
    try {
      const data = await listDepartmentCandidates({
        actor: req.authUser!,
        departmentId: getParam(req, "id"),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

departmentsRouter.post(
  "/",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    const parsed = createDepartmentSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid department payload.",
      })
      return
    }

    try {
      const department = await createDepartment({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json({ department })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

departmentsRouter.patch(
  "/:id",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    const parsed = updateDepartmentSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid update payload.",
      })
      return
    }

    try {
      const department = await updateDepartment({
        actor: req.authUser!,
        departmentId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json({ department })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

departmentsRouter.post(
  "/:id/members",
  async (req: Request, res: Response, next) => {
    const parsed = addDepartmentMemberSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid member payload.",
      })
      return
    }

    try {
      const department = await addDepartmentMember({
        actor: req.authUser!,
        departmentId: getParam(req, "id"),
        input: parsed.data,
      })
      res.status(201).json({ department })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

departmentsRouter.patch(
  "/:id/members/:userId",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    const parsed = updateDepartmentMemberRoleSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid role payload.",
      })
      return
    }

    try {
      const department = await updateDepartmentMemberRole({
        actor: req.authUser!,
        departmentId: getParam(req, "id"),
        targetUserId: getParam(req, "userId"),
        role: parsed.data.role,
      })
      res.json({ department })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

departmentsRouter.delete(
  "/:id/members/:userId",
  async (req: Request, res: Response, next) => {
    try {
      const department = await removeDepartmentMember({
        actor: req.authUser!,
        departmentId: getParam(req, "id"),
        targetUserId: getParam(req, "userId"),
      })
      res.json({ department })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
