import { type Request, type Response, Router } from "express"
import { BaseRole } from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import {
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import {
  assignMemberRolesSchema,
  assignRolesToMember,
} from "../roles/roles.service.js"
import {
  manualIdentitySchema,
  upsertManualSlackIdentity,
} from "../slack/slack.service.js"
import {
  commitMemberCsvImport,
  createMember,
  createMemberSchema,
  csvImportSchema,
  listMembers,
  previewMemberCsvImport,
  updateMember,
  updateMemberSchema,
  updateMemberStatus,
  updateMemberStatusSchema,
  updateSelfProfile,
  updateSelfProfileSchema,
} from "./members.service.js"

function handleRouteError(error: unknown, res: Response, next: (err?: unknown) => void) {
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

export const membersRouter = Router()

membersRouter.use(requireAuth)

membersRouter.get(
  "/",
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.members,
    "Members Directory access required.",
  ),
  async (req: Request, res: Response, next) => {
  try {
    const search =
      typeof req.query["search"] === "string" ? req.query["search"] : undefined
    const batch =
      typeof req.query["batch"] === "string" ? req.query["batch"] : undefined

    const rawYear =
      typeof req.query["graduationYear"] === "string"
        ? Number(req.query["graduationYear"])
        : undefined
    const graduationYear =
      rawYear !== undefined && Number.isInteger(rawYear) ? rawYear : undefined

    const rawRole =
      typeof req.query["baseRole"] === "string"
        ? req.query["baseRole"]
        : undefined
    const baseRole =
      rawRole === BaseRole.SUPER_ADMIN || rawRole === BaseRole.MEMBER
        ? (rawRole as BaseRole)
        : undefined

    const rawStatus =
      typeof req.query["status"] === "string" ? req.query["status"] : undefined
    const status =
      rawStatus === "active" || rawStatus === "inactive" || rawStatus === "all"
        ? rawStatus
        : undefined

    const rawLimit =
      typeof req.query["limit"] === "string" ? Number(req.query["limit"]) : undefined
    const limit =
      rawLimit !== undefined && Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 500
        ? rawLimit
        : undefined
    const cursor =
      typeof req.query["cursor"] === "string" && req.query["cursor"].trim().length > 0
        ? req.query["cursor"].trim()
        : undefined

    const result = await listMembers({
      actor: req.authUser!,
      ...(search ? { search } : {}),
      ...(graduationYear !== undefined ? { graduationYear } : {}),
      ...(batch ? { batch } : {}),
      ...(baseRole ? { baseRole } : {}),
      ...(status ? { status } : {}),
      ...(limit !== undefined ? { limit } : {}),
      ...(cursor ? { cursor } : {}),
    })

    res.json(result)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

membersRouter.patch("/me", async (req: Request, res: Response, next) => {
  const parsed = updateSelfProfileSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid profile update.",
    })
    return
  }

  try {
    const member = await updateSelfProfile({
      actor: req.authUser!,
      input: parsed.data,
    })
    res.json({ member })
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

membersRouter.post(
  "/",
  requirePermission("members:manage"),
  async (req: Request, res: Response, next) => {
  const parsed = createMemberSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid member payload.",
    })
    return
  }

  try {
    const member = await createMember({
      actor: req.authUser!,
      input: parsed.data,
    })
    res.status(201).json({ member })
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

membersRouter.post(
  "/import/preview",
  requirePermission("members:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = csvImportSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid CSV payload.",
      })
      return
    }

    try {
      const preview = await previewMemberCsvImport({
        actor: req.authUser!,
        csvText: parsed.data.csvText,
      })
      res.json(preview)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

membersRouter.post(
  "/import/commit",
  requirePermission("members:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = csvImportSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid CSV payload.",
      })
      return
    }

    try {
      const result = await commitMemberCsvImport({
        actor: req.authUser!,
        csvText: parsed.data.csvText,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

membersRouter.patch(
  "/:id",
  requirePermission("members:manage"),
  async (req: Request, res: Response, next) => {
  const parsed = updateMemberSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid update payload.",
    })
    return
  }

  try {
    const member = await updateMember({
      actor: req.authUser!,
      targetId: getParamId(req),
      input: parsed.data,
    })
    res.json({ member })
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

membersRouter.patch(
  "/:id/status",
  requirePermission("members:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = updateMemberStatusSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid status payload.",
      })
      return
    }

    try {
      const member = await updateMemberStatus({
        actor: req.authUser!,
        targetId: getParamId(req),
        isActive: parsed.data.isActive,
      })
      res.json({ member })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

membersRouter.put(
  "/:id/roles",
  requirePermission("roles:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = assignMemberRolesSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid roles payload.",
      })
      return
    }

    try {
      const roles = await assignRolesToMember({
        actor: req.authUser!,
        targetUserId: getParamId(req),
        roleIds: parsed.data.roleIds,
      })
      res.json({ roles })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

membersRouter.put(
  "/:id/slack-identity",
  requirePermission("members:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = manualIdentitySchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid Slack identity payload.",
      })
      return
    }

    try {
      const identity = await upsertManualSlackIdentity({
        actor: req.authUser!,
        targetUserId: getParamId(req),
        input: parsed.data,
      })
      res.json({ identity })
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
