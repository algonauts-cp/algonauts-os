import type { NextFunction, Request, Response } from "express"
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

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const rawToken =
    typeof req.cookies?.[SESSION_COOKIE_NAME] === "string"
      ? req.cookies[SESSION_COOKIE_NAME]
      : ""

  if (!rawToken) {
    res.status(401).json({ error: "Authentication required." })
    return
  }

  try {
    const context = await getSessionContext(rawToken)
    if (!context) {
      res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions())
      res.status(401).json({ error: "Session expired or invalid." })
      return
    }

    req.authUser = context.user
    req.authSessionId = context.sessionId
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
