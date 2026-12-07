import { createApp } from "./app.js"
import { env } from "./config/env.js"
import { disconnectDatabase } from "./lib/prisma.js"
import { purgeExpiredSessions } from "./modules/auth/auth.service.js"
import { stopRealtimeHeartbeat } from "./modules/realtime/realtime.service.js"

const app = createApp()

const server = app.listen(env.PORT, () => {
  console.log(
    `[algonauts-os] server listening on http://localhost:${env.PORT} (${env.NODE_ENV})`,
  )
  void purgeExpiredSessions().catch((err) => {
    console.warn("[algonauts-os] initial session cleanup skipped:", err)
  })
})

const sessionSweepTimer = setInterval(
  () => {
    void purgeExpiredSessions().catch((err) => {
      console.warn("[algonauts-os] periodic session cleanup skipped:", err)
    })
  },
  6 * 60 * 60 * 1000,
)
sessionSweepTimer.unref()

let shuttingDown = false

async function shutdown(signal: string) {
  if (shuttingDown) {
    return
  }
  shuttingDown = true
  console.log(`[algonauts-os] received ${signal}, shutting down...`)
  clearInterval(sessionSweepTimer)
  stopRealtimeHeartbeat()

  await new Promise<void>((resolve) => {
    server.close(() => resolve())
  })
  await disconnectDatabase()
  process.exit(0)
}

process.on("SIGINT", () => {
  void shutdown("SIGINT")
})

process.on("SIGTERM", () => {
  void shutdown("SIGTERM")
})
