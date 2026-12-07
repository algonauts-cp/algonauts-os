import crypto from "node:crypto"
import type { Response } from "express"
import type { AuthUser } from "../auth/auth.service.js"
import type { PermissionKey } from "../roles/permissions.js"

export type RealtimeChannel =
  | "academy"
  | "events"
  | "forms"
  | "execution"
  | "logistics"

export interface RealtimeEventPayload {
  channel: RealtimeChannel
  type: string
  payload?: Record<string, unknown>
  targetUserIds?: string[]
  requiredPermission?: PermissionKey
}

interface RealtimeSubscriber {
  id: string
  user: AuthUser
  res: Response
}

const subscribers = new Map<string, RealtimeSubscriber>()
let heartbeatTimer: NodeJS.Timeout | null = null

function ensureHeartbeatStarted(): void {
  if (heartbeatTimer) return
  heartbeatTimer = setInterval(() => {
    for (const [id, sub] of subscribers.entries()) {
      try {
        sub.res.write(": ping\n\n")
      } catch {
        subscribers.delete(id)
      }
    }
    if (subscribers.size === 0 && heartbeatTimer) {
      clearInterval(heartbeatTimer)
      heartbeatTimer = null
    }
  }, 25_000)
  heartbeatTimer.unref()
}

export function stopRealtimeHeartbeat(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
  for (const sub of subscribers.values()) {
    try {
      sub.res.end()
    } catch {
      // Ignore already-closed streams on shutdown
    }
  }
  subscribers.clear()
}

export function registerRealtimeSubscriber(params: {
  user: AuthUser
  res: Response
}): string {
  const id = crypto.randomUUID()
  subscribers.set(id, { id, user: params.user, res: params.res })
  ensureHeartbeatStarted()
  return id
}

export function unregisterRealtimeSubscriber(id: string): void {
  subscribers.delete(id)
  if (subscribers.size === 0 && heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

export function publishRealtimeEvent(event: RealtimeEventPayload): number {
  if (subscribers.size === 0) return 0

  const frame = `data: ${JSON.stringify({
    channel: event.channel,
    type: event.type,
    ...(event.payload ? { payload: event.payload } : {}),
    ts: Date.now(),
  })}\n\n`

  const targetSet = event.targetUserIds ? new Set(event.targetUserIds) : null
  let delivered = 0

  for (const [id, sub] of subscribers.entries()) {
    if (targetSet && !targetSet.has(sub.user.id)) {
      continue
    }
    if (
      event.requiredPermission &&
      !sub.user.isAdmin &&
      !sub.user.permissions.includes(event.requiredPermission)
    ) {
      continue
    }
    try {
      sub.res.write(frame)
      delivered += 1
    } catch {
      subscribers.delete(id)
    }
  }

  return delivered
}
