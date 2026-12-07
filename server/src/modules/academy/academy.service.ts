import { z } from "zod"
import {
  ContestParticipationSource,
  ContestPlatform,
  ContestProblemSolveState,
  ContestStatus,
  type Prisma,
  SkillNodeProgressStatus,
  SkillProblemPlatform,
  SlackDispatchKind,
} from "../../generated/prisma/client.js"
import { env } from "../../config/env.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { buildCsvDocument } from "../members/csv.js"
import { dispatchTextToSlackChannels } from "../slack/slack.service.js"
import {
  fetchCodeforcesAcceptedSubmissions,
  fetchCodeforcesContestStandings,
  fetchCodeforcesHandleActivity,
  fetchCodeforcesUserInfos,
  sleep,
} from "./codeforces-client.js"
import {
  canManageCurriculum,
  normalizeCfProblemCode,
  recomputeStoredNodeProgress,
} from "./skill-tree.service.js"

const SELF_SYNC_COOLDOWN_MS = 120_000

const optionalUrlSchema = z
  .string()
  .trim()
  .max(400)
  .refine(
    (val) => {
      if (!val) {
        return true
      }
      try {
        const parsed = new URL(val)
        return parsed.protocol === "https:" || parsed.protocol === "http:"
      } catch {
        return false
      }
    },
    "Enter a valid http:// or https:// URL.",
  )
  .optional()
  .nullable()

export const createContestSchema = z.object({
  title: z.string().trim().min(2, "Contest title is required.").max(140),
  platform: z
    .enum([
      ContestPlatform.CODEFORCES,
      ContestPlatform.VJUDGE,
      ContestPlatform.LEETCODE,
      ContestPlatform.ATCODER,
      ContestPlatform.CODECHEF,
      ContestPlatform.OTHER,
    ])
    .default(ContestPlatform.CODEFORCES),
  externalContestId: z.string().trim().max(40).optional().nullable(),
  contestUrl: optionalUrlSchema,
  editorialUrl: optionalUrlSchema,
  divisionOrTrack: z.string().trim().max(80).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  startsAt: z.string().trim().min(1, "Start time is required."),
  endsAt: z.string().trim().min(1, "End time is required."),
  timezone: z.string().trim().min(2).max(64).default("Asia/Kolkata"),
  status: z
    .enum([
      ContestStatus.UPCOMING,
      ContestStatus.LIVE,
      ContestStatus.COMPLETED,
    ])
    .optional(),
  targetYears: z
    .array(z.number().int().min(2020).max(2035))
    .max(10)
    .optional()
    .default([]),
  problemCount: z.number().int().min(1).max(50).optional().nullable(),
})

export const updateContestSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  platform: z
    .enum([
      ContestPlatform.CODEFORCES,
      ContestPlatform.VJUDGE,
      ContestPlatform.LEETCODE,
      ContestPlatform.ATCODER,
      ContestPlatform.CODECHEF,
      ContestPlatform.OTHER,
    ])
    .optional(),
  externalContestId: z.string().trim().max(40).optional().nullable(),
  contestUrl: optionalUrlSchema,
  editorialUrl: optionalUrlSchema,
  divisionOrTrack: z.string().trim().max(80).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  startsAt: z.string().trim().min(1).optional(),
  endsAt: z.string().trim().min(1).optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  status: z
    .enum([
      ContestStatus.UPCOMING,
      ContestStatus.LIVE,
      ContestStatus.COMPLETED,
      ContestStatus.CANCELLED,
    ])
    .optional(),
  targetYears: z
    .array(z.number().int().min(2020).max(2035))
    .max(10)
    .optional(),
  problemCount: z.number().int().min(1).max(50).optional().nullable(),
})

export const syncActivitySchema = z.object({
  graduationYear: z.number().int().min(2020).max(2035).optional().nullable(),
  userId: z.string().trim().min(1).optional().nullable(),
  limit: z.number().int().min(1).max(25).optional().default(15),
})

export const upsertParticipationSchema = z.object({
  updates: z
    .array(
      z.object({
        userId: z.string().trim().min(1),
        participated: z.boolean().default(true),
        problemsSolved: z.number().int().min(0).max(100),
        upsolvedCount: z.number().int().min(0).max(100).default(0),
        rank: z.number().int().min(1).max(500000).optional().nullable(),
        ratingDelta: z.number().int().min(-1500).max(1500).optional().nullable(),
      }),
    )
    .min(1, "Provide at least one participant update.")
    .max(250),
})

export const announceContestSchema = z.object({
  channelIds: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one Slack channel.")
    .max(20),
  customNote: z.string().trim().max(1000).optional().nullable(),
  includeTopPerformers: z.boolean().optional().default(true),
})

function validateTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date())
    return timeZone
  } catch {
    throw new HttpError(400, `Invalid timezone: ${timeZone}`)
  }
}

function parseContestRange(startsAtRaw: string, endsAtRaw: string) {
  const startsAt = new Date(startsAtRaw)
  const endsAt = new Date(endsAtRaw)
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    throw new HttpError(400, "Enter valid contest start and end timestamps.")
  }
  if (endsAt <= startsAt) {
    throw new HttpError(400, "Contest end time must be after start time.")
  }
  return { startsAt, endsAt }
}

function formatContestWindowText(
  startsAt: Date,
  endsAt: Date,
  timezone: string,
): string {
  try {
    const startFmt = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    }).format(startsAt)
    const endFmt = new Intl.DateTimeFormat("en-IN", {
      timeStyle: "short",
      timeZone: timezone,
    }).format(endsAt)
    return `${startFmt} – ${endFmt} (${timezone})`
  } catch {
    return `${startsAt.toISOString()} – ${endsAt.toISOString()}`
  }
}

export const tagContestProblemSchema = z.object({
  skillNodeId: z.string().trim().min(1).nullable(),
  addToWorkbook: z.boolean().optional().default(false),
})

export const addManualContestProblemSchema = z.object({
  indexLabel: z.string().trim().min(1).max(16),
  title: z.string().trim().min(1).max(180),
  rating: z.number().int().min(400).max(4500).optional().nullable(),
  problemUrl: optionalUrlSchema,
  skillNodeId: z.string().trim().min(1).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
})

export async function getAcademyLeaderboard(params: {
  graduationYear?: number | null
  batch?: string | null
  sort?: string
  search?: string
  unratedOnly?: boolean
}) {
  const prisma = requirePrismaClient()
  const [users, skillProgressGroups] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        graduationYear: true,
        batch: true,
        cfHandle: true,
        codeforcesProfile: true,
        contestParticipations: {
          where: { participated: true },
          select: { id: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.memberSkillNodeProgress.groupBy({
      by: ["userId", "status"],
      where: {
        status: {
          in: [
            SkillNodeProgressStatus.COMPLETED,
            SkillNodeProgressStatus.IN_PROGRESS,
          ],
        },
      },
      _count: { _all: true },
    }),
  ])

  const masteredByUserId = new Map<string, number>()
  const activeByUserId = new Map<string, number>()
  for (const row of skillProgressGroups) {
    if (row.status === SkillNodeProgressStatus.COMPLETED) {
      masteredByUserId.set(row.userId, row._count._all)
    } else if (row.status === SkillNodeProgressStatus.IN_PROGRESS) {
      activeByUserId.set(row.userId, row._count._all)
    }
  }

  const yearSet = new Set<number>()
  const batchSet = new Set<string>()
  const yearAggMap = new Map<
    number | null,
    {
      graduationYear: number | null
      memberCount: number
      linkedCount: number
      ratedCount: number
      ratingSum: number
      maxRating: number | null
      totalSolved30d: number
    }
  >()

  let linkedHandlesCount = 0
  let syncedRatingsCount = 0
  let ratedMembersCount = 0
  let ratingSum = 0
  let highestRating: number | null = null
  let totalSolved7d = 0
  let totalSolved30d = 0
  let lastGlobalRatingsSyncAt: Date | null = null
  let lastActivitySyncAt: Date | null = null

  const allEntries = users.map((user) => {
    if (user.graduationYear !== null) {
      yearSet.add(user.graduationYear)
    }
    if (user.batch) {
      batchSet.add(user.batch)
    }

    const cfHandle = user.cfHandle?.trim() || null
    const freshProfile =
      user.codeforcesProfile &&
      cfHandle &&
      user.codeforcesProfile.handle.toLowerCase() === cfHandle.toLowerCase()
        ? user.codeforcesProfile
        : null

    if (cfHandle) {
      linkedHandlesCount += 1
    }
    if (freshProfile?.ratingsSyncedAt) {
      syncedRatingsCount += 1
      if (
        !lastGlobalRatingsSyncAt ||
        freshProfile.ratingsSyncedAt > lastGlobalRatingsSyncAt
      ) {
        lastGlobalRatingsSyncAt = freshProfile.ratingsSyncedAt
      }
    }
    if (freshProfile?.activitySyncedAt) {
      if (
        !lastActivitySyncAt ||
        freshProfile.activitySyncedAt > lastActivitySyncAt
      ) {
        lastActivitySyncAt = freshProfile.activitySyncedAt
      }
    }

    const rating = freshProfile?.rating ?? null
    if (rating !== null) {
      ratedMembersCount += 1
      ratingSum += rating
      highestRating =
        highestRating === null ? rating : Math.max(highestRating, rating)
    }
    if (freshProfile) {
      totalSolved7d += freshProfile.problemsSolved7d
      totalSolved30d += freshProfile.problemsSolved30d
    }

    const bucketKey = user.graduationYear ?? null
    const bucket = yearAggMap.get(bucketKey) ?? {
      graduationYear: bucketKey,
      memberCount: 0,
      linkedCount: 0,
      ratedCount: 0,
      ratingSum: 0,
      maxRating: null,
      totalSolved30d: 0,
    }
    bucket.memberCount += 1
    if (cfHandle) {
      bucket.linkedCount += 1
    }
    if (rating !== null) {
      bucket.ratedCount += 1
      bucket.ratingSum += rating
      bucket.maxRating =
        bucket.maxRating === null ? rating : Math.max(bucket.maxRating, rating)
    }
    if (freshProfile) {
      bucket.totalSolved30d += freshProfile.problemsSolved30d
    }
    yearAggMap.set(bucketKey, bucket)

    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      graduationYear: user.graduationYear,
      batch: user.batch,
      cfHandle,
      clubContestsParticipated: user.contestParticipations.length,
      masteredTopicsCount: masteredByUserId.get(user.id) ?? 0,
      activeTopicsCount: activeByUserId.get(user.id) ?? 0,
      cfProfile: freshProfile
        ? {
            rating: freshProfile.rating,
            maxRating: freshProfile.maxRating,
            rankTitle: freshProfile.rankTitle,
            maxRankTitle: freshProfile.maxRankTitle,
            ratingDelta30d: freshProfile.ratingDelta30d,
            problemsSolvedTotal: freshProfile.problemsSolvedTotal,
            problemsSolved7d: freshProfile.problemsSolved7d,
            problemsSolved30d: freshProfile.problemsSolved30d,
            recentRatedContests: freshProfile.recentRatedContests,
            lastOnlineAt: freshProfile.lastOnlineAt
              ? freshProfile.lastOnlineAt.toISOString()
              : null,
            lastSubmissionAt: freshProfile.lastSubmissionAt
              ? freshProfile.lastSubmissionAt.toISOString()
              : null,
            ratingsSyncedAt: freshProfile.ratingsSyncedAt
              ? freshProfile.ratingsSyncedAt.toISOString()
              : null,
            activitySyncedAt: freshProfile.activitySyncedAt
              ? freshProfile.activitySyncedAt.toISOString()
              : null,
            syncError: freshProfile.syncError,
          }
        : null,
    }
  })

  const searchLower = params.search?.trim().toLowerCase() ?? ""
  const filtered = allEntries.filter((entry) => {
    if (
      params.graduationYear !== undefined &&
      params.graduationYear !== null &&
      entry.graduationYear !== params.graduationYear
    ) {
      return false
    }
    if (params.batch && entry.batch !== params.batch) {
      return false
    }
    if (params.unratedOnly && entry.cfProfile?.rating != null) {
      return false
    }
    if (searchLower) {
      const hit =
        entry.name.toLowerCase().includes(searchLower) ||
        entry.email.toLowerCase().includes(searchLower) ||
        (entry.cfHandle ?? "").toLowerCase().includes(searchLower)
      if (!hit) {
        return false
      }
    }
    return true
  })

  const sortKey = params.sort ?? "rating"
  filtered.sort((a, b) => {
    if (sortKey === "maxRating") {
      const diff = (b.cfProfile?.maxRating ?? -1) - (a.cfProfile?.maxRating ?? -1)
      if (diff !== 0) return diff
    } else if (sortKey === "solved7d") {
      const diff =
        (b.cfProfile?.problemsSolved7d ?? -1) -
        (a.cfProfile?.problemsSolved7d ?? -1)
      if (diff !== 0) return diff
    } else if (sortKey === "mastered") {
      const diff = b.masteredTopicsCount - a.masteredTopicsCount
      if (diff !== 0) return diff
    } else if (sortKey === "solved30d") {
      const diff =
        (b.cfProfile?.problemsSolved30d ?? -1) -
        (a.cfProfile?.problemsSolved30d ?? -1)
      if (diff !== 0) return diff
    } else if (sortKey === "delta30d") {
      const diff =
        (b.cfProfile?.ratingDelta30d ?? -9999) -
        (a.cfProfile?.ratingDelta30d ?? -9999)
      if (diff !== 0) return diff
    } else if (sortKey === "contests") {
      const diff = b.clubContestsParticipated - a.clubContestsParticipated
      if (diff !== 0) return diff
    } else {
      const diff = (b.cfProfile?.rating ?? -1) - (a.cfProfile?.rating ?? -1)
      if (diff !== 0) return diff
    }
    if (Boolean(b.cfHandle) !== Boolean(a.cfHandle)) {
      return b.cfHandle ? 1 : -1
    }
    return a.name.localeCompare(b.name)
  })

  const yearBreakdown = Array.from(yearAggMap.values())
    .map((item) => ({
      graduationYear: item.graduationYear,
      memberCount: item.memberCount,
      linkedCount: item.linkedCount,
      ratedCount: item.ratedCount,
      avgRating:
        item.ratedCount > 0 ? Math.round(item.ratingSum / item.ratedCount) : null,
      maxRating: item.maxRating,
      totalSolved30d: item.totalSolved30d,
    }))
    .sort((a, b) => {
      if (a.graduationYear === null) return 1
      if (b.graduationYear === null) return -1
      return b.graduationYear - a.graduationYear
    })

  return {
    leaderboard: filtered,
    summary: {
      totalActiveMembers: users.length,
      linkedHandlesCount,
      syncedRatingsCount,
      ratedMembersCount,
      avgRating:
        ratedMembersCount > 0 ? Math.round(ratingSum / ratedMembersCount) : null,
      highestRating,
      totalSolved7d,
      totalSolved30d,
      lastGlobalRatingsSyncAt: lastGlobalRatingsSyncAt
        ? (lastGlobalRatingsSyncAt as Date).toISOString()
        : null,
      lastActivitySyncAt: lastActivitySyncAt
        ? (lastActivitySyncAt as Date).toISOString()
        : null,
      cronConfigured: Boolean(env.CRON_SECRET),
    },
    yearBreakdown,
    availableYears: Array.from(yearSet).sort((a, b) => b - a),
    availableBatches: Array.from(batchSet).sort(),
  }
}

export async function syncCodeforcesRatings(params?: {
  actor?: AuthUser | null
}) {
  const prisma = requirePrismaClient()
  const members = await prisma.user.findMany({
    where: {
      isActive: true,
      cfHandle: { not: null },
    },
    select: { id: true, name: true, cfHandle: true },
  })

  const validMembers = members.filter(
    (m): m is typeof m & { cfHandle: string } => Boolean(m.cfHandle?.trim()),
  )
  if (validMembers.length === 0) {
    return {
      totalHandles: 0,
      syncedCount: 0,
      errorCount: 0,
      errors: [] as Array<{ userId: string; handle: string; error: string }>,
    }
  }

  const { profilesByLowerHandle, errorsByLowerHandle } =
    await fetchCodeforcesUserInfos(validMembers.map((m) => m.cfHandle.trim()))

  const now = new Date()
  let syncedCount = 0
  const errors: Array<{ userId: string; handle: string; error: string }> = []

  for (const member of validMembers) {
    const cleanHandle = member.cfHandle.trim()
    const lower = cleanHandle.toLowerCase()
    const info = profilesByLowerHandle.get(lower)
    const errMsg = errorsByLowerHandle.get(lower) ?? null

    if (info) {
      await prisma.codeforcesProfile.upsert({
        where: { userId: member.id },
        create: {
          userId: member.id,
          handle: info.handle,
          rating: info.rating,
          maxRating: info.maxRating,
          rankTitle: info.rankTitle,
          maxRankTitle: info.maxRankTitle,
          lastOnlineAt: info.lastOnlineAt,
          ratingsSyncedAt: now,
          syncError: null,
        },
        update: {
          handle: info.handle,
          rating: info.rating,
          maxRating: info.maxRating,
          rankTitle: info.rankTitle,
          maxRankTitle: info.maxRankTitle,
          lastOnlineAt: info.lastOnlineAt,
          ratingsSyncedAt: now,
          syncError: null,
        },
      })
      syncedCount += 1
    } else {
      const errorText = errMsg ?? "Handle not returned by Codeforces API."
      errors.push({ userId: member.id, handle: cleanHandle, error: errorText })
      await prisma.codeforcesProfile.upsert({
        where: { userId: member.id },
        create: {
          userId: member.id,
          handle: cleanHandle,
          ratingsSyncedAt: now,
          syncError: errorText,
        },
        update: {
          handle: cleanHandle,
          ratingsSyncedAt: now,
          syncError: errorText,
        },
      })
    }
  }

  await prisma.auditLog.create({
    data: {
      actorUserId: params?.actor?.id ?? null,
      action: "ACADEMY_CF_RATINGS_SYNCED",
      metadata: {
        triggeredBy: params?.actor ? "manual" : "cron",
        totalHandles: validMembers.length,
        syncedCount,
        errorCount: errors.length,
      },
    },
  })

  return {
    totalHandles: validMembers.length,
    syncedCount,
    errorCount: errors.length,
    errors: errors.slice(0, 20),
  }
}

export async function syncCodeforcesActivityBatch(params?: {
  actor?: AuthUser | null
  input?: z.infer<typeof syncActivitySchema>
}) {
  const prisma = requirePrismaClient()
  const input = params?.input ?? { limit: 15 }

  const members = await prisma.user.findMany({
    where: {
      isActive: true,
      cfHandle: { not: null },
      ...(input.graduationYear !== undefined && input.graduationYear !== null
        ? { graduationYear: input.graduationYear }
        : {}),
      ...(input.userId ? { id: input.userId } : {}),
    },
    select: {
      id: true,
      name: true,
      cfHandle: true,
      codeforcesProfile: {
        select: { activitySyncedAt: true },
      },
    },
  })

  const candidates = members
    .filter((m): m is typeof m & { cfHandle: string } =>
      Boolean(m.cfHandle?.trim()),
    )
    .sort((a, b) => {
      const aTime = a.codeforcesProfile?.activitySyncedAt?.getTime() ?? 0
      const bTime = b.codeforcesProfile?.activitySyncedAt?.getTime() ?? 0
      return aTime - bTime
    })
    .slice(0, input.limit)

  const results: Array<{
    userId: string
    name: string
    handle: string
    status: "synced" | "failed"
    problemsSolved30d?: number
    error?: string
  }> = []

  for (let i = 0; i < candidates.length; i += 1) {
    if (i > 0) {
      await sleep(260)
    }
    const candidate = candidates[i]
    const cleanHandle = candidate.cfHandle.trim()
    const now = new Date()

    try {
      const activity = await fetchCodeforcesHandleActivity(cleanHandle)
      await prisma.codeforcesProfile.upsert({
        where: { userId: candidate.id },
        create: {
          userId: candidate.id,
          handle: activity.handle,
          ratingDelta30d: activity.ratingDelta30d,
          recentRatedContests: activity.recentRatedContests,
          problemsSolvedTotal: activity.problemsSolvedTotal,
          problemsSolved7d: activity.problemsSolved7d,
          problemsSolved30d: activity.problemsSolved30d,
          lastSubmissionAt: activity.lastSubmissionAt,
          activitySyncedAt: now,
          syncError: null,
        },
        update: {
          handle: activity.handle,
          ratingDelta30d: activity.ratingDelta30d,
          recentRatedContests: activity.recentRatedContests,
          problemsSolvedTotal: activity.problemsSolvedTotal,
          problemsSolved7d: activity.problemsSolved7d,
          problemsSolved30d: activity.problemsSolved30d,
          lastSubmissionAt: activity.lastSubmissionAt,
          activitySyncedAt: now,
          syncError: null,
        },
      })
      results.push({
        userId: candidate.id,
        name: candidate.name,
        handle: activity.handle,
        status: "synced",
        problemsSolved30d: activity.problemsSolved30d,
      })
    } catch (error) {
      const errorText =
        error instanceof Error ? error.message : "Codeforces sync failed"
      await prisma.codeforcesProfile.upsert({
        where: { userId: candidate.id },
        create: {
          userId: candidate.id,
          handle: cleanHandle,
          activitySyncedAt: now,
          syncError: errorText,
        },
        update: {
          activitySyncedAt: now,
          syncError: errorText,
        },
      })
      results.push({
        userId: candidate.id,
        name: candidate.name,
        handle: cleanHandle,
        status: "failed",
        error: errorText,
      })
    }
  }

  const syncedCount = results.filter((r) => r.status === "synced").length
  const errorCount = results.length - syncedCount

  await prisma.auditLog.create({
    data: {
      actorUserId: params?.actor?.id ?? null,
      action: "ACADEMY_CF_ACTIVITY_SYNCED",
      metadata: {
        triggeredBy: params?.actor ? "manual" : "cron",
        attemptedCount: results.length,
        syncedCount,
        errorCount,
      },
    },
  })

  return {
    attemptedCount: results.length,
    syncedCount,
    errorCount,
    results,
  }
}

export async function syncSelfCodeforcesStats(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const user = await prisma.user.findUnique({
    where: { id: actor.id },
    select: {
      id: true,
      cfHandle: true,
      codeforcesProfile: true,
    },
  })

  if (!user || !user.cfHandle?.trim()) {
    throw new HttpError(
      400,
      "Add your Codeforces handle under My Profile before refreshing stats.",
    )
  }

  const cleanHandle = user.cfHandle.trim()
  const hasManageAccess =
    actor.isAdmin || actor.permissions.includes("academy:manage_contests")
  if (!hasManageAccess && user.codeforcesProfile?.activitySyncedAt) {
    const elapsed =
      Date.now() - user.codeforcesProfile.activitySyncedAt.getTime()
    if (elapsed < SELF_SYNC_COOLDOWN_MS) {
      throw new HttpError(
        429,
        "Codeforces stats were synced recently. Wait 2 minutes before refreshing again.",
      )
    }
  }

  const [{ profilesByLowerHandle, errorsByLowerHandle }, activity] =
    await Promise.all([
      fetchCodeforcesUserInfos([cleanHandle]),
      fetchCodeforcesHandleActivity(cleanHandle),
    ])

  const info = profilesByLowerHandle.get(cleanHandle.toLowerCase())
  const infoError = errorsByLowerHandle.get(cleanHandle.toLowerCase())
  if (!info) {
    throw new HttpError(
      400,
      infoError ?? `Codeforces handle "${cleanHandle}" was not found.`,
    )
  }

  const now = new Date()
  const profile = await prisma.codeforcesProfile.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      handle: info.handle,
      rating: info.rating,
      maxRating: info.maxRating,
      rankTitle: info.rankTitle,
      maxRankTitle: info.maxRankTitle,
      lastOnlineAt: info.lastOnlineAt,
      ratingDelta30d: activity.ratingDelta30d,
      recentRatedContests: activity.recentRatedContests,
      problemsSolvedTotal: activity.problemsSolvedTotal,
      problemsSolved7d: activity.problemsSolved7d,
      problemsSolved30d: activity.problemsSolved30d,
      lastSubmissionAt: activity.lastSubmissionAt,
      ratingsSyncedAt: now,
      activitySyncedAt: now,
      syncError: null,
    },
    update: {
      handle: info.handle,
      rating: info.rating,
      maxRating: info.maxRating,
      rankTitle: info.rankTitle,
      maxRankTitle: info.maxRankTitle,
      lastOnlineAt: info.lastOnlineAt,
      ratingDelta30d: activity.ratingDelta30d,
      recentRatedContests: activity.recentRatedContests,
      problemsSolvedTotal: activity.problemsSolvedTotal,
      problemsSolved7d: activity.problemsSolved7d,
      problemsSolved30d: activity.problemsSolved30d,
      lastSubmissionAt: activity.lastSubmissionAt,
      ratingsSyncedAt: now,
      activitySyncedAt: now,
      syncError: null,
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: actor.id,
      action: "ACADEMY_CF_SELF_SYNCED",
      metadata: { handle: profile.handle, rating: profile.rating },
    },
  })

  return { profile }
}

export async function runCodeforcesCronSync(actor?: AuthUser | null) {
  const ratings = await syncCodeforcesRatings({ actor: actor ?? null })
  const activity = await syncCodeforcesActivityBatch({
    actor: actor ?? null,
    input: { limit: 12 },
  })
  const prisma = requirePrismaClient()
  const now = new Date()
  await Promise.allSettled([
    prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.oAuthConsumedNonce.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.rateLimitBucket.deleteMany({ where: { resetTime: { lt: now } } }),
  ])
  return {
    checkedAt: now.toISOString(),
    ratings,
    activity,
  }
}

const contestInclude = {
  createdBy: {
    select: { id: true, name: true, email: true },
  },
  problems: {
    include: {
      skillNode: {
        select: { id: true, slug: true, title: true, tier: true },
      },
      progresses: {
        select: {
          userId: true,
          state: true,
          solvedAt: true,
          source: true,
        },
      },
    },
    orderBy: [{ sortOrder: "asc" as const }, { indexLabel: "asc" as const }],
  },
  participations: {
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          graduationYear: true,
          batch: true,
          cfHandle: true,
        },
      },
    },
    orderBy: [
      { participated: "desc" as const },
      { problemsSolved: "desc" as const },
      { rank: "asc" as const },
      { user: { name: "asc" as const } },
    ],
  },
} satisfies Prisma.AcademyContestInclude

type ContestWithRelations = Prisma.AcademyContestGetPayload<{
  include: typeof contestInclude
}>

function formatContestRecord(contest: ContestWithRelations, actorId: string) {
  let participatedCount = 0
  let totalProblemsSolved = 0
  let totalUpsolved = 0
  let myParticipation: {
    participated: boolean
    problemsSolved: number
    upsolvedCount: number
    rank: number | null
    ratingDelta: number | null
    source: ContestParticipationSource
  } | null = null

  const participations = contest.participations.map((row) => {
    if (row.participated) {
      participatedCount += 1
    }
    totalProblemsSolved += row.problemsSolved
    totalUpsolved += row.upsolvedCount

    if (row.userId === actorId) {
      myParticipation = {
        participated: row.participated,
        problemsSolved: row.problemsSolved,
        upsolvedCount: row.upsolvedCount,
        rank: row.rank,
        ratingDelta: row.ratingDelta,
        source: row.source,
      }
    }

    return {
      userId: row.userId,
      name: row.user.name,
      email: row.user.email,
      graduationYear: row.user.graduationYear,
      batch: row.user.batch,
      cfHandle: row.user.cfHandle,
      participated: row.participated,
      problemsSolved: row.problemsSolved,
      upsolvedCount: row.upsolvedCount,
      rank: row.rank,
      ratingDelta: row.ratingDelta,
      source: row.source,
    }
  })

  const formattedProblems = contest.problems.map((prob) => {
    let liveSolvedCount = 0
    let upsolvedCount = 0
    let viewerState: ContestProblemSolveState = ContestProblemSolveState.UNSOLVED
    for (const prog of prob.progresses) {
      if (prog.state === ContestProblemSolveState.SOLVED_LIVE) {
        liveSolvedCount += 1
      } else if (prog.state === ContestProblemSolveState.UPSOLVED) {
        upsolvedCount += 1
      }
      if (prog.userId === actorId) {
        viewerState = prog.state
      }
    }
    const tags = Array.isArray(prob.tags)
      ? prob.tags.filter((t): t is string => typeof t === "string")
      : []

    return {
      id: prob.id,
      indexLabel: prob.indexLabel,
      title: prob.title,
      rating: prob.rating,
      cfContestId: prob.cfContestId,
      cfProblemIndex: prob.cfProblemIndex,
      problemUrl: prob.problemUrl,
      tags,
      skillNode: prob.skillNode,
      liveSolvedCount,
      upsolvedCount,
      viewerState,
    }
  })

  return {
    id: contest.id,
    title: contest.title,
    platform: contest.platform,
    externalContestId: contest.externalContestId,
    contestUrl: contest.contestUrl,
    editorialUrl: contest.editorialUrl,
    divisionOrTrack: contest.divisionOrTrack,
    description: contest.description,
    startsAt: contest.startsAt.toISOString(),
    endsAt: contest.endsAt.toISOString(),
    timezone: contest.timezone,
    status: contest.status,
    targetYears: contest.targetYears,
    problemCount: contest.problemCount,
    createdBy: contest.createdBy,
    lastCfSyncAt: contest.lastCfSyncAt
      ? contest.lastCfSyncAt.toISOString()
      : null,
    lastCfSyncError: contest.lastCfSyncError,
    createdAt: contest.createdAt.toISOString(),
    updatedAt: contest.updatedAt.toISOString(),
    myParticipation,
    counts: {
      recordedRows: participations.length,
      participatedCount,
      totalProblemsSolved,
      totalUpsolved,
    },
    problems: formattedProblems,
    participations,
  }
}

export async function listAcademyOptions() {
  const prisma = requirePrismaClient()
  const [members, channels, skillNodes] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        email: true,
        graduationYear: true,
        batch: true,
        cfHandle: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.slackChannel.findMany({
      where: { isActive: true, workspace: { isActive: true } },
      include: {
        workspace: { select: { id: true, name: true, kind: true } },
      },
      orderBy: [{ workspace: { kind: "asc" } }, { name: "asc" }],
    }),
    prisma.skillNode.findMany({
      where: { isPublished: true },
      select: { id: true, title: true, category: true, tier: true },
      orderBy: [{ tier: "asc" }, { title: "asc" }],
    }),
  ])

  const yearSet = new Set<number>()
  for (const m of members) {
    if (m.graduationYear !== null) {
      yearSet.add(m.graduationYear)
    }
  }

  return {
    members,
    availableYears: Array.from(yearSet).sort((a, b) => b - a),
    slackChannels: channels.map((c) => ({
      id: c.id,
      name: c.name,
      workspaceId: c.workspace.id,
      workspaceName: c.workspace.name,
      workspaceKind: c.workspace.kind,
    })),
    skillNodes,
  }
}

export async function listAcademyContests(params: {
  actor: AuthUser
  filter?: string
}) {
  const prisma = requirePrismaClient()
  const filter = params.filter ?? "all"

  const where: Prisma.AcademyContestWhereInput =
    filter === "upcoming"
      ? { status: { in: [ContestStatus.UPCOMING, ContestStatus.LIVE] } }
      : filter === "completed"
        ? { status: ContestStatus.COMPLETED }
        : {}

  const orderBy: Prisma.AcademyContestOrderByWithRelationInput =
    filter === "upcoming" ? { startsAt: "asc" } : { startsAt: "desc" }

  const rows = await prisma.academyContest.findMany({
    where,
    include: contestInclude,
    orderBy,
    take: 100,
  })

  return {
    contests: rows.map((row) => formatContestRecord(row, params.actor.id)),
  }
}

export async function createAcademyContest(params: {
  actor: AuthUser
  input: z.infer<typeof createContestSchema>
}) {
  const timezone = validateTimeZone(params.input.timezone)
  const { startsAt, endsAt } = parseContestRange(
    params.input.startsAt,
    params.input.endsAt,
  )
  const prisma = requirePrismaClient()

  const now = new Date()
  const derivedStatus =
    params.input.status ??
    (endsAt < now
      ? ContestStatus.COMPLETED
      : startsAt <= now
        ? ContestStatus.LIVE
        : ContestStatus.UPCOMING)

  const targetYears = Array.from(new Set(params.input.targetYears)).sort(
    (a, b) => a - b,
  )

  const created = await prisma.academyContest.create({
    data: {
      title: params.input.title,
      platform: params.input.platform,
      externalContestId: params.input.externalContestId?.trim() || null,
      contestUrl: params.input.contestUrl?.trim() || null,
      editorialUrl: params.input.editorialUrl?.trim() || null,
      divisionOrTrack: params.input.divisionOrTrack?.trim() || null,
      description: params.input.description?.trim() || null,
      startsAt,
      endsAt,
      timezone,
      status: derivedStatus,
      targetYears,
      problemCount: params.input.problemCount ?? null,
      createdByUserId: params.actor.id,
    },
    include: contestInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "ACADEMY_CONTEST_CREATED",
      metadata: {
        contestId: created.id,
        title: created.title,
        platform: created.platform,
      },
    },
  })

  return {
    contest: formatContestRecord(created, params.actor.id),
  }
}

export async function updateAcademyContest(params: {
  actor: AuthUser
  contestId: string
  input: z.infer<typeof updateContestSchema>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.academyContest.findUnique({
    where: { id: params.contestId },
  })
  if (!existing) {
    throw new HttpError(404, "Contest not found.")
  }

  const timezone = params.input.timezone
    ? validateTimeZone(params.input.timezone)
    : existing.timezone

  const range =
    params.input.startsAt || params.input.endsAt
      ? parseContestRange(
          params.input.startsAt ?? existing.startsAt.toISOString(),
          params.input.endsAt ?? existing.endsAt.toISOString(),
        )
      : { startsAt: existing.startsAt, endsAt: existing.endsAt }

  const updated = await prisma.academyContest.update({
    where: { id: existing.id },
    data: {
      ...(params.input.title !== undefined ? { title: params.input.title } : {}),
      ...(params.input.platform !== undefined
        ? { platform: params.input.platform }
        : {}),
      ...(params.input.externalContestId !== undefined
        ? {
            externalContestId:
              params.input.externalContestId?.trim() || null,
          }
        : {}),
      ...(params.input.contestUrl !== undefined
        ? { contestUrl: params.input.contestUrl?.trim() || null }
        : {}),
      ...(params.input.editorialUrl !== undefined
        ? { editorialUrl: params.input.editorialUrl?.trim() || null }
        : {}),
      ...(params.input.divisionOrTrack !== undefined
        ? { divisionOrTrack: params.input.divisionOrTrack?.trim() || null }
        : {}),
      ...(params.input.description !== undefined
        ? { description: params.input.description?.trim() || null }
        : {}),
      startsAt: range.startsAt,
      endsAt: range.endsAt,
      timezone,
      ...(params.input.status !== undefined
        ? { status: params.input.status }
        : {}),
      ...(params.input.targetYears !== undefined
        ? {
            targetYears: Array.from(new Set(params.input.targetYears)).sort(
              (a, b) => a - b,
            ),
          }
        : {}),
      ...(params.input.problemCount !== undefined
        ? { problemCount: params.input.problemCount }
        : {}),
    },
    include: contestInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action:
        params.input.status === ContestStatus.CANCELLED
          ? "ACADEMY_CONTEST_CANCELLED"
          : "ACADEMY_CONTEST_UPDATED",
      metadata: {
        contestId: updated.id,
        title: updated.title,
        status: updated.status,
      },
    },
  })

  return {
    contest: formatContestRecord(updated, params.actor.id),
  }
}

export async function deleteAcademyContest(params: {
  actor: AuthUser
  contestId: string
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.academyContest.findUnique({
    where: { id: params.contestId },
    select: { id: true, title: true, platform: true, status: true },
  })
  if (!existing) {
    throw new HttpError(404, "Contest not found.")
  }

  await prisma.$transaction(async (tx) => {
    await tx.academyContest.delete({
      where: { id: existing.id },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "ACADEMY_CONTEST_DELETED",
        metadata: {
          contestId: existing.id,
          title: existing.title,
          platform: existing.platform,
          status: existing.status,
        },
      },
    })
  })

  return {
    deleted: true,
    id: existing.id,
    title: existing.title,
  }
}

export async function upsertContestParticipations(params: {
  actor: AuthUser
  contestId: string
  updates: z.infer<typeof upsertParticipationSchema>["updates"]
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.academyContest.findUnique({
    where: { id: params.contestId },
    select: { id: true, title: true },
  })
  if (!existing) {
    throw new HttpError(404, "Contest not found.")
  }

  const deduped = new Map<
    string,
    z.infer<typeof upsertParticipationSchema>["updates"][number]
  >()
  for (const row of params.updates) {
    deduped.set(row.userId, row)
  }

  const targetIds = Array.from(deduped.keys())
  const validUsers = await prisma.user.findMany({
    where: { id: { in: targetIds }, isActive: true },
    select: { id: true },
  })
  const validSet = new Set(validUsers.map((u) => u.id))

  await prisma.$transaction(
    targetIds
      .filter((id) => validSet.has(id))
      .map((userId) => {
        const entry = deduped.get(userId)!
        return prisma.contestParticipation.upsert({
          where: {
            contestId_userId: { contestId: existing.id, userId },
          },
          create: {
            contestId: existing.id,
            userId,
            participated: entry.participated,
            problemsSolved: entry.problemsSolved,
            upsolvedCount: entry.upsolvedCount,
            rank: entry.rank ?? null,
            ratingDelta: entry.ratingDelta ?? null,
            source: ContestParticipationSource.MANUAL,
          },
          update: {
            participated: entry.participated,
            problemsSolved: entry.problemsSolved,
            upsolvedCount: entry.upsolvedCount,
            rank: entry.rank ?? null,
            ratingDelta: entry.ratingDelta ?? null,
            source: ContestParticipationSource.MANUAL,
          },
        })
      }),
  )

  const updated = await prisma.academyContest.findUniqueOrThrow({
    where: { id: existing.id },
    include: contestInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "ACADEMY_CONTEST_PARTICIPATION_UPDATED",
      metadata: {
        contestId: existing.id,
        title: existing.title,
        updatedCount: targetIds.filter((id) => validSet.has(id)).length,
      },
    },
  })

  return {
    contest: formatContestRecord(updated, params.actor.id),
  }
}

export async function syncContestFromCodeforces(params: {
  actor: AuthUser
  contestId: string
}) {
  const prisma = requirePrismaClient()
  const contest = await prisma.academyContest.findUnique({
    where: { id: params.contestId },
  })
  if (!contest) {
    throw new HttpError(404, "Contest not found.")
  }
  if (contest.platform !== ContestPlatform.CODEFORCES) {
    throw new HttpError(
      400,
      "Automatic standings sync is only available for Codeforces contests.",
    )
  }
  if (!contest.externalContestId?.trim()) {
    throw new HttpError(
      400,
      "Set a numeric Codeforces Contest ID on this contest before syncing standings.",
    )
  }

  const candidateMembers = await prisma.user.findMany({
    where: {
      isActive: true,
      cfHandle: { not: null },
      ...(contest.targetYears.length > 0
        ? { graduationYear: { in: contest.targetYears } }
        : {}),
    },
    select: { id: true, cfHandle: true },
  })

  const withHandles = candidateMembers.filter(
    (m): m is typeof m & { cfHandle: string } => Boolean(m.cfHandle?.trim()),
  )
  if (withHandles.length === 0) {
    throw new HttpError(
      400,
      "No active members in this target scope have a Codeforces handle linked.",
    )
  }

  const handleToUserIds = new Map<string, string[]>()
  for (const m of withHandles) {
    const lower = m.cfHandle.trim().toLowerCase()
    const list = handleToUserIds.get(lower) ?? []
    list.push(m.id)
    handleToUserIds.set(lower, list)
  }

  const now = new Date()
  try {
    const standings = await fetchCodeforcesContestStandings({
      externalContestId: contest.externalContestId.trim(),
      handles: withHandles.map((m) => m.cfHandle.trim()),
    })

    const operations: Prisma.PrismaPromise<unknown>[] = []
    let matchedMembersCount = 0

    for (const [lowerHandle, row] of standings.standingsByLowerHandle.entries()) {
      const userIds = handleToUserIds.get(lowerHandle) ?? []
      for (const userId of userIds) {
        matchedMembersCount += 1
        operations.push(
          prisma.contestParticipation.upsert({
            where: {
              contestId_userId: { contestId: contest.id, userId },
            },
            create: {
              contestId: contest.id,
              userId,
              participated: row.participated,
              problemsSolved: row.problemsSolved,
              upsolvedCount: row.upsolvedCount,
              rank: row.rank,
              source: ContestParticipationSource.CODEFORCES_SYNC,
            },
            update: {
              participated: row.participated,
              problemsSolved: row.problemsSolved,
              upsolvedCount: row.upsolvedCount,
              rank: row.rank,
              source: ContestParticipationSource.CODEFORCES_SYNC,
            },
          }),
        )
      }
    }

    await prisma.$transaction(async (tx) => {
      for (const op of operations) {
        await op
      }

      const existingContestProblems = await tx.academyContestProblem.findMany({
        where: { contestId: contest.id },
        select: { id: true, indexLabel: true, skillNodeId: true },
      })
      const existingByIndex = new Map(
        existingContestProblems.map((p) => [p.indexLabel, p]),
      )

      const cfNodeProblems =
        standings.problems.length > 0
          ? await tx.skillNodeProblem.findMany({
              where: {
                platform: SkillProblemPlatform.CODEFORCES,
                node: { isPublished: true },
              },
              select: { externalId: true, nodeId: true },
            })
          : []
      const nodeIdByCfCode = new Map<string, string>()
      for (const sp of cfNodeProblems) {
        const code = normalizeCfProblemCode(sp.externalId)
        if (!nodeIdByCfCode.has(code)) {
          nodeIdByCfCode.set(code, sp.nodeId)
        }
      }

      const problemIdByIndex = new Map<string, string>()
      for (let i = 0; i < standings.problems.length; i += 1) {
        const prob = standings.problems[i]
        const prev = existingByIndex.get(prob.indexLabel)
        const cfCode =
          prob.cfContestId !== null
            ? normalizeCfProblemCode(`${prob.cfContestId}${prob.cfProblemIndex}`)
            : ""
        const autoSkillNodeId =
          prev?.skillNodeId ?? (cfCode ? nodeIdByCfCode.get(cfCode) ?? null : null)

        const upsertedProb = await tx.academyContestProblem.upsert({
          where: {
            contestId_indexLabel: {
              contestId: contest.id,
              indexLabel: prob.indexLabel,
            },
          },
          create: {
            contestId: contest.id,
            indexLabel: prob.indexLabel,
            title: prob.title,
            rating: prob.rating,
            cfContestId: prob.cfContestId,
            cfProblemIndex: prob.cfProblemIndex,
            problemUrl: prob.problemUrl,
            tags: prob.tags as unknown as Prisma.InputJsonValue,
            skillNodeId: autoSkillNodeId,
            sortOrder: i,
          },
          update: {
            title: prob.title,
            rating: prob.rating,
            cfContestId: prob.cfContestId,
            cfProblemIndex: prob.cfProblemIndex,
            problemUrl: prob.problemUrl,
            tags: prob.tags as unknown as Prisma.InputJsonValue,
            ...(prev?.skillNodeId === null && autoSkillNodeId
              ? { skillNodeId: autoSkillNodeId }
              : {}),
            sortOrder: i,
          },
          select: { id: true },
        })
        problemIdByIndex.set(prob.indexLabel, upsertedProb.id)
      }

      if (problemIdByIndex.size > 0) {
        const existingProgress = await tx.contestProblemProgress.findMany({
          where: {
            problemId: { in: Array.from(problemIdByIndex.values()) },
          },
          select: { problemId: true, userId: true, state: true },
        })
        const existingStateMap = new Map(
          existingProgress.map((row) => [
            `${row.problemId}::${row.userId}`,
            row.state,
          ]),
        )

        for (const [
          lowerHandle,
          row,
        ] of standings.standingsByLowerHandle.entries()) {
          const userIds = handleToUserIds.get(lowerHandle) ?? []
          for (const userId of userIds) {
            for (const [indexLabel, rawState] of Object.entries(
              row.problemStates,
            )) {
              const problemId = problemIdByIndex.get(indexLabel)
              if (!problemId) continue
              const prevState = existingStateMap.get(`${problemId}::${userId}`)
              const nextState =
                prevState === ContestProblemSolveState.SOLVED_LIVE
                  ? ContestProblemSolveState.SOLVED_LIVE
                  : rawState === "SOLVED_LIVE"
                    ? ContestProblemSolveState.SOLVED_LIVE
                    : rawState === "UPSOLVED"
                      ? ContestProblemSolveState.UPSOLVED
                      : prevState ?? ContestProblemSolveState.UNSOLVED

              await tx.contestProblemProgress.upsert({
                where: {
                  problemId_userId: { problemId, userId },
                },
                create: {
                  problemId,
                  userId,
                  state: nextState,
                  solvedAt:
                    nextState === ContestProblemSolveState.UNSOLVED ? null : now,
                  source: "CODEFORCES_SYNC",
                },
                update: {
                  state: nextState,
                  ...(nextState !== ContestProblemSolveState.UNSOLVED
                    ? { solvedAt: now }
                    : {}),
                },
              })
            }
          }
        }
      }

      await tx.academyContest.update({
        where: { id: contest.id },
        data: {
          lastCfSyncAt: now,
          lastCfSyncError: null,
          ...(standings.problems.length > 0
            ? { problemCount: standings.problems.length }
            : {}),
        },
      })
    })

    const updated = await prisma.academyContest.findUniqueOrThrow({
      where: { id: contest.id },
      include: contestInclude,
    })

    await prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "ACADEMY_CONTEST_CF_SYNCED",
        metadata: {
          contestId: contest.id,
          externalContestId: contest.externalContestId,
          matchedMembersCount,
        },
      },
    })

    return {
      contest: formatContestRecord(updated, params.actor.id),
      matchedMembersCount,
      handleErrors: Array.from(standings.errorsByLowerHandle.entries()).map(
        ([handle, error]) => ({ handle, error }),
      ),
    }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to sync Codeforces contest standings."
    await prisma.academyContest.update({
      where: { id: contest.id },
      data: { lastCfSyncAt: now, lastCfSyncError: message },
    })
    throw new HttpError(502, `Codeforces standings sync failed: ${message}`)
  }
}

export async function announceContestOnSlack(params: {
  actor: AuthUser
  contestId: string
  input: z.infer<typeof announceContestSchema>
}) {
  const prisma = requirePrismaClient()
  const contest = await prisma.academyContest.findUnique({
    where: { id: params.contestId },
    include: contestInclude,
  })
  if (!contest) {
    throw new HttpError(404, "Contest not found.")
  }

  const lines = [
    `*Academy Contest (${contest.platform}): ${contest.title}*`,
    `*Window:* ${formatContestWindowText(contest.startsAt, contest.endsAt, contest.timezone)}`,
  ]
  if (contest.divisionOrTrack) {
    lines.push(`*Track:* ${contest.divisionOrTrack}`)
  }
  if (contest.targetYears.length > 0) {
    lines.push(`*Target Years:* ${contest.targetYears.join(", ")}`)
  }
  if (contest.contestUrl) {
    lines.push(`*Contest Link:* ${contest.contestUrl}`)
  }
  if (contest.editorialUrl) {
    lines.push(`*Editorial:* ${contest.editorialUrl}`)
  }

  if (
    params.input.includeTopPerformers &&
    contest.status === ContestStatus.COMPLETED &&
    contest.participations.length > 0
  ) {
    const top = contest.participations
      .filter((p) => p.participated)
      .slice(0, 5)
    if (top.length > 0) {
      lines.push("", "*Top Performers:*")
      for (const entry of top) {
        const rankPart = entry.rank ? ` (Rank #${entry.rank})` : ""
        const upsolvePart =
          entry.upsolvedCount > 0 ? ` + ${entry.upsolvedCount} upsolved` : ""
        lines.push(
          `• ${entry.user.name}: ${entry.problemsSolved} solved${upsolvePart}${rankPart}`,
        )
      }
    }
  }

  if (params.input.customNote?.trim()) {
    lines.push("", params.input.customNote.trim())
  } else if (contest.description?.trim()) {
    lines.push("", contest.description.trim())
  }
  lines.push("", `_Sent by ${params.actor.name} · Algonauts OS Academy_`)

  const dispatchResult = await dispatchTextToSlackChannels({
    channelIds: params.input.channelIds,
    kind: SlackDispatchKind.BROADCAST,
    actorUserId: params.actor.id,
    title: `Academy Contest: ${contest.title}`,
    messagePreview: formatContestWindowText(
      contest.startsAt,
      contest.endsAt,
      contest.timezone,
    ),
    fullText: lines.join("\n"),
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "ACADEMY_CONTEST_ANNOUNCED",
      metadata: {
        contestId: contest.id,
        title: contest.title,
        sentCount: dispatchResult.sentCount,
        failedCount: dispatchResult.failedCount,
      },
    },
  })

  return dispatchResult
}

export async function exportAcademyLeaderboardCsv(params: {
  graduationYear?: number | null
  batch?: string | null
  sort?: string
  search?: string
  unratedOnly?: boolean
}): Promise<{ filename: string; csv: string }> {
  const data = await getAcademyLeaderboard(params)
  const csv = buildCsvDocument(
    [
      "Rank",
      "Name",
      "Email",
      "Graduation Year",
      "Batch",
      "Codeforces Handle",
      "Rating",
      "Max Rating",
      "Current Rank Title",
      "Solved Total",
      "Solved (30d)",
      "Solved (7d)",
      "Rating Delta (30d)",
      "Club Contests Participated",
      "Mastered Topics",
    ],
    data.leaderboard.map((entry, idx) => [
      idx + 1,
      entry.name,
      entry.email,
      entry.graduationYear ?? "",
      entry.batch ?? "",
      entry.cfHandle ?? "",
      entry.cfProfile?.rating ?? "",
      entry.cfProfile?.maxRating ?? "",
      entry.cfProfile?.rankTitle ?? "",
      entry.cfProfile?.problemsSolvedTotal ?? "",
      entry.cfProfile?.problemsSolved30d ?? "",
      entry.cfProfile?.problemsSolved7d ?? "",
      entry.cfProfile?.ratingDelta30d ?? "",
      entry.clubContestsParticipated,
      entry.masteredTopicsCount,
    ]),
  )
  return {
    filename: "algonauts-academy-leaderboard.csv",
    csv,
  }
}

export async function tagContestProblemSkillNode(params: {
  actor: AuthUser
  contestId: string
  problemId: string
  input: z.infer<typeof tagContestProblemSchema>
}) {
  const prisma = requirePrismaClient()
  const problem = await prisma.academyContestProblem.findFirst({
    where: { id: params.problemId, contestId: params.contestId },
  })
  if (!problem) {
    throw new HttpError(404, "Contest problem not found.")
  }

  let linkedNode: { id: string; title: string } | null = null
  if (params.input.skillNodeId) {
    linkedNode = await prisma.skillNode.findUnique({
      where: { id: params.input.skillNodeId },
      select: { id: true, title: true },
    })
    if (!linkedNode) {
      throw new HttpError(404, "Selected Skill Tree topic not found.")
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.academyContestProblem.update({
      where: { id: problem.id },
      data: { skillNodeId: params.input.skillNodeId },
    })

    if (
      params.input.addToWorkbook &&
      linkedNode &&
      problem.cfContestId &&
      problem.cfProblemIndex
    ) {
      const code = normalizeCfProblemCode(
        `${problem.cfContestId}${problem.cfProblemIndex}`,
      )
      const existingWorkbook = await tx.skillNodeProblem.findMany({
        where: { nodeId: linkedNode.id },
        select: { id: true, externalId: true, sortOrder: true },
      })
      const alreadyExists = existingWorkbook.some(
        (wp) => normalizeCfProblemCode(wp.externalId) === code,
      )
      if (!alreadyExists) {
        const nextSort =
          existingWorkbook.reduce((max, wp) => Math.max(max, wp.sortOrder), -1) +
          1
        await tx.skillNodeProblem.create({
          data: {
            nodeId: linkedNode.id,
            title: problem.title,
            platform: SkillProblemPlatform.CODEFORCES,
            externalId: code,
            url:
              problem.problemUrl ??
              `https://codeforces.com/contest/${problem.cfContestId}/problem/${encodeURIComponent(problem.cfProblemIndex)}`,
            difficulty: problem.rating ? `${problem.rating}` : null,
            difficultyTag: "STRETCH",
            required: false,
            sortOrder: nextSort,
          },
        })
      }
    }
  })

  const updated = await prisma.academyContest.findUniqueOrThrow({
    where: { id: params.contestId },
    include: contestInclude,
  })
  return {
    contest: formatContestRecord(updated, params.actor.id),
  }
}

export async function addManualContestProblem(params: {
  actor: AuthUser
  contestId: string
  input: z.infer<typeof addManualContestProblemSchema>
}) {
  const prisma = requirePrismaClient()
  const contest = await prisma.academyContest.findUnique({
    where: { id: params.contestId },
    include: { problems: { select: { sortOrder: true } } },
  })
  if (!contest) {
    throw new HttpError(404, "Contest not found.")
  }

  if (params.input.skillNodeId) {
    const nodeExists = await prisma.skillNode.findUnique({
      where: { id: params.input.skillNodeId },
      select: { id: true },
    })
    if (!nodeExists) {
      throw new HttpError(404, "Selected Skill Tree topic not found.")
    }
  }

  const nextSort =
    contest.problems.reduce((max, p) => Math.max(max, p.sortOrder), -1) + 1
  const cleanIndex = params.input.indexLabel.trim().toUpperCase()

  await prisma.academyContestProblem.upsert({
    where: {
      contestId_indexLabel: {
        contestId: contest.id,
        indexLabel: cleanIndex,
      },
    },
    create: {
      contestId: contest.id,
      indexLabel: cleanIndex,
      title: params.input.title.trim(),
      rating: params.input.rating ?? null,
      problemUrl: params.input.problemUrl?.trim() || null,
      tags: params.input.tags as unknown as Prisma.InputJsonValue,
      skillNodeId: params.input.skillNodeId ?? null,
      sortOrder: nextSort,
    },
    update: {
      title: params.input.title.trim(),
      rating: params.input.rating ?? null,
      problemUrl: params.input.problemUrl?.trim() || null,
      tags: params.input.tags as unknown as Prisma.InputJsonValue,
      ...(params.input.skillNodeId !== undefined
        ? { skillNodeId: params.input.skillNodeId }
        : {}),
    },
  })

  const updated = await prisma.academyContest.findUniqueOrThrow({
    where: { id: contest.id },
    include: contestInclude,
  })
  return {
    contest: formatContestRecord(updated, params.actor.id),
  }
}

export async function verifyMyContestUpsolves(params: {
  actor: AuthUser
  contestId: string
}) {
  const prisma = requirePrismaClient()
  const [user, contest] = await Promise.all([
    prisma.user.findUnique({
      where: { id: params.actor.id },
      select: { id: true, cfHandle: true },
    }),
    prisma.academyContest.findUnique({
      where: { id: params.contestId },
      include: {
        problems: {
          include: {
            skillNode: {
              include: { problems: true },
            },
          },
        },
      },
    }),
  ])

  if (!contest) {
    throw new HttpError(404, "Contest not found.")
  }
  const cfHandle = user?.cfHandle?.trim()
  if (!cfHandle) {
    throw new HttpError(
      400,
      "Link your Codeforces handle first to verify contest upsolves.",
    )
  }

  const cfSubmissions = await fetchCodeforcesAcceptedSubmissions(cfHandle)
  const now = new Date()

  let newlyUpsolvedCount = 0
  let creditedSkillProblems = 0

  await prisma.$transaction(async (tx) => {
    const existingProg = await tx.contestProblemProgress.findMany({
      where: {
        userId: params.actor.id,
        problemId: { in: contest.problems.map((p) => p.id) },
      },
    })
    const progMap = new Map(existingProg.map((p) => [p.problemId, p]))

    const touchedNodeIds = new Set<string>()

    for (const prob of contest.problems) {
      if (!prob.cfContestId || !prob.cfProblemIndex) continue
      const cfCode = normalizeCfProblemCode(
        `${prob.cfContestId}${prob.cfProblemIndex}`,
      )
      if (!cfSubmissions.solvedCodes.has(cfCode)) continue

      const prev = progMap.get(prob.id)
      if (!prev || prev.state === ContestProblemSolveState.UNSOLVED) {
        newlyUpsolvedCount += 1
        await tx.contestProblemProgress.upsert({
          where: {
            problemId_userId: { problemId: prob.id, userId: params.actor.id },
          },
          create: {
            problemId: prob.id,
            userId: params.actor.id,
            state: ContestProblemSolveState.UPSOLVED,
            solvedAt: now,
            source: "CF_UPSOLVE_VERIFY",
          },
          update: {
            state: ContestProblemSolveState.UPSOLVED,
            solvedAt: prev?.solvedAt ?? now,
            source: "CF_UPSOLVE_VERIFY",
          },
        })
      }

      if (prob.skillNode) {
        const nodeProgress = await tx.memberSkillNodeProgress.findUnique({
          where: {
            userId_nodeId: {
              userId: params.actor.id,
              nodeId: prob.skillNode.id,
            },
          },
          select: { status: true },
        })
        const isAccessible =
          nodeProgress?.status === SkillNodeProgressStatus.UNLOCKED ||
          nodeProgress?.status === SkillNodeProgressStatus.IN_PROGRESS ||
          nodeProgress?.status === SkillNodeProgressStatus.COMPLETED

        if (isAccessible) {
          for (const wp of prob.skillNode.problems) {
            if (
              wp.platform === SkillProblemPlatform.CODEFORCES &&
              normalizeCfProblemCode(wp.externalId) === cfCode
            ) {
              const existingComp =
                await tx.memberSkillProblemCompletion.findUnique({
                  where: {
                    userId_problemId: {
                      userId: params.actor.id,
                      problemId: wp.id,
                    },
                  },
                  select: { id: true },
                })
              if (!existingComp) {
                creditedSkillProblems += 1
                await tx.memberSkillProblemCompletion.create({
                  data: {
                    userId: params.actor.id,
                    problemId: wp.id,
                    source: "CONTEST_UPSOLVE",
                  },
                })
                touchedNodeIds.add(prob.skillNode.id)
              }
            }
          }
        }
      }
    }

    const totalUpsolvedForUser = await tx.contestProblemProgress.count({
      where: {
        userId: params.actor.id,
        problem: { contestId: contest.id },
        state: ContestProblemSolveState.UPSOLVED,
      },
    })
    const existingPart = await tx.contestParticipation.findUnique({
      where: {
        contestId_userId: { contestId: contest.id, userId: params.actor.id },
      },
      select: { id: true },
    })
    if (existingPart) {
      await tx.contestParticipation.update({
        where: { id: existingPart.id },
        data: { upsolvedCount: totalUpsolvedForUser },
      })
    }

    for (const nodeId of touchedNodeIds) {
      await recomputeStoredNodeProgress({
        tx,
        userId: params.actor.id,
        nodeId,
      })
    }
  })

  const updated = await prisma.academyContest.findUniqueOrThrow({
    where: { id: contest.id },
    include: contestInclude,
  })

  return {
    contest: formatContestRecord(updated, params.actor.id),
    newlyUpsolvedCount,
    creditedSkillProblems,
  }
}

export async function getCoordinatorBottleneckRadar(actor: AuthUser) {
  if (
    !actor.permissions.includes("academy:manage_contests") &&
    !canManageCurriculum(actor)
  ) {
    throw new HttpError(
      403,
      "Coordinator or curriculum permission required to view Bottleneck Radar.",
    )
  }

  const prisma = requirePrismaClient()
  const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)

  const [stalledRows, recentContests] = await Promise.all([
    prisma.memberSkillNodeProgress.findMany({
      where: {
        status: {
          in: [
            SkillNodeProgressStatus.UNLOCKED,
            SkillNodeProgressStatus.IN_PROGRESS,
          ],
        },
        updatedAt: { lt: cutoff },
        node: { isPublished: true },
        user: { isActive: true },
      },
      include: {
        node: { select: { id: true, title: true, category: true, tier: true } },
        user: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: "asc" },
    }),
    prisma.academyContest.findMany({
      where: {
        status: ContestStatus.COMPLETED,
        problems: { some: {} },
      },
      include: {
        participations: {
          where: { participated: true },
          select: { userId: true },
        },
        problems: {
          include: {
            skillNode: { select: { id: true, title: true } },
            progresses: {
              select: { state: true },
            },
          },
          orderBy: [{ sortOrder: "asc" }, { indexLabel: "asc" }],
        },
      },
      orderBy: { startsAt: "desc" },
      take: 6,
    }),
  ])

  const stalledByNode = new Map<
    string,
    {
      nodeId: string
      title: string
      category: string
      tier: number
      stalledCount: number
      sampleMembers: Array<{
        userId: string
        name: string
        status: SkillNodeProgressStatus
        daysStuck: number
      }>
    }
  >()

  const nowMs = Date.now()
  for (const row of stalledRows) {
    const daysStuck = Math.max(
      14,
      Math.floor((nowMs - row.updatedAt.getTime()) / (24 * 60 * 60 * 1000)),
    )
    const entry = stalledByNode.get(row.nodeId) ?? {
      nodeId: row.node.id,
      title: row.node.title,
      category: row.node.category,
      tier: row.node.tier,
      stalledCount: 0,
      sampleMembers: [],
    }
    entry.stalledCount += 1
    if (entry.sampleMembers.length < 5) {
      entry.sampleMembers.push({
        userId: row.user.id,
        name: row.user.name,
        status: row.status,
        daysStuck,
      })
    }
    stalledByNode.set(row.nodeId, entry)
  }

  const stalledTopics = Array.from(stalledByNode.values())
    .sort((a, b) => b.stalledCount - a.stalledCount)
    .slice(0, 8)

  const upsolveLagContests = recentContests
    .map((contest) => {
      const participantCount = Math.max(1, contest.participations.length)
      const problemStats = contest.problems.map((p) => {
        const solvedOrUpsolved = p.progresses.filter(
          (pr) => pr.state !== ContestProblemSolveState.UNSOLVED,
        ).length
        const solveRatePct = Math.round(
          (solvedOrUpsolved / participantCount) * 100,
        )
        return {
          problemId: p.id,
          indexLabel: p.indexLabel,
          title: p.title,
          rating: p.rating,
          solvedOrUpsolvedCount: solvedOrUpsolved,
          solveRatePct,
          skillNodeId: p.skillNode?.id ?? null,
          skillNodeTitle: p.skillNode?.title ?? null,
        }
      })

      const avgSolveRatePct =
        problemStats.length > 0
          ? Math.round(
              problemStats.reduce((sum, p) => sum + p.solveRatePct, 0) /
                problemStats.length,
            )
          : 0

      return {
        contestId: contest.id,
        title: contest.title,
        startsAt: contest.startsAt.toISOString(),
        participantCount: contest.participations.length,
        avgSolveRatePct,
        bottleneckProblems: [...problemStats]
          .sort((a, b) => a.solveRatePct - b.solveRatePct)
          .slice(0, 3),
      }
    })
    .sort((a, b) => a.avgSolveRatePct - b.avgSolveRatePct)

  return {
    stalledTopics,
    upsolveLagContests,
  }
}
