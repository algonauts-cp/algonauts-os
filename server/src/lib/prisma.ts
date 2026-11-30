import { PrismaPg } from "@prisma/adapter-pg"
import pg from "pg"
import { env } from "../config/env.js"
import { PrismaClient } from "../generated/prisma/client.js"

let pool: pg.Pool | null = null
let prismaClient: PrismaClient | null = null

export function getPrismaClient(): PrismaClient | null {
  if (!env.DATABASE_URL) {
    return null
  }

  if (!prismaClient) {
    pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    })
    const adapter = new PrismaPg(pool)
    prismaClient = new PrismaClient({ adapter })
  }

  return prismaClient
}

export function requirePrismaClient(): PrismaClient {
  const prisma = getPrismaClient()
  if (!prisma) {
    throw new Error("DATABASE_URL is not configured.")
  }
  return prisma
}

export type DatabaseHealth =
  | { status: "connected"; latencyMs: number }
  | { status: "not_configured"; message: string }
  | { status: "error"; message: string }

export async function checkDatabaseHealth(): Promise<DatabaseHealth> {
  const prisma = getPrismaClient()
  if (!prisma) {
    return {
      status: "not_configured",
      message: "Set DATABASE_URL in server/.env to connect Neon PostgreSQL.",
    }
  }

  const startedAt = performance.now()
  try {
    await prisma.$queryRaw`SELECT 1`
    return {
      status: "connected",
      latencyMs: Math.round(performance.now() - startedAt),
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Database connection failed"
    return {
      status: "error",
      message,
    }
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (prismaClient) {
    await prismaClient.$disconnect()
    prismaClient = null
  }
  if (pool) {
    await pool.end()
    pool = null
  }
}
