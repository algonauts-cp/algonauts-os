import http from "node:http"
import type { AddressInfo } from "node:net"
import express from "express"
import rateLimit from "express-rate-limit"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { createApp } from "../app.js"
import {
  BaseRole,
  CertificateKind,
  EventCategory,
  EventStatus,
  FinanceCategory,
  FormFieldType,
  FormStatus,
  FormVisibility,
  ReimbursementStatus,
  SkillSkipAttemptStatus,
} from "../generated/prisma/client.js"
import { disconnectDatabase, requirePrismaClient } from "../lib/prisma.js"
import {
  createSignedGoogleOAuthUrl,
  verifySignedGoogleOAuthState,
} from "../lib/google-oauth.js"
import { PostgresRateLimitStore } from "../lib/rate-limit-store.js"
import { startSkipTest, submitSkipTest } from "../modules/academy/skill-skip.service.js"
import {
  fastTrackFoundationsPlacement,
  getAcademySkillTree,
  syncSkillTreeFromCfHistory,
} from "../modules/academy/skill-tree.service.js"
import type { AuthUser } from "../modules/auth/auth.service.js"
import {
  approveReimbursementClaim,
  reimburseClaimAndRecordExpense,
} from "../modules/finance/finance.service.js"
import { submitPublicForm } from "../modules/forms/forms.service.js"
import { ALL_PERMISSION_KEYS } from "../modules/roles/permissions.js"

const TEST_DB_URL = process.env["TEST_DATABASE_URL"]

vi.mock("../modules/academy/codeforces-client.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/academy/codeforces-client.js")>()
  return {
    ...actual,
    fetchCodeforcesAcceptedSubmissions: vi.fn(async (handle: string) => ({
      handle,
      rating: 1500,
      maxRating: 1550,
      rankTitle: "specialist",
      solvedCodes: new Set(["4A"]),
      latestAcceptedAtSecByCode: new Map([
        ["4A", Math.floor(Date.now() / 1000) + 60],
      ]),
    })),
  }
})

function makeActor(params: {
  id: string
  email: string
  name: string
  cfHandle?: string | null
  baseRole?: BaseRole
}): AuthUser {
  return {
    id: params.id,
    name: params.name,
    email: params.email,
    avatarUrl: null,
    baseRole: params.baseRole ?? BaseRole.MEMBER,
    isAdmin: params.baseRole === BaseRole.SUPER_ADMIN,
    allowPersonalEmail: false,
    isActive: true,
    graduationYear: 2028,
    batch: "A",
    cfHandle: params.cfHandle ?? "tourist",
    leetcodeHandle: null,
    codechefHandle: null,
    atcoderHandle: null,
    githubHandle: null,
    linkedinUrl: null,
    lastLoginAt: null,
    roles: [],
    permissions:
      params.baseRole === BaseRole.SUPER_ADMIN ? [...ALL_PERMISSION_KEYS] : [],
    departments: [],
    slackIdentities: [],
  }
}

describe.skipIf(!TEST_DB_URL)(
  "PostgreSQL Real Concurrency & Durability Suite",
  () => {
    beforeAll(async () => {
      if (!TEST_DB_URL) return
      const parsed = new URL(TEST_DB_URL)
      if (parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
        throw new Error(
          `Refusing to run destructive test cleanup against non-local host: ${parsed.hostname}`,
        )
      }
      if (process.env["DATABASE_URL"] !== TEST_DB_URL) {
        throw new Error(
          "DATABASE_URL must explicitly match TEST_DATABASE_URL during PostgreSQL concurrency tests.",
        )
      }

      const prisma = requirePrismaClient()
      await prisma.$executeRawUnsafe(`
        TRUNCATE TABLE
          "AuditLog",
          "MailDispatchLog",
          "MailProviderSetting",
          "Certificate",
          "EventCheckin",
          "ClubFormSubmission",
          "ClubFormField",
          "ClubForm",
          "Event",
          "ReimbursementClaim",
          "FinanceTransaction",
          "SkillSkipAttempt",
          "SkillSkipChallengeProblem",
          "SkillSkipQuestion",
          "MemberSkillNodeProgress",
          "MemberSkillProblemCompletion",
          "SkillNodeProblem",
          "SkillEdge",
          "SkillNode",
          "OAuthConsumedNonce",
          "RateLimitBucket",
          "Session",
          "User"
        RESTART IDENTITY CASCADE;
      `)
    })

    afterAll(async () => {
      await disconnectDatabase()
    })

    it("enforces SkillSkipAttempt partial unique index on ACTIVE rows and serializes concurrent start/submit calls", async () => {
      const prisma = requirePrismaClient()
      const user = await prisma.user.create({
        data: {
          name: "Concurrent Coder",
          email: "coder-conc@adypu.edu.in",
          cfHandle: "tourist",
        },
      })
      const node = await prisma.skillNode.create({
        data: {
          slug: "conc-prefix-sums",
          title: "Prefix Sums Concurrency",
          tier: 1,
          posX: 100,
          posY: 100,
          isPublished: true,
        },
      })
      await prisma.skillSkipChallengeProblem.create({
        data: {
          nodeId: node.id,
          title: "Watermelon",
          externalId: "4A",
          url: "https://codeforces.com/problemset/problem/4/A",
          difficulty: "800",
        },
      })
      const question = await prisma.skillSkipQuestion.create({
        data: {
          nodeId: node.id,
          prompt: "Time complexity of building a 1D prefix sum array?",
          options: ["O(1)", "O(N)", "O(N log N)"],
          correctIndex: 1,
          sortOrder: 0,
        },
      })

      // 1. Direct DB partial unique constraint allows only ONE ACTIVE row concurrently
      const rawResults = await Promise.allSettled(
        Array.from({ length: 5 }, (_, idx) =>
          prisma.skillSkipAttempt.create({
            data: {
              userId: user.id,
              nodeId: node.id,
              status: SkillSkipAttemptStatus.ACTIVE,
              challengeExternalId: "4A",
              challengeTitle: `Attempt ${idx}`,
              questionOrderIds: [question.id],
              mcqTotal: 1,
              expiresAt: new Date(Date.now() + 30 * 60_000),
            },
          }),
        ),
      )

      const succeededRaw = rawResults.filter((r) => r.status === "fulfilled")
      const rejectedRaw = rawResults.filter((r) => r.status === "rejected")
      expect(succeededRaw.length).toBe(1)
      expect(rejectedRaw.length).toBe(4)

      // 2. Partial index must still allow multiple historical FAILED rows for same (userId, nodeId)
      const firstAttempt = (
        succeededRaw[0] as PromiseFulfilledResult<{ id: string }>
      ).value
      await prisma.skillSkipAttempt.update({
        where: { id: firstAttempt.id },
        data: {
          status: SkillSkipAttemptStatus.FAILED,
          submittedAt: new Date(),
        },
      })
      await prisma.skillSkipAttempt.create({
        data: {
          userId: user.id,
          nodeId: node.id,
          status: SkillSkipAttemptStatus.FAILED,
          challengeExternalId: "4A",
          submittedAt: new Date(),
          expiresAt: new Date(Date.now() + 60_000),
        },
      })

      // 3. Concurrent startSkipTest calls converge atomically onto a single ACTIVE row
      const actor = makeActor({
        id: user.id,
        email: user.email,
        name: user.name,
        cfHandle: user.cfHandle,
      })
      const startedStates = await Promise.all(
        Array.from({ length: 6 }, () =>
          startSkipTest({ actor, nodeId: node.id }),
        ),
      )
      const activeIds = new Set(
        startedStates.map((s) => s.activeAttempt?.id).filter(Boolean),
      )
      expect(activeIds.size).toBe(1)

      const activeDbCount = await prisma.skillSkipAttempt.count({
        where: {
          userId: user.id,
          nodeId: node.id,
          status: SkillSkipAttemptStatus.ACTIVE,
        },
      })
      expect(activeDbCount).toBe(1)

      // 4. Concurrent submitSkipTest calls serialize via FOR UPDATE: 1 passes, 3 fail with 409
      const activeAttemptId = Array.from(activeIds)[0]!
      const submitResults = await Promise.allSettled(
        Array.from({ length: 4 }, () =>
          submitSkipTest({
            actor,
            attemptId: activeAttemptId,
            input: {
              answers: [{ questionId: question.id, selectedIndex: 1 }],
            },
          }),
        ),
      )
      const passedSubmits = submitResults.filter((r) => r.status === "fulfilled")
      const conflictSubmits = submitResults.filter(
        (r) => r.status === "rejected",
      )
      expect(passedSubmits.length).toBe(1)
      expect(conflictSubmits.length).toBe(3)
      for (const err of conflictSubmits) {
        expect((err as PromiseRejectedResult).reason).toMatchObject({
          statusCode: 409,
        })
      }

      const passAudits = await prisma.auditLog.count({
        where: {
          actorUserId: user.id,
          action: "SKILL_SKIP_TEST_PASSED",
        },
      })
      expect(passAudits).toBe(1)
    })

    it("enforces atomic single-use OAuth nonces in PostgreSQL and binds state to the originating session", async () => {
      const prisma = requirePrismaClient()
      const authUrl = createSignedGoogleOAuthUrl({
        actorUserId: "u-oauth-admin",
        sessionId: "sess-browser-1",
        purpose: "google_calendar_oauth",
        redirectUri: "http://localhost:4000/api/meetings/google/callback",
        scopes: ["openid", "email"],
      })
      const stateToken = new URL(authUrl).searchParams.get("state")!
      expect(stateToken).toBeTruthy()

      // Wrong session must fail cleanly WITHOUT consuming the nonce
      const wrongSessionResult = await verifySignedGoogleOAuthState({
        token: stateToken,
        expectedPurpose: "google_calendar_oauth",
        currentSessionId: "sess-attacker-browser",
      })
      expect(wrongSessionResult).toBeNull()
      expect(await prisma.oAuthConsumedNonce.count()).toBe(0)

      // Racing 5 parallel verifications with the matching session: exactly 1 succeeds
      const parallelVerifications = await Promise.all(
        Array.from({ length: 5 }, () =>
          verifySignedGoogleOAuthState({
            token: stateToken,
            expectedPurpose: "google_calendar_oauth",
            currentSessionId: "sess-browser-1",
          }),
        ),
      )
      const validResults = parallelVerifications.filter((v) => v !== null)
      expect(validResults.length).toBe(1)
      expect(validResults[0]).toEqual({ actorUserId: "u-oauth-admin" })
      expect(await prisma.oAuthConsumedNonce.count()).toBe(1)
    })

    it("synchronizes rate limit counters atomically in PostgreSQL across independent store instances", async () => {
      const prisma = requirePrismaClient()
      const storeInstanceA = new PostgresRateLimitStore({
        prefix: "rl:pg-conc",
        getClient: () => prisma,
      })
      const storeInstanceB = new PostgresRateLimitStore({
        prefix: "rl:pg-conc",
        getClient: () => prisma,
      })
      storeInstanceA.init({ windowMs: 60_000 } as never)
      storeInstanceB.init({ windowMs: 60_000 } as never)

      const results = await Promise.all(
        Array.from({ length: 12 }, (_, idx) =>
          (idx % 2 === 0 ? storeInstanceA : storeInstanceB).increment("ip:10.0.0.1"),
        ),
      )
      const hitCounts = results.map((r) => r.totalHits).sort((a, b) => a - b)
      expect(hitCounts).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])

      await storeInstanceB.decrement("ip:10.0.0.1")
      const fetched = await storeInstanceA.get("ip:10.0.0.1")
      expect(fetched?.totalHits).toBe(11)

      // Expired window atomically resets hit counter back to 1
      await prisma.rateLimitBucket.update({
        where: { key: "rl:pg-conc:ip:10.0.0.1" },
        data: { resetTime: new Date(Date.now() - 1_000) },
      })
      const rolled = await storeInstanceA.increment("ip:10.0.0.1")
      expect(rolled.totalHits).toBe(1)
      expect(rolled.resetTime).toBeInstanceOf(Date)
      expect(rolled.resetTime!.getTime()).toBeGreaterThan(Date.now())
    })

    it("serializes concurrent form seat caps in Postgres without unauthenticated email relay", async () => {
      const prisma = requirePrismaClient()
      await prisma.mailProviderSetting.create({
        data: {
          id: "default",
          autoSendFormPasses: true,
        },
      })

      const form = await prisma.clubForm.create({
        data: {
          slug: "pg-seat-race",
          title: "Seat Race Workshop",
          status: FormStatus.PUBLISHED,
          visibility: FormVisibility.PUBLIC,
          allowMultiple: false,
          maxSubmissions: 2,
          waitlistEnabled: true,
          fields: {
            create: [
              {
                key: "full_name",
                label: "Full Name",
                fieldType: FormFieldType.SHORT_TEXT,
                required: true,
                checkinMapping: "PARTICIPANT_NAME",
                sortOrder: 0,
              },
              {
                key: "email",
                label: "Email",
                fieldType: FormFieldType.EMAIL,
                required: true,
                checkinMapping: "PARTICIPANT_EMAIL",
                sortOrder: 1,
              },
            ],
          },
        },
      })

      const outcomes = await Promise.all(
        Array.from({ length: 6 }, (_, idx) =>
          submitPublicForm({
            slug: form.slug,
            input: {
              answers: {
                full_name: `Guest ${idx + 1}`,
                email: `guest${idx + 1}@example.org`,
              },
            },
          }),
        ),
      )

      const confirmed = outcomes.filter(
        (o) => o.submission.status === "CONFIRMED",
      )
      const waitlisted = outcomes.filter(
        (o) => o.submission.status === "WAITLISTED",
      )
      expect(confirmed.length).toBe(2)
      expect(waitlisted.length).toBe(4)
      expect(
        waitlisted.map((w) => w.submission.waitlistPosition).sort((a, b) => a! - b!),
      ).toEqual([1, 2, 3, 4])

      // Zero outbound mail dispatches allowed for unauthenticated form submits
      expect(await prisma.mailDispatchLog.count()).toBe(0)
    })

    it("prevents concurrent double-approval and double-reimbursement payouts in Finance ledger", async () => {
      const prisma = requirePrismaClient()
      const [claimant, reviewer1, reviewer2] = await Promise.all([
        prisma.user.create({
          data: { name: "Claimant", email: "claimant-fin@adypu.edu.in" },
        }),
        prisma.user.create({
          data: {
            name: "Reviewer 1",
            email: "rev1-fin@adypu.edu.in",
            baseRole: BaseRole.SUPER_ADMIN,
          },
        }),
        prisma.user.create({
          data: {
            name: "Reviewer 2",
            email: "rev2-fin@adypu.edu.in",
            baseRole: BaseRole.SUPER_ADMIN,
          },
        }),
      ])

      const claim = await prisma.reimbursementClaim.create({
        data: {
          claimCode: "CLM-PG-01",
          title: "Contest Printing",
          category: FinanceCategory.EVENT_SUPPLIES,
          amountInr: 1200,
          status: ReimbursementStatus.SUBMITTED,
          claimantUserId: claimant.id,
        },
      })

      const admin1 = makeActor({
        id: reviewer1.id,
        email: reviewer1.email,
        name: reviewer1.name,
        baseRole: BaseRole.SUPER_ADMIN,
      })
      const admin2 = makeActor({
        id: reviewer2.id,
        email: reviewer2.email,
        name: reviewer2.name,
        baseRole: BaseRole.SUPER_ADMIN,
      })

      const approvals = await Promise.allSettled([
        approveReimbursementClaim({
          actor: admin1,
          claimId: claim.id,
          input: {},
        }),
        approveReimbursementClaim({
          actor: admin2,
          claimId: claim.id,
          input: {},
        }),
      ])
      expect(approvals.filter((r) => r.status === "fulfilled").length).toBe(1)
      expect(approvals.filter((r) => r.status === "rejected").length).toBe(1)

      const payouts = await Promise.allSettled([
        reimburseClaimAndRecordExpense({
          actor: admin1,
          claimId: claim.id,
          input: { paymentReference: "UTR-1" },
        }),
        reimburseClaimAndRecordExpense({
          actor: admin2,
          claimId: claim.id,
          input: { paymentReference: "UTR-2" },
        }),
      ])
      expect(payouts.filter((r) => r.status === "fulfilled").length).toBe(1)
      expect(payouts.filter((r) => r.status === "rejected").length).toBe(1)
      expect(await prisma.financeTransaction.count()).toBe(1)
    })

    it("serves production SPA/health endpoints over HTTP, hides verify emails, and enforces HTTP 429 via PostgresRateLimitStore", async () => {
      const prisma = requirePrismaClient()
      const admin = await prisma.user.create({
        data: {
          name: "HTTP Suite Admin",
          email: "http-admin@adypu.edu.in",
          baseRole: BaseRole.SUPER_ADMIN,
        },
      })
      const event = await prisma.event.create({
        data: {
          slug: "http-verify-event",
          title: "HTTP Verification Contest",
          category: EventCategory.CONTEST,
          status: EventStatus.READY,
          startsAt: new Date(Date.now() + 86_400_000),
          endsAt: new Date(Date.now() + 90_000_000),
          createdByUserId: admin.id,
        },
      })
      await prisma.certificate.create({
        data: {
          certCode: "ALG-HTTP-01",
          kind: CertificateKind.PARTICIPATION,
          recipientName: "Grace Hopper",
          recipientEmail: "grace@adypu.edu.in",
          eventId: event.id,
          title: "HTTP Verification Contest",
          roleTitle: "Participant",
          issuedByUserId: admin.id,
        },
      })
      await prisma.clubForm.create({
        data: {
          slug: "http-public-form",
          title: "HTTP Public Registration",
          status: FormStatus.PUBLISHED,
          visibility: FormVisibility.PUBLIC,
          eventId: event.id,
          autoSyncCheckin: true,
          allowMultiple: false,
          createdByUserId: admin.id,
          fields: {
            create: [
              {
                key: "full_name",
                label: "Full Name",
                fieldType: FormFieldType.SHORT_TEXT,
                required: true,
                checkinMapping: "PARTICIPANT_NAME",
                sortOrder: 0,
              },
              {
                key: "email",
                label: "Email",
                fieldType: FormFieldType.EMAIL,
                required: true,
                checkinMapping: "PARTICIPANT_EMAIL",
                sortOrder: 1,
              },
            ],
          },
        },
      })

      const app = createApp()
      const server = http.createServer(app)
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))

      try {
        const port = (server.address() as AddressInfo).port
        const baseUrl = `http://127.0.0.1:${port}`

        const healthRes = await fetch(`${baseUrl}/api/health`)
        expect(healthRes.status).toBe(200)
        expect(healthRes.headers.get("x-content-type-options")).toBe("nosniff")
        expect(await healthRes.json()).toEqual({ status: "ok" })

        const verifyRes = await fetch(
          `${baseUrl}/api/certificates/verify/ALG-HTTP-01`,
        )
        expect(verifyRes.status).toBe(200)
        const verifyJson = (await verifyRes.json()) as {
          certificate: Record<string, unknown>
        }
        expect(verifyJson.certificate["recipientName"]).toBe("Grace Hopper")
        expect(verifyJson.certificate["recipientEmail"]).toBeNull()
        expect(verifyJson.certificate["userId"]).toBeNull()

        const formRes = await fetch(
          `${baseUrl}/api/forms/public/http-public-form/submit`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              answers: {
                full_name: "HTTP Guest",
                email: "httpguest@example.org",
              },
            }),
          },
        )
        expect(formRes.status).toBe(201)
        const formBody = (await formRes.json()) as {
          submission: { passCode?: string | null }
        }
        expect(formBody.submission.passCode).toMatch(/^ALG-/)

        // Verify express-rate-limit enforces 429 using PostgresRateLimitStore over HTTP
        const limitedApp = express()
        limitedApp.use(
          rateLimit({
            windowMs: 60_000,
            limit: 3,
            standardHeaders: "draft-8",
            legacyHeaders: false,
            store: new PostgresRateLimitStore({
              prefix: "rl:http-e2e",
              getClient: () => prisma,
            }),
            message: { error: "Rate limit exceeded" },
          }),
        )
        limitedApp.get("/ping", (_req, res) => {
          res.json({ ok: true })
        })

        const rlServer = http.createServer(limitedApp)
        await new Promise<void>((resolve) =>
          rlServer.listen(0, "127.0.0.1", resolve),
        )
        try {
          const rlPort = (rlServer.address() as AddressInfo).port
          const statuses = []
          for (let i = 0; i < 4; i++) {
            const r = await fetch(`http://127.0.0.1:${rlPort}/ping`)
            statuses.push(r.status)
          }
          expect(statuses).toEqual([200, 200, 200, 429])
        } finally {
          await new Promise<void>((resolve) => rlServer.close(() => resolve()))
        }
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()))
      }
    })

    it("cascades prior Codeforces solves across unlocked DAG tiers in Postgres and computes peerStats", async () => {
      const prisma = requirePrismaClient()
      const user = await prisma.user.create({
        data: {
          name: "Cascade Learner",
          email: "cascade-pg@adypu.edu.in",
          cfHandle: "tourist",
        },
      })
      const t1 = await prisma.skillNode.create({
        data: {
          slug: "pg-cascade-t1",
          title: "PG Tier 1",
          tier: 1,
          posX: 100,
          posY: 100,
          minRequiredCount: 1,
          isPublished: true,
        },
      })
      const t2 = await prisma.skillNode.create({
        data: {
          slug: "pg-cascade-t2",
          title: "PG Tier 2",
          tier: 2,
          posX: 250,
          posY: 100,
          minRequiredCount: 1,
          isPublished: true,
        },
      })
      await prisma.skillEdge.create({
        data: { fromNodeId: t1.id, toNodeId: t2.id },
      })
      await prisma.skillNodeProblem.create({
        data: {
          nodeId: t1.id,
          title: "Watermelon",
          platform: "CODEFORCES",
          externalId: "4A",
          url: "https://codeforces.com/problemset/problem/4/A",
          required: true,
        },
      })

      const actor = makeActor({
        id: user.id,
        email: user.email,
        name: user.name,
        cfHandle: "tourist",
      })
      const swept = await syncSkillTreeFromCfHistory(actor)
      expect(swept.sweep?.verifiedCount).toBe(1)
      expect(swept.sweep?.newlyMasteredTitles).toContain("PG Tier 1")

      const refreshed = await getAcademySkillTree(actor)
      const tier1Node = refreshed.nodes.find((n) => n.id === t1.id)
      const tier2Node = refreshed.nodes.find((n) => n.id === t2.id)
      expect(tier1Node?.status).toBe("COMPLETED")
      expect(tier1Node?.peerStats?.masteredCount).toBeGreaterThanOrEqual(1)
      expect(tier2Node?.status).toBe("UNLOCKED")
      void fastTrackFoundationsPlacement
    })
  },
)
