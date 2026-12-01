import type { Request, Response } from "express"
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
