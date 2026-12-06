import { type Request, type Response, Router } from "express"
import { HttpError } from "../../lib/http-error.js"
import {
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import {
  createRole,
  createRoleSchema,
  deleteRole,
  listRoles,
  updateRole,
  updateRoleSchema,
} from "./roles.service.js"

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

function getParamId(req: Request): string {
  const raw = req.params["id"]
  return typeof raw === "string" ? raw : ""
}

export const rolesRouter = Router()

rolesRouter.use(requireAuth)

rolesRouter.get(
  "/",
  requireAnyPermission(
    ["roles:manage", "members:manage", "view:members"],
    "Members or Roles access required.",
  ),
  async (_req: Request, res: Response, next) => {
    try {
      const data = await listRoles()
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

rolesRouter.post(
  "/",
  requirePermission("roles:manage"),
  async (req: Request, res: Response, next) => {
  const parsed = createRoleSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid role payload.",
    })
    return
  }

  try {
    const role = await createRole({
      actor: req.authUser!,
      input: parsed.data,
    })
    res.status(201).json({ role })
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

rolesRouter.patch(
  "/:id",
  requirePermission("roles:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = updateRoleSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid role update payload.",
      })
      return
    }

    try {
      const role = await updateRole({
        actor: req.authUser!,
        roleId: getParamId(req),
        input: parsed.data,
      })
      res.json({ role })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

rolesRouter.delete(
  "/:id",
  requirePermission("roles:manage"),
  async (req: Request, res: Response, next) => {
    try {
      await deleteRole({
        actor: req.authUser!,
        roleId: getParamId(req),
      })
      res.json({ ok: true })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
