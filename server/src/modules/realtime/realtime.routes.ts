import { type Request, type Response, Router } from "express"
import { requireAuth } from "../../middleware/require-auth.js"
import {
  registerRealtimeSubscriber,
  unregisterRealtimeSubscriber,
} from "./realtime.service.js"

export const realtimeRouter = Router()

realtimeRouter.get(
  "/stream",
  requireAuth,
  (req: Request, res: Response) => {
    res.status(200)
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8")
    res.setHeader("Cache-Control", "no-cache, no-transform")
    res.setHeader("Connection", "keep-alive")
    res.setHeader("X-Accel-Buffering", "no")
    res.flushHeaders?.()

    const subscriberId = registerRealtimeSubscriber({
      user: req.authUser!,
      res,
    })

    res.write(
      `data: ${JSON.stringify({
        channel: "system",
        type: "connected",
        ts: Date.now(),
      })}\n\n`,
    )

    req.on("close", () => {
      unregisterRealtimeSubscriber(subscriberId)
    })
  },
)
