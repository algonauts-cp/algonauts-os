import type {
  ClientRateLimitInfo,
  IncrementResponse,
  Options,
  Store,
} from "express-rate-limit"
import type { PrismaClient } from "../generated/prisma/client.js"
import { getPrismaClient } from "./prisma.js"

const PRUNE_INTERVAL_MS = 5 * 60_000
let lastPrunedAtMs = 0

type RateLimitPrismaClient = Pick<
  PrismaClient,
  "$queryRaw" | "$executeRaw" | "rateLimitBucket"
>

/**
 * PostgreSQL-backed `express-rate-limit` store using `RateLimitBucket`.
 * Survives process restarts and synchronizes limits across horizontal instances.
 */
export class PostgresRateLimitStore implements Store {
  readonly localKeys = false
  readonly prefix: string
  private windowMs = 60_000
  private readonly getClient: () => RateLimitPrismaClient | null

  constructor(params: {
    prefix: string
    getClient?: () => RateLimitPrismaClient | null
  }) {
    this.prefix = params.prefix
    this.getClient = params.getClient ?? (() => getPrismaClient())
  }

  init(options: Options): void {
    this.windowMs = options.windowMs
  }

  private fullKey(key: string): string {
    return `${this.prefix}:${key}`
  }

  private maybePruneExpired(
    prisma: RateLimitPrismaClient,
    now: Date,
  ): void {
    const nowMs = now.getTime()
    if (nowMs - lastPrunedAtMs < PRUNE_INTERVAL_MS) {
      return
    }
    lastPrunedAtMs = nowMs
    if (typeof prisma.rateLimitBucket?.deleteMany === "function") {
      void prisma.rateLimitBucket
        .deleteMany({
          where: { resetTime: { lt: now } },
        })
        .catch(() => undefined)
    }
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const prisma = this.getClient()
    if (!prisma) {
      return undefined
    }
    const row = await prisma.rateLimitBucket.findUnique({
      where: { key: this.fullKey(key) },
    })
    if (!row) {
      return undefined
    }
    const resetTime =
      row.resetTime instanceof Date ? row.resetTime : new Date(row.resetTime)
    if (resetTime.getTime() <= Date.now()) {
      return undefined
    }
    return {
      totalHits: Number(row.hits),
      resetTime,
    }
  }

  async increment(key: string): Promise<IncrementResponse> {
    const prisma = this.getClient()
    if (!prisma || typeof prisma.$queryRaw !== "function") {
      throw new Error("PostgreSQL client unavailable for rate limiting.")
    }

    const now = new Date()
    const nextReset = new Date(now.getTime() + this.windowMs)
    const namespacedKey = this.fullKey(key)

    const rows = await prisma.$queryRaw<
      Array<{ hits: number | bigint; resetTime: Date | string }>
    >`
      INSERT INTO "RateLimitBucket" ("key", "hits", "resetTime")
      VALUES (${namespacedKey}, 1, ${nextReset})
      ON CONFLICT ("key") DO UPDATE
      SET
        "hits" = CASE
          WHEN "RateLimitBucket"."resetTime" <= ${now} THEN 1
          ELSE "RateLimitBucket"."hits" + 1
        END,
        "resetTime" = CASE
          WHEN "RateLimitBucket"."resetTime" <= ${now} THEN ${nextReset}
          ELSE "RateLimitBucket"."resetTime"
        END
      RETURNING "hits", "resetTime"
    `

    this.maybePruneExpired(prisma, now)

    const row = rows[0]
    if (!row) {
      return { totalHits: 1, resetTime: nextReset }
    }
    return {
      totalHits: Number(row.hits),
      resetTime:
        row.resetTime instanceof Date ? row.resetTime : new Date(row.resetTime),
    }
  }

  async decrement(key: string): Promise<void> {
    const prisma = this.getClient()
    if (!prisma || typeof prisma.$executeRaw !== "function") {
      return
    }
    const now = new Date()
    await prisma.$executeRaw`
      UPDATE "RateLimitBucket"
      SET "hits" = GREATEST(0, "hits" - 1)
      WHERE "key" = ${this.fullKey(key)} AND "resetTime" > ${now}
    `
  }

  async resetKey(key: string): Promise<void> {
    const prisma = this.getClient()
    if (!prisma) {
      return
    }
    await prisma.rateLimitBucket.deleteMany({
      where: { key: this.fullKey(key) },
    })
  }
}
