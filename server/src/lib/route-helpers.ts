import crypto from "node:crypto"
import type { NextFunction, Request, RequestHandler, Response } from "express"
import rateLimit, { ipKeyGenerator } from "express-rate-limit"
import { env } from "../config/env.js"
import { Prisma } from "../generated/prisma/client.js"
import {
  type AuthUser,
  getSessionCookieOptions,
  getSessionContext,
  SESSION_COOKIE_NAME,
} from "../modules/auth/auth.service.js"
import type { PermissionKey } from "../modules/roles/permissions.js"
import { HttpError } from "./http-error.js"
import { PostgresRateLimitStore } from "./rate-limit-store.js"

export function isPrismaUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2002"
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  )
}

export function resolveKnownHttpError(
  error: unknown,
): { statusCode: number; message: string } | null {
  if (error instanceof HttpError) {
    return { statusCode: error.statusCode, message: error.message }
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return {
          statusCode: 409,
          message: "A record with this unique identifier already exists.",
        }
      case "P2003":
        return {
          statusCode: 400,
          message: "Referenced record was not found or cannot be linked.",
        }
      case "P2025":
        return {
          statusCode: 404,
          message: "Requested record no longer exists.",
        }
      case "P2028":
        return {
          statusCode: 503,
          message: "Database transaction timed out under load. Please retry.",
        }
    }
  }
  if (
    error &&
    typeof error === "object" &&
    "type" in error &&
    (error as { type?: unknown }).type === "entity.parse.failed"
  ) {
    return { statusCode: 400, message: "Malformed JSON request payload." }
  }
  if (
    error &&
    typeof error === "object" &&
    "type" in error &&
    (error as { type?: unknown }).type === "entity.too.large"
  ) {
    return { statusCode: 413, message: "Request payload exceeds the 1 MB limit." }
  }
  return null
}

export function createUserRateLimiter(params: {
  prefix: string
  windowMs: number
  limit: number
  message: string
}): RequestHandler {
  return rateLimit({
    windowMs: params.windowMs,
    limit: params.limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    passOnStoreError: true,
    store: new PostgresRateLimitStore({ prefix: `rl:user:${params.prefix}` }),
    skip: () => env.NODE_ENV === "test",
    keyGenerator: (req) =>
      req.authUser?.id
        ? `user:${req.authUser.id}`
        : ipKeyGenerator(req.ip ?? "127.0.0.1"),
    message: { error: params.message },
  })
}

export function handleRouteError(
  error: unknown,
  res: Response,
  next: NextFunction,
): void {
  const mapped = resolveKnownHttpError(error)
  if (mapped) {
    res.status(mapped.statusCode).json({ error: mapped.message })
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
