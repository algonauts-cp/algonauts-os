import { createApp } from "./app.js"
import { env } from "./config/env.js"
import { disconnectDatabase } from "./lib/prisma.js"

const app = createApp()

const server = app.listen(env.PORT, () => {
  console.log(
    `[algonauts-os] server listening on http://localhost:${env.PORT} (${env.NODE_ENV})`,
  )
})

let shuttingDown = false

async function shutdown(signal: string) {
  if (shuttingDown) {
    return
  }
  shuttingDown = true
  console.log(`[algonauts-os] received ${signal}, shutting down...`)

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
