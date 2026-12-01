import type { NextFunction, Request, Response } from "express"
import { BaseRole } from "../generated/prisma/client.js"
import {
  type AuthUser,
  getSessionCookieOptions,
  getSessionContext,
  SESSION_COOKIE_NAME,
} from "../modules/auth/auth.service.js"
import type { PermissionKey } from "../modules/roles/permissions.js"

declare module "express-serve-static-core" {
  interface Request {
    authUser?: AuthUser
    authSessionId?: string
  }
}

async function resolveRequestSession(
  req: Request,
  res: Response,
): Promise<{ status: "authenticated" | "missing" | "invalid" }> {
  const rawToken =
    typeof req.cookies?.[SESSION_COOKIE_NAME] === "string"
      ? req.cookies[SESSION_COOKIE_NAME]
      : ""

  if (!rawToken) {
    return { status: "missing" }
  }

  const context = await getSessionContext(rawToken)
  if (!context) {
    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions())
    return { status: "invalid" }
  }

  req.authUser = context.user
  req.authSessionId = context.sessionId
  return { status: "authenticated" }
}

export async function optionalAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    await resolveRequestSession(req, res)
    next()
  } catch (error) {
    next(error)
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const outcome = await resolveRequestSession(req, res)
    if (outcome.status === "missing") {
      res.status(401).json({ error: "Authentication required." })
      return
    }
    if (outcome.status === "invalid") {
      res.status(401).json({ error: "Session expired or invalid." })
      return
    }
    next()
  } catch (error) {
    next(error)
  }
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!req.authUser) {
    res.status(401).json({ error: "Authentication required." })
    return
  }
  if (!req.authUser.isAdmin) {
    res.status(403).json({ error: "Administrator access required." })
    return
  }
  next()
}

export function requireSuperAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!req.authUser) {
    res.status(401).json({ error: "Authentication required." })
    return
  }
  if (req.authUser.baseRole !== BaseRole.SUPER_ADMIN) {
    res.status(403).json({ error: "Super Admin access required." })
    return
  }
  next()
}

export function requirePermission(permission: PermissionKey) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: "Authentication required." })
      return
    }
    if (
      !req.authUser.isAdmin &&
      !req.authUser.permissions.includes(permission)
    ) {
      res.status(403).json({
        error: `Missing required permission: ${permission}`,
      })
      return
    }
    next()
  }
}

export function requireAnyPermission(
  permissions: readonly PermissionKey[],
  errorMessage?: string,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: "Authentication required." })
      return
    }
    if (
      !req.authUser.isAdmin &&
      !permissions.some((permission) =>
        req.authUser!.permissions.includes(permission),
      )
    ) {
      res.status(403).json({
        error:
          errorMessage ??
          `Missing required workspace permission (${permissions.join(" or ")}).`,
      })
      return
    }
    next()
  }
}
