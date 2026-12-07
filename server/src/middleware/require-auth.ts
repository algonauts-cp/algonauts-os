import crypto from "node:crypto"
import type { NextFunction, Request, Response } from "express"
import { env } from "../config/env.js"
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

const SESSION_CACHE_TTL_MS = 15_000
const SESSION_CACHE_MAX_ENTRIES = 500
const sessionCache = new Map<
  string,
  { user: AuthUser; sessionId: string; cachedAt: number }
>()

function hashCacheKey(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex")
}

export function invalidateSessionCache(userId?: string): void {
  if (!userId) {
    sessionCache.clear()
    return
  }
  for (const [key, entry] of sessionCache.entries()) {
    if (entry.user.id === userId) {
      sessionCache.delete(key)
    }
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

  const useCache = env.NODE_ENV !== "test"
  const cacheKey = useCache ? hashCacheKey(rawToken) : ""
  if (useCache) {
    const cached = sessionCache.get(cacheKey)
    if (cached && Date.now() - cached.cachedAt < SESSION_CACHE_TTL_MS) {
      req.authUser = cached.user
      req.authSessionId = cached.sessionId
      return { status: "authenticated" }
    }
    if (cached) {
      sessionCache.delete(cacheKey)
    }
  }

  const context = await getSessionContext(rawToken)
  if (!context) {
    if (useCache) {
      sessionCache.delete(cacheKey)
    }
    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions())
    return { status: "invalid" }
  }

  if (useCache) {
    if (sessionCache.size >= SESSION_CACHE_MAX_ENTRIES) {
      const oldestKey = sessionCache.keys().next().value
      if (oldestKey) {
        sessionCache.delete(oldestKey)
      }
    }
    sessionCache.set(cacheKey, {
      user: context.user,
      sessionId: context.sessionId,
      cachedAt: Date.now(),
    })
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
