import type http from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  AssetStage,
  BaseRole,
  EventLogisticsStatus,
  FormSubmissionStatus,
  SkillNodeProgressStatus,
  SkillProblemPlatform,
  SkillSkipAttemptStatus,
  SlackWorkspaceKind,
} from "../generated/prisma/client.js"
import { encryptSecret, signSignedState } from "../lib/crypto.js"
import { hashOAuthSessionBinding } from "../lib/google-oauth.js"
import { PostgresRateLimitStore } from "../lib/rate-limit-store.js"
import type { AuthUser } from "../modules/auth/auth.service.js"
import {
  actorCanAccessWorkspace,
  ALL_PERMISSION_KEYS,
  hasFullLeadershipPermissions,
  PERMISSION_CATALOG,
  resolveEffectivePermissions,
} from "../modules/roles/permissions.js"
import {
  CALENDAR_OAUTH_SCOPES,
  ensureGoogleMeetOpenAccess,
} from "../modules/meetings/google-calendar.js"
import { formatSlackMentionsForWorkspace } from "../modules/slack/slack.service.js"

const testState = vi.hoisted(() => ({
  sessions: new Map<string, AuthUser>(),
  inventoryItems: [] as unknown[],
  eventLogisticsItems: [] as Array<{
    id: string
    eventId: string
    itemName: string
    category: string
    requiredQty: number
    securedQty: number
    unitLabel: string
    status: string
    estimatedUnitCostInr: number | null
    assignedRoomId: string | null
    assigneeUserId: string | null
    notes: string | null
    createdByUserId: string | null
    assignedRoom: {
      id: string
      roomCode: string
      name: string
      floorLabel: string
    } | null
    assignee: { id: string; name: string; email: string } | null
    createdAt: Date
    updatedAt: Date
  }>,
  aiSetting: null as {
    id: string
    enabled: boolean
    modelName: string
    apiKeyEnc: string | null
    updatedBy: { id: string; name: string; email: string } | null
    updatedAt: Date
  } | null,
  mailSetting: null as {
    id: string
    provider: string
    senderName: string
    senderEmail: string
    replyToEmail: string | null
    apiKeyEnc: string | null
    gmailAccountEmail: string | null
    gmailRefreshTokenEnc: string | null
    gmailAccessTokenEnc: string | null
    gmailAccessTokenExpiresAt: Date | null
    autoSendFormPasses: boolean
    updatedAt: Date
  } | null,
  slackTemplates: [] as Array<{
    id: string
    slug: string
    name: string
    title: string
    message: string
    linkUrl: string | null
    createdByUserId: string | null
    createdBy: { id: string; name: string } | null
    createdAt: Date
    updatedAt: Date
  }>,
  insightMembers: [] as Array<{
    id: string
    name: string
    email: string
    isActive: boolean
    graduationYear: number | null
    batch: string | null
    cfHandle: string | null
    leetcodeHandle: string | null
    codechefHandle: string | null
    githubHandle: string | null
  }>,
  aiInsightReports: [] as Array<Record<string, unknown>>,
  meetings: [] as Array<{
    id: string
    title: string
    status: string
    endsAt: Date
    googleCalendarEventId: string | null
    googleCalendarId: string | null
  }>,
  portalEvents: [] as Array<Record<string, unknown>>,
  portalCheckins: [] as Array<Record<string, unknown>>,
  forms: [] as Array<Record<string, unknown>>,
  formSubmissions: [] as Array<Record<string, unknown>>,
  financeTransactions: [] as Array<Record<string, unknown>>,
  reimbursementClaims: [] as Array<Record<string, unknown>>,
  certificates: [] as Array<Record<string, unknown>>,
  skillNodes: [] as Array<Record<string, unknown>>,
  skillNodeProblems: [] as Array<Record<string, unknown>>,
  skillEdges: [] as Array<Record<string, unknown>>,
  skillNodeProgresses: [] as Array<Record<string, unknown>>,
  skillProblemCompletions: [] as Array<Record<string, unknown>>,
  skillSkipQuestions: [] as Array<Record<string, unknown>>,
  skillSkipChallenges: [] as Array<Record<string, unknown>>,
  skillSkipAttempts: [] as Array<Record<string, unknown>>,
  cfSolvedCodes: new Set<string>(),
  cfLatestAcceptedAtSecByCode: new Map<string, number>(),
  lcSolvedSlugs: new Set<string>(),
  atSolvedCodes: new Set<string>(),
  cfPlacementMaxRating: 1620 as number | null,
  academyContests: [] as Array<Record<string, unknown>>,
  codeforcesProfiles: [] as Array<Record<string, unknown>>,
  eventAssets: [] as Array<Record<string, unknown>>,
  eventRooms: [] as Array<Record<string, unknown>>,
  eventRunsheets: [] as Array<Record<string, unknown>>,
  slackWorkspaces: [] as Array<Record<string, unknown>>,
  slackChannels: [] as Array<Record<string, unknown>>,
  slackIdentities: [] as Array<Record<string, unknown>>,
  slackDispatchLogs: [] as Array<Record<string, unknown>>,
  mailDispatchLogs: [] as Array<Record<string, unknown>>,
  oAuthConsumedNonces: new Map<string, Record<string, unknown>>(),
  rateLimitBuckets: new Map<string, { hits: number; resetTime: Date }>(),
  forceNextSkipCreateP2002: false,
  googleCalendarConnections: [] as Array<Record<string, unknown>>,
  dbUserRolesById: {} as Record<
    string,
    Array<{ role: { permissions: Array<{ permissionKey: string }> } }>
  >,
}))

vi.mock("../modules/insights/cp-profile-fetcher.js", () => ({
  fetchMemberCrossPlatformProfile: vi.fn(
    async (handles: {
      cfHandle: string | null | undefined
      leetcodeHandle: string | null | undefined
      codechefHandle: string | null | undefined
      githubHandle: string | null | undefined
    }) => ({
      fetchedAt: "2026-12-02T00:00:00.000Z",
      codeforces: {
        platform: "codeforces" as const,
        handle: handles.cfHandle ?? "",
        status: handles.cfHandle ? ("ok" as const) : ("not_linked" as const),
        rating: 1485,
        maxRating: 1520,
        rankTitle: "specialist",
        maxRankTitle: "specialist",
        problemsSolvedTotal: 210,
        problemsSolved7d: 6,
        problemsSolved30d: 24,
        recentContests: [
          {
            contestName: "Codeforces Round 990 (Div. 2)",
            oldRating: 1450,
            newRating: 1485,
            delta: 35,
            dateIso: "2026-11-20",
          },
        ],
        ratingBuckets: {
          upTo1100: 85,
          r1200to1400: 78,
          r1500to1700: 41,
          r1800Plus: 6,
        },
        verdictBreakdown: {
          ok: 230,
          wrongAnswer: 145,
          timeLimit: 32,
          runtimeOrOther: 18,
        },
        topTags: [
          { tag: "greedy", solved: 82 },
          { tag: "implementation", solved: 76 },
        ],
        weakCoreTags: ["dp", "graphs"],
        avgSolvedRating: 1320,
      },
      leetcode: {
        platform: "leetcode" as const,
        handle: handles.leetcodeHandle ?? "",
        status: handles.leetcodeHandle
          ? ("ok" as const)
          : ("not_linked" as const),
        totalSolved: 312,
        easySolved: 130,
        mediumSolved: 158,
        hardSolved: 24,
        acceptanceRatePct: 61.4,
        contestRating: 1742,
        contestsAttended: 18,
        globalRanking: 48210,
        topPercentage: 11.2,
        topTags: [
          { tag: "Array", solved: 140, level: "fundamental" },
          { tag: "Binary Search", solved: 42, level: "intermediate" },
        ],
        weakAdvancedTags: ["Dynamic Programming", "Trie"],
        topLanguages: [{ language: "C++", solved: 280 }],
      },
      codechef: {
        platform: "codechef" as const,
        handle: handles.codechefHandle ?? "",
        status: handles.codechefHandle
          ? ("ok" as const)
          : ("not_linked" as const),
        rating: 1690,
        maxRating: 1715,
        stars: 3,
        division: "Div 2",
        globalRank: 9120,
        totalSolved: 95,
      },
      github: {
        platform: "github" as const,
        handle: handles.githubHandle ?? "",
        status: handles.githubHandle
          ? ("ok" as const)
          : ("not_linked" as const),
        publicRepos: 19,
        followers: 42,
        topLanguages: ["TypeScript", "C++"],
        recentRepos: [
          { name: "algonauts-os", language: "TypeScript", stars: 12 },
        ],
      },
    }),
  ),
  fetchLeetCodeRecentAcceptedSlugs: vi.fn(async () => ({
    ok: true,
    slugs: new Set(testState.lcSolvedSlugs),
  })),
}))

vi.mock("../modules/academy/codeforces-client.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/academy/codeforces-client.js")>()
  return {
    ...actual,
    fetchCodeforcesAcceptedSubmissions: vi.fn(async () => ({
      solvedCodes: new Set(testState.cfSolvedCodes),
      latestAcceptedAtSecByCode: new Map(testState.cfLatestAcceptedAtSecByCode),
    })),
    fetchCodeforcesUserInfos: vi.fn(async (handles: string[]) => ({
      profilesByLowerHandle: new Map(
        handles.map((handle) => [
          handle.toLowerCase(),
          {
            handle,
            rating: testState.cfPlacementMaxRating ?? 1550,
            maxRating: testState.cfPlacementMaxRating,
            rankTitle: "specialist",
            maxRankTitle: "expert",
            lastOnlineAt: new Date(),
          },
        ]),
      ),
      errorsByLowerHandle: new Map<string, string>(),
    })),
    fetchAtCoderAcceptedProblems: vi.fn(async () => ({
      solvedCodes: new Set(testState.atSolvedCodes),
    })),
    fetchCodeforcesHandleActivity: vi.fn(async (handle: string) => ({
      handle,
      ratingDelta30d: 45,
      recentRatedContests: 2,
      problemsSolvedTotal: 180,
      problemsSolved7d: 5,
      problemsSolved30d: 18,
      lastSubmissionAt: new Date(),
    })),
  }
})

vi.mock("../modules/meetings/google-calendar.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/meetings/google-calendar.js")>()
  return {
    ...actual,
    exchangeGoogleCalendarAuthCode: vi.fn(async () => ({
      email: "algonauts-calendar@adypu.edu.in",
      name: "Algonauts Club Calendar",
      refreshToken: "mock-refresh-token-xyz",
      accessToken: "mock-access-token-xyz",
      accessTokenExpiresAt: new Date(Date.now() + 3600_000),
      scope: actual.CALENDAR_OAUTH_SCOPES.join(" "),
    })),
  }
})

vi.mock("../modules/slack/slack-client.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/slack/slack-client.js")>()
  return {
    ...actual,
    sendDirectMessage: vi.fn(async () => ({ ok: true })),
    postChannelMessage: vi.fn(async () => ({ ok: true })),
  }
})

vi.mock("../config/env.js", () => ({
  env: {
    NODE_ENV: "test",
    PORT: 4000,
    CLIENT_ORIGIN: "http://localhost:5173",
    DATABASE_URL: undefined,
    DIRECT_URL: undefined,
    GOOGLE_CLIENT_ID: undefined,
    GOOGLE_CLIENT_SECRET: undefined,
    GOOGLE_OAUTH_REDIRECT_URI: undefined,
    GMAIL_OAUTH_REDIRECT_URI: undefined,
    GOOGLE_CALENDAR_CLUB_EMAIL: "algonautscp@gmail.com",
    ALLOWED_GOOGLE_DOMAIN: "adypu.edu.in",
    SESSION_TTL_DAYS: 7,
    APP_ENCRYPTION_KEY: "test-encryption-key-0123456789ab",
    CRON_SECRET: undefined,
    GEMINI_API_KEY: "test-env-gemini-key",
    GEMINI_MODEL: "gemini-2.5-flash",
  },
}))

vi.mock("../lib/prisma.js", () => {
  const buildMockDb = () => {
    const db = {
      aiProviderSetting: {
        findUnique: vi.fn(async () => testState.aiSetting),
        upsert: vi.fn(async (args: { create: Record<string, unknown> }) => ({
          id: "default",
          enabled: Boolean(args.create["enabled"]),
          modelName: String(args.create["modelName"] ?? "gemini-2.5-flash"),
          apiKeyEnc: (args.create["apiKeyEnc"] as string | null) ?? null,
          updatedBy: null,
          updatedAt: new Date(),
        })),
      },
      aiInsightReport: {
        findMany: vi.fn(
          async (args?: { where?: { scope?: { in?: string[] } } }) => {
            const allowed = args?.where?.scope?.in
            if (!allowed) return testState.aiInsightReports
            return testState.aiInsightReports.filter((r) =>
              allowed.includes(String(r["scope"])),
            )
          },
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const target = data["targetUserId"]
            ? testState.insightMembers.find(
              (m) => m.id === data["targetUserId"],
            )
            : null
          const created = {
            id: `ir-${testState.aiInsightReports.length + 1}`,
            scope: data["scope"],
            customScopeLabel:
              (data["customScopeLabel"] as string | null) ?? null,
            targetUserId: (data["targetUserId"] as string | null) ?? null,
            engineMode: data["engineMode"],
            modelUsed: (data["modelUsed"] as string | null) ?? null,
            title: data["title"],
            summary: data["summary"],
            highlights: data["highlights"],
            risks: data["risks"],
            recommendations: data["recommendations"],
            metricsSnapshot: data["metricsSnapshot"],
            fallbackReason: (data["fallbackReason"] as string | null) ?? null,
            eventId: (data["eventId"] as string | null) ?? null,
            event: null,
            targetUser: target
              ? { id: target.id, name: target.name, email: target.email }
              : null,
            createdBy: {
              id: String(data["createdByUserId"] ?? "u-admin"),
              name: "Test Officer",
              email: "officer@algonauts.dev",
            },
            createdAt: new Date(),
          }
          testState.aiInsightReports.unshift(created)
          return created
        }),
      },
      mailTemplate: {
        findMany: vi.fn(async () => []),
      },
      mailDispatchLog: {
        findMany: vi.fn(async () => testState.mailDispatchLogs),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = { id: `mlog-${testState.mailDispatchLogs.length + 1}`, ...data }
          testState.mailDispatchLogs.push(created)
          return created
        }),
      },
      oAuthConsumedNonce: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const nonce = String(data["nonce"])
          if (testState.oAuthConsumedNonces.has(nonce)) {
            const err = Object.assign(new Error("Unique constraint failed"), {
              code: "P2002",
            })
            throw err
          }
          const created = { ...data, consumedAt: new Date() }
          testState.oAuthConsumedNonces.set(nonce, created)
          return created
        }),
        deleteMany: vi.fn(async () => ({ count: 0 })),
      },
      rateLimitBucket: {
        findUnique: vi.fn(async ({ where }: { where: { key: string } }) => {
          const entry = testState.rateLimitBuckets.get(where.key)
          return entry ? { key: where.key, ...entry } : null
        }),
        deleteMany: vi.fn(async (args?: { where?: { key?: string } }) => {
          if (args?.where?.key) {
            const existed = testState.rateLimitBuckets.delete(args.where.key)
            return { count: existed ? 1 : 0 }
          }
          testState.rateLimitBuckets.clear()
          return { count: 1 }
        }),
      },
      department: {
        findMany: vi.fn(async () => []),
      },
      meeting: {
        findMany: vi.fn(
          async (args?: {
            where?: {
              OR?: Array<{
                status?: { in?: string[] }
                endsAt?: { lt?: Date }
              }>
            }
          }) => {
            const clauses = args?.where?.OR
            if (!clauses) return testState.meetings
            return testState.meetings.filter((m) =>
              clauses.some(
                (c) =>
                  (c.status?.in && c.status.in.includes(m.status)) ||
                  (c.endsAt?.lt && m.endsAt < c.endsAt.lt),
              ),
            )
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          testState.meetings.find((m) => m.id === where.id) ?? null,
        ),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          testState.meetings = testState.meetings.filter((m) => m.id !== where.id)
          return { id: where.id }
        }),
        deleteMany: vi.fn(
          async ({ where }: { where: { id: { in: string[] } } }) => {
            const set = new Set(where.id.in)
            const before = testState.meetings.length
            testState.meetings = testState.meetings.filter((m) => !set.has(m.id))
            return { count: before - testState.meetings.length }
          },
        ),
      },
      googleCalendarConnection: {
        findFirst: vi.fn(
          async () =>
            testState.googleCalendarConnections.find(
              (c) => c["isActive"] === true,
            ) ?? null,
        ),
        findUnique: vi.fn(
          async ({ where }: { where: { accountEmail: string } }) =>
            testState.googleCalendarConnections.find(
              (c) => c["accountEmail"] === where.accountEmail,
            ) ?? null,
        ),
        updateMany: vi.fn(
          async ({ data }: { data: Record<string, unknown> }) => {
            for (const c of testState.googleCalendarConnections) {
              Object.assign(c, data)
            }
            return { count: testState.googleCalendarConnections.length }
          },
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { accountEmail: string }
            create: Record<string, unknown>
            update: Record<string, unknown>
          }) => {
            const idx = testState.googleCalendarConnections.findIndex(
              (c) => c["accountEmail"] === where.accountEmail,
            )
            if (idx >= 0) {
              testState.googleCalendarConnections[idx] = {
                ...testState.googleCalendarConnections[idx],
                ...update,
              }
              return testState.googleCalendarConnections[idx]
            }
            const created = { id: `gcal-${testState.googleCalendarConnections.length + 1}`, ...create }
            testState.googleCalendarConnections.push(created)
            return created
          },
        ),
      },
      eventAsset: {
        findMany: vi.fn(
          async (args?: { where?: { eventId?: string } }) =>
            testState.eventAssets.filter(
              (a) => !args?.where?.eventId || a["eventId"] === args.where.eventId,
            ),
        ),
        findFirst: vi.fn(
          async (args?: { where?: { id?: string; eventId?: string } }) =>
            testState.eventAssets.find(
              (a) =>
                (!args?.where?.id || a["id"] === args.where.id) &&
                (!args?.where?.eventId || a["eventId"] === args.where.eventId),
            ) ?? null,
        ),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Record<string, unknown>
          }) => {
            const idx = testState.eventAssets.findIndex((a) => a["id"] === where.id)
            if (idx < 0) return null
            testState.eventAssets[idx] = { ...testState.eventAssets[idx], ...data }
            return testState.eventAssets[idx]
          },
        ),
      },
      eventRoom: {
        findMany: vi.fn(
          async (args?: { where?: { eventId?: string } }) =>
            testState.eventRooms.filter(
              (r) => !args?.where?.eventId || r["eventId"] === args.where.eventId,
            ),
        ),
      },
      eventRunsheetItem: {
        findMany: vi.fn(
          async (args?: { where?: { eventId?: string } }) =>
            testState.eventRunsheets.filter(
              (r) => !args?.where?.eventId || r["eventId"] === args.where.eventId,
            ),
        ),
      },
      eventRosterMember: {
        findMany: vi.fn(async (args?: { where?: { eventId?: string } }) => {
          const ev = testState.portalEvents.find(
            (e) => e["id"] === args?.where?.eventId,
          )
          return Array.isArray(ev?.["roster"]) ? ev["roster"] : []
        }),
      },
      slackWorkspace: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          testState.slackWorkspaces.find((w) => w["id"] === where.id) ?? null,
        ),
      },
      slackChannel: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: {
              id?: string
              workspaceId_name?: { workspaceId: string; name: string }
            }
          }) =>
            testState.slackChannels.find(
              (c) =>
                (where.id && c["id"] === where.id) ||
                (where.workspaceId_name &&
                  c["workspaceId"] === where.workspaceId_name.workspaceId &&
                  c["name"] === where.workspaceId_name.name),
            ) ?? null,
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { workspaceId_name: { workspaceId: string; name: string } }
            create: Record<string, unknown>
            update: Record<string, unknown>
          }) => {
            const idx = testState.slackChannels.findIndex(
              (c) =>
                c["workspaceId"] === where.workspaceId_name.workspaceId &&
                c["name"] === where.workspaceId_name.name,
            )
            if (idx >= 0) {
              testState.slackChannels[idx] = {
                ...testState.slackChannels[idx],
                ...update,
              }
              return testState.slackChannels[idx]
            }
            const created = {
              id: `sch-${testState.slackChannels.length + 1}`,
              ...create,
              createdAt: new Date(),
            }
            testState.slackChannels.push(created)
            return created
          },
        ),
      },
      slackDispatchLog: {
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = { id: `sdlog-${testState.slackDispatchLogs.length + 1}`, ...data }
          testState.slackDispatchLogs.push(created)
          return created
        }),
      },
      eventTask: {
        findMany: vi.fn(async () => []),
        count: vi.fn(async () => 0),
      },
      eventTaskDependency: {
        findMany: vi.fn(async () => []),
      },
      eventIncident: {
        findMany: vi.fn(async () => []),
      },
      inventoryCheckout: {
        findMany: vi.fn(async () => []),
      },
      procurementRequest: {
        findMany: vi.fn(async () => []),
        groupBy: vi.fn(async () => []),
      },
      codeforcesProfile: {
        findMany: vi.fn(async () =>
          testState.codeforcesProfiles.map((p) => {
            const user = testState.insightMembers.find((m) => m.id === p["userId"])
            return {
              ...p,
              user: user
                ? { name: user.name, graduationYear: user.graduationYear }
                : { name: "Member", graduationYear: 2028 },
            }
          }),
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { userId: string }
            create: Record<string, unknown>
            update: Record<string, unknown>
          }) => {
            const idx = testState.codeforcesProfiles.findIndex(
              (p) => p["userId"] === where.userId,
            )
            if (idx >= 0) {
              testState.codeforcesProfiles[idx] = {
                ...testState.codeforcesProfiles[idx],
                ...update,
              }
              return testState.codeforcesProfiles[idx]
            }
            const created = { id: `cfp-${testState.codeforcesProfiles.length + 1}`, ...create }
            testState.codeforcesProfiles.push(created)
            return created
          },
        ),
      },
      academyContest: {
        count: vi.fn(async () => testState.academyContests.length),
        findMany: vi.fn(async () => testState.academyContests),
        findFirst: vi.fn(
          async (args?: { where?: { id?: string; isActive?: boolean } }) => {
            const targetId = args?.where?.id
            const fromInsight = testState.insightMembers.find(
              (m) =>
                (!targetId || m.id === targetId) &&
                (args?.where?.isActive === undefined ||
                  m.isActive === args.where.isActive),
            )
            if (fromInsight) return fromInsight
            const fromSession = Array.from(testState.sessions.values()).find(
              (u) =>
                (!targetId || u.id === targetId) &&
                (args?.where?.isActive === undefined ||
                  u.isActive === args.where.isActive),
            )
            return fromSession ?? null
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          const matched = testState.academyContests.find(
            (c) => c["id"] === where.id,
          )
          if (matched) return matched
          return where.id === "contest-cert-1"
            ? {
              id: "contest-cert-1",
              title: "Algonauts Mashup #7",
              platform: "CODEFORCES",
              startsAt: new Date("2026-12-01T12:00:00.000Z"),
              participations: [
                {
                  userId: "u-top-1",
                  participated: true,
                  rank: 1,
                  problemsSolved: 5,
                  user: {
                    id: "u-top-1",
                    name: "Top Coder",
                    email: "topcoder@adypu.edu.in",
                    cfHandle: "topcoder",
                  },
                },
              ],
            }
            : null
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          testState.academyContests = testState.academyContests.filter(
            (c) => c["id"] !== where.id,
          )
          return { id: where.id }
        }),
      },
      certificate: {
        findMany: vi.fn(
          async (args?: {
            where?: {
              eventId?: string
              contestId?: string
              userId?: string
              kind?: string
              skillTrackKey?: string | { not?: null }
              revokedAt?: null
              recipientEmail?: { in?: string[] }
              OR?: Array<{ userId?: string; recipientEmail?: string }>
            }
          }) => {
            const w = args?.where
            return testState.certificates.filter((cert) => {
              if (!w) return true
              if (w.eventId && cert["eventId"] !== w.eventId) return false
              if (w.contestId && cert["contestId"] !== w.contestId) return false
              if (w.userId && cert["userId"] !== w.userId) return false
              if (w.kind && cert["kind"] !== w.kind) return false
              if (
                typeof w.skillTrackKey === "string" &&
                cert["skillTrackKey"] !== w.skillTrackKey
              ) {
                return false
              }
              if (
                typeof w.skillTrackKey === "object" &&
                w.skillTrackKey !== null &&
                w.skillTrackKey.not === null &&
                !cert["skillTrackKey"]
              ) {
                return false
              }
              if (w.revokedAt === null && cert["revokedAt"] !== null) {
                return false
              }
              if (
                w.recipientEmail?.in &&
                !w.recipientEmail.in.includes(
                  String(cert["recipientEmail"]).toLowerCase(),
                )
              ) {
                return false
              }
              if (w.OR) {
                const matchOr = w.OR.some(
                  (clause) =>
                    (clause.userId && cert["userId"] === clause.userId) ||
                    (clause.recipientEmail &&
                      String(cert["recipientEmail"]).toLowerCase() ===
                      clause.recipientEmail.toLowerCase()),
                )
                if (!matchOr) return false
              }
              return true
            })
          },
        ),
        findFirst: vi.fn(
          async (args?: {
            where?: {
              userId?: string
              kind?: string
              skillTrackKey?: string
              revokedAt?: null
            }
          }) => {
            const w = args?.where
            return (
              testState.certificates.find((cert) => {
                if (!w) return true
                if (w.userId && cert["userId"] !== w.userId) return false
                if (w.kind && cert["kind"] !== w.kind) return false
                if (w.skillTrackKey && cert["skillTrackKey"] !== w.skillTrackKey) {
                  return false
                }
                if (w.revokedAt === null && cert["revokedAt"] !== null) {
                  return false
                }
                return true
              }) ?? null
            )
          },
        ),
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { id?: string; certCode?: string }
          }) =>
            testState.certificates.find(
              (c) =>
                (where.id && c["id"] === where.id) ||
                (where.certCode && c["certCode"] === where.certCode),
            ) ?? null,
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const ev = data["eventId"]
            ? testState.portalEvents.find((e) => e["id"] === data["eventId"])
            : null
          const created = {
            id: `cert-${testState.certificates.length + 1}`,
            certCode: String(data["certCode"]),
            kind: String(data["kind"]),
            recipientName: String(data["recipientName"]),
            recipientEmail: String(data["recipientEmail"]),
            userId: (data["userId"] as string | null) ?? null,
            eventId: (data["eventId"] as string | null) ?? null,
            contestId: (data["contestId"] as string | null) ?? null,
            skillTrackKey: (data["skillTrackKey"] as string | null) ?? null,
            skillTrackLabel: (data["skillTrackLabel"] as string | null) ?? null,
            title: String(data["title"]),
            roleTitle: String(data["roleTitle"]),
            signatoryName: (data["signatoryName"] as string | null) ?? null,
            signatoryTitle: (data["signatoryTitle"] as string | null) ?? null,
            notes: (data["notes"] as string | null) ?? null,
            issuedAt: new Date(),
            issuedByUserId: (data["issuedByUserId"] as string | null) ?? null,
            issuedBy: { id: "u-org", name: "Event Organizer" },
            revokedAt: null,
            revokedReason: null,
            event: ev
              ? {
                id: String(ev["id"]),
                title: String(ev["title"]),
                startsAt: (ev["startsAt"] as Date) ?? new Date(),
                venueSummary: (ev["venueSummary"] as string | null) ?? null,
              }
              : null,
            contest:
              data["contestId"] === "contest-cert-1"
                ? {
                  id: "contest-cert-1",
                  title: "Algonauts Mashup #7",
                  platform: "CODEFORCES",
                  startsAt: new Date("2026-12-01T12:00:00.000Z"),
                }
                : null,
          }
          testState.certificates.unshift(created)
          return created
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Record<string, unknown>
          }) => {
            const idx = testState.certificates.findIndex(
              (c) => c["id"] === where.id,
            )
            if (idx >= 0) {
              testState.certificates[idx] = {
                ...testState.certificates[idx],
                ...data,
              }
              return testState.certificates[idx]
            }
            return null
          },
        ),
      },
      financeTransaction: {
        findMany: vi.fn(async () => testState.financeTransactions),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const ev = data["eventId"]
            ? testState.portalEvents.find((e) => e["id"] === data["eventId"])
            : null
          const created = {
            id: `ftx-${testState.financeTransactions.length + 1}`,
            kind: String(data["kind"]),
            category: String(data["category"]),
            title: String(data["title"]),
            amountInr: Number(data["amountInr"]),
            occurredAt: (data["occurredAt"] as Date) ?? new Date(),
            sponsorOrCounterparty:
              (data["sponsorOrCounterparty"] as string | null) ?? null,
            referenceCode: (data["referenceCode"] as string | null) ?? null,
            receiptUrl: (data["receiptUrl"] as string | null) ?? null,
            notes: (data["notes"] as string | null) ?? null,
            eventId: (data["eventId"] as string | null) ?? null,
            event: ev ? { id: String(ev["id"]), title: String(ev["title"]) } : null,
            recordedByUserId:
              (data["recordedByUserId"] as string | null) ?? null,
            recordedBy: null,
            createdAt: new Date(),
          }
          testState.financeTransactions.unshift(created)
          return created
        }),
        groupBy: vi.fn(
          async (args?: {
            by?: string[]
            where?: { eventId?: { not?: null } }
          }) => {
            const by = args?.by ?? ["kind"]
            const rows = args?.where?.eventId?.not === null
              ? testState.financeTransactions.filter((t) => Boolean(t["eventId"]))
              : testState.financeTransactions
            const map = new Map<
              string,
              { kind: string; eventId: string | null; amountInr: number }
            >()
            for (const row of rows) {
              const kind = String(row["kind"])
              const eventId = (row["eventId"] as string | null) ?? null
              const key = by.includes("eventId") ? `${eventId ?? ""}::${kind}` : kind
              const prev = map.get(key) ?? { kind, eventId, amountInr: 0 }
              prev.amountInr += Number(row["amountInr"] ?? 0)
              map.set(key, prev)
            }
            return Array.from(map.values()).map((v) => ({
              kind: v.kind,
              ...(by.includes("eventId") ? { eventId: v.eventId } : {}),
              _sum: { amountInr: v.amountInr },
            }))
          },
        ),
      },
      reimbursementClaim: {
        findMany: vi.fn(
          async (args?: {
            where?: { claimantUserId?: string }
            select?: { claimCode?: boolean }
          }) => {
            const targetUserId = args?.where?.claimantUserId
            const matching = targetUserId
              ? testState.reimbursementClaims.filter(
                (c) => c["claimantUserId"] === targetUserId,
              )
              : testState.reimbursementClaims
            return matching
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          testState.reimbursementClaims.find((c) => c["id"] === where.id) ??
          null,
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const ev = data["eventId"]
            ? testState.portalEvents.find((e) => e["id"] === data["eventId"])
            : null
          const claimantUser = Array.from(testState.sessions.values()).find(
            (u) => u.id === data["claimantUserId"],
          )
          const created = {
            id: `claim-${testState.reimbursementClaims.length + 1}`,
            claimCode: String(data["claimCode"]),
            title: String(data["title"]),
            category: String(data["category"]),
            amountInr: Number(data["amountInr"]),
            incurredAt: (data["incurredAt"] as Date) ?? new Date(),
            upiOrPaymentHint:
              (data["upiOrPaymentHint"] as string | null) ?? null,
            receiptUrl: (data["receiptUrl"] as string | null) ?? null,
            notes: (data["notes"] as string | null) ?? null,
            status: String(data["status"] ?? "SUBMITTED"),
            claimantUserId: String(data["claimantUserId"]),
            claimant: {
              id: String(data["claimantUserId"]),
              name: claimantUser?.name ?? "Club Member",
              email: claimantUser?.email ?? "member@adypu.edu.in",
            },
            eventId: (data["eventId"] as string | null) ?? null,
            event: ev ? { id: String(ev["id"]), title: String(ev["title"]) } : null,
            procurement: null,
            reviewedBy: null,
            reviewedAt: null,
            reviewNote: null,
            reimbursedAt: null,
            paymentReference: null,
            linkedLedgerTxId: null,
            createdAt: new Date(),
          }
          testState.reimbursementClaims.unshift(created)
          return created
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Record<string, unknown>
          }) => {
            const idx = testState.reimbursementClaims.findIndex(
              (c) => c["id"] === where.id,
            )
            if (idx < 0) return null
            testState.reimbursementClaims[idx] = {
              ...testState.reimbursementClaims[idx],
              ...data,
            }
            return testState.reimbursementClaims[idx]
          },
        ),
        updateMany: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id?: string; status?: string | { in?: string[] } }
            data: Record<string, unknown>
          }) => {
            let count = 0
            testState.reimbursementClaims = testState.reimbursementClaims.map(
              (c) => {
                const matchId = !where.id || c["id"] === where.id
                const matchStatus = !where.status
                  ? true
                  : typeof where.status === "string"
                    ? c["status"] === where.status
                    : Boolean(where.status.in?.includes(String(c["status"])))
                if (matchId && matchStatus) {
                  count += 1
                  return { ...c, ...data }
                }
                return c
              },
            )
            return { count }
          },
        ),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          testState.reimbursementClaims = testState.reimbursementClaims.filter(
            (c) => c["id"] !== where.id,
          )
          return { id: where.id }
        }),
        deleteMany: vi.fn(
          async ({
            where,
          }: {
            where: { id?: string; status?: string }
          }) => {
            const before = testState.reimbursementClaims.length
            testState.reimbursementClaims = testState.reimbursementClaims.filter(
              (c) =>
                !(
                  (!where.id || c["id"] === where.id) &&
                  (!where.status || c["status"] === where.status)
                ),
            )
            return { count: before - testState.reimbursementClaims.length }
          },
        ),
        groupBy: vi.fn(
          async (args?: {
            by?: string[]
            where?: {
              claimantUserId?: string
              eventId?: { not?: null }
              status?: { in?: string[] }
            }
          }) => {
            const by = args?.by ?? ["status"]
            const w = args?.where
            const rows = testState.reimbursementClaims.filter((c) => {
              if (w?.claimantUserId && c["claimantUserId"] !== w.claimantUserId) {
                return false
              }
              if (w?.eventId?.not === null && !c["eventId"]) {
                return false
              }
              if (w?.status?.in && !w.status.in.includes(String(c["status"]))) {
                return false
              }
              return true
            })
            const map = new Map<
              string,
              {
                status: string
                eventId: string | null
                count: number
                amountInr: number
              }
            >()
            for (const row of rows) {
              const status = String(row["status"])
              const eventId = (row["eventId"] as string | null) ?? null
              const key = by.includes("eventId")
                ? eventId ?? ""
                : status
              const prev = map.get(key) ?? {
                status,
                eventId,
                count: 0,
                amountInr: 0,
              }
              prev.count += 1
              prev.amountInr += Number(row["amountInr"] ?? 0)
              map.set(key, prev)
            }
            return Array.from(map.values()).map((v) => ({
              ...(by.includes("status") ? { status: v.status } : {}),
              ...(by.includes("eventId") ? { eventId: v.eventId } : {}),
              _count: { _all: v.count },
              _sum: { amountInr: v.amountInr },
            }))
          },
        ),
      },
      clubForm: {
        findMany: vi.fn(async () => testState.forms),
        findUnique: vi.fn(
          async ({
            where,
            include,
          }: {
            where: { id?: string; slug?: string }
            include?: { submissions?: unknown }
          }) => {
            const found = testState.forms.find(
              (f) =>
                (where.id && f["id"] === where.id) ||
                (where.slug && f["slug"] === where.slug),
            )
            if (!found) return null
            if (!include?.submissions) return found
            const subs = testState.formSubmissions
              .filter((s) => s["formId"] === found["id"])
              .sort(
                (a, b) =>
                  (b["createdAt"] as Date).getTime() -
                  (a["createdAt"] as Date).getTime(),
              )
            return { ...found, submissions: subs }
          },
        ),
      },
      clubFormSubmission: {
        findMany: vi.fn(
          async (args?: {
            where?: {
              formId?: string | { in?: string[] }
              status?: string
              OR?: Array<{ submittedByUserId?: string; submitterEmail?: string }>
            }
          }) => {
            return testState.formSubmissions.filter((sub) => {
              const w = args?.where
              if (!w) return true
              if (w.status && sub["status"] !== w.status) return false
              if (typeof w.formId === "string" && sub["formId"] !== w.formId) {
                return false
              }
              if (
                w.formId &&
                typeof w.formId === "object" &&
                w.formId.in &&
                !w.formId.in.includes(String(sub["formId"]))
              ) {
                return false
              }
              if (w.OR) {
                const matchOr = w.OR.some(
                  (clause) =>
                    (clause.submittedByUserId &&
                      sub["submittedByUserId"] === clause.submittedByUserId) ||
                    (clause.submitterEmail &&
                      sub["submitterEmail"] === clause.submitterEmail),
                )
                if (!matchOr) return false
              }
              return true
            })
          },
        ),
        findFirst: vi.fn(
          async (args?: {
            where?: { id?: string; formId?: string; submitterEmail?: string }
          }) => {
            const w = args?.where
            return (
              testState.formSubmissions.find(
                (sub) =>
                  (!w?.id || sub["id"] === w.id) &&
                  (!w?.formId || sub["formId"] === w.formId) &&
                  (!w?.submitterEmail ||
                    sub["submitterEmail"] === w.submitterEmail),
              ) ?? null
            )
          },
        ),
        count: vi.fn(
          async (args?: { where?: { formId?: string; status?: string } }) => {
            const w = args?.where
            return testState.formSubmissions.filter(
              (sub) =>
                (!w?.formId || sub["formId"] === w.formId) &&
                (!w?.status || sub["status"] === w.status),
            ).length
          },
        ),
        groupBy: vi.fn(
          async (args?: { where?: { formId?: { in?: string[] } } }) => {
            const allowedIds = args?.where?.formId?.in
            const counts = new Map<string, number>()
            for (const sub of testState.formSubmissions) {
              const fId = String(sub["formId"])
              if (allowedIds && !allowedIds.includes(fId)) continue
              const key = `${fId}::${String(sub["status"])}`
              counts.set(key, (counts.get(key) ?? 0) + 1)
            }
            return Array.from(counts.entries()).map(([key, total]) => {
              const [formId, status] = key.split("::")
              return { formId, status, _count: { _all: total } }
            })
          },
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: `fsub-${testState.formSubmissions.length + 1}`,
            formId: String(data["formId"]),
            submittedByUserId:
              (data["submittedByUserId"] as string | null) ?? null,
            submittedBy: null,
            submitterName: (data["submitterName"] as string | null) ?? null,
            submitterEmail: (data["submitterEmail"] as string | null) ?? null,
            answers: (data["answers"] as Record<string, unknown>) ?? {},
            status:
              (data["status"] as string) ?? FormSubmissionStatus.CONFIRMED,
            syncedCheckinId: null,
            passCode: null,
            createdAt: new Date(
              Date.now() + testState.formSubmissions.length * 1000,
            ),
          }
          testState.formSubmissions.push(created)
          return created
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Record<string, unknown>
          }) => {
            const idx = testState.formSubmissions.findIndex(
              (s) => s["id"] === where.id,
            )
            if (idx >= 0) {
              testState.formSubmissions[idx] = {
                ...testState.formSubmissions[idx],
                ...data,
              }
              return testState.formSubmissions[idx]
            }
            return null
          },
        ),
      },
      eventCheckin: {
        findMany: vi.fn(
          async (args?: {
            where?: {
              participantEmail?: string
              eventId?: string
              status?: string
              id?: { in?: string[] }
            }
          }) => {
            const w = args?.where
            return testState.portalCheckins.filter(
              (c) =>
                (!w?.participantEmail ||
                  c["participantEmail"] === w.participantEmail) &&
                (!w?.eventId || c["eventId"] === w.eventId) &&
                (!w?.status || c["status"] === w.status) &&
                (!w?.id?.in || w.id.in.includes(String(c["id"]))),
            )
          },
        ),
        findUnique: vi.fn(
          async (args?: {
            where?: {
              eventId_participantEmail?: {
                eventId: string
                participantEmail: string
              }
            }
          }) => {
            const pair = args?.where?.eventId_participantEmail
            if (!pair) return null
            return (
              testState.portalCheckins.find(
                (c) =>
                  c["eventId"] === pair.eventId &&
                  c["participantEmail"] === pair.participantEmail,
              ) ?? null
            )
          },
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: `chk-${testState.portalCheckins.length + 1}`,
            ...data,
            assignedRoom: null,
            event: testState.portalEvents[0] ?? {
              id: String(data["eventId"]),
              slug: "evt",
              title: "Portal Event",
              category: "CONTEST",
              status: "READY",
              startsAt: new Date(),
              endsAt: new Date(Date.now() + 3600_000),
              timezone: "Asia/Kolkata",
              venueSummary: "Hall A",
            },
            createdAt: new Date(),
          }
          testState.portalCheckins.push(created)
          return created
        }),
      },
      user: {
        findMany: vi.fn(
          async (args?: { where?: { email?: { in?: string[] } } }) => {
            const inEmails = args?.where?.email?.in
            if (!inEmails) return testState.insightMembers
            const lowered = new Set(inEmails.map((e) => e.toLowerCase()))
            return testState.insightMembers.filter((m) =>
              lowered.has(m.email.toLowerCase()),
            )
          },
        ),
        findFirst: vi.fn(
          async (args?: { where?: { id?: string; isActive?: boolean } }) => {
            const targetId = args?.where?.id
            const fromInsight = testState.insightMembers.find(
              (m) =>
                (!targetId || m.id === targetId) &&
                (args?.where?.isActive === undefined ||
                  m.isActive === args.where.isActive),
            )
            if (fromInsight) return fromInsight
            const fromSession = Array.from(testState.sessions.values()).find(
              (u) =>
                (!targetId || u.id === targetId) &&
                (args?.where?.isActive === undefined ||
                  u.isActive === args.where.isActive),
            )
            return fromSession ?? null
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          const found = testState.insightMembers.find((m) => m.id === where.id)
          if (!found) return null
          const userIdentities = testState.slackIdentities
            .filter((s) => s["userId"] === found.id)
            .map((s) => ({
              ...s,
              workspace:
                testState.slackWorkspaces.find(
                  (w) => w["id"] === s["workspaceId"],
                ) ?? { id: String(s["workspaceId"]), name: "Club", isActive: false },
            }))
          const cfProfile =
            testState.codeforcesProfiles.find((p) => p["userId"] === found.id) ??
            null
          return {
            baseRole: BaseRole.MEMBER,
            allowPersonalEmail: false,
            avatarUrl: null,
            linkedinUrl: null,
            lastLoginAt: null,
            ...found,
            departmentMemberships: [],
            userRoles: testState.dbUserRolesById[found.id] ?? [],
            slackIdentities: userIdentities,
            codeforcesProfile: cfProfile,
            contestParticipations: [],
            eventRosterMemberships: [],
          }
        }),
      },
      slackTemplate: {
        findMany: vi.fn(async () => testState.slackTemplates),
        findUnique: vi.fn(
          async ({ where }: { where: { id?: string; slug?: string } }) =>
            testState.slackTemplates.find(
              (t) =>
                (where.id && t.id === where.id) ||
                (where.slug && t.slug === where.slug),
            ) ?? null,
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: `st-${testState.slackTemplates.length + 1}`,
            slug: String(data["slug"]),
            name: String(data["name"]),
            title: String(data["title"]),
            message: String(data["message"]),
            linkUrl: (data["linkUrl"] as string | null) ?? null,
            createdByUserId:
              (data["createdByUserId"] as string | null) ?? null,
            createdBy: { id: "u-slack", name: "Slack Lead" },
            createdAt: new Date(),
            updatedAt: new Date(),
          }
          testState.slackTemplates.push(created)
          return created
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          testState.slackTemplates = testState.slackTemplates.filter(
            (t) => t.id !== where.id,
          )
          return { id: where.id }
        }),
      },
      mailProviderSetting: {
        upsert: vi.fn(async () =>
          testState.mailSetting ?? {
            id: "default",
            provider: "DRY_RUN",
            senderName: "Algonauts Programming Club",
            senderEmail: "algonautscp@gmail.com",
            replyToEmail: null,
            apiKeyEnc: null,
            gmailAccountEmail: null,
            gmailRefreshTokenEnc: null,
            gmailAccessTokenEnc: null,
            gmailAccessTokenExpiresAt: null,
            autoSendFormPasses: true,
            updatedAt: new Date(),
          },
        ),
      },
      event: {
        findMany: vi.fn(
          async (args?: {
            where?: { status?: { in?: string[] } }
          }) => {
            const statuses = args?.where?.status?.in
            if (!statuses) return testState.portalEvents
            return testState.portalEvents.filter((ev) =>
              statuses.includes(String(ev["status"])),
            )
          },
        ),
        findFirst: vi.fn(
          async (args?: { where?: { id?: string; isActive?: boolean } }) => {
            const targetId = args?.where?.id
            const fromInsight = testState.insightMembers.find(
              (m) =>
                (!targetId || m.id === targetId) &&
                (args?.where?.isActive === undefined ||
                  m.isActive === args.where.isActive),
            )
            if (fromInsight) return fromInsight
            const fromSession = Array.from(testState.sessions.values()).find(
              (u) =>
                (!targetId || u.id === targetId) &&
                (args?.where?.isActive === undefined ||
                  u.isActive === args.where.isActive),
            )
            return fromSession ?? null
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          const portalHit = testState.portalEvents.find(
            (e) => e["id"] === where.id,
          )
          if (portalHit) return portalHit
          return where.id === "evt-1"
            ? {
              id: "evt-1",
              slug: "algonauts-hackathon",
              title: "Algonauts Hackathon",
              status: "READY",
              leadUserId: null,
              roster: [],
              rooms: [
                {
                  id: "room-301",
                  roomCode: "301",
                  name: "Lab 301",
                  floorLabel: "Third Floor",
                },
              ],
            }
            : null
        }),
      },
      eventLogisticsItem: {
        findMany: vi.fn(async ({ where }: { where: { eventId: string } }) =>
          testState.eventLogisticsItems.filter(
            (i) => i.eventId === where.eventId,
          ),
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: `eli-${testState.eventLogisticsItems.length + 1}`,
            eventId: String(data["eventId"]),
            itemName: String(data["itemName"]),
            category: String(data["category"] ?? "General"),
            requiredQty: Number(data["requiredQty"] ?? 1),
            securedQty: Number(data["securedQty"] ?? 0),
            unitLabel: String(data["unitLabel"] ?? "pcs"),
            status: String(data["status"] ?? EventLogisticsStatus.NEEDED),
            estimatedUnitCostInr:
              (data["estimatedUnitCostInr"] as number | null) ?? null,
            assignedRoomId: (data["assignedRoomId"] as string | null) ?? null,
            assigneeUserId: (data["assigneeUserId"] as string | null) ?? null,
            notes: (data["notes"] as string | null) ?? null,
            createdByUserId:
              (data["createdByUserId"] as string | null) ?? null,
            assignedRoom:
              data["assignedRoomId"] === "room-301"
                ? {
                  id: "room-301",
                  roomCode: "301",
                  name: "Lab 301",
                  floorLabel: "Third Floor",
                }
                : null,
            assignee: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          }
          testState.eventLogisticsItems.push(created)
          return created
        }),
        createMany: vi.fn(
          async ({
            data,
          }: {
            data: Array<Record<string, unknown>>
          }) => {
            for (const row of data) {
              testState.eventLogisticsItems.push({
                id: `eli-${testState.eventLogisticsItems.length + 1}`,
                eventId: String(row["eventId"]),
                itemName: String(row["itemName"]),
                category: String(row["category"] ?? "General"),
                requiredQty: Number(row["requiredQty"] ?? 1),
                securedQty: Number(row["securedQty"] ?? 0),
                unitLabel: String(row["unitLabel"] ?? "pcs"),
                status: String(row["status"] ?? EventLogisticsStatus.NEEDED),
                estimatedUnitCostInr:
                  (row["estimatedUnitCostInr"] as number | null) ?? null,
                assignedRoomId:
                  (row["assignedRoomId"] as string | null) ?? null,
                assigneeUserId:
                  (row["assigneeUserId"] as string | null) ?? null,
                notes: (row["notes"] as string | null) ?? null,
                createdByUserId:
                  (row["createdByUserId"] as string | null) ?? null,
                assignedRoom:
                  row["assignedRoomId"] === "room-301"
                    ? {
                      id: "room-301",
                      roomCode: "301",
                      name: "Lab 301",
                      floorLabel: "Third Floor",
                    }
                    : null,
                assignee: null,
                createdAt: new Date(),
                updatedAt: new Date(),
              })
            }
            return { count: data.length }
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          testState.eventLogisticsItems.find((i) => i.id === where.id) ?? null,
        ),
      },
      inventoryItem: {
        findMany: vi.fn(async () => testState.inventoryItems),
      },
      role: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(
          async (args: {
            data: {
              name: string
              slug: string
              description: string | null
              permissions: { create: Array<{ permissionKey: string }> }
            }
          }) => ({
            id: "role-vp-1",
            name: args.data.name,
            slug: args.data.slug,
            description: args.data.description,
            permissions: args.data.permissions.create,
            _count: { userRoles: 0 },
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        ),
      },
      skillNode: {
        count: vi.fn(async () => testState.skillNodes.length),
        findMany: vi.fn(
          async (args?: {
            where?: { isPublished?: boolean }
            include?: { problems?: unknown }
          }) => {
            const rows = args?.where?.isPublished
              ? testState.skillNodes.filter((n) => n["isPublished"] !== false)
              : testState.skillNodes
            return rows.map((n) => ({
              ...n,
              problems: testState.skillNodeProblems
                .filter((p) => p["nodeId"] === n["id"])
                .sort(
                  (a, b) =>
                    Number(a["sortOrder"] ?? 0) - Number(b["sortOrder"] ?? 0),
                ),
            }))
          },
        ),
        findUnique: vi.fn(
          async ({
            where,
            include,
          }: {
            where: { id: string }
            include?: { problems?: unknown }
          }) => {
            const node = testState.skillNodes.find((n) => n["id"] === where.id)
            if (!node) return null
            if (!include?.problems) return node
            return {
              ...node,
              problems: testState.skillNodeProblems
                .filter((p) => p["nodeId"] === node["id"])
                .sort(
                  (a, b) =>
                    Number(a["sortOrder"] ?? 0) - Number(b["sortOrder"] ?? 0),
                ),
            }
          },
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const id = `snode-${testState.skillNodes.length + 1}-${Math.random().toString(36).slice(2, 6)}`
          const created = {
            id,
            slug: String(data["slug"]),
            title: String(data["title"]),
            category: String(data["category"] ?? "FOUNDATIONS"),
            summary: (data["summary"] as string | null | undefined) ?? null,
            guideMarkdown:
              (data["guideMarkdown"] as string | null | undefined) ?? null,
            tier: Number(data["tier"] ?? 0),
            posX: Number(data["posX"] ?? 0),
            posY: Number(data["posY"] ?? 0),
            minRequiredCount:
              (data["minRequiredCount"] as number | null | undefined) ?? null,
            resources: data["resources"] ?? [],
            isPublished: data["isPublished"] !== false,
            createdAt: new Date(),
            updatedAt: new Date(),
          }
          testState.skillNodes.push(created)
          const nested = data["problems"] as
            | { create?: Array<Record<string, unknown>> }
            | undefined
          if (nested?.create) {
            for (const prob of nested.create) {
              testState.skillNodeProblems.push({
                id: `sprob-${testState.skillNodeProblems.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
                nodeId: id,
                title: String(prob["title"]),
                platform: String(prob["platform"]),
                externalId: String(prob["externalId"]),
                url: String(prob["url"]),
                difficulty: (prob["difficulty"] as string | null) ?? null,
                required: prob["required"] !== false,
                sortOrder: Number(prob["sortOrder"] ?? 0),
                createdAt: new Date(),
              })
            }
          }
          return created
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Record<string, unknown>
          }) => {
            const idx = testState.skillNodes.findIndex(
              (n) => n["id"] === where.id,
            )
            if (idx < 0) return null
            testState.skillNodes[idx] = {
              ...testState.skillNodes[idx],
              ...data,
              updatedAt: new Date(),
            }
            return testState.skillNodes[idx]
          },
        ),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          const removedProbIds = new Set(
            testState.skillNodeProblems
              .filter((p) => p["nodeId"] === where.id)
              .map((p) => String(p["id"])),
          )
          testState.skillNodes = testState.skillNodes.filter(
            (n) => n["id"] !== where.id,
          )
          testState.skillEdges = testState.skillEdges.filter(
            (e) =>
              e["fromNodeId"] !== where.id && e["toNodeId"] !== where.id,
          )
          testState.skillNodeProblems = testState.skillNodeProblems.filter(
            (p) => p["nodeId"] !== where.id,
          )
          testState.skillNodeProgresses = testState.skillNodeProgresses.filter(
            (p) => p["nodeId"] !== where.id,
          )
          testState.skillProblemCompletions =
            testState.skillProblemCompletions.filter(
              (c) => !removedProbIds.has(String(c["problemId"])),
            )
          return { id: where.id }
        }),
        deleteMany: vi.fn(async () => {
          const count = testState.skillNodes.length
          testState.skillNodes = []
          testState.skillEdges = []
          testState.skillNodeProblems = []
          testState.skillNodeProgresses = []
          testState.skillProblemCompletions = []
          return { count }
        }),
      },
      skillEdge: {
        findMany: vi.fn(async () => testState.skillEdges),
        findUnique: vi.fn(
          async ({ where }: { where: { id: string } }) =>
            testState.skillEdges.find((e) => e["id"] === where.id) ?? null,
        ),
        create: vi.fn(
          async ({
            data,
          }: {
            data: { fromNodeId: string; toNodeId: string }
          }) => {
            const created = {
              id: `sedge-${testState.skillEdges.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
              fromNodeId: data.fromNodeId,
              toNodeId: data.toNodeId,
              createdAt: new Date(),
            }
            testState.skillEdges.push(created)
            return created
          },
        ),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          testState.skillEdges = testState.skillEdges.filter(
            (e) => e["id"] !== where.id,
          )
          return { id: where.id }
        }),
        createMany: vi.fn(
          async ({
            data,
          }: {
            data: Array<{ fromNodeId: string; toNodeId: string }>
          }) => {
            for (const row of data) {
              const dup = testState.skillEdges.some(
                (e) =>
                  e["fromNodeId"] === row.fromNodeId &&
                  e["toNodeId"] === row.toNodeId,
              )
              if (!dup) {
                testState.skillEdges.push({
                  id: `sedge-${testState.skillEdges.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
                  fromNodeId: row.fromNodeId,
                  toNodeId: row.toNodeId,
                  createdAt: new Date(),
                })
              }
            }
            return { count: data.length }
          },
        ),
      },
      skillNodeProblem: {
        findUnique: vi.fn(
          async ({ where }: { where: { id: string } }) => {
            const prob = testState.skillNodeProblems.find(
              (p) => p["id"] === where.id,
            )
            if (!prob) return null
            const node = testState.skillNodes.find(
              (n) => n["id"] === prob["nodeId"],
            )
            return {
              ...prob,
              node: node
                ? {
                  id: String(node["id"]),
                  title: String(node["title"]),
                  isPublished: node["isPublished"] !== false,
                }
                : null,
            }
          },
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: `sprob-${testState.skillNodeProblems.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
            nodeId: String(data["nodeId"]),
            title: String(data["title"]),
            platform: String(data["platform"]),
            externalId: String(data["externalId"]),
            url: String(data["url"]),
            difficulty: (data["difficulty"] as string | null) ?? null,
            required: data["required"] !== false,
            sortOrder: Number(data["sortOrder"] ?? 0),
            createdAt: new Date(),
          }
          testState.skillNodeProblems.push(created)
          return created
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Record<string, unknown>
          }) => {
            const idx = testState.skillNodeProblems.findIndex(
              (p) => p["id"] === where.id,
            )
            if (idx < 0) return null
            testState.skillNodeProblems[idx] = {
              ...testState.skillNodeProblems[idx],
              ...data,
            }
            return testState.skillNodeProblems[idx]
          },
        ),
        deleteMany: vi.fn(
          async ({
            where,
          }: {
            where: { nodeId: string; id?: { notIn?: string[] } }
          }) => {
            const keep = where.id?.notIn ? new Set(where.id.notIn) : null
            const removedIds = new Set<string>()
            testState.skillNodeProblems = testState.skillNodeProblems.filter(
              (p) => {
                if (p["nodeId"] !== where.nodeId) return true
                if (keep && keep.has(String(p["id"]))) return true
                removedIds.add(String(p["id"]))
                return false
              },
            )
            testState.skillProblemCompletions =
              testState.skillProblemCompletions.filter(
                (c) => !removedIds.has(String(c["problemId"])),
              )
            return { count: removedIds.size }
          },
        ),
      },
      memberSkillNodeProgress: {
        findMany: vi.fn(
          async (args?: { where?: { userId?: string } }) =>
            testState.skillNodeProgresses.filter(
              (p) => !args?.where?.userId || p["userId"] === args.where.userId,
            ),
        ),
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { userId_nodeId: { userId: string; nodeId: string } }
          }) =>
            testState.skillNodeProgresses.find(
              (p) =>
                p["userId"] === where.userId_nodeId.userId &&
                p["nodeId"] === where.userId_nodeId.nodeId,
            ) ?? null,
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { userId_nodeId: { userId: string; nodeId: string } }
            create: Record<string, unknown>
            update: Record<string, unknown>
          }) => {
            const idx = testState.skillNodeProgresses.findIndex(
              (p) =>
                p["userId"] === where.userId_nodeId.userId &&
                p["nodeId"] === where.userId_nodeId.nodeId,
            )
            if (idx >= 0) {
              testState.skillNodeProgresses[idx] = {
                ...testState.skillNodeProgresses[idx],
                ...update,
              }
              return testState.skillNodeProgresses[idx]
            }
            const created = {
              id: `snprog-${testState.skillNodeProgresses.length + 1}`,
              ...create,
            }
            testState.skillNodeProgresses.push(created)
            return created
          },
        ),
      },
      memberSkillProblemCompletion: {
        findMany: vi.fn(
          async (args?: {
            where?: { userId?: string; problemId?: { in?: string[] } }
          }) =>
            testState.skillProblemCompletions.filter((c) => {
              const w = args?.where
              if (!w) return true
              if (w.userId && c["userId"] !== w.userId) return false
              if (
                w.problemId?.in &&
                !w.problemId.in.includes(String(c["problemId"]))
              ) {
                return false
              }
              return true
            }),
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { userId_problemId: { userId: string; problemId: string } }
            create: Record<string, unknown>
            update: Record<string, unknown>
          }) => {
            const idx = testState.skillProblemCompletions.findIndex(
              (c) =>
                c["userId"] === where.userId_problemId.userId &&
                c["problemId"] === where.userId_problemId.problemId,
            )
            if (idx >= 0) {
              testState.skillProblemCompletions[idx] = {
                ...testState.skillProblemCompletions[idx],
                ...update,
              }
              return testState.skillProblemCompletions[idx]
            }
            const created = {
              id: `spcomp-${testState.skillProblemCompletions.length + 1}`,
              submissionUrl: null,
              verifiedAt: new Date(),
              ...create,
            }
            testState.skillProblemCompletions.push(created)
            return created
          },
        ),
        deleteMany: vi.fn(
          async ({
            where,
          }: {
            where: { userId: string; problemId: string }
          }) => {
            testState.skillProblemCompletions =
              testState.skillProblemCompletions.filter(
                (c) =>
                  !(
                    c["userId"] === where.userId &&
                    c["problemId"] === where.problemId
                  ),
              )
            return { count: 1 }
          },
        ),
      },
      skillSkipQuestion: {
        count: vi.fn(async () => testState.skillSkipQuestions.length),
        findMany: vi.fn(
          async (args?: {
            where?: { nodeId?: string; id?: { in?: string[] } }
          }) =>
            testState.skillSkipQuestions
              .filter((q) => {
                const w = args?.where
                if (!w) return true
                if (w.nodeId && q["nodeId"] !== w.nodeId) return false
                if (w.id?.in && !w.id.in.includes(String(q["id"]))) return false
                return true
              })
              .sort(
                (a, b) => Number(a["sortOrder"] ?? 0) - Number(b["sortOrder"] ?? 0),
              ),
        ),
        createMany: vi.fn(
          async ({
            data,
          }: {
            data: Array<Record<string, unknown>>
          }) => {
            for (const row of data) {
              testState.skillSkipQuestions.push({
                id: `skq-${testState.skillSkipQuestions.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
                nodeId: String(row["nodeId"]),
                prompt: String(row["prompt"]),
                options: row["options"] ?? [],
                correctIndex: Number(row["correctIndex"] ?? 0),
                explanation: (row["explanation"] as string | null) ?? null,
                sortOrder: Number(row["sortOrder"] ?? 0),
                createdAt: new Date(),
              })
            }
            return { count: data.length }
          },
        ),
        deleteMany: vi.fn(
          async (args?: { where?: { nodeId?: string } }) => {
            const nodeId = args?.where?.nodeId
            testState.skillSkipQuestions = nodeId
              ? testState.skillSkipQuestions.filter(
                (q) => q["nodeId"] !== nodeId,
              )
              : []
            return { count: 1 }
          },
        ),
      },
      skillSkipChallengeProblem: {
        count: vi.fn(async () => testState.skillSkipChallenges.length),
        findMany: vi.fn(
          async (args?: { where?: { nodeId?: string } }) =>
            testState.skillSkipChallenges.filter(
              (c) => !args?.where?.nodeId || c["nodeId"] === args.where.nodeId,
            ),
        ),
        createMany: vi.fn(
          async ({
            data,
          }: {
            data: Array<Record<string, unknown>>
          }) => {
            for (const row of data) {
              testState.skillSkipChallenges.push({
                id: `skch-${testState.skillSkipChallenges.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
                nodeId: String(row["nodeId"]),
                title: String(row["title"]),
                externalId: String(row["externalId"]),
                url: String(row["url"]),
                difficulty: (row["difficulty"] as string | null) ?? null,
                createdAt: new Date(),
              })
            }
            return { count: data.length }
          },
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: `skch-${testState.skillSkipChallenges.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
            nodeId: String(data["nodeId"]),
            title: String(data["title"]),
            externalId: String(data["externalId"]),
            url: String(data["url"]),
            difficulty: (data["difficulty"] as string | null) ?? null,
            createdAt: new Date(),
          }
          testState.skillSkipChallenges.push(created)
          return created
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Record<string, unknown>
          }) => {
            const idx = testState.skillSkipChallenges.findIndex(
              (c) => c["id"] === where.id,
            )
            if (idx < 0) return null
            testState.skillSkipChallenges[idx] = {
              ...testState.skillSkipChallenges[idx],
              ...data,
            }
            return testState.skillSkipChallenges[idx]
          },
        ),
        deleteMany: vi.fn(
          async ({
            where,
          }: {
            where: { nodeId: string; id?: { notIn?: string[] } }
          }) => {
            const keep = where.id?.notIn ? new Set(where.id.notIn) : null
            testState.skillSkipChallenges =
              testState.skillSkipChallenges.filter(
                (c) =>
                  c["nodeId"] !== where.nodeId ||
                  Boolean(keep && keep.has(String(c["id"]))),
              )
            return { count: 1 }
          },
        ),
      },
      skillSkipAttempt: {
        findMany: vi.fn(
          async (args?: {
            where?: { userId?: string; nodeId?: string; status?: string }
          }) =>
            testState.skillSkipAttempts
              .filter((a) => {
                const w = args?.where
                if (!w) return true
                if (w.userId && a["userId"] !== w.userId) return false
                if (w.nodeId && a["nodeId"] !== w.nodeId) return false
                if (w.status && a["status"] !== w.status) return false
                return true
              })
              .sort(
                (a, b) =>
                  (b["startedAt"] as Date).getTime() -
                  (a["startedAt"] as Date).getTime(),
              ),
        ),
        findUnique: vi.fn(
          async ({ where }: { where: { id: string } }) =>
            testState.skillSkipAttempts.find((a) => a["id"] === where.id) ??
            null,
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          if (testState.forceNextSkipCreateP2002) {
            testState.forceNextSkipCreateP2002 = false
            throw Object.assign(new Error("Unique constraint failed"), {
              code: "P2002",
            })
          }
          if (
            data["status"] === SkillSkipAttemptStatus.ACTIVE &&
            testState.skillSkipAttempts.some(
              (a) =>
                a["userId"] === data["userId"] &&
                a["nodeId"] === data["nodeId"] &&
                a["status"] === SkillSkipAttemptStatus.ACTIVE,
            )
          ) {
            throw Object.assign(new Error("Unique constraint failed"), {
              code: "P2002",
            })
          }
          const created = {
            id: `skatt-${testState.skillSkipAttempts.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
            mcqAnswers: null,
            mcqScore: null,
            cfVerified: false,
            submittedAt: null,
            cooldownUntil: null,
            failureReason: null,
            ...data,
          }
          testState.skillSkipAttempts.push(created)
          return created
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Record<string, unknown>
          }) => {
            const idx = testState.skillSkipAttempts.findIndex(
              (a) => a["id"] === where.id,
            )
            if (idx < 0) return null
            testState.skillSkipAttempts[idx] = {
              ...testState.skillSkipAttempts[idx],
              ...data,
            }
            return testState.skillSkipAttempts[idx]
          },
        ),
      },
      auditLog: {
        findMany: vi.fn(async (args?: { take?: number }) => {
          const all = [
            {
              id: "audit-1",
              action: "AUTH_LOGIN_SUCCESS",
              actor: { id: "u-1", name: "User One", email: "u1@adypu.edu.in" },
              target: null,
              metadata: null,
              createdAt: new Date(Date.now() - 1000),
            },
            {
              id: "audit-2",
              action: "AUTH_LOGOUT",
              actor: { id: "u-1", name: "User One", email: "u1@adypu.edu.in" },
              target: null,
              metadata: null,
              createdAt: new Date(Date.now() - 2000),
            },
          ]
          return typeof args?.take === "number" ? all.slice(0, args.take) : all
        }),
        create: vi.fn(async () => ({ id: "audit-1" })),
      },
      $executeRaw: vi.fn(async () => 0),
      $transaction: vi.fn(async (input: unknown) => {
        if (typeof input === "function") {
          return (input as (tx: typeof db) => Promise<unknown>)(db)
        }
        return Promise.all(input as Promise<unknown>[])
      }),
    }
    return db
  }
  return {
    checkDatabaseHealth: vi.fn(async () => ({
      status: "connected",
      latencyMs: 4,
    })),
    disconnectDatabase: vi.fn(async () => undefined),
    getPrismaClient: vi.fn(() => buildMockDb()),
    requirePrismaClient: vi.fn(() => buildMockDb()),
  }
})

vi.mock("../modules/auth/auth.service.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/auth/auth.service.js")>()
  return {
    ...actual,
    getSessionContext: vi.fn(async (rawToken: string) => {
      const user = testState.sessions.get(rawToken)
      if (!user) return null
      return { sessionId: `sess-${user.id}`, user }
    }),
  }
})

import { createApp } from "../app.js"
import { SESSION_COOKIE_NAME } from "../modules/auth/auth.service.js"

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  const baseRole = overrides.baseRole ?? BaseRole.MEMBER
  const permissions =
    overrides.permissions ??
    resolveEffectivePermissions(baseRole, [])
  const isAdmin =
    overrides.isAdmin ??
    (baseRole === BaseRole.SUPER_ADMIN ||
      hasFullLeadershipPermissions(permissions))

  return {
    id: overrides.id ?? "user-1",
    email: overrides.email ?? "member@adypu.edu.in",
    name: overrides.name ?? "Club Member",
    avatarUrl: null,
    baseRole,
    isAdmin,
    allowPersonalEmail: false,
    isActive: true,
    graduationYear: overrides.graduationYear ?? 2028,
    batch: overrides.batch ?? "A",
    cfHandle: overrides.cfHandle ?? null,
    leetcodeHandle: overrides.leetcodeHandle ?? null,
    codechefHandle: overrides.codechefHandle ?? null,
    atcoderHandle: overrides.atcoderHandle ?? null,
    githubHandle: overrides.githubHandle ?? null,
    linkedinUrl: overrides.linkedinUrl ?? null,
    lastLoginAt: null,
    roles: overrides.roles ?? [],
    departments: overrides.departments ?? [],
    slackIdentities: overrides.slackIdentities ?? [],
    permissions,
  }
}

describe("Workspace RBAC & Hardening", () => {
  let server: http.Server
  let baseUrl: string

  beforeAll(async () => {
    const app = createApp()
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve())
    })
    const addr = server.address() as AddressInfo
    baseUrl = `http://127.0.0.1:${addr.port}`
  })

  afterAll(async () => {
    server.closeAllConnections?.()
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  })

  beforeEach(() => {
    testState.sessions.clear()
    testState.eventLogisticsItems = []
    testState.slackTemplates = []
    testState.insightMembers = []
    testState.aiInsightReports = []
    testState.meetings = []
    testState.portalEvents = []
    testState.portalCheckins = []
    testState.forms = []
    testState.formSubmissions = []
    testState.financeTransactions = []
    testState.reimbursementClaims = []
    testState.certificates = []
    testState.skillNodes = []
    testState.skillNodeProblems = []
    testState.skillEdges = []
    testState.skillNodeProgresses = []
    testState.skillProblemCompletions = []
    testState.skillSkipQuestions = []
    testState.skillSkipChallenges = []
    testState.skillSkipAttempts = []
    testState.cfSolvedCodes = new Set()
    testState.cfLatestAcceptedAtSecByCode = new Map()
    testState.lcSolvedSlugs = new Set()
    testState.atSolvedCodes = new Set()
    testState.cfPlacementMaxRating = 1620
    testState.academyContests = []
    testState.codeforcesProfiles = []
    testState.eventAssets = []
    testState.eventRooms = []
    testState.eventRunsheets = []
    testState.slackWorkspaces = []
    testState.slackChannels = []
    testState.slackIdentities = []
    testState.slackDispatchLogs = []
    testState.mailDispatchLogs = []
    testState.oAuthConsumedNonces = new Map()
    testState.rateLimitBuckets = new Map()
    testState.forceNextSkipCreateP2002 = false
    testState.googleCalendarConnections = []
    testState.dbUserRolesById = {}
    testState.aiSetting = null
    testState.mailSetting = null
  })

  async function apiRequest(
    path: string,
    options: {
      method?: string
      token?: string
      body?: unknown
      redirect?: "follow" | "error" | "manual"
    } = {},
  ) {
    const headers: Record<string, string> = {}
    if (options.token) {
      headers["Cookie"] = `${SESSION_COOKIE_NAME}=${options.token}`
    }
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json"
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      ...(options.redirect ? { redirect: options.redirect } : {}),
    })
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
    return { status: res.status, data, location: res.headers.get("location") }
  }

  it("exposes Workspace Access permissions including Meetings and AI Insights", () => {
    const workspaceKeys = PERMISSION_CATALOG.filter(
      (p) => p.category === "Workspace Access",
    ).map((p) => p.key)

    expect(workspaceKeys).toEqual(
      expect.arrayContaining([
        "view:members",
        "view:departments",
        "view:meetings",
        "view:events",
        "view:forms",
        "view:logistics",
        "view:finance",
        "view:slack",
        "view:mail",
        "view:insights",
      ]),
    )

    for (const def of PERMISSION_CATALOG.filter(
      (p) => p.category === "Workspace Access",
    )) {
      expect(def.adminOnly).toBe(false)
    }
  })

  it("denies restricted workspaces for plain MEMBER by default and preserves Super Admin delegated permissions", () => {
    const plainMember = makeUser({ baseRole: BaseRole.MEMBER })
    expect(actorCanAccessWorkspace(plainMember, "members")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "departments")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "meetings")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "events")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "forms")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "logistics")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "finance")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "slack")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "mail")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "insights")).toBe(false)

    const vicePresident = makeUser({
      baseRole: BaseRole.MEMBER,
      permissions: resolveEffectivePermissions(BaseRole.MEMBER, [
        "view:logistics",
        "view:meetings",
        "view:insights",
        "members:manage",
        "roles:manage",
      ]),
    })
    expect(actorCanAccessWorkspace(vicePresident, "logistics")).toBe(true)
    expect(actorCanAccessWorkspace(vicePresident, "meetings")).toBe(true)
    expect(actorCanAccessWorkspace(vicePresident, "insights")).toBe(true)
    expect(vicePresident.permissions).toEqual(
      expect.arrayContaining(["members:manage", "roles:manage"]),
    )
    expect(actorCanAccessWorkspace(vicePresident, "forms")).toBe(false)
    expect(actorCanAccessWorkspace(vicePresident, "finance")).toBe(false)
  })

  it("restricts system health telemetry strictly to SUPER_ADMIN", async () => {
    const publicHealth = await apiRequest("/api/health")
    expect(publicHealth.status).toBe(200)
    expect(publicHealth.data).toEqual({ status: "ok" })

    const unauthSystem = await apiRequest("/api/health/system")
    expect(unauthSystem.status).toBe(401)

    testState.sessions.set(
      "tok-member",
      makeUser({ id: "u-m", baseRole: BaseRole.MEMBER }),
    )
    testState.sessions.set(
      "tok-coord",
      makeUser({
        id: "u-c",
        baseRole: BaseRole.MEMBER,
        permissions: [...ALL_PERMISSION_KEYS],
        roles: [
          {
            id: "role-coord",
            slug: "coordinator",
            name: "Coordinator",
          },
        ],
      }),
    )
    testState.sessions.set(
      "tok-pres",
      makeUser({
        id: "u-p",
        baseRole: BaseRole.MEMBER,
        permissions: [...ALL_PERMISSION_KEYS],
        roles: [
          {
            id: "role-pres",
            slug: "president",
            name: "President",
          },
        ],
      }),
    )
    testState.sessions.set(
      "tok-super",
      makeUser({ id: "u-s", baseRole: BaseRole.SUPER_ADMIN }),
    )

    expect(
      (await apiRequest("/api/health/system", { token: "tok-member" })).status,
    ).toBe(403)
    expect(
      (await apiRequest("/api/health/system", { token: "tok-coord" })).status,
    ).toBe(403)
    expect(
      (await apiRequest("/api/health/system", { token: "tok-pres" })).status,
    ).toBe(403)

    const superRes = await apiRequest("/api/health/system", {
      token: "tok-super",
    })
    expect(superRes.status).toBe(200)
    expect(superRes.data).toMatchObject({
      status: "ok",
      service: "algonauts-os-server",
      database: { status: "connected" },
    })
  })

  it("blocks plain MEMBER across all restricted workspace APIs including Meetings & AI Insights with 403", async () => {
    testState.sessions.set(
      "tok-plain",
      makeUser({ id: "u-plain", baseRole: BaseRole.MEMBER }),
    )

    const blockedEndpoints = [
      "/api/members",
      "/api/departments",
      "/api/meetings",
      "/api/events",
      "/api/workflows/my-tasks",
      "/api/execution/events/evt-1",
      "/api/forms",
      "/api/logistics/inventory",
      "/api/logistics/vendors",
      "/api/logistics/procurements",
      "/api/finance",
      "/api/slack/workspaces",
      "/api/mail",
      "/api/insights",
      "/api/audit-logs",
    ]

    for (const endpoint of blockedEndpoints) {
      const res = await apiRequest(endpoint, { token: "tok-plain" })
      expect(res.status, `Expected 403 on ${endpoint}`).toBe(403)
    }
  })

  it("allows view:logistics on store GET routes while blocking write mutations and other workspaces", async () => {
    testState.sessions.set(
      "tok-store-viewer",
      makeUser({
        id: "u-store-viewer",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:logistics"],
      }),
    )

    const readRes = await apiRequest("/api/logistics/inventory", {
      token: "tok-store-viewer",
    })
    expect(readRes.status).toBe(200)

    const writeRes = await apiRequest("/api/logistics/inventory", {
      method: "POST",
      token: "tok-store-viewer",
      body: { name: "HDMI Cable", quantityTotal: 5 },
    })
    expect(writeRes.status).toBe(403)

    const financeRes = await apiRequest("/api/finance", {
      token: "tok-store-viewer",
    })
    expect(financeRes.status).toBe(403)
  })

  it("supports admin AI key settings with env fallback while hiding config controls from non-admins", async () => {
    testState.sessions.set(
      "tok-insights-viewer",
      makeUser({
        id: "u-insights-viewer",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:insights"],
      }),
    )
    testState.sessions.set(
      "tok-admin",
      makeUser({
        id: "u-admin",
        baseRole: BaseRole.SUPER_ADMIN,
      }),
    )

    const viewerRes = await apiRequest("/api/insights", {
      token: "tok-insights-viewer",
    })
    expect(viewerRes.status).toBe(200)
    const viewerCfg = viewerRes.data?.["providerConfig"] as Record<
      string,
      unknown
    >
    expect(viewerCfg).toMatchObject({
      canConfigure: false,
      hasStoredKey: false,
      hasEnvKey: false,
      canGenerate: true,
      canDeleteReports: false,
      allowedScopes: ["ACADEMY_COACHING"],
    })

    const viewerSettingsRes = await apiRequest("/api/insights/settings", {
      method: "PATCH",
      token: "tok-insights-viewer",
      body: { enabled: false },
    })
    expect(viewerSettingsRes.status).toBe(403)

    const restrictedInsight = await apiRequest("/api/insights/generate", {
      method: "POST",
      token: "tok-insights-viewer",
      body: { scope: "STORE_FORECAST" },
    })
    expect(restrictedInsight.status).toBe(403)

    const adminSettingsRes = await apiRequest("/api/insights/settings", {
      method: "PATCH",
      token: "tok-admin",
      body: { enabled: true, modelName: "gemini-2.5-flash" },
    })
    expect(adminSettingsRes.status).toBe(200)
    const adminCfg = adminSettingsRes.data?.["providerConfig"] as Record<
      string,
      unknown
    >
    expect(adminCfg).toMatchObject({
      canConfigure: true,
      canDeleteReports: true,
    })
  })

  it("allows only SUPER_ADMIN to grant members:manage/roles:manage and rejects removed leadership base roles", async () => {
    testState.sessions.set(
      "tok-standard-mgr",
      makeUser({
        id: "u-mgr",
        baseRole: BaseRole.MEMBER,
        permissions: ["roles:manage", "view:members"],
      }),
    )
    testState.sessions.set(
      "tok-untrusted-member",
      makeUser({ id: "u-untrusted", baseRole: BaseRole.MEMBER }),
    )
    testState.sessions.set(
      "tok-super",
      makeUser({ id: "u-super", baseRole: BaseRole.SUPER_ADMIN }),
    )
    testState.sessions.set(
      "tok-vp",
      makeUser({
        id: "u-vp",
        baseRole: BaseRole.MEMBER,
        permissions: ["members:manage", "roles:manage", "view:members"],
      }),
    )

    const nonSuperAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-standard-mgr",
      body: {
        name: "Delegated Officer",
        permissions: ["members:manage", "roles:manage", "view:members"],
      },
    })
    expect(nonSuperAttempt.status).toBe(403)

    const untrustedAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-untrusted-member",
      body: {
        name: "Unauthorized Role",
        permissions: ["view:members"],
      },
    })
    expect(untrustedAttempt.status).toBe(403)

    const superAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-super",
      body: {
        name: "Operations Lead",
        permissions: ["members:manage", "roles:manage", "view:members"],
      },
    })
    expect(superAttempt.status).toBe(201)
    expect(superAttempt.data?.["role"]).toMatchObject({
      name: "Operations Lead",
      permissions: expect.arrayContaining([
        "members:manage",
        "roles:manage",
        "view:members",
      ]),
    })

    const removedRoleAttempt = await apiRequest("/api/members", {
      method: "POST",
      token: "tok-super",
      body: {
        name: "Removed Role Attempt",
        email: "removedrole@adypu.edu.in",
        baseRole: "PRESIDENT",
      },
    })
    expect(removedRoleAttempt.status).toBe(400)

    const vpEscalateBaseRole = await apiRequest("/api/members", {
      method: "POST",
      token: "tok-vp",
      body: {
        name: "Escalation Attempt",
        email: "escalate@adypu.edu.in",
        baseRole: "SUPER_ADMIN",
      },
    })
    expect(vpEscalateBaseRole.status).toBe(403)
  })

  it("grants President custom leadership role full workspace access while preserving SUPER_ADMIN boundaries", async () => {
    testState.sessions.set(
      "tok-president-role",
      makeUser({
        id: "u-pres-custom",
        baseRole: BaseRole.MEMBER,
        permissions: [...ALL_PERMISSION_KEYS],
        roles: [
          {
            id: "role-pres",
            slug: "president",
            name: "President",
          },
        ],
      }),
    )

    const insightsRes = await apiRequest("/api/insights", {
      token: "tok-president-role",
    })
    expect(insightsRes.status).toBe(200)
    expect(insightsRes.data?.["providerConfig"]).toMatchObject({
      canConfigure: true,
      canDeleteReports: true,
    })

    const logisticsRes = await apiRequest("/api/events/evt-1/logistics", {
      token: "tok-president-role",
    })
    expect(logisticsRes.status).toBe(200)
    expect(logisticsRes.data?.["canManage"]).toBe(true)

    const systemRes = await apiRequest("/api/health/system", {
      token: "tok-president-role",
    })
    expect(systemRes.status).toBe(403)

    const roleGrantAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-president-role",
      body: {
        name: "Shadow Admin",
        permissions: ["roles:manage", "view:members"],
      },
    })
    expect(roleGrantAttempt.status).toBe(403)
  })

  it("enforces RBAC on event-specific logistics CRUD, CSV preview/commit, and CSV export", async () => {
    testState.sessions.set(
      "tok-evt-viewer",
      makeUser({
        id: "u-evt-viewer",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:events"],
      }),
    )
    testState.sessions.set(
      "tok-log-head",
      makeUser({
        id: "u-log-head",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:events", "view:logistics", "logistics:manage"],
      }),
    )

    const viewerRead = await apiRequest("/api/events/evt-1/logistics", {
      token: "tok-evt-viewer",
    })
    expect(viewerRead.status).toBe(200)
    expect(viewerRead.data?.["canManage"]).toBe(false)

    const viewerWrite = await apiRequest("/api/events/evt-1/logistics", {
      method: "POST",
      token: "tok-evt-viewer",
      body: {
        itemName: "Unauthorized Mic",
        category: "AV & Sound",
        requiredQty: 2,
      },
    })
    expect(viewerWrite.status).toBe(403)

    const createRes = await apiRequest("/api/events/evt-1/logistics", {
      method: "POST",
      token: "tok-log-head",
      body: {
        itemName: "HDMI Cables",
        category: "Cables & Power",
        requiredQty: 10,
        securedQty: 4,
        unitLabel: "pcs",
        status: "ORDERED",
        estimatedUnitCostInr: 350,
        assignedRoomId: "room-301",
      },
    })
    expect(createRes.status).toBe(201)
    expect(createRes.data?.["summary"]).toMatchObject({
      totalItems: 1,
      totalRequiredQty: 10,
      totalSecuredQty: 4,
      totalEstimatedCostInr: 3500,
    })

    const previewRes = await apiRequest(
      "/api/events/evt-1/logistics/import/preview",
      {
        method: "POST",
        token: "tok-log-head",
        body: {
          csvText: [
            "itemName,category,requiredQty,securedQty,unitLabel,status,roomCode",
            "Extension Cord,Cables & Power,6,6,pcs,READY,301",
            ",General,0,0,pcs,BAD_STATUS,",
          ].join("\n"),
        },
      },
    )
    expect(previewRes.status).toBe(200)
    expect(previewRes.data?.["summary"]).toEqual({
      totalRows: 2,
      validCount: 1,
      invalidCount: 1,
    })

    const commitRes = await apiRequest(
      "/api/events/evt-1/logistics/import/commit",
      {
        method: "POST",
        token: "tok-log-head",
        body: {
          csvText: [
            "itemName,category,requiredQty,securedQty,unitLabel,status,roomCode",
            "Extension Cord,Cables & Power,6,6,pcs,READY,301",
          ].join("\n"),
        },
      },
    )
    expect(commitRes.status).toBe(201)
    expect(commitRes.data?.["createdCount"]).toBe(1)

    const csvRes = await fetch(
      `${baseUrl}/api/events/evt-1/logistics/export.csv`,
      {
        headers: {
          Cookie: `${SESSION_COOKIE_NAME}=tok-evt-viewer`,
        },
      },
    )
    expect(csvRes.status).toBe(200)
    const csvText = await csvRes.text()
    expect(csvText).toContain("itemName,category,requiredQty,securedQty")
    expect(csvText).toContain("HDMI Cables")
    expect(csvText).toContain("Extension Cord")
  })

  it("returns actionable 409 instead of 500 when stored Gmail OAuth tokens cannot be decrypted", async () => {
    testState.sessions.set(
      "tok-mailer-admin",
      makeUser({ id: "u-mail-admin", baseRole: BaseRole.SUPER_ADMIN }),
    )
    testState.mailSetting = {
      id: "default",
      provider: "GMAIL_OAUTH",
      senderName: "Algonauts Programming Club",
      senderEmail: "algonautscp@gmail.com",
      replyToEmail: null,
      apiKeyEnc: null,
      gmailAccountEmail: "algonautscp@gmail.com",
      gmailRefreshTokenEnc: "v1:00112233445566778899aabb:00112233445566778899aabbccddeeff:deadbeef",
      gmailAccessTokenEnc: "v1:00112233445566778899aabb:00112233445566778899aabbccddeeff:deadbeef",
      gmailAccessTokenExpiresAt: new Date(Date.now() + 60_000),
      autoSendFormPasses: true,
      updatedAt: new Date(),
    }

    const res = await apiRequest("/api/mail/test", {
      method: "POST",
      token: "tok-mailer-admin",
      body: {
        toEmail: "algonautscp@gmail.com",
        subject: "Test",
        bodyMarkdown: "Hello team",
      },
    })
    expect(res.status).toBe(409)
    expect(String(res.data?.["error"] ?? "")).toContain("Disconnect Gmail")
  })

  it("exposes starter mail templates and supports Slack templates CRUD with RBAC", async () => {
    testState.sessions.set(
      "tok-mail-view",
      makeUser({
        id: "u-mail-view",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:mail"],
      }),
    )
    testState.sessions.set(
      "tok-slack-view",
      makeUser({
        id: "u-slack-view",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:slack"],
      }),
    )
    testState.sessions.set(
      "tok-slack-broadcaster",
      makeUser({
        id: "u-slack-bc",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:slack", "slack:broadcast"],
      }),
    )

    const mailRes = await apiRequest("/api/mail", { token: "tok-mail-view" })
    expect(mailRes.status).toBe(200)
    const mailTemplates = mailRes.data?.["templates"] as Array<{ id: string }>
    expect(mailTemplates.length).toBeGreaterThanOrEqual(10)
    expect(mailTemplates.some((t) => t.id === "builtin:platform-onboarding")).toBe(
      true,
    )

    const slackViewRes = await apiRequest("/api/slack/templates", {
      token: "tok-slack-view",
    })
    expect(slackViewRes.status).toBe(200)
    const initialSlackTemplates = slackViewRes.data?.["templates"] as Array<{
      id: string
    }>
    expect(initialSlackTemplates.length).toBeGreaterThanOrEqual(9)
    expect(
      initialSlackTemplates.some((t) => t.id === "builtin:slack-onboarding"),
    ).toBe(true)

    const viewerCreate = await apiRequest("/api/slack/templates", {
      method: "POST",
      token: "tok-slack-view",
      body: {
        name: "Unauthorized",
        title: "Nope",
        message: "Should fail",
      },
    })
    expect(viewerCreate.status).toBe(403)

    const createdRes = await apiRequest("/api/slack/templates", {
      method: "POST",
      token: "tok-slack-broadcaster",
      body: {
        name: "Hackathon Kickoff",
        title: "🚀 Hackathon Opening Ceremony",
        message: "Report to the Auditorium by 9:30 AM!",
        linkUrl: "https://algonauts-os.onrender.com",
      },
    })
    expect(createdRes.status).toBe(201)
    const updatedList = createdRes.data?.["templates"] as Array<{
      id: string
      isBuiltIn: boolean
      name: string
    }>
    const customTpl = updatedList.find((t) => !t.isBuiltIn)
    expect(customTpl?.name).toBe("Hackathon Kickoff")

    const delBuiltin = await apiRequest(
      "/api/slack/templates/builtin:slack-onboarding",
      {
        method: "DELETE",
        token: "tok-slack-broadcaster",
      },
    )
    expect(delBuiltin.status).toBe(400)

    const delCustom = await apiRequest(`/api/slack/templates/${customTpl!.id}`, {
      method: "DELETE",
      token: "tok-slack-broadcaster",
    })
    expect(delCustom.status).toBe(200)
  })

  it("formats @channel/@here/@everyone and per-workspace @member mentions while keeping emails intact", () => {
    const identities = [
      {
        slackUserId: "U08UJWAL1",
        slackHandle: "ujjwal.jain",
        user: {
          id: "u-1",
          name: "Ujjwal Jain",
          email: "e25b070819@adypu.edu.in",
        },
      },
    ]

    const formatted = formatSlackMentionsForWorkspace(
      "Hey @channel and @here! Ping @[Ujjwal Jain], @e25b070819, @U08OTHER1, or email e25b070819@adypu.edu.in. @[Missing User] <!everyone>",
      identities,
    )

    expect(formatted).toBe(
      "Hey <!channel> and <!here>! Ping <@U08UJWAL1>, <@U08UJWAL1>, <@U08OTHER1>, or email e25b070819@adypu.edu.in. @Missing User <!everyone>",
    )
  })

  it("enforces MEMBER_COACHING and CUSTOM insight RBAC and synthesizes live CF/LC/CC/GH member dossiers", async () => {
    testState.insightMembers = [
      {
        id: "u-ujjwal",
        name: "Ujjwal Jain",
        email: "e25b070819@adypu.edu.in",
        isActive: true,
        graduationYear: 2029,
        batch: "2025-29",
        cfHandle: "skullxcode",
        leetcodeHandle: "ujjwal_lc",
        codechefHandle: "ujjwal_cc",
        githubHandle: "skullxcode",
      },
    ]

    testState.sessions.set(
      "tok-basic-insights",
      makeUser({
        id: "u-basic",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:insights"],
      }),
    )
    testState.sessions.set(
      "tok-coach",
      makeUser({
        id: "u-coach",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:insights", "academy:manage_contests"],
      }),
    )
    testState.sessions.set(
      "tok-admin-insights",
      makeUser({
        id: "u-admin-insights",
        baseRole: BaseRole.SUPER_ADMIN,
      }),
    )

    const blockedMemberScope = await apiRequest("/api/insights/generate", {
      method: "POST",
      token: "tok-basic-insights",
      body: { scope: "MEMBER_COACHING", targetUserId: "u-ujjwal" },
    })
    expect(blockedMemberScope.status).toBe(403)

    const blockedCustomScope = await apiRequest("/api/insights/generate", {
      method: "POST",
      token: "tok-basic-insights",
      body: { scope: "CUSTOM", customScopeLabel: "Ujjwal Audit" },
    })
    expect(blockedCustomScope.status).toBe(403)

    const coachWorkspace = await apiRequest("/api/insights", {
      token: "tok-coach",
    })
    expect(coachWorkspace.status).toBe(200)
    expect(
      (coachWorkspace.data?.["providerConfig"] as Record<string, unknown>)?.[
      "allowedScopes"
      ],
    ).toEqual(
      expect.arrayContaining(["ACADEMY_COACHING", "MEMBER_COACHING", "CUSTOM"]),
    )
    expect(coachWorkspace.data?.["membersForSelection"]).toHaveLength(1)

    const memberReportRes = await apiRequest("/api/insights/generate", {
      method: "POST",
      token: "tok-coach",
      body: {
        scope: "MEMBER_COACHING",
        targetUserId: "u-ujjwal",
        preferLocalOnly: true,
      },
    })
    expect(memberReportRes.status).toBe(201)
    const reports = memberReportRes.data?.["reports"] as Array<
      Record<string, unknown>
    >
    expect(reports).toHaveLength(1)
    const latest = reports[0]!
    expect(latest["scope"]).toBe("MEMBER_COACHING")
    expect(latest["targetUser"]).toMatchObject({
      id: "u-ujjwal",
      name: "Ujjwal Jain",
    })
    expect(String(latest["summary"])).toContain("1485")
    expect(String(latest["summary"])).toContain("312")
    expect(String(latest["summary"])).toContain("1690")
    expect(String(latest["summary"])).toContain("19")

    const platforms = (latest["metricsSnapshot"] as Record<string, unknown>)?.[
      "platforms"
    ] as Record<string, Record<string, unknown>>
    expect(platforms?.["codeforces"]?.["handle"]).toBe("skullxcode")
    expect(platforms?.["leetcode"]?.["totalSolved"]).toBe(312)
    expect(platforms?.["codechef"]?.["stars"]).toBe(3)
    expect(platforms?.["github"]?.["publicRepos"]).toBe(19)

    const customReportRes = await apiRequest("/api/insights/generate", {
      method: "POST",
      token: "tok-admin-insights",
      body: {
        scope: "CUSTOM",
        customScopeLabel: "Pre-ICPC Deep Audit",
        customContexts: ["ACADEMY", "MEMBER_CP"],
        focusQuestion:
          "How is Ujjwal Jain performing across Codeforces, CodeChef, and LeetCode?",
        preferLocalOnly: true,
      },
    })
    expect(customReportRes.status).toBe(201)
    const customReports = customReportRes.data?.["reports"] as Array<
      Record<string, unknown>
    >
    const customLatest = customReports[0]!
    expect(customLatest["scope"]).toBe("CUSTOM")
    expect(customLatest["customScopeLabel"]).toBe("Pre-ICPC Deep Audit")
    expect(customLatest["targetUser"]).toMatchObject({
      id: "u-ujjwal",
      name: "Ujjwal Jain",
    })
    const customPlatforms = (
      customLatest["metricsSnapshot"] as Record<string, unknown>
    )?.["platforms"] as Record<string, Record<string, unknown>>
    expect(customPlatforms?.["leetcode"]?.["totalSolved"]).toBe(312)
  })

  it("supports authenticated AI Autofill across profiles, MOM summaries, finance claims, forms, and CSVs", async () => {
    const unauth = await apiRequest("/api/ai/autofill", {
      method: "POST",
      body: { formKey: "meeting", prompt: "Weekly sync" },
    })
    expect(unauth.status).toBe(401)

    testState.sessions.set(
      "tok-autofill-member",
      makeUser({ id: "u-autofill", baseRole: BaseRole.MEMBER }),
    )

    const profileRes = await apiRequest("/api/ai/autofill", {
      method: "POST",
      token: "tok-autofill-member",
      body: {
        formKey: "member_profile",
        prompt:
          "Ujjwal e25b070819@adypu.edu.in batch 2025-29 https://codeforces.com/profile/skullxcode https://leetcode.com/u/ujjwal_lc/ https://www.codechef.com/users/ujjwal_cc https://github.com/skullxcode https://linkedin.com/in/ujjwal-jain",
        preferLocalOnly: true,
      },
    })
    expect(profileRes.status).toBe(200)
    expect(profileRes.data?.["fields"]).toMatchObject({
      email: "e25b070819@adypu.edu.in",
      batch: "2025-29",
      cfHandle: "skullxcode",
      leetcodeHandle: "ujjwal_lc",
      codechefHandle: "ujjwal_cc",
      githubHandle: "skullxcode",
      linkedinUrl: "https://linkedin.com/in/ujjwal-jain",
    })

    const momRes = await apiRequest("/api/ai/autofill", {
      method: "POST",
      token: "tok-autofill-member",
      body: {
        formKey: "meeting_summary",
        prompt:
          "Finalized ₹4000 printing budget. Ujjwal will send Slack notice by Thursday. Reviewed Lab 301 LAN setup.",
        context: { title: "Winter Hackathon Sync", attendees: ["Ujjwal Jain"] },
        preferLocalOnly: true,
      },
    })
    expect(momRes.status).toBe(200)
    const momText = String(
      (momRes.data?.["fields"] as Record<string, unknown>)?.["notesSummary"],
    )
    expect(momText).toContain("Decisions Made")
    expect(momText).toContain("Action Items")

    const claimRes = await apiRequest("/api/ai/autofill", {
      method: "POST",
      token: "tok-autofill-member",
      body: {
        formKey: "finance_claim",
        prompt: "Printed 2 vinyl standees ₹1450 paid via algonauts@okicici",
        preferLocalOnly: true,
      },
    })
    expect(claimRes.status).toBe(200)
    expect(claimRes.data?.["fields"]).toMatchObject({
      category: "PRINTING",
      amountInr: "1450",
      upiId: "algonauts@okicici",
    })

    const formRes = await apiRequest("/api/ai/autofill", {
      method: "POST",
      token: "tok-autofill-member",
      body: {
        formKey: "form_builder",
        prompt: "Winter Hackathon Registration with Codeforces and GitHub and T-shirt size",
        preferLocalOnly: true,
      },
    })
    expect(formRes.status).toBe(200)
    const generatedFields = (
      formRes.data?.["fields"] as Record<string, unknown>
    )?.["fields"] as Array<Record<string, unknown>>
    expect(Array.isArray(generatedFields)).toBe(true)
    expect(generatedFields.length).toBeGreaterThanOrEqual(4)
  })

  it("requests Google Meet open-access scopes and patches Meet spaces to OPEN without breaking on API warnings", async () => {
    expect(CALENDAR_OAUTH_SCOPES).toEqual(
      expect.arrayContaining([
        "https://www.googleapis.com/auth/meetings.space.created",
        "https://www.googleapis.com/auth/meetings.space.settings",
      ]),
    )

    const realFetch = globalThis.fetch
    const calls: Array<{ url: string; method: string; body?: string }> = []
    let simulateForbidden = false
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input, init): Promise<globalThis.Response> => {
        const url = String(input)
        if (!url.startsWith("https://meet.googleapis.com/")) {
          return realFetch(input, init)
        }
        const method = init?.method ?? "GET"
        calls.push({
          url,
          method,
          body: typeof init?.body === "string" ? init.body : undefined,
        })
        if (simulateForbidden) {
          return new Response(
            JSON.stringify({
              error: { message: "Request had insufficient authentication scopes." },
            }),
            { status: 403, headers: { "Content-Type": "application/json" } },
          )
        }
        if (method === "GET") {
          return new Response(
            JSON.stringify({
              name: "spaces/test-space-123",
              config: { accessType: "TRUSTED" },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          )
        }
        return new Response(
          JSON.stringify({
            name: "spaces/test-space-123",
            config: { accessType: "OPEN", entryPointAccess: "ALL" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        )
      },
    )

    try {
      const okOutcome = await ensureGoogleMeetOpenAccess({
        accessToken: "mock-token",
        meetCode: "abc-defg-hij",
      })
      expect(okOutcome).toEqual({ openApplied: true, warning: null })
      expect(calls).toHaveLength(2)
      expect(calls[1]?.method).toBe("PATCH")
      expect(calls[1]?.url).toContain("updateMask=config.accessType,config.entryPointAccess")
      expect(JSON.parse(calls[1]!.body!)).toEqual({
        config: { accessType: "OPEN", entryPointAccess: "ALL" },
      })

      simulateForbidden = true
      const warnOutcome = await ensureGoogleMeetOpenAccess({
        accessToken: "mock-token",
        meetCode: "abc-defg-hij",
      })
      expect(warnOutcome.openApplied).toBe(false)
      expect(warnOutcome.warning).toContain("insufficient authentication scopes")
    } finally {
      vi.restoreAllMocks()
    }
  })

  it("restricts meeting and history deletion to Admin and clears past/closed meetings while preserving future scheduled ones", async () => {
    const pastDate = new Date(Date.now() - 48 * 60 * 60_000)
    const futureDate = new Date(Date.now() + 48 * 60 * 60_000)
    testState.meetings = [
      {
        id: "m-upcoming-delete",
        title: "Ad-hoc Sync to Delete",
        status: "SCHEDULED",
        endsAt: futureDate,
        googleCalendarEventId: null,
        googleCalendarId: null,
      },
      {
        id: "m-upcoming-keep",
        title: "Upcoming Contest Brief",
        status: "SCHEDULED",
        endsAt: futureDate,
        googleCalendarEventId: null,
        googleCalendarId: null,
      },
      {
        id: "m-past-ended",
        title: "Last Week Editorial",
        status: "SCHEDULED",
        endsAt: pastDate,
        googleCalendarEventId: null,
        googleCalendarId: null,
      },
      {
        id: "m-completed",
        title: "Completed Board Sync",
        status: "COMPLETED",
        endsAt: futureDate,
        googleCalendarEventId: null,
        googleCalendarId: null,
      },
      {
        id: "m-cancelled",
        title: "Cancelled Workshop Prep",
        status: "CANCELLED",
        endsAt: futureDate,
        googleCalendarEventId: null,
        googleCalendarId: null,
      },
    ]

    testState.sessions.set(
      "tok-meet-scheduler",
      makeUser({
        id: "u-sched",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:meetings", "meetings:schedule"],
      }),
    )
    testState.sessions.set(
      "tok-meet-admin",
      makeUser({ id: "u-m-admin", baseRole: BaseRole.SUPER_ADMIN }),
    )

    const nonAdminDelete = await apiRequest("/api/meetings/m-upcoming-delete", {
      method: "DELETE",
      token: "tok-meet-scheduler",
    })
    expect(nonAdminDelete.status).toBe(403)

    const nonAdminHistory = await apiRequest("/api/meetings/history", {
      method: "DELETE",
      token: "tok-meet-scheduler",
    })
    expect(nonAdminHistory.status).toBe(403)

    const singleDelete = await apiRequest("/api/meetings/m-upcoming-delete", {
      method: "DELETE",
      token: "tok-meet-admin",
    })
    expect(singleDelete.status).toBe(200)
    expect(singleDelete.data).toMatchObject({
      deletedId: "m-upcoming-delete",
      title: "Ad-hoc Sync to Delete",
    })
    expect(testState.meetings.some((m) => m.id === "m-upcoming-delete")).toBe(
      false,
    )

    const clearRes = await apiRequest("/api/meetings/history", {
      method: "DELETE",
      token: "tok-meet-admin",
    })
    expect(clearRes.status).toBe(200)
    expect(clearRes.data?.["deletedCount"]).toBe(3)
    expect(testState.meetings.map((m) => m.id)).toEqual(["m-upcoming-keep"])
  })

  it("exposes Mail member picker directory, resolves Custom Email Name <email> & member names, and supports AI email list extraction", async () => {
    testState.insightMembers = [
      {
        id: "u-ujjwal",
        name: "Ujjwal Jain",
        email: "e25b070819@adypu.edu.in",
        isActive: true,
        graduationYear: 2029,
        batch: "2025-29",
        cfHandle: "skullxcode",
        leetcodeHandle: null,
        codechefHandle: null,
        githubHandle: null,
      },
      {
        id: "u-alice",
        name: "Alice Verma",
        email: "alice@adypu.edu.in",
        isActive: true,
        graduationYear: 2028,
        batch: "2024-28",
        cfHandle: null,
        leetcodeHandle: null,
        codechefHandle: null,
        githubHandle: null,
      },
    ]

    testState.sessions.set(
      "tok-mail-sender",
      makeUser({
        id: "u-mail-sender",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:mail", "mail:send"],
      }),
    )

    const wsRes = await apiRequest("/api/mail", { token: "tok-mail-sender" })
    expect(wsRes.status).toBe(200)
    const options = wsRes.data?.["options"] as Record<string, unknown>
    expect(options?.["members"]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Ujjwal Jain",
          email: "e25b070819@adypu.edu.in",
        }),
      ]),
    )

    const aiEmailsRes = await apiRequest("/api/ai/autofill", {
      method: "POST",
      token: "tok-mail-sender",
      body: {
        formKey: "mail_custom_emails",
        prompt: "Ujjwal Jain and guest.speaker@example.org",
        context: {
          members: testState.insightMembers.map((m) => ({
            name: m.name,
            email: m.email,
            batch: m.batch,
          })),
        },
        preferLocalOnly: true,
      },
    })
    expect(aiEmailsRes.status).toBe(200)
    const filledEmails = String(
      (aiEmailsRes.data?.["fields"] as Record<string, unknown>)?.[
      "customEmailsText"
      ],
    )
    expect(filledEmails).toContain("e25b070819@adypu.edu.in")
    expect(filledEmails).toContain("guest.speaker@example.org")

    const previewRes = await apiRequest("/api/mail/preview-audience", {
      method: "POST",
      token: "tok-mail-sender",
      body: {
        scope: "CUSTOM_EMAILS",
        customEmailsText:
          "e25b070819@adypu.edu.in, External Mentor <mentor@example.com>",
      },
    })
    expect(previewRes.status).toBe(200)
    expect(previewRes.data?.["totalCount"]).toBe(2)
    expect(previewRes.data?.["sample"]).toEqual([
      { email: "e25b070819@adypu.edu.in", name: "Ujjwal Jain", passCode: null },
      { email: "mentor@example.com", name: "External Mentor", passCode: null },
    ])
  })

  it("exposes GET /api/events/portal to ordinary MEMBERs with QR passes and waitlists while keeping organizer GET /api/events gated", async () => {
    const startsAt = new Date(Date.now() + 86_400_000)
    const endsAt = new Date(Date.now() + 90_000_000)
    testState.portalEvents = [
      {
        id: "evt-draft",
        slug: "secret-draft",
        title: "Hidden Internal Draft",
        category: "CONTEST",
        status: "DRAFT",
        description: null,
        venueSummary: null,
        startsAt,
        endsAt,
        timezone: "Asia/Kolkata",
        expectedParticipants: 40,
        lead: null,
        forms: [],
        _count: { checkins: 0 },
      },
      {
        id: "evt-portal-1",
        slug: "winter-icpc-round",
        title: "Winter ICPC Prep Contest",
        category: "CONTEST",
        status: "READY",
        description: "Open to all members",
        venueSummary: "LHC-101",
        startsAt,
        endsAt,
        timezone: "Asia/Kolkata",
        expectedParticipants: 120,
        lead: { id: "u-lead", name: "Club Lead" },
        forms: [
          {
            id: "frm-ev1",
            slug: "winter-icpc",
            title: "Winter ICPC Registration",
            visibility: "PUBLIC",
            autoSyncCheckin: true,
            maxSubmissions: 60,
            waitlistEnabled: true,
            closesAt: null,
          },
        ],
        _count: { checkins: 1 },
      },
    ]
    testState.portalCheckins = [
      {
        id: "chk-me-1",
        eventId: "evt-portal-1",
        passCode: "ALG-007",
        participantName: "Plain Student",
        participantEmail: "student@adypu.edu.in",
        status: "REGISTERED",
        checkedInAt: null,
        assignedRoom: {
          id: "room-301",
          roomCode: "301",
          name: "Lab 301",
          building: "Main",
          floorLabel: "Third Floor",
        },
        event: {
          id: "evt-portal-1",
          slug: "winter-icpc-round",
          title: "Winter ICPC Prep Contest",
          category: "CONTEST",
          status: "READY",
          startsAt,
          endsAt,
          timezone: "Asia/Kolkata",
          venueSummary: "LHC-101",
        },
      },
    ]

    testState.sessions.set(
      "tok-plain-student",
      makeUser({
        id: "u-student",
        email: "student@adypu.edu.in",
        name: "Plain Student",
        baseRole: BaseRole.MEMBER,
        permissions: [],
      }),
    )

    const opsBlocked = await apiRequest("/api/events", {
      token: "tok-plain-student",
    })
    expect(opsBlocked.status).toBe(403)

    const portalRes = await apiRequest("/api/events/portal", {
      token: "tok-plain-student",
    })
    expect(portalRes.status).toBe(200)
    const events = portalRes.data?.["events"] as Array<Record<string, unknown>>
    expect(events).toHaveLength(1)
    expect(events[0]?.["id"]).toBe("evt-portal-1")
    expect(events[0]?.["myPass"]).toEqual(
      expect.objectContaining({ passCode: "ALG-007", status: "REGISTERED" }),
    )
    const passes = portalRes.data?.["passes"] as Array<Record<string, unknown>>
    expect(passes).toHaveLength(1)
    expect(passes[0]?.["passCode"]).toBe("ALG-007")
  })

  it("enforces form seat caps, atomic waitlist admission, closed-cap rejection, and manager waitlist promotion", async () => {
    const now = new Date()
    const baseFields = [
      {
        id: "fld-1",
        key: "full_name",
        label: "Full Name",
        helpText: null,
        fieldType: "SHORT_TEXT",
        required: true,
        placeholder: null,
        options: [],
        checkinMapping: "PARTICIPANT_NAME",
        sortOrder: 0,
      },
      {
        id: "fld-2",
        key: "email",
        label: "Email",
        helpText: null,
        fieldType: "EMAIL",
        required: true,
        placeholder: null,
        options: [],
        checkinMapping: "PARTICIPANT_EMAIL",
        sortOrder: 1,
      },
    ]

    testState.forms = [
      {
        id: "frm-wait",
        slug: "cap-waitlist",
        title: "Capped Workshop With Waitlist",
        description: null,
        status: "PUBLISHED",
        visibility: "PUBLIC",
        eventId: null,
        event: null,
        autoSyncCheckin: false,
        allowMultiple: false,
        maxSubmissions: 1,
        waitlistEnabled: true,
        closesAt: null,
        confirmationMessage: null,
        createdByUserId: "u-fadmin",
        createdBy: null,
        fields: baseFields,
        _count: { fields: 2, submissions: 0 },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "frm-hard",
        slug: "cap-hard",
        title: "Capped Workshop No Waitlist",
        description: null,
        status: "PUBLISHED",
        visibility: "PUBLIC",
        eventId: null,
        event: null,
        autoSyncCheckin: false,
        allowMultiple: false,
        maxSubmissions: 1,
        waitlistEnabled: false,
        closesAt: null,
        confirmationMessage: null,
        createdByUserId: "u-fadmin",
        createdBy: null,
        fields: baseFields,
        _count: { fields: 2, submissions: 0 },
        createdAt: now,
        updatedAt: now,
      },
    ]

    // 1. First seat confirmed
    const first = await apiRequest("/api/forms/public/cap-waitlist/submit", {
      method: "POST",
      body: {
        answers: { full_name: "Ada", email: "ada@adypu.edu.in" },
      },
    })
    expect(first.status).toBe(201)
    expect(
      (first.data?.["submission"] as Record<string, unknown>)?.["status"],
    ).toBe("CONFIRMED")

    // 2. Duplicate email blocked when allowMultiple=false
    const dup = await apiRequest("/api/forms/public/cap-waitlist/submit", {
      method: "POST",
      body: {
        answers: { full_name: "Ada", email: "ada@adypu.edu.in" },
      },
    })
    expect(dup.status).toBe(409)

    // 3. Second unique registrant goes onto waitlist #1
    const second = await apiRequest("/api/forms/public/cap-waitlist/submit", {
      method: "POST",
      body: {
        answers: { full_name: "Bob", email: "bob@adypu.edu.in" },
      },
    })
    expect(second.status).toBe(201)
    const secondSub = second.data?.["submission"] as Record<string, unknown>
    expect(secondSub["status"]).toBe("WAITLISTED")
    expect(secondSub["waitlistPosition"]).toBe(1)

    // 4. Hard cap without waitlist fills 1 seat then returns 410 on GET & 409 on POST
    const hardFirst = await apiRequest("/api/forms/public/cap-hard/submit", {
      method: "POST",
      body: {
        answers: { full_name: "Ada", email: "ada@adypu.edu.in" },
      },
    })
    expect(hardFirst.status).toBe(201)

    const hardGetFull = await apiRequest("/api/forms/public/cap-hard")
    expect(hardGetFull.status).toBe(410)

    const hardSecond = await apiRequest("/api/forms/public/cap-hard/submit", {
      method: "POST",
      body: {
        answers: { full_name: "Bob", email: "bob@adypu.edu.in" },
      },
    })
    expect(hardSecond.status).toBe(409)

    // 5. Promote waitlist requires forms management permission
    testState.sessions.set(
      "tok-plain",
      makeUser({ id: "u-p", baseRole: BaseRole.MEMBER, permissions: [] }),
    )
    testState.sessions.set(
      "tok-forms-mgr",
      makeUser({
        id: "u-fm",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:forms", "forms:manage"],
      }),
    )

    const promoteBlocked = await apiRequest(
      `/api/forms/frm-wait/submissions/${String(secondSub["id"])}/promote`,
      { method: "POST", token: "tok-plain" },
    )
    expect(promoteBlocked.status).toBe(403)

    const promoteOk = await apiRequest(
      `/api/forms/frm-wait/submissions/${String(secondSub["id"])}/promote`,
      { method: "POST", token: "tok-forms-mgr" },
    )
    expect(promoteOk.status).toBe(200)
    const promotedForm = promoteOk.data?.["form"] as Record<string, unknown>
    expect(promotedForm["confirmedCount"]).toBe(2)
    expect(promotedForm["waitlistCount"]).toBe(0)
  })

  it("allows any MEMBER to submit, track, and withdraw their own reimbursements at /api/finance/my-claims while keeping club ledger and others' claims locked down", async () => {
    const startsAt = new Date(Date.now() + 86_400_000)
    const endsAt = new Date(Date.now() + 90_000_000)
    testState.portalEvents = [
      {
        id: "evt-draft",
        title: "Secret Budget Event",
        status: "DRAFT",
        startsAt,
        endsAt,
      },
      {
        id: "evt-public-1",
        title: "Algonauts Orientation",
        status: "READY",
        startsAt,
        endsAt,
      },
    ]

    testState.reimbursementClaims = [
      {
        id: "claim-other-1",
        claimCode: "REIMB-001",
        title: "Other Volunteer Snacks",
        category: "REFRESHMENTS",
        amountInr: 450,
        incurredAt: new Date(),
        upiOrPaymentHint: "other@okaxis",
        receiptUrl: null,
        notes: null,
        status: "SUBMITTED",
        claimantUserId: "u-other-member",
        claimant: {
          id: "u-other-member",
          name: "Other Member",
          email: "other@adypu.edu.in",
        },
        eventId: "evt-public-1",
        event: { id: "evt-public-1", title: "Algonauts Orientation" },
        procurement: null,
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
        reimbursedAt: null,
        paymentReference: null,
        linkedLedgerTxId: null,
        createdAt: new Date(),
      },
      {
        id: "claim-approved-mine",
        claimCode: "REIMB-002",
        title: "Markers & HDMI Adapter",
        category: "EVENT_SUPPLIES",
        amountInr: 890,
        incurredAt: new Date(),
        upiOrPaymentHint: "me@okicici",
        receiptUrl: null,
        notes: null,
        status: "APPROVED",
        claimantUserId: "u-self-member",
        claimant: {
          id: "u-self-member",
          name: "Self Member",
          email: "self@adypu.edu.in",
        },
        eventId: "evt-public-1",
        event: { id: "evt-public-1", title: "Algonauts Orientation" },
        procurement: null,
        reviewedBy: { id: "u-fin", name: "Treasurer" },
        reviewedAt: new Date(),
        reviewNote: "Approved for UPI payout",
        reimbursedAt: null,
        paymentReference: null,
        linkedLedgerTxId: null,
        createdAt: new Date(),
      },
    ]

    testState.sessions.set(
      "tok-self-member",
      makeUser({
        id: "u-self-member",
        name: "Self Member",
        email: "self@adypu.edu.in",
        baseRole: BaseRole.MEMBER,
        permissions: [],
      }),
    )

    // 1. Club ledger & ops finance workspace stays 403 for plain MEMBER
    const opsFinanceRes = await apiRequest("/api/finance", {
      token: "tok-self-member",
    })
    expect(opsFinanceRes.status).toBe(403)

    // 2. Self portal shows ONLY own claims and non-draft events
    const myGet = await apiRequest("/api/finance/my-claims", {
      token: "tok-self-member",
    })
    expect(myGet.status).toBe(200)
    const initialClaims = myGet.data?.["claims"] as Array<Record<string, unknown>>
    expect(initialClaims).toHaveLength(1)
    expect(initialClaims[0]?.["id"]).toBe("claim-approved-mine")
    const visibleEvents = myGet.data?.["events"] as Array<Record<string, unknown>>
    expect(visibleEvents.map((e) => e["id"])).toEqual(["evt-public-1"])

    // 3. Cannot tag a hidden DRAFT event ID
    const draftBlocked = await apiRequest("/api/finance/my-claims", {
      method: "POST",
      token: "tok-self-member",
      body: {
        title: "Draft Test Item",
        category: "EVENT_SUPPLIES",
        amountInr: 120,
        eventId: "evt-draft",
      },
    })
    expect(draftBlocked.status).toBe(404)

    // 4. Create new claim succeeds and sequences REIMB-003
    const created = await apiRequest("/api/finance/my-claims", {
      method: "POST",
      token: "tok-self-member",
      body: {
        title: "Printed Workshop Handouts",
        category: "PRINTING",
        amountInr: 640,
        upiOrPaymentHint: "self@okicici",
        receiptUrl: "https://example.com/bill.pdf",
        eventId: "evt-public-1",
      },
    })
    expect(created.status).toBe(201)
    const afterClaims = created.data?.["claims"] as Array<Record<string, unknown>>
    expect(afterClaims).toHaveLength(2)
    const createdClaim = afterClaims.find(
      (c) => c["title"] === "Printed Workshop Handouts",
    )
    expect(createdClaim?.["claimCode"]).toBe("REIMB-003")

    // 5. Cannot withdraw someone else's SUBMITTED claim (403) or own APPROVED claim (409)
    const deleteOther = await apiRequest("/api/finance/my-claims/claim-other-1", {
      method: "DELETE",
      token: "tok-self-member",
    })
    expect(deleteOther.status).toBe(403)

    const deleteApproved = await apiRequest(
      "/api/finance/my-claims/claim-approved-mine",
      {
        method: "DELETE",
        token: "tok-self-member",
      },
    )
    expect(deleteApproved.status).toBe(409)

    // 6. Can withdraw own SUBMITTED claim cleanly
    const deleteOwn = await apiRequest(
      `/api/finance/my-claims/${String(createdClaim?.["id"])}`,
      {
        method: "DELETE",
        token: "tok-self-member",
      },
    )
    expect(deleteOwn.status).toBe(200)
    const remainingClaims = deleteOwn.data?.["claims"] as Array<
      Record<string, unknown>
    >
    expect(remainingClaims.map((c) => c["id"])).toEqual(["claim-approved-mine"])
  })

  it("issues verifiable certificates for checked-in event attendees & contest winners, protects emails on public verify, and supports revocation", async () => {
    const startsAt = new Date("2026-12-01T10:00:00.000Z")
    const endsAt = new Date("2026-12-01T14:00:00.000Z")
    testState.portalEvents = [
      {
        id: "evt-cert-1",
        slug: "winter-hack",
        title: "Winter Hack 2026",
        status: "COMPLETED",
        venueSummary: "Auditorium A",
        startsAt,
        endsAt,
        leadUserId: null,
        roster: [],
      },
    ]
    testState.portalCheckins = [
      {
        id: "chk-ci-1",
        eventId: "evt-cert-1",
        passCode: "ALG-001",
        participantName: "Aarav Sharma",
        participantEmail: "aarav@adypu.edu.in",
        status: "CHECKED_IN",
        checkedInAt: startsAt,
        rollNumber: "25B01",
        batch: "2025-29",
        teamOrHandle: null,
      },
      {
        id: "chk-noshow",
        eventId: "evt-cert-1",
        passCode: "ALG-002",
        participantName: "Skipper",
        participantEmail: "skipper@adypu.edu.in",
        status: "REGISTERED",
        checkedInAt: null,
        rollNumber: "25B02",
        batch: "2025-29",
        teamOrHandle: null,
      },
    ]

    testState.sessions.set(
      "tok-aarav",
      makeUser({
        id: "u-aarav",
        name: "Aarav Sharma",
        email: "aarav@adypu.edu.in",
        baseRole: BaseRole.MEMBER,
        permissions: [],
      }),
    )
    testState.sessions.set(
      "tok-ev-org",
      makeUser({
        id: "u-org",
        name: "Event Organizer",
        email: "org@adypu.edu.in",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:events", "events:create"],
      }),
    )
    testState.sessions.set(
      "tok-ac-org",
      makeUser({
        id: "u-ac-org",
        name: "Academy Lead",
        email: "academy@adypu.edu.in",
        baseRole: BaseRole.MEMBER,
        permissions: ["academy:manage_contests"],
      }),
    )

    // 1. Plain MEMBER cannot issue event or contest certificates
    const blockedIssue = await apiRequest(
      "/api/certificates/event/evt-cert-1/issue",
      {
        method: "POST",
        token: "tok-aarav",
        body: { roleTitle: "Participant" },
      },
    )
    expect(blockedIssue.status).toBe(403)

    const blockedContestIssue = await apiRequest(
      "/api/certificates/contest/contest-cert-1/issue",
      {
        method: "POST",
        token: "tok-aarav",
        body: { defaultRoleTitle: "Winner" },
      },
    )
    expect(blockedContestIssue.status).toBe(403)

    // 2. Event organizer issues certificates strictly to CHECKED_IN attendees + external guest
    const issued = await apiRequest("/api/certificates/event/evt-cert-1/issue", {
      method: "POST",
      token: "tok-ev-org",
      body: {
        roleTitle: "Participant",
        kind: "PARTICIPATION",
        includeAllCheckedIn: true,
        customRecipients: [
          {
            name: "Guest Judge",
            email: "judge@external.org",
            roleTitle: "Guest Judge",
            kind: "ORGANIZER_ROLE",
          },
        ],
        sendEmail: true,
      },
    })
    expect(issued.status).toBe(201)
    expect(issued.data?.["issuedCount"]).toBe(2)
    expect(testState.certificates.map((c) => c["recipientName"])).toEqual(
      expect.arrayContaining(["Aarav Sharma", "Guest Judge"]),
    )
    expect(
      testState.certificates.some((c) => c["recipientName"] === "Skipper"),
    ).toBe(false)

    // 3. Re-issuing skips duplicates cleanly
    const dupIssue = await apiRequest(
      "/api/certificates/event/evt-cert-1/issue",
      {
        method: "POST",
        token: "tok-ev-org",
        body: {
          roleTitle: "Participant",
          includeAllCheckedIn: true,
        },
      },
    )
    expect(dupIssue.status).toBe(201)
    expect(dupIssue.data?.["issuedCount"]).toBe(0)
    expect(dupIssue.data?.["skippedDuplicates"]).toBe(1)

    // 4. Member sees their certificate in /api/certificates/mine
    const mine = await apiRequest("/api/certificates/mine", {
      token: "tok-aarav",
    })
    expect(mine.status).toBe(200)
    const myCerts = mine.data?.["certificates"] as Array<Record<string, unknown>>
    expect(myCerts).toHaveLength(1)
    const aaravCertCode = String(myCerts[0]?.["certCode"])
    const aaravCertId = String(myCerts[0]?.["id"])

    // 5. Public verification works unauthenticated and masks recipientEmail
    const verifyOk = await apiRequest(`/api/certificates/verify/${aaravCertCode}`)
    expect(verifyOk.status).toBe(200)
    const verifiedCert = verifyOk.data?.["certificate"] as Record<
      string,
      unknown
    >
    expect(verifiedCert["status"]).toBe("VALID")
    expect(verifiedCert["recipientName"]).toBe("Aarav Sharma")
    expect(verifiedCert["recipientEmail"]).toBeNull()

    // 6. Contest merit winner auto-titling + organizer revocation reflection
    const contestIssued = await apiRequest(
      "/api/certificates/contest/contest-cert-1/issue",
      {
        method: "POST",
        token: "tok-ac-org",
        body: {
          defaultRoleTitle: "Participant",
          kind: "MERIT_WINNER",
          topRanksCount: 3,
        },
      },
    )
    expect(contestIssued.status).toBe(201)
    expect(contestIssued.data?.["issuedCount"]).toBe(1)
    const winnerCert = testState.certificates.find(
      (c) => c["contestId"] === "contest-cert-1",
    )
    expect(winnerCert?.["roleTitle"]).toBe("1st Place")

    const revoked = await apiRequest(
      `/api/certificates/${aaravCertId}/revoke`,
      {
        method: "POST",
        token: "tok-ev-org",
        body: { reason: "Issued under wrong category" },
      },
    )
    expect(revoked.status).toBe(200)

    const verifyRevoked = await apiRequest(
      `/api/certificates/verify/${aaravCertCode}`,
    )
    expect(verifyRevoked.status).toBe(200)
    const verifiedRevokedCert = verifyRevoked.data?.["certificate"] as Record<
      string,
      unknown
    >
    expect(verifiedRevokedCert["status"]).toBe("REVOKED")
    expect(verifiedRevokedCert["revokedReason"]).toBe(
      "Issued under wrong category",
    )
  })

  it("enforces multi-in-degree DAG locking, CF manual toggle blocking, and CF/LC auto-verification", async () => {
    const member = makeUser({
      id: "member-dag-1",
      email: "aarav@adypu.edu.in",
      name: "Aarav Sharma",
      baseRole: BaseRole.MEMBER,
      cfHandle: "aarav_cf",
      leetcodeHandle: "aarav_lc",
    })
    testState.sessions.set("tok-dag-member", member)

    testState.skillNodes.push(
      {
        id: "node-arrays",
        slug: "arrays-prefix",
        title: "Arrays & Prefix Sums",
        category: "FOUNDATIONS",
        summary: "Static range sums and linear scans",
        guideMarkdown: "Master prefix sums first.",
        tier: 0,
        posX: 80,
        posY: 120,
        minRequiredCount: null,
        resources: [],
        isPublished: true,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        updatedAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "node-recursion",
        slug: "recursion-backtracking",
        title: "Recursion & Backtracking",
        category: "FOUNDATIONS",
        summary: "Recursive state trees",
        guideMarkdown: "Understand base cases.",
        tier: 0,
        posX: 80,
        posY: 320,
        minRequiredCount: null,
        resources: [],
        isPublished: true,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        updatedAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "node-segtree",
        slug: "segment-trees",
        title: "Segment Trees",
        category: "DATA_STRUCTURES",
        summary: "Range queries and point updates",
        guideMarkdown: "Combine arrays and divide-and-conquer recursion.",
        tier: 1,
        posX: 380,
        posY: 220,
        minRequiredCount: null,
        resources: [],
        isPublished: true,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        updatedAt: new Date("2026-12-01T00:00:00.000Z"),
      },
    )

    testState.skillEdges.push(
      {
        id: "edge-arr-seg",
        fromNodeId: "node-arrays",
        toNodeId: "node-segtree",
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "edge-rec-seg",
        fromNodeId: "node-recursion",
        toNodeId: "node-segtree",
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
    )

    testState.skillNodeProblems.push(
      {
        id: "prob-arr-cf",
        nodeId: "node-arrays",
        title: "Odd One Out",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1915A",
        url: "https://codeforces.com/problemset/problem/1915/A",
        difficulty: "800",
        required: true,
        sortOrder: 0,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "prob-arr-lc",
        nodeId: "node-arrays",
        title: "Two Sum",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "two-sum",
        url: "https://leetcode.com/problems/two-sum/",
        difficulty: "Easy",
        required: true,
        sortOrder: 1,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "prob-rec-cses",
        nodeId: "node-recursion",
        title: "Creating Strings",
        platform: SkillProblemPlatform.CSES,
        externalId: "1622",
        url: "https://cses.fi/problemset/task/1622",
        difficulty: "Intro",
        required: true,
        sortOrder: 0,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "prob-seg-cses",
        nodeId: "node-segtree",
        title: "Dynamic Range Sum Queries",
        platform: SkillProblemPlatform.CSES,
        externalId: "1648",
        url: "https://cses.fi/problemset/task/1648",
        difficulty: "Range Queries",
        required: true,
        sortOrder: 0,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
    )

    // 1. Unauthenticated request blocked
    const anonRes = await apiRequest("/api/academy/skill-tree")
    expect(anonRes.status).toBe(401)

    // 2. Initial DAG resolves roots UNLOCKED and multi-in-degree child LOCKED
    const initialRes = await apiRequest("/api/academy/skill-tree", {
      token: "tok-dag-member",
    })
    expect(initialRes.status).toBe(200)
    const initialNodes = initialRes.data?.["nodes"] as Array<
      Record<string, unknown>
    >
    const findNode = (nodes: Array<Record<string, unknown>>, id: string) =>
      nodes.find((n) => n["id"] === id)

    expect(findNode(initialNodes, "node-arrays")?.["status"]).toBe(
      SkillNodeProgressStatus.UNLOCKED,
    )
    expect(findNode(initialNodes, "node-recursion")?.["status"]).toBe(
      SkillNodeProgressStatus.UNLOCKED,
    )
    const initialSeg = findNode(initialNodes, "node-segtree")
    expect(initialSeg?.["status"]).toBe(SkillNodeProgressStatus.LOCKED)
    expect(initialSeg?.["blockingPrerequisiteIds"]).toEqual(
      expect.arrayContaining(["node-arrays", "node-recursion"]),
    )

    // 3. Cannot manually toggle a Codeforces problem (must verify via API)
    const manualCfToggle = await apiRequest(
      "/api/academy/skill-tree/problems/prob-arr-cf/toggle",
      {
        method: "POST",
        token: "tok-dag-member",
        body: { completed: true },
      },
    )
    expect(manualCfToggle.status).toBe(400)

    // 4. Cannot toggle a problem inside a LOCKED node
    const lockedToggle = await apiRequest(
      "/api/academy/skill-tree/problems/prob-seg-cses/toggle",
      {
        method: "POST",
        token: "tok-dag-member",
        body: { completed: true },
      },
    )
    expect(lockedToggle.status).toBe(409)

    // 5. Completing only ONE parent (recursion) keeps multi-in-degree node (segtree) LOCKED
    const toggleRec = await apiRequest(
      "/api/academy/skill-tree/problems/prob-rec-cses/toggle",
      {
        method: "POST",
        token: "tok-dag-member",
        body: { completed: true, submissionUrl: "https://cses.fi/paste/ok" },
      },
    )
    expect(toggleRec.status).toBe(200)
    const nodesAfterRec = toggleRec.data?.["nodes"] as Array<
      Record<string, unknown>
    >
    expect(findNode(nodesAfterRec, "node-recursion")?.["status"]).toBe(
      SkillNodeProgressStatus.COMPLETED,
    )
    const segAfterOneParent = findNode(nodesAfterRec, "node-segtree")
    expect(segAfterOneParent?.["status"]).toBe(SkillNodeProgressStatus.LOCKED)
    expect(segAfterOneParent?.["blockingPrerequisiteIds"]).toEqual([
      "node-arrays",
    ])

    // 6. Auto-verify CF + LC problems on arrays unlocks segtree once ALL parents mastered
    testState.cfSolvedCodes = new Set(["1915A"])
    testState.lcSolvedSlugs = new Set(["two-sum"])

    const verifyArrays = await apiRequest(
      "/api/academy/skill-tree/nodes/node-arrays/verify",
      {
        method: "POST",
        token: "tok-dag-member",
      },
    )
    expect(verifyArrays.status).toBe(200)
    const verification = verifyArrays.data?.["verification"] as Record<
      string,
      unknown
    >
    expect(verification["verifiedCount"]).toBe(2)

    const nodesAfterBoth = verifyArrays.data?.["nodes"] as Array<
      Record<string, unknown>
    >
    expect(findNode(nodesAfterBoth, "node-arrays")?.["status"]).toBe(
      SkillNodeProgressStatus.COMPLETED,
    )
    const unlockedSeg = findNode(nodesAfterBoth, "node-segtree")
    expect(unlockedSeg?.["status"]).toBe(SkillNodeProgressStatus.UNLOCKED)
    expect(unlockedSeg?.["blockingPrerequisiteIds"]).toEqual([])
  })

  it("auto-seeds the default Algonauts CP DAG when skill tree tables are empty", async () => {
    const member = makeUser({
      id: "member-seed-1",
      email: "seed@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
    })
    testState.sessions.set("tok-seed-member", member)

    const res = await apiRequest("/api/academy/skill-tree", {
      token: "tok-seed-member",
    })
    expect(res.status).toBe(200)
    const summary = res.data?.["summary"] as Record<string, unknown>
    expect(Number(summary["totalNodes"])).toBeGreaterThanOrEqual(20)
    const nodes = res.data?.["nodes"] as Array<Record<string, unknown>>
    const segTree = nodes.find((n) => n["slug"] === "segment-trees")
    expect(segTree).toBeTruthy()
    expect(segTree?.["status"]).toBe(SkillNodeProgressStatus.LOCKED)
  })

  it("supports curriculum editor RBAC, cycle rejection, problem completion preservation, layout, reset, and AI autofill", async () => {
    const member = makeUser({
      id: "member-editor-check",
      email: "member-check@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      cfHandle: "member_cf",
    })
    const curriculumLead = makeUser({
      id: "lead-curriculum-1",
      email: "curriculum@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: ["academy:manage_curriculum"],
    })
    testState.sessions.set("tok-plain-member", member)
    testState.sessions.set("tok-curriculum-lead", curriculumLead)

    testState.skillNodes.push(
      {
        id: "node-a",
        slug: "node-a",
        title: "Root A",
        category: "Foundations",
        summary: "Root",
        guideMarkdown: "Root",
        tier: 1,
        posX: 40,
        posY: 100,
        minRequiredCount: 1,
        resources: [],
        isPublished: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: "node-b",
        slug: "node-b",
        title: "Middle B",
        category: "Core Techniques",
        summary: "Middle",
        guideMarkdown: "Middle",
        tier: 2,
        posX: 340,
        posY: 100,
        minRequiredCount: 1,
        resources: [],
        isPublished: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    )
    testState.skillNodeProblems.push({
      id: "prob-b-cses",
      nodeId: "node-b",
      title: "Sum of Two Values",
      platform: SkillProblemPlatform.CSES,
      externalId: "1640",
      url: "https://cses.fi/problemset/task/1640",
      difficulty: "Standard",
      required: true,
      sortOrder: 0,
      createdAt: new Date(),
    })

    // 1. Plain MEMBER blocked from curriculum mutation endpoints
    const memberCreate = await apiRequest("/api/academy/skill-tree/nodes", {
      method: "POST",
      token: "tok-plain-member",
      body: { title: "Unauthorized Topic" },
    })
    expect(memberCreate.status).toBe(403)

    const memberEdge = await apiRequest("/api/academy/skill-tree/edges", {
      method: "POST",
      token: "tok-plain-member",
      body: { fromNodeId: "node-a", toNodeId: "node-b" },
    })
    expect(memberEdge.status).toBe(403)

    // 2. Member solves prob-b-cses before adding an edge/problem edit
    const solveB = await apiRequest(
      "/api/academy/skill-tree/problems/prob-b-cses/toggle",
      {
        method: "POST",
        token: "tok-plain-member",
        body: { completed: true },
      },
    )
    expect(solveB.status).toBe(200)

    // 3. Lead creates Node C depending on Node B (with auto-derived CF URL) & connects A -> B
    const connectAB = await apiRequest("/api/academy/skill-tree/edges", {
      method: "POST",
      token: "tok-curriculum-lead",
      body: { fromNodeId: "node-a", toNodeId: "node-b" },
    })
    expect(connectAB.status).toBe(201)

    const dupAB = await apiRequest("/api/academy/skill-tree/edges", {
      method: "POST",
      token: "tok-curriculum-lead",
      body: { fromNodeId: "node-a", toNodeId: "node-b" },
    })
    expect(dupAB.status).toBe(409)

    const createC = await apiRequest("/api/academy/skill-tree/nodes", {
      method: "POST",
      token: "tok-curriculum-lead",
      body: {
        title: "Monotonic Stack",
        category: "Linear Structures",
        tier: 3,
        posX: 640,
        posY: 100,
        isPublished: false,
        prerequisiteIds: ["node-b"],
        problems: [
          {
            title: "Odd One Out",
            platform: SkillProblemPlatform.CODEFORCES,
            externalId: "1915a",
            required: true,
          },
        ],
      },
    })
    expect(createC.status).toBe(201)
    const leadNodes = createC.data?.["nodes"] as Array<Record<string, unknown>>
    const nodeC = leadNodes.find((n) => n["slug"] === "monotonic-stack")
    expect(nodeC).toBeTruthy()
    const nodeCId = String(nodeC?.["id"])
    const cProblems = nodeC?.["problems"] as Array<Record<string, unknown>>
    expect(cProblems[0]?.["externalId"]).toBe("1915A")
    expect(cProblems[0]?.["url"]).toBe(
      "https://codeforces.com/problemset/problem/1915/A",
    )

    // Unpublished node hidden from plain member, visible to curriculum lead
    const memberView = await apiRequest("/api/academy/skill-tree", {
      token: "tok-plain-member",
    })
    const memberNodes = memberView.data?.["nodes"] as Array<
      Record<string, unknown>
    >
    expect(memberNodes.some((n) => n["id"] === nodeCId)).toBe(false)

    // 4. Rejects 3-node cycle C -> A (since A -> B -> C exists) and self-loop
    const cycleRes = await apiRequest("/api/academy/skill-tree/edges", {
      method: "POST",
      token: "tok-curriculum-lead",
      body: { fromNodeId: nodeCId, toNodeId: "node-a" },
    })
    expect(cycleRes.status).toBe(400)

    const selfCycleRes = await apiRequest("/api/academy/skill-tree/edges", {
      method: "POST",
      token: "tok-curriculum-lead",
      body: { fromNodeId: "node-a", toNodeId: "node-a" },
    })
    expect(selfCycleRes.status).toBe(400)

    // 5. Updating Node B preserves existing completion for retained prob-b-cses
    const updateB = await apiRequest(
      "/api/academy/skill-tree/nodes/node-b",
      {
        method: "PATCH",
        token: "tok-curriculum-lead",
        body: {
          title: "Middle B Revised",
          isPublished: true,
          problems: [
            {
              id: "prob-b-cses",
              title: "Sum of Two Values",
              platform: SkillProblemPlatform.CSES,
              externalId: "1640",
              required: true,
            },
            {
              title: "Two Sum",
              platform: SkillProblemPlatform.LEETCODE,
              externalId: "two-sum",
              required: false,
            },
          ],
        },
      },
    )
    expect(updateB.status).toBe(200)
    expect(testState.skillProblemCompletions).toHaveLength(1)
    expect(testState.skillProblemCompletions[0]?.["problemId"]).toBe(
      "prob-b-cses",
    )

    // 6. Save batch layout & delete edge & delete Node A
    const layoutRes = await apiRequest("/api/academy/skill-tree/layout", {
      method: "PATCH",
      token: "tok-curriculum-lead",
      body: {
        positions: [
          { nodeId: "node-b", posX: 120, posY: 220, tier: 1 },
          { nodeId: nodeCId, posX: 420, posY: 220, tier: 2 },
        ],
      },
    })
    expect(layoutRes.status).toBe(200)
    const abEdge = testState.skillEdges.find(
      (e) => e["fromNodeId"] === "node-a" && e["toNodeId"] === "node-b",
    )
    expect(abEdge).toBeTruthy()

    const delEdgeRes = await apiRequest(
      `/api/academy/skill-tree/edges/${String(abEdge?.["id"])}`,
      {
        method: "DELETE",
        token: "tok-curriculum-lead",
      },
    )
    expect(delEdgeRes.status).toBe(200)

    const delNodeRes = await apiRequest(
      "/api/academy/skill-tree/nodes/node-a",
      {
        method: "DELETE",
        token: "tok-curriculum-lead",
      },
    )
    expect(delNodeRes.status).toBe(200)
    expect(
      testState.skillNodes.some((n) => n["id"] === "node-a"),
    ).toBe(false)

    // 7. Reset-defaults MERGE_MISSING restores seed topics without wiping custom nodes
    const mergeReset = await apiRequest(
      "/api/academy/skill-tree/reset-defaults",
      {
        method: "POST",
        token: "tok-curriculum-lead",
        body: { mode: "MERGE_MISSING" },
      },
    )
    expect(mergeReset.status).toBe(200)
    const mergedNodes = mergeReset.data?.["nodes"] as Array<
      Record<string, unknown>
    >
    expect(mergedNodes.some((n) => n["id"] === nodeCId)).toBe(true)
    expect(mergedNodes.some((n) => n["slug"] === "segment-trees")).toBe(true)

    // 8. AI Autofill for skill_node extracts problem codes and returns valid structure
    const aiRes = await apiRequest("/api/ai/autofill", {
      method: "POST",
      token: "tok-curriculum-lead",
      body: {
        formKey: "skill_node",
        prompt: "Digit DP with CF 1352A and prefix invariants",
        preferLocalOnly: true,
      },
    })
    expect(aiRes.status).toBe(200)
    const aiFields = aiRes.data?.["fields"] as Record<string, unknown>
    expect(aiFields["category"]).toBe("Dynamic Programming")
    expect(Array.isArray(aiFields["problems"])).toBe(true)
    const aiProbs = aiFields["problems"] as Array<Record<string, unknown>>
    expect(aiProbs.some((p) => p["externalId"] === "1352A")).toBe(true)
  })

  it("enforces hybrid skip-topic test authoring RBAC, post-start CF verification, 24h cooldowns, and DAG unlock on pass", async () => {
    const noCfMember = makeUser({
      id: "skip-no-cf",
      email: "nocf@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      cfHandle: null,
    })
    const testerA = makeUser({
      id: "skip-tester-a",
      email: "testera@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      cfHandle: "tester_a_cf",
    })
    const testerB = makeUser({
      id: "skip-tester-b",
      email: "testerb@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      cfHandle: "tester_b_cf",
    })
    const lead = makeUser({
      id: "skip-lead",
      email: "skiplead@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: ["academy:manage_curriculum"],
    })
    testState.sessions.set("tok-skip-nocf", noCfMember)
    testState.sessions.set("tok-skip-a", testerA)
    testState.sessions.set("tok-skip-b", testerB)
    testState.sessions.set("tok-skip-lead", lead)

    testState.skillNodes.push(
      {
        id: "sk-node-root",
        slug: "custom-prefix",
        title: "Prefix & Arrays",
        category: "Foundations",
        summary: "Prefix basics",
        guideMarkdown: "Notes",
        tier: 1,
        posX: 40,
        posY: 100,
        minRequiredCount: 1,
        resources: [],
        isPublished: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: "sk-node-child",
        slug: "custom-dp",
        title: "Dynamic Programming",
        category: "Dynamic Programming",
        summary: "Requires Prefix & Arrays",
        guideMarkdown: "Notes",
        tier: 2,
        posX: 340,
        posY: 100,
        minRequiredCount: 1,
        resources: [],
        isPublished: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    )
    testState.skillEdges.push({
      id: "sk-edge-1",
      fromNodeId: "sk-node-root",
      toNodeId: "sk-node-child",
      createdAt: new Date(),
    })

    // 1. Plain member blocked from authoring endpoints; lead saves MCQs + CF challenge
    const memberEditBlock = await apiRequest(
      "/api/academy/skill-tree/nodes/sk-node-root/skip-config",
      {
        method: "PUT",
        token: "tok-skip-a",
        body: { questions: [], challenges: [] },
      },
    )
    expect(memberEditBlock.status).toBe(403)

    const saveConfig = await apiRequest(
      "/api/academy/skill-tree/nodes/sk-node-root/skip-config",
      {
        method: "PUT",
        token: "tok-skip-lead",
        body: {
          questions: [
            {
              prompt: "Complexity of range sum query with prefix array?",
              options: ["O(N)", "O(1)", "O(log N)", "O(N^2)"],
              correctIndex: 1,
              explanation: "pref[r] - pref[l-1] is O(1).",
            },
            {
              prompt: "Space required for 1D prefix array of length N?",
              options: ["O(1)", "O(log N)", "O(N)", "O(N^2)"],
              correctIndex: 2,
              explanation: "Linear prefix buffer of size N+1.",
            },
          ],
          challenges: [
            {
              title: "Kuriyama Mirai's Stones",
              externalId: "433b",
              difficulty: "1200",
            },
          ],
        },
      },
    )
    expect(saveConfig.status).toBe(200)
    const savedChallenges = saveConfig.data?.["challenges"] as Array<
      Record<string, unknown>
    >
    expect(savedChallenges[0]?.["externalId"]).toBe("433B")
    expect(savedChallenges[0]?.["url"]).toBe(
      "https://codeforces.com/problemset/problem/433/B",
    )

    // 2. AI Autofill drafts skip-test MCQs & CF challenge
    const aiSkipRes = await apiRequest("/api/ai/autofill", {
      method: "POST",
      token: "tok-skip-lead",
      body: {
        formKey: "skill_skip_test",
        prompt: "Binary search topic with CF 1352C",
        context: { title: "Binary Search" },
        preferLocalOnly: true,
      },
    })
    expect(aiSkipRes.status).toBe(200)
    const aiSkipFields = aiSkipRes.data?.["fields"] as Record<string, unknown>
    expect(Array.isArray(aiSkipFields["questions"])).toBe(true)
    const aiChs = aiSkipFields["challenges"] as Array<Record<string, unknown>>
    expect(aiChs[0]?.["externalId"]).toBe("1352C")

    // 3. Guards: missing CF handle -> 400; LOCKED node -> 409
    const noCfStart = await apiRequest(
      "/api/academy/skill-tree/nodes/sk-node-root/skip-test/start",
      { method: "POST", token: "tok-skip-nocf" },
    )
    expect(noCfStart.status).toBe(400)

    const lockedStart = await apiRequest(
      "/api/academy/skill-tree/nodes/sk-node-child/skip-test/start",
      { method: "POST", token: "tok-skip-a" },
    )
    expect(lockedStart.status).toBe(409)

    // 4. Tester A starts attempt; correctIndex must NOT be leaked in payload
    const startA = await apiRequest(
      "/api/academy/skill-tree/nodes/sk-node-root/skip-test/start",
      { method: "POST", token: "tok-skip-a" },
    )
    expect(startA.status).toBe(201)
    const activeA = startA.data?.["activeAttempt"] as Record<string, unknown>
    expect(activeA).toBeTruthy()
    const attemptAId = String(activeA["id"])
    const startedSecA = Math.floor(
      new Date(String(activeA["startedAt"])).getTime() / 1000,
    )
    const questionsA = activeA["questions"] as Array<Record<string, unknown>>
    expect(questionsA).toHaveLength(2)
    expect(questionsA[0]?.["correctIndex"]).toBeUndefined()
    expect(questionsA[0]?.["explanation"]).toBeUndefined()

    // 5. Old CF AC (solved BEFORE startedAt) fails check-cf and triggers 24h cooldown on submit
    testState.cfSolvedCodes = new Set(["433B"])
    testState.cfLatestAcceptedAtSecByCode = new Map([
      ["433B", startedSecA - 300],
    ])

    const probeOld = await apiRequest(
      `/api/academy/skill-tree/skip-attempts/${attemptAId}/check-cf`,
      { method: "POST", token: "tok-skip-a" },
    )
    expect(probeOld.status).toBe(200)
    expect(probeOld.data?.["cfVerified"]).toBe(false)
    expect(probeOld.data?.["olderSolveDetected"]).toBe(true)

    const qByPromptA = new Map(
      questionsA.map((q) => [String(q["prompt"]), String(q["id"])]),
    )
    const submitFailA = await apiRequest(
      `/api/academy/skill-tree/skip-attempts/${attemptAId}/submit`,
      {
        method: "POST",
        token: "tok-skip-a",
        body: {
          answers: [
            {
              questionId: qByPromptA.get(
                "Complexity of range sum query with prefix array?",
              ),
              selectedIndex: 1,
            },
            {
              questionId: qByPromptA.get(
                "Space required for 1D prefix array of length N?",
              ),
              selectedIndex: 2,
            },
          ],
        },
      },
    )
    expect(submitFailA.status).toBe(200)
    expect(submitFailA.data?.["passed"]).toBe(false)
    const attARes = submitFailA.data?.["attempt"] as Record<string, unknown>
    expect(attARes["status"]).toBe(SkillSkipAttemptStatus.FAILED)
    expect(attARes["cfVerified"]).toBe(false)
    expect(attARes["cooldownUntil"]).toBeTruthy()

    // Retry blocked with 429 during 24h cooldown
    const cooldownBlock = await apiRequest(
      "/api/academy/skill-tree/nodes/sk-node-root/skip-test/start",
      { method: "POST", token: "tok-skip-a" },
    )
    expect(cooldownBlock.status).toBe(429)

    // 6. Tester B solves MCQs AND lands a fresh CF AC AFTER startedAt -> SKIPPED_BY_TEST unlocks child!
    const startB = await apiRequest(
      "/api/academy/skill-tree/nodes/sk-node-root/skip-test/start",
      { method: "POST", token: "tok-skip-b" },
    )
    expect(startB.status).toBe(201)
    const activeB = startB.data?.["activeAttempt"] as Record<string, unknown>
    const attemptBId = String(activeB["id"])
    const startedSecB = Math.floor(
      new Date(String(activeB["startedAt"])).getTime() / 1000,
    )
    const questionsB = activeB["questions"] as Array<Record<string, unknown>>
    const qByPromptB = new Map(
      questionsB.map((q) => [String(q["prompt"]), String(q["id"])]),
    )

    testState.cfLatestAcceptedAtSecByCode = new Map([
      ["433B", startedSecB + 30],
    ])

    const probeFresh = await apiRequest(
      `/api/academy/skill-tree/skip-attempts/${attemptBId}/check-cf`,
      { method: "POST", token: "tok-skip-b" },
    )
    expect(probeFresh.status).toBe(200)
    expect(probeFresh.data?.["cfVerified"]).toBe(true)

    const submitPassB = await apiRequest(
      `/api/academy/skill-tree/skip-attempts/${attemptBId}/submit`,
      {
        method: "POST",
        token: "tok-skip-b",
        body: {
          answers: [
            {
              questionId: qByPromptB.get(
                "Complexity of range sum query with prefix array?",
              ),
              selectedIndex: 1,
            },
            {
              questionId: qByPromptB.get(
                "Space required for 1D prefix array of length N?",
              ),
              selectedIndex: 2,
            },
          ],
        },
      },
    )
    expect(submitPassB.status).toBe(200)
    expect(submitPassB.data?.["passed"]).toBe(true)
    const treeB = submitPassB.data?.["tree"] as {
      nodes: Array<Record<string, unknown>>
    }
    const rootAfterPass = treeB.nodes.find((n) => n["id"] === "sk-node-root")
    const childAfterPass = treeB.nodes.find((n) => n["id"] === "sk-node-child")
    expect(rootAfterPass?.["status"]).toBe(
      SkillNodeProgressStatus.SKIPPED_BY_TEST,
    )
    expect(childAfterPass?.["status"]).toBe(SkillNodeProgressStatus.UNLOCKED)

    // Cannot retake skip test after bypassing
    const retakeBlocked = await apiRequest(
      "/api/academy/skill-tree/nodes/sk-node-root/skip-test/start",
      { method: "POST", token: "tok-skip-b" },
    )
    expect(retakeBlocked.status).toBe(400)
  })

  it("enforces RBAC on DELETE /api/academy/contests/:id and deletes contests cleanly", async () => {
    const member = makeUser({
      id: "c-del-member",
      email: "cmember@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
    })
    const contestLead = makeUser({
      id: "c-del-lead",
      email: "clead@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: ["academy:manage_contests"],
    })
    testState.sessions.set("tok-cdel-member", member)
    testState.sessions.set("tok-cdel-lead", contestLead)

    testState.academyContests.push({
      id: "contest-del-42",
      title: "Algonauts Weekly Practice #42",
      platform: "CODEFORCES",
      status: "CANCELLED",
    })

    const forbidden = await apiRequest("/api/academy/contests/contest-del-42", {
      method: "DELETE",
      token: "tok-cdel-member",
    })
    expect(forbidden.status).toBe(403)
    expect(testState.academyContests).toHaveLength(1)

    const missing = await apiRequest("/api/academy/contests/nonexistent-id", {
      method: "DELETE",
      token: "tok-cdel-lead",
    })
    expect(missing.status).toBe(404)

    const deleted = await apiRequest("/api/academy/contests/contest-del-42", {
      method: "DELETE",
      token: "tok-cdel-lead",
    })
    expect(deleted.status).toBe(200)
    expect(deleted.data?.["deleted"]).toBe(true)
    expect(deleted.data?.["id"]).toBe("contest-del-42")
    expect(testState.academyContests).toHaveLength(0)
  })

  it("pins unlocked frontier topics to Active Learning (IN_PROGRESS) across fetches while guarding locked nodes", async () => {
    const member = makeUser({
      id: "unlock-member-1",
      email: "unlock@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
    })
    testState.sessions.set("tok-unlock-member", member)

    testState.skillNodes.push(
      {
        id: "u-root",
        slug: "u-root",
        title: "Arrays Foundation",
        category: "Foundations",
        summary: "Arrays",
        guideMarkdown: "Notes",
        tier: 1,
        posX: 40,
        posY: 140,
        minRequiredCount: 2,
        resources: [],
        isPublished: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: "u-child",
        slug: "u-child",
        title: "DP Basics",
        category: "Dynamic Programming",
        summary: "DP",
        guideMarkdown: "Notes",
        tier: 2,
        posX: 350,
        posY: 140,
        minRequiredCount: 1,
        resources: [],
        isPublished: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    )
    testState.skillEdges.push({
      id: "u-edge-1",
      fromNodeId: "u-root",
      toNodeId: "u-child",
      createdAt: new Date(),
    })
    testState.skillNodeProblems.push(
      {
        id: "u-prob-1",
        nodeId: "u-root",
        title: "Static Range Sum Queries",
        platform: SkillProblemPlatform.CSES,
        externalId: "1646",
        url: "https://cses.fi/problemset/task/1646",
        difficulty: "Intro",
        required: true,
        sortOrder: 0,
        createdAt: new Date(),
      },
      {
        id: "u-prob-2",
        nodeId: "u-root",
        title: "Maximum Subarray",
        platform: SkillProblemPlatform.LEETCODE,
        externalId: "maximum-subarray",
        url: "https://leetcode.com/problems/maximum-subarray/",
        difficulty: "Medium",
        required: true,
        sortOrder: 1,
        createdAt: new Date(),
      },
    )

    // Locked downstream node cannot be unlocked prematurely
    const lockedRes = await apiRequest(
      "/api/academy/skill-tree/nodes/u-child/unlock",
      { method: "POST", token: "tok-unlock-member" },
    )
    expect(lockedRes.status).toBe(409)

    // Unlocking root pins it to IN_PROGRESS even before solving a problem
    const unlockRes = await apiRequest(
      "/api/academy/skill-tree/nodes/u-root/unlock",
      { method: "POST", token: "tok-unlock-member" },
    )
    expect(unlockRes.status).toBe(200)
    const nodesAfterUnlock = unlockRes.data?.["nodes"] as Array<
      Record<string, unknown>
    >
    expect(
      nodesAfterUnlock.find((n) => n["id"] === "u-root")?.["status"],
    ).toBe(SkillNodeProgressStatus.IN_PROGRESS)

    // Subsequent GET keeps IN_PROGRESS pinned cleanly
    const refetchRes = await apiRequest("/api/academy/skill-tree", {
      token: "tok-unlock-member",
    })
    expect(refetchRes.status).toBe(200)
    const nodesRefetched = refetchRes.data?.["nodes"] as Array<
      Record<string, unknown>
    >
    expect(nodesRefetched.find((n) => n["id"] === "u-root")?.["status"]).toBe(
      SkillNodeProgressStatus.IN_PROGRESS,
    )

    // Solving then un-toggling a problem keeps it in IN_PROGRESS rather than evicting it
    await apiRequest("/api/academy/skill-tree/problems/u-prob-1/toggle", {
      method: "POST",
      token: "tok-unlock-member",
      body: { completed: true },
    })
    const untoggle = await apiRequest(
      "/api/academy/skill-tree/problems/u-prob-1/toggle",
      {
        method: "POST",
        token: "tok-unlock-member",
        body: { completed: false },
      },
    )
    expect(untoggle.status).toBe(200)
    const nodesAfterUntoggle = untoggle.data?.["nodes"] as Array<
      Record<string, unknown>
    >
    expect(
      nodesAfterUntoggle.find((n) => n["id"] === "u-root")?.["status"],
    ).toBe(SkillNodeProgressStatus.IN_PROGRESS)
  })

  it("enforces Finance dual-control separation and atomic reimbursement transitions", async () => {
    const finA = makeUser({
      id: "u-fin-a",
      name: "Finance Lead A",
      email: "fina@adypu.edu.in",
      baseRole: BaseRole.SUPER_ADMIN,
    })
    const finB = makeUser({
      id: "u-fin-b",
      name: "Finance Lead B",
      email: "finb@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: ["view:finance", "finance:manage"],
    })
    testState.sessions.set("tok-fin-a", finA)
    testState.sessions.set("tok-fin-b", finB)

    const createRes = await apiRequest("/api/finance/claims", {
      method: "POST",
      token: "tok-fin-a",
      body: {
        title: "Workshop Refreshments",
        category: "REFRESHMENTS",
        amountInr: 1200,
        upiOrPaymentHint: "fina@okaxis",
      },
    })
    expect(createRes.status).toBe(201)
    const claimId = String(
      ((createRes.data?.["claims"] as Array<Record<string, unknown>>)?.[0] ??
        {})["id"],
    )

    // Self-approve blocked even for SUPER_ADMIN
    const selfApprove = await apiRequest(
      `/api/finance/claims/${claimId}/approve`,
      { method: "POST", token: "tok-fin-a", body: {} },
    )
    expect(selfApprove.status).toBe(403)

    // Skipping SUBMITTED -> REIMBURSED directly blocked with 409
    const directReimburse = await apiRequest(
      `/api/finance/claims/${claimId}/reimburse`,
      { method: "POST", token: "tok-fin-b", body: { paymentReference: "UTR-0" } },
    )
    expect(directReimburse.status).toBe(409)

    // Peer approves -> APPROVED
    const peerApprove = await apiRequest(
      `/api/finance/claims/${claimId}/approve`,
      { method: "POST", token: "tok-fin-b", body: { reviewNote: "Verified bill" } },
    )
    expect(peerApprove.status).toBe(200)

    // Claimant still blocked from self-disbursing after APPROVED
    const selfReimburse = await apiRequest(
      `/api/finance/claims/${claimId}/reimburse`,
      { method: "POST", token: "tok-fin-a", body: { paymentReference: "UTR-SELF" } },
    )
    expect(selfReimburse.status).toBe(403)

    // Peer disburses -> REIMBURSED + 1 ledger expense recorded
    const peerReimburse = await apiRequest(
      `/api/finance/claims/${claimId}/reimburse`,
      { method: "POST", token: "tok-fin-b", body: { paymentReference: "UTR-123" } },
    )
    expect(peerReimburse.status).toBe(200)
    expect(testState.financeTransactions).toHaveLength(1)

    // Repeat/concurrent reimburse returns 409 and creates no duplicate ledger entry
    const repeatReimburse = await apiRequest(
      `/api/finance/claims/${claimId}/reimburse`,
      { method: "POST", token: "tok-fin-b", body: { paymentReference: "UTR-DUP" } },
    )
    expect(repeatReimburse.status).toBe(409)
    expect(testState.financeTransactions).toHaveLength(1)
  })

  it("does not leak passCode or WAITLISTED status on duplicate public form submission", async () => {
    const now = new Date()
    testState.portalEvents = [
      {
        id: "evt-leak-1",
        slug: "leak-check",
        title: "Algorithms Meetup",
        status: "READY",
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: new Date(Date.now() + 90_000_000),
        timezone: "Asia/Kolkata",
        venueSummary: "Room 301",
      },
    ]
    testState.forms = [
      {
        id: "frm-noleak",
        slug: "no-leak-meetup",
        title: "Algorithms Meetup Registration",
        description: null,
        status: "PUBLISHED",
        visibility: "PUBLIC",
        eventId: "evt-leak-1",
        event: testState.portalEvents[0],
        autoSyncCheckin: true,
        allowMultiple: false,
        maxSubmissions: 1,
        waitlistEnabled: true,
        closesAt: null,
        confirmationMessage: null,
        createdByUserId: "u-fadmin",
        createdBy: null,
        fields: [
          {
            id: "fl-name",
            key: "full_name",
            label: "Full Name",
            helpText: null,
            fieldType: "SHORT_TEXT",
            required: true,
            placeholder: null,
            options: [],
            checkinMapping: "PARTICIPANT_NAME",
            sortOrder: 0,
          },
          {
            id: "fl-email",
            key: "email",
            label: "Email",
            helpText: null,
            fieldType: "EMAIL",
            required: true,
            placeholder: null,
            options: [],
            checkinMapping: "PARTICIPANT_EMAIL",
            sortOrder: 1,
          },
        ],
        _count: { fields: 2, submissions: 0 },
        createdAt: now,
        updatedAt: now,
      },
    ]

    const first = await apiRequest("/api/forms/public/no-leak-meetup/submit", {
      method: "POST",
      body: { answers: { full_name: "Alice", email: "alice@adypu.edu.in" } },
    })
    expect(first.status).toBe(201)
    const issuedPass = String(
      ((first.data?.["submission"] as Record<string, unknown>) ?? {})["passCode"],
    )
    expect(issuedPass).toBe("ALG-001")

    const dupConfirmed = await apiRequest(
      "/api/forms/public/no-leak-meetup/submit",
      {
        method: "POST",
        body: { answers: { full_name: "Attacker", email: "alice@adypu.edu.in" } },
      },
    )
    expect(dupConfirmed.status).toBe(409)
    expect(JSON.stringify(dupConfirmed.data)).not.toContain("ALG-001")

    const second = await apiRequest("/api/forms/public/no-leak-meetup/submit", {
      method: "POST",
      body: { answers: { full_name: "Bob", email: "bob@adypu.edu.in" } },
    })
    expect(second.status).toBe(201)
    expect(
      (second.data?.["submission"] as Record<string, unknown>)?.["status"],
    ).toBe("WAITLISTED")

    const dupWaitlist = await apiRequest(
      "/api/forms/public/no-leak-meetup/submit",
      {
        method: "POST",
        body: { answers: { full_name: "Attacker", email: "bob@adypu.edu.in" } },
      },
    )
    expect(dupWaitlist.status).toBe(409)
    expect(JSON.stringify(dupWaitlist.data).toUpperCase()).not.toContain(
      "WAITLIST",
    )
  })

  it("blocks plain MEMBER and unrostered events:manage_roles from LIVE/COMPLETED execution console while allowing rostered actors, and protects PRINT_READY workflow assets without docs:approve_lock", async () => {
    const plainMember = makeUser({ id: "u-exec-plain", baseRole: BaseRole.MEMBER })
    const unrosteredRoleMgr = makeUser({
      id: "u-exec-unrost",
      name: "Unrostered Role Manager",
      email: "unrost@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: ["events:manage_roles"],
    })
    const volunteer = makeUser({
      id: "u-exec-vol",
      name: "Registration Desk Volunteer",
      email: "vol@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: ["events:manage_roles"],
    })
    const taskMgr = makeUser({
      id: "u-task-mgr",
      baseRole: BaseRole.MEMBER,
      permissions: ["view:events", "tasks:manage"],
    })
    const docApprover = makeUser({
      id: "u-doc-app",
      baseRole: BaseRole.MEMBER,
      permissions: ["view:events", "docs:approve_lock"],
    })
    testState.sessions.set("tok-exec-plain", plainMember)
    testState.sessions.set("tok-exec-unrost", unrosteredRoleMgr)
    testState.sessions.set("tok-exec-vol", volunteer)
    testState.sessions.set("tok-task-mgr", taskMgr)
    testState.sessions.set("tok-doc-app", docApprover)

    testState.portalEvents = [
      {
        id: "evt-live-1",
        slug: "live-round",
        title: "Live Contest Round",
        status: "LIVE",
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 3600_000),
        timezone: "Asia/Kolkata",
        leadUserId: null,
        roster: [
          {
            id: "ros-1",
            userId: "u-exec-vol",
            isEventLead: false,
            temporaryRole: "REGISTRATION_DESK",
            roleLabel: "Desk",
            assignedRoomId: null,
            assignedRoom: null,
            user: { id: "u-exec-vol", name: volunteer.name, email: volunteer.email },
          },
        ],
        rooms: [],
      },
      {
        id: "evt-done-1",
        slug: "done-round",
        title: "Completed Contest Round",
        status: "COMPLETED",
        startsAt: new Date(Date.now() - 7200_000),
        endsAt: new Date(Date.now() - 3600_000),
        timezone: "Asia/Kolkata",
        leadUserId: null,
        roster: [],
        rooms: [],
      },
    ]

    testState.eventAssets = [
      {
        id: "asset-print-1",
        eventId: "evt-live-1",
        title: "Main Backdrop Banner",
        assetType: "POSTER",
        stage: AssetStage.PRINT_READY,
        versionLabel: "v1.0",
        stagingUrl: "https://drive.google.com/staging",
        finalUrl: "https://drive.google.com/final-print",
        specs: null,
        notes: null,
        linkedTaskId: null,
        linkedTask: null,
        inventoryItemId: null,
        inventoryItem: null,
        ownerUserId: "u-task-mgr",
        owner: null,
        approvedByUserId: "u-doc-app",
        approvedBy: null,
        approvedAt: new Date(),
        lockedByUserId: null,
        lockedBy: null,
        lockedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]

    expect(
      (
        await apiRequest("/api/execution/events/evt-live-1", {
          token: "tok-exec-plain",
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await apiRequest("/api/execution/events/evt-live-1", {
          token: "tok-exec-unrost",
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await apiRequest("/api/execution/events/evt-done-1", {
          token: "tok-exec-unrost",
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await apiRequest("/api/execution/events/evt-live-1", {
          token: "tok-exec-vol",
        })
      ).status,
    ).toBe(200)

    const nonApproverEdit = await apiRequest(
      "/api/workflows/events/evt-live-1/assets/asset-print-1",
      {
        method: "PATCH",
        token: "tok-task-mgr",
        body: { finalUrl: "https://drive.google.com/tampered" },
      },
    )
    expect(nonApproverEdit.status).toBe(403)

    const approverEdit = await apiRequest(
      "/api/workflows/events/evt-live-1/assets/asset-print-1",
      {
        method: "PATCH",
        token: "tok-doc-app",
        body: { finalUrl: "https://drive.google.com/verified-v2" },
      },
    )
    expect(approverEdit.status).toBe(200)
  })

  it("blocks lookalike Slack webhooks and allows academy:manage_curriculum holders to send direct pings", async () => {
    const admin = makeUser({ id: "u-sadmin", baseRole: BaseRole.SUPER_ADMIN })
    const curriculumLead = makeUser({
      id: "u-curr-lead",
      name: "Curriculum Lead",
      email: "curr@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: ["academy:manage_curriculum"],
    })
    testState.sessions.set("tok-sadmin", admin)
    testState.sessions.set("tok-curr-lead", curriculumLead)

    testState.slackWorkspaces = [
      {
        id: "ws-club-1",
        name: "Algonauts Main",
        kind: SlackWorkspaceKind.CLUB,
        botTokenEnc: encryptSecret("xoxb-test-bot-token"),
        isActive: true,
      },
    ]
    testState.insightMembers.push({
      id: "u-ping-target",
      name: "Target Student",
      email: "target@adypu.edu.in",
      isActive: true,
      graduationYear: 2028,
      batch: "A",
      cfHandle: null,
      leetcodeHandle: null,
      codechefHandle: null,
      githubHandle: null,
    })
    testState.slackIdentities = [
      {
        id: "sid-1",
        userId: "u-ping-target",
        workspaceId: "ws-club-1",
        slackUserId: "U999TEST",
        slackHandle: "targetstudent",
      },
    ]

    const badWebhook = await apiRequest("/api/slack/workspaces/ws-club-1/channels", {
      method: "POST",
      token: "tok-sadmin",
      body: {
        name: "lookalike-test",
        webhookUrl: "https://evilslack.com/services/T000/B000/SECRET",
      },
    })
    expect(badWebhook.status).toBe(400)

    const validWebhook = await apiRequest(
      "/api/slack/workspaces/ws-club-1/channels",
      {
        method: "POST",
        token: "tok-sadmin",
        body: {
          name: "valid-alerts",
          webhookUrl: "https://hooks.slack.com/services/T000/B000/VALID",
        },
      },
    )
    expect(validWebhook.status).toBe(201)

    const currPing = await apiRequest("/api/slack/ping", {
      method: "POST",
      token: "tok-curr-lead",
      body: {
        targetUserId: "u-ping-target",
        message: "Reminder: verify DP problem AC.",
      },
    })
    expect(currPing.status).toBe(200)
  })

  it("enforces CF self-sync cooldown across handle edits, blocks 0-MCQ auto-pass, permits delegated admin Calendar OAuth callback, and redacts unauthorized CLUB_PULSE insights", async () => {
    const syncMember = makeUser({
      id: "u-cf-sync",
      name: "CF Sync Member",
      email: "cfsync@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      cfHandle: "tourist",
    })
    const deptInsightsViewer = makeUser({
      id: "u-dept-ins",
      name: "Department Lead",
      email: "deptlead@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: ["view:insights", "view:departments"],
    })
    const delegatedPres = makeUser({
      id: "u-pres-del",
      name: "Delegated President",
      email: "presdel@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      permissions: [...ALL_PERMISSION_KEYS],
    })
    testState.sessions.set("tok-cf-sync", syncMember)
    testState.sessions.set("tok-dept-ins", deptInsightsViewer)
    testState.sessions.set("tok-pres-del", delegatedPres)
    testState.sessions.set(
      "tok-pulse-admin",
      makeUser({ id: "u-pulse-admin", baseRole: BaseRole.SUPER_ADMIN }),
    )

    testState.insightMembers.push(
      {
        id: "u-cf-sync",
        name: "CF Sync Member",
        email: "cfsync@adypu.edu.in",
        isActive: true,
        graduationYear: 2028,
        batch: "A",
        cfHandle: "tourist",
        leetcodeHandle: null,
        codechefHandle: null,
        githubHandle: null,
      },
      {
        id: "u-pres-del",
        name: "Delegated President",
        email: "presdel@adypu.edu.in",
        isActive: true,
        graduationYear: 2027,
        batch: "A",
        cfHandle: null,
        leetcodeHandle: null,
        codechefHandle: null,
        githubHandle: null,
      },
    )
    testState.dbUserRolesById["u-pres-del"] = [
      {
        role: {
          permissions: ALL_PERMISSION_KEYS.map((permissionKey) => ({
            permissionKey,
          })),
        },
      },
    ]

    // 1. Self CF sync succeeds once, then switching cfHandle does NOT bypass cooldown (429)
    const firstSync = await apiRequest("/api/academy/codeforces/sync-self", {
      method: "POST",
      token: "tok-cf-sync",
    })
    expect(firstSync.status).toBe(200)
    const cfRow = testState.insightMembers.find((m) => m.id === "u-cf-sync")
    if (cfRow) cfRow.cfHandle = "benq"
    const swappedHandleSync = await apiRequest(
      "/api/academy/codeforces/sync-self",
      { method: "POST", token: "tok-cf-sync" },
    )
    expect(swappedHandleSync.status).toBe(429)

    // 2. Skip-test attempt with non-empty questionOrderIds cannot auto-pass with 409 if questions cleared
    testState.skillNodes.push({
      id: "sk-race",
      slug: "sk-race",
      title: "Race Condition Topic",
      category: "Foundations",
      summary: "Race test",
      guideMarkdown: "Notes",
      tier: 1,
      posX: 40,
      posY: 40,
      minRequiredCount: 1,
      resources: [],
      isPublished: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    testState.skillSkipAttempts.push({
      id: "att-race-1",
      userId: "u-cf-sync",
      nodeId: "sk-race",
      status: SkillSkipAttemptStatus.ACTIVE,
      questionOrderIds: ["deleted-q-1", "deleted-q-2"],
      challengeExternalId: "433B",
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 3600_000),
    })
    const emptyMcqSubmit = await apiRequest(
      "/api/academy/skill-tree/skip-attempts/att-race-1/submit",
      { method: "POST", token: "tok-cf-sync", body: { answers: [] } },
    )
    expect(emptyMcqSubmit.status).toBe(409)

    // 3. Delegated President succeeds via session-bound DB roles check on Calendar OAuth callback;
    // unauthenticated / wrong-session callback is rejected without burning the nonce, and replay fails via Postgres nonce store
    const oauthState = signSignedState({
      purpose: "google_calendar_oauth",
      actorUserId: "u-pres-del",
      sessionHash: hashOAuthSessionBinding("sess-u-pres-del"),
      nonce: "test-nonce-1",
      exp: Date.now() + 10 * 60_000,
    })
    const unauthCb = await apiRequest(
      `/api/meetings/google/callback?code=auth-code-0&state=${encodeURIComponent(oauthState)}`,
      { redirect: "manual" },
    )
    expect(unauthCb.status).toBe(302)
    expect(unauthCb.location).toContain("googleSync=error")

    const wrongSessionCb = await apiRequest(
      `/api/meetings/google/callback?code=auth-code-wrong&state=${encodeURIComponent(oauthState)}`,
      { token: "tok-cf-sync", redirect: "manual" },
    )
    expect(wrongSessionCb.status).toBe(302)
    expect(wrongSessionCb.location).toContain("googleSync=error")

    const cbRes = await apiRequest(
      `/api/meetings/google/callback?code=auth-code-1&state=${encodeURIComponent(oauthState)}`,
      { token: "tok-pres-del", redirect: "manual" },
    )
    expect(cbRes.status).toBe(302)
    expect(cbRes.location).toContain("googleSync=connected")

    const replayCb = await apiRequest(
      `/api/meetings/google/callback?code=auth-code-2&state=${encodeURIComponent(oauthState)}`,
      { token: "tok-pres-del", redirect: "manual" },
    )
    expect(replayCb.status).toBe(302)
    expect(replayCb.location).toContain("googleSync=error")

    // 4. CLUB_PULSE redacts finance & logistics telemetry from unauthorized roles
    testState.financeTransactions.push({
      id: "ftx-pulse-1",
      kind: "INCOME",
      category: "SPONSORSHIP",
      title: "Secret Sponsor",
      amountInr: 95000,
      occurredAt: new Date(),
      eventId: null,
      createdAt: new Date(),
    })
    testState.portalEvents = [
      {
        id: "evt-pulse-pub",
        title: "Public Club Contest",
        status: "READY",
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: new Date(Date.now() + 90_000_000),
        _count: { rooms: 1, roster: 2, logisticsItems: 0 },
        logisticsItems: [],
      },
    ]

    const deptPulse = await apiRequest("/api/insights/generate", {
      method: "POST",
      token: "tok-dept-ins",
      body: { scope: "CLUB_PULSE", preferLocalOnly: true },
    })
    expect(deptPulse.status).toBe(201)
    const deptSnapshot = (
      (deptPulse.data?.["reports"] as Array<Record<string, unknown>>)?.[0] as
      | Record<string, unknown>
      | undefined
    )?.["metricsSnapshot"] as Record<string, unknown>
    expect(deptSnapshot["netBalanceInr"]).toBeUndefined()
    expect(deptSnapshot["lowStockCount"]).toBeUndefined()

    const adminPulse = await apiRequest("/api/insights/generate", {
      method: "POST",
      token: "tok-pulse-admin",
      body: { scope: "CLUB_PULSE", preferLocalOnly: true },
    })
    expect(adminPulse.status).toBe(201)
    const adminSnapshot = (
      (adminPulse.data?.["reports"] as Array<Record<string, unknown>>)?.[0] as
      | Record<string, unknown>
      | undefined
    )?.["metricsSnapshot"] as Record<string, unknown>
    expect(adminSnapshot["netBalanceInr"]).toBe(95000)
    expect(adminSnapshot["lowStockCount"]).toBeDefined()
  })

  it("blocks unauthenticated public form email relay while still sending self-confirmed mail to authenticated members and mapping SkillSkipAttempt P2002 to 409", async () => {
    const member = makeUser({
      id: "u-form-self",
      name: "Self Submit Member",
      email: "member@adypu.edu.in",
      baseRole: BaseRole.MEMBER,
      cfHandle: "tourist",
    })
    testState.sessions.set("tok-form-self", member)

    testState.forms = [
      {
        id: "frm-relay-test",
        slug: "open-relay-guard",
        title: "Open Relay Guard Form",
        description: null,
        status: "PUBLISHED",
        visibility: "PUBLIC",
        eventId: null,
        event: null,
        autoSyncCheckin: false,
        allowMultiple: true,
        maxSubmissions: null,
        waitlistEnabled: false,
        closesAt: null,
        confirmationMessage: null,
        createdByUserId: "u-admin",
        createdBy: null,
        fields: [
          {
            id: "fld-name",
            key: "full_name",
            label: "Full Name",
            helpText: null,
            fieldType: "SHORT_TEXT",
            required: true,
            placeholder: null,
            options: [],
            checkinMapping: "PARTICIPANT_NAME",
            sortOrder: 0,
          },
          {
            id: "fld-email",
            key: "email",
            label: "Email",
            helpText: null,
            fieldType: "EMAIL",
            required: true,
            placeholder: null,
            options: [],
            checkinMapping: "PARTICIPANT_EMAIL",
            sortOrder: 1,
          },
        ],
        _count: { fields: 2, submissions: 0 },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]

    // 1. Unauthenticated caller submitting victim email does NOT trigger outbound email dispatch
    const anonSubmit = await apiRequest("/api/forms/public/open-relay-guard/submit", {
      method: "POST",
      body: { answers: { full_name: "Stranger", email: "victim@external.org" } },
    })
    expect(anonSubmit.status).toBe(201)
    expect(testState.mailDispatchLogs.length).toBe(0)

    // 2. Authenticated user submitting SOMEONE ELSE's email also does NOT relay email
    const forgedEmailSubmit = await apiRequest(
      "/api/forms/public/open-relay-guard/submit",
      {
        method: "POST",
        token: "tok-form-self",
        body: { answers: { full_name: "Spoiler", email: "other@external.org" } },
      },
    )
    expect(forgedEmailSubmit.status).toBe(201)
    expect(testState.mailDispatchLogs.length).toBe(0)

    // 3. Authenticated user submitting their OWN verified email receives confirmation
    const selfSubmit = await apiRequest("/api/forms/public/open-relay-guard/submit", {
      method: "POST",
      token: "tok-form-self",
      body: {
        answers: { full_name: "Self Submit Member", email: "member@adypu.edu.in" },
      },
    })
    expect(selfSubmit.status).toBe(201)
    expect(testState.mailDispatchLogs.length).toBe(1)

    // 4. SkillSkipAttempt partial-unique conflict (P2002) maps cleanly to 409 Conflict
    const { startSkipTest } = await import("../modules/academy/skill-skip.service.js")
    testState.skillNodes.push({
      id: "sk-unique-node",
      slug: "sk-unique-node",
      title: "Uniqueness Guard Topic",
      category: "Foundations",
      summary: "Test",
      guideMarkdown: "Notes",
      tier: 1,
      posX: 40,
      posY: 40,
      minRequiredCount: 1,
      resources: [],
      isPublished: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    testState.skillSkipChallenges.push({
      id: "skch-uniq-1",
      nodeId: "sk-unique-node",
      title: "Sample Problem",
      externalId: "4A",
      url: "https://codeforces.com/problemset/problem/4/A",
      difficulty: "800",
      createdAt: new Date(),
    })

    testState.forceNextSkipCreateP2002 = true
    await expect(
      startSkipTest({ actor: member, nodeId: "sk-unique-node" }),
    ).rejects.toMatchObject({
      statusCode: 409,
    })

    // Verify PostgresRateLimitStore prefixing and fail-safe when DB client unavailable
    const rlStore = new PostgresRateLimitStore({
      prefix: "rl:unit",
      getClient: () => null,
    })
    rlStore.init({ windowMs: 60_000 } as never)
    expect(await rlStore.get("127.0.0.1")).toBeUndefined()
    await expect(rlStore.increment("127.0.0.1")).rejects.toThrow(
      "PostgreSQL client unavailable",
    )

    // 5. Skill Tree includes judgeSync.cfLastSyncedAt from CodeforcesProfile and /api/audit supports cursor pagination
    const syncedAt = new Date("2026-12-06T18:00:00.000Z")
    testState.codeforcesProfiles.push({
      id: "cfp-sync-1",
      userId: member.id,
      handle: "tourist",
      activitySyncedAt: syncedAt,
      ratingsSyncedAt: null,
    })
    const treeRes = await apiRequest("/api/academy/skill-tree", {
      token: "tok-form-self",
    })
    expect(treeRes.status).toBe(200)
    expect(
      (treeRes.data?.["judgeSync"] as { cfLastSyncedAt?: string | null })
        ?.cfLastSyncedAt,
    ).toBe(syncedAt.toISOString())

    const auditAdmin = makeUser({
      id: "u-audit-admin",
      name: "Audit Admin",
      email: "audit-admin@adypu.edu.in",
      baseRole: BaseRole.SUPER_ADMIN,
    })
    testState.sessions.set("tok-audit-admin", auditAdmin)
    const auditPage = await apiRequest("/api/audit-logs?limit=1", {
      token: "tok-audit-admin",
    })
    expect(auditPage.status).toBe(200)
    expect((auditPage.data?.["logs"] as Array<unknown>)?.length).toBe(1)
    expect(auditPage.data?.["nextCursor"]).toBe("audit-1")
  })

  it("supports Phase 2 cascading CF DAG sweep, >=1300 fast-track placement, and AtCoder auto-verification", async () => {
    const learner = makeUser({
      id: "u-phase2-learner",
      name: "Phase 2 Learner",
      email: "phase2@adypu.edu.in",
      cfHandle: "phase2_cf",
      atcoderHandle: "phase2_at",
    })
    testState.sessions.set("tok-phase2", learner)

    const now = new Date()
    testState.skillNodes = [
      {
        id: "p2-t1",
        slug: "p2-t1",
        title: "Tier 1 Entry",
        category: "Foundations",
        summary: "Entry",
        guideMarkdown: "Guide",
        tier: 1,
        posX: 100,
        posY: 100,
        minRequiredCount: 1,
        resources: [],
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "p2-t2",
        slug: "p2-t2",
        title: "Tier 2 Unlocked",
        category: "Core Techniques",
        summary: "Second",
        guideMarkdown: "Guide 2",
        tier: 2,
        posX: 300,
        posY: 100,
        minRequiredCount: 1,
        resources: [],
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      },
    ]
    testState.skillEdges = [
      { id: "p2-e1", fromNodeId: "p2-t1", toNodeId: "p2-t2" },
    ]
    testState.skillNodeProblems = [
      {
        id: "p2-prob-1",
        nodeId: "p2-t1",
        title: "CF Tier 1",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1352A",
        url: "https://codeforces.com/problemset/problem/1352/A",
        difficulty: "800",
        required: true,
        sortOrder: 0,
      },
      {
        id: "p2-prob-2",
        nodeId: "p2-t2",
        title: "CF Tier 2",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1399A",
        url: "https://codeforces.com/problemset/problem/1399/A",
        difficulty: "800",
        required: true,
        sortOrder: 0,
      },
      {
        id: "p2-prob-3",
        nodeId: "p2-t2",
        title: "AtCoder Task",
        platform: SkillProblemPlatform.ATCODER,
        externalId: "abc350_c",
        url: "https://atcoder.jp/contests/abc350/tasks/abc350_c",
        difficulty: "Easy",
        required: false,
        sortOrder: 1,
      },
    ]

    // 1. Cascading CF sweep unlocks and completes Tier 1 + Tier 2 in one pass
    testState.cfSolvedCodes = new Set(["1352A", "1399A"])
    const sweepRes = await apiRequest("/api/academy/skill-tree/sync-cf-history", {
      method: "POST",
      token: "tok-phase2",
    })
    expect(sweepRes.status).toBe(200)
    expect((sweepRes.data?.["sweep"] as { verifiedCount: number })?.verifiedCount).toBe(2)

    // 2. Manual toggle of ATCODER problem is rejected (400), while verify succeeds
    const manualAtToggle = await apiRequest(
      "/api/academy/skill-tree/problems/p2-prob-3/toggle",
      { method: "POST", token: "tok-phase2", body: { completed: true } },
    )
    expect(manualAtToggle.status).toBe(400)

    testState.atSolvedCodes = new Set(["abc350_c"])
    const verifyAtRes = await apiRequest(
      "/api/academy/skill-tree/nodes/p2-t2/verify",
      { method: "POST", token: "tok-phase2" },
    )
    expect(verifyAtRes.status).toBe(200)
    expect(
      (verifyAtRes.data?.["verification"] as { verifiedCount: number })
        ?.verifiedCount,
    ).toBe(1)

    // 3. Placement rejects < 1300 rating (409) and grants SKIPPED_BY_TEST when >= 1300
    testState.skillNodeProgresses = []
    testState.cfPlacementMaxRating = 1150
    const lowPlacement = await apiRequest("/api/academy/skill-tree/placement", {
      method: "POST",
      token: "tok-phase2",
    })
    expect(lowPlacement.status).toBe(409)

    testState.cfPlacementMaxRating = 1480
    const okPlacement = await apiRequest("/api/academy/skill-tree/placement", {
      method: "POST",
      token: "tok-phase2",
    })
    expect(okPlacement.status).toBe(200)
    expect(
      (okPlacement.data?.["placement"] as { skippedTitles: string[] })
        ?.skippedTitles,
    ).toContain("Tier 1 Entry")
  })

  it("enforces Phase 3 RBAC and SKILL_TRACK mastery certificate eligibility", async () => {
    const member = makeUser({
      id: "u-phase3",
      name: "Phase Three Member",
      email: "phase3@adypu.edu.in",
      cfHandle: "p3_handle",
      permissions: [],
    })
    testState.sessions.set("tok-phase3", member)

    // 1. Coordinator-only Bottleneck Radar & Contest problem tagging reject regular members
    const radarDenied = await apiRequest("/api/academy/insights/bottlenecks", {
      token: "tok-phase3",
    })
    expect(radarDenied.status).toBe(403)

    const addProbDenied = await apiRequest("/api/academy/contests/c1/problems", {
      method: "POST",
      token: "tok-phase3",
      body: { indexLabel: "A", title: "Sample" },
    })
    expect(addProbDenied.status).toBe(403)

    const tagProbDenied = await apiRequest(
      "/api/academy/contests/c1/problems/cp1",
      {
        method: "PATCH",
        token: "tok-phase3",
        body: { skillNodeId: "p3-t1" },
      },
    )
    expect(tagProbDenied.status).toBe(403)

    // 2. Skill Track Mastery certificate rejects fast-track-only Tier 1 skip (409),
    //    and succeeds cleanly once the topic is COMPLETED (idempotent on repeat claim)
    const now = new Date()
    testState.skillNodes = [
      {
        id: "p3-t1",
        slug: "p3-t1",
        title: "Phase 3 Foundations",
        category: "Foundations",
        summary: "Tier 1",
        guideMarkdown: null,
        tier: 1,
        posX: 100,
        posY: 100,
        minRequiredCount: 1,
        resources: [],
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      },
    ]
    testState.skillEdges = []
    testState.skillNodeProblems = [
      {
        id: "p3-prob-1",
        nodeId: "p3-t1",
        title: "CF P3",
        platform: SkillProblemPlatform.CODEFORCES,
        externalId: "1352A",
        url: "https://codeforces.com/problemset/problem/1352/A",
        difficulty: "800",
        required: true,
        sortOrder: 0,
      },
    ]
    testState.skillNodeProgresses = [
      {
        id: "prog-skip-only",
        userId: "u-phase3",
        nodeId: "p3-t1",
        status: SkillNodeProgressStatus.SKIPPED_BY_TEST,
        unlockedAt: now,
        completedAt: null,
        skippedAt: now,
      },
    ]
    testState.skillSkipAttempts = []

    const treeRes = await apiRequest("/api/academy/skill-tree", {
      token: "tok-phase3",
    })
    expect(treeRes.status).toBe(200)
    expect(Array.isArray(treeRes.data?.["recommendations"])).toBe(true)
    expect(Array.isArray(treeRes.data?.["milestones"])).toBe(true)

    const fastTrackClaim = await apiRequest(
      "/api/certificates/skill-track/claim",
      {
        method: "POST",
        token: "tok-phase3",
        body: { trackKey: "tier:1" },
      },
    )
    expect(fastTrackClaim.status).toBe(409)

    // Complete the Tier 1 node properly -> claim succeeds & repeat claim is idempotent
    testState.skillNodeProgresses[0]!["status"] =
      SkillNodeProgressStatus.COMPLETED
    const firstClaim = await apiRequest("/api/certificates/skill-track/claim", {
      method: "POST",
      token: "tok-phase3",
      body: { trackKey: "tier:1" },
    })
    expect(firstClaim.status).toBe(201)
    expect(firstClaim.data?.["alreadyIssued"]).toBe(false)

    const repeatClaim = await apiRequest(
      "/api/certificates/skill-track/claim",
      {
        method: "POST",
        token: "tok-phase3",
        body: { trackKey: "tier:1" },
      },
    )
    expect(repeatClaim.status).toBe(201)
    expect(repeatClaim.data?.["alreadyIssued"]).toBe(true)
  })

  it("gates GET /api/realtime/stream behind auth and scopes SSE broadcasts by permission", async () => {
    const unauth = await apiRequest("/api/realtime/stream")
    expect(unauth.status).toBe(401)

    const {
      publishRealtimeEvent,
      registerRealtimeSubscriber,
      unregisterRealtimeSubscriber,
    } = await import("../modules/realtime/realtime.service.js")

    const memberWrites: string[] = []
    const managerWrites: string[] = []

    const subMember = registerRealtimeSubscriber({
      user: makeUser({ id: "sse-m1", permissions: [] }),
      res: { write: (chunk: string) => { memberWrites.push(chunk); return true } } as never,
    })
    const subManager = registerRealtimeSubscriber({
      user: makeUser({ id: "sse-m2", permissions: ["forms:manage"] }),
      res: { write: (chunk: string) => { managerWrites.push(chunk); return true } } as never,
    })

    const delivered = publishRealtimeEvent({
      channel: "forms",
      type: "form:updated",
      requiredPermission: "forms:manage",
    })
    expect(delivered).toBe(1)
    expect(memberWrites.length).toBe(0)
    expect(managerWrites.length).toBe(1)

    unregisterRealtimeSubscriber(subMember)
    unregisterRealtimeSubscriber(subManager)
  })
})
