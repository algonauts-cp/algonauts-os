import crypto from "node:crypto"
import type { Request, Response } from "express"
import { env } from "../config/env.js"
import {
  type AuthUser,
  getSessionCookieOptions,
  getSessionContext,
  SESSION_COOKIE_NAME,
} from "../modules/auth/auth.service.js"
import type { PermissionKey } from "../modules/roles/permissions.js"
import { HttpError } from "./http-error.js"

export function handleRouteError(
  error: unknown,
  res: Response,
  next: (err?: unknown) => void,
): void {
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ error: error.message })
    return
  }
  next(error)
}

export function getParam(req: Request, key: string): string {
  const raw = req.params[key]
  return typeof raw === "string" ? raw : ""
}

export function isValidCronBearer(req: Request): boolean {
  if (!env.CRON_SECRET) {
    return false
  }
  const authHeader = req.get("authorization") ?? ""
  if (!authHeader.startsWith("Bearer ")) {
    return false
  }
  const token = authHeader.slice("Bearer ".length).trim()
  const expected = env.CRON_SECRET
  const tokenBuf = Buffer.from(token, "utf8")
  const expectedBuf = Buffer.from(expected, "utf8")
  return (
    tokenBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(tokenBuf, expectedBuf)
  )
}

export async function authorizeCronOrPermission(
  req: Request,
  res: Response,
  permission: PermissionKey,
): Promise<
  { authorized: true; actor: AuthUser | null } | { authorized: false }
> {
  if (isValidCronBearer(req)) {
    return { authorized: true, actor: null }
  }

  const rawToken =
    typeof req.cookies?.[SESSION_COOKIE_NAME] === "string"
      ? req.cookies[SESSION_COOKIE_NAME]
      : ""

  if (!rawToken) {
    res.status(401).json({ error: "Authentication or CRON_SECRET required." })
    return { authorized: false }
  }

  const context = await getSessionContext(rawToken)
  if (!context) {
    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions())
    res.status(401).json({ error: "Session expired or invalid." })
    return { authorized: false }
  }

  const allowed =
    context.user.isAdmin || context.user.permissions.includes(permission)
  if (!allowed) {
    res.status(403).json({
      error: `Missing required permission: ${permission}`,
    })
    return { authorized: false }
  }

  return { authorized: true, actor: context.user }
}

export function sendCsvDownload(
  res: Response,
  filename: string,
  csv: string,
): void {
  res.setHeader("Content-Type", "text/csv; charset=utf-8")
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${filename.replaceAll('"', "")}"`,
  )
  res.send(csv)
}
