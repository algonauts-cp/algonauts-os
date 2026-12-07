import { z } from "zod"
import {
  CertificateKind,
  ContestProblemSolveState,
  ContestStatus,
  type Prisma,
  SkillNodeProgressStatus,
  SkillProblemPlatform,
  SkillSkipAttemptStatus,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { fetchLeetCodeRecentAcceptedSlugs } from "../insights/cp-profile-fetcher.js"
import {
  fetchAtCoderAcceptedProblems,
  fetchCodeforcesAcceptedSubmissions,
  fetchCodeforcesUserInfos,
  normalizeAtCoderProblemCode,
} from "./codeforces-client.js"
import { DEFAULT_SKIP_TEST_SEED_BY_SLUG } from "./skill-skip-seed.js"
import {
  DEFAULT_CP_SKILL_TREE_SEED,
  type SeedSkillResource,
} from "./skill-tree-seed.js"

const optionalSubmissionUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) => {
      if (!val) return true
      try {
        const parsed = new URL(val)
        return parsed.protocol === "http:" || parsed.protocol === "https:"
      } catch {
        return false
      }
    },
    "Submission URL must start with http:// or https://.",
  )
  .optional()
  .nullable()

export const toggleProblemSchema = z.object({
  completed: z.boolean().optional(),
  submissionUrl: optionalSubmissionUrlSchema,
})

export function canManageCurriculum(actor: AuthUser): boolean {
  return (
    actor.isAdmin ||
    actor.permissions.includes("academy:manage_curriculum") ||
    actor.permissions.includes("academy:manage_contests")
  )
}

export function normalizeCfProblemCode(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()
}

function parseResourcesJson(raw: unknown): SeedSkillResource[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === "object"),
    )
    .map((item): SeedSkillResource => {
      const kind: SeedSkillResource["kind"] =
        item["kind"] === "video"
          ? "video"
          : item["kind"] === "reference"
            ? "reference"
            : "article"
      return {
        title: String(item["title"] ?? "Study Resource"),
        url: String(item["url"] ?? ""),
        kind,
      }
    })
    .filter((item) => Boolean(item.url))
}

let seedPromise: Promise<void> | null = null

let workbookBackfilled = false
const LEGACY_GUIDE_STUBS: Record<string, string> = {
  "arrays-complexity":
    "Master time limits (~10^8 ops/sec), static range sums in O(1), and subarray parity/frequency tricks before moving to two pointers or recursion.",
  "sorting-greedy":
    "Learn when sorting simplifies an order-independent problem and how exchange arguments prove greedy optimality.",
}

async function backfillDefaultWorkbookContent(): Promise<void> {
  if (workbookBackfilled) return
  workbookBackfilled = true
  const prisma = requirePrismaClient()
  if (
    typeof prisma.skillNode?.findMany !== "function" ||
    typeof prisma.skillNode?.update !== "function" ||
    typeof prisma.skillNodeProblem?.update !== "function"
  ) {
    return
  }

  try {
    const seedSlugs = Object.keys(LEGACY_GUIDE_STUBS)
    const nodes = await prisma.skillNode.findMany({
      where: { slug: { in: seedSlugs } },
      include: { problems: true },
    })
    for (const node of nodes) {
      const def = DEFAULT_CP_SKILL_TREE_SEED.find((s) => s.slug === node.slug)
      if (!def) continue
      const currentGuide = (node.guideMarkdown ?? "").trim()
      if (!currentGuide || currentGuide === LEGACY_GUIDE_STUBS[node.slug]) {
        await prisma.skillNode.update({
          where: { id: node.id },
          data: { guideMarkdown: def.guideMarkdown },
        })
      }
      for (const prob of node.problems) {
        const defProb = def.problems.find(
          (p) =>
            p.platform === prob.platform && p.externalId === prob.externalId,
        )
        if (!defProb) continue
        const pRecord = prob as {
          difficultyTag?: string | null
          hintMarkdown?: string | null
        }
        const patch: { difficultyTag?: string; hintMarkdown?: string } = {}
        if (!pRecord.difficultyTag && defProb.difficultyTag) {
          patch.difficultyTag = defProb.difficultyTag
        }
        if (!pRecord.hintMarkdown && defProb.hintMarkdown) {
          patch.hintMarkdown = defProb.hintMarkdown
        }
        if (Object.keys(patch).length > 0) {
          await prisma.skillNodeProblem.update({
            where: { id: prob.id },
            data: patch,
          })
        }
      }
    }
  } catch {
    // Non-blocking enrichment; allow boot/reads cleanly even on partial mocks
  }
}

export async function ensureDefaultSkillTreeSeeded(): Promise<void> {
  const prisma = requirePrismaClient()
  if (typeof prisma.skillNode?.count !== "function") {
    return
  }

  const existingCount = await prisma.skillNode.count()
  if (existingCount > 0) {
    await backfillDefaultWorkbookContent()
    return
  }

  if (!seedPromise) {
    seedPromise = (async () => {
      const doubleCheck = await prisma.skillNode.count()
      if (doubleCheck > 0) return

      await prisma.$transaction(async (tx) => {
        const nodeIdBySlug = new Map<string, string>()

        for (const def of DEFAULT_CP_SKILL_TREE_SEED) {
          const created = await tx.skillNode.create({
            data: {
              slug: def.slug,
              title: def.title,
              category: def.category,
              summary: def.summary,
              guideMarkdown: def.guideMarkdown,
              tier: def.tier,
              posX: def.posX,
              posY: def.posY,
              minRequiredCount: def.minRequiredCount,
              resources: def.resources as unknown as Prisma.InputJsonValue,
              isPublished: true,
              problems: {
                create: def.problems.map((p, idx) => ({
                  title: p.title,
                  platform: p.platform,
                  externalId: p.externalId,
                  url: p.url,
                  difficulty: p.difficulty,
                  difficultyTag: p.difficultyTag ?? null,
                  hintMarkdown: p.hintMarkdown ?? null,
                  required: p.required ?? true,
                  sortOrder: idx,
                })),
              },
            },
            select: { id: true, slug: true },
          })
          nodeIdBySlug.set(created.slug, created.id)
        }

        const edgesData: Array<{ fromNodeId: string; toNodeId: string }> = []
        for (const def of DEFAULT_CP_SKILL_TREE_SEED) {
          const toId = nodeIdBySlug.get(def.slug)
          if (!toId) continue
          for (const prereqSlug of def.prerequisites) {
            const fromId = nodeIdBySlug.get(prereqSlug)
            if (fromId && fromId !== toId) {
              edgesData.push({ fromNodeId: fromId, toNodeId: toId })
            }
          }
        }

        if (edgesData.length > 0) {
          await tx.skillEdge.createMany({
            data: edgesData,
            skipDuplicates: true,
          })
        }
      },
      { maxWait: 10_000, timeout: 30_000 },
      )
    })().finally(() => {
      seedPromise = null
    })
  }

  await seedPromise
}

let skipSeedPromise: Promise<void> | null = null

export async function ensureDefaultSkipContentSeeded(): Promise<void> {
  const prisma = requirePrismaClient()
  if (
    typeof prisma.skillSkipQuestion?.count !== "function" ||
    typeof prisma.skillSkipChallengeProblem?.count !== "function"
  ) {
    return
  }

  const [qCount, cCount] = await Promise.all([
    prisma.skillSkipQuestion.count(),
    prisma.skillSkipChallengeProblem.count(),
  ])
  if (qCount > 0 || cCount > 0) {
    return
  }

  if (!skipSeedPromise) {
    skipSeedPromise = (async () => {
      const [recheckQ, recheckC] = await Promise.all([
        prisma.skillSkipQuestion.count(),
        prisma.skillSkipChallengeProblem.count(),
      ])
      if (recheckQ > 0 || recheckC > 0) return

      const nodes = await prisma.skillNode.findMany({
        select: { id: true, slug: true },
      })
      const hasSeedNodes = nodes.some((n) =>
        Boolean(DEFAULT_SKIP_TEST_SEED_BY_SLUG[n.slug]),
      )
      if (!hasSeedNodes) return

      const allQuestions: Array<Prisma.SkillSkipQuestionCreateManyInput> = []
      const allChallenges: Array<Prisma.SkillSkipChallengeProblemCreateManyInput> = []

      for (const node of nodes) {
        const cfg = DEFAULT_SKIP_TEST_SEED_BY_SLUG[node.slug]
        if (!cfg) continue
        cfg.questions.forEach((q, idx) => {
          allQuestions.push({
            nodeId: node.id,
            prompt: q.prompt,
            options: q.options as unknown as Prisma.InputJsonValue,
            correctIndex: q.correctIndex,
            explanation: q.explanation,
            sortOrder: idx,
          })
        })
        for (const ch of cfg.challenges) {
          allChallenges.push({
            nodeId: node.id,
            title: ch.title,
            externalId: normalizeCfProblemCode(ch.externalId),
            url: ch.url,
            difficulty: ch.difficulty,
          })
        }
      }

      await prisma.$transaction(
        async (tx) => {
          if (allQuestions.length > 0) {
            await tx.skillSkipQuestion.createMany({ data: allQuestions })
          }
          if (allChallenges.length > 0) {
            await tx.skillSkipChallengeProblem.createMany({
              data: allChallenges,
            })
          }
        },
        { maxWait: 10_000, timeout: 30_000 },
      )
    })().finally(() => {
      skipSeedPromise = null
    })
  }

  await skipSeedPromise
}

function isMasteredStatus(status: SkillNodeProgressStatus): boolean {
  return (
    status === SkillNodeProgressStatus.COMPLETED ||
    status === SkillNodeProgressStatus.SKIPPED_BY_TEST
  )
}

export async function getAcademySkillTree(actor: AuthUser) {
  await ensureDefaultSkillTreeSeeded()
  await ensureDefaultSkipContentSeeded()
  const prisma = requirePrismaClient()
  const editor = canManageCurriculum(actor)

  const hasSkipModels =
    typeof prisma.skillSkipQuestion?.findMany === "function" &&
    typeof prisma.skillSkipChallengeProblem?.findMany === "function" &&
    typeof prisma.skillSkipAttempt?.findMany === "function"

  const hasCfProfileModel =
    typeof prisma.codeforcesProfile?.findMany === "function"
  const hasProgressGroupBy =
    typeof prisma.memberSkillNodeProgress?.groupBy === "function"
  const hasContestModel =
    typeof prisma.academyContest?.findMany === "function"
  const hasCertificateModel =
    typeof prisma.certificate?.findMany === "function"

  const recentCutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)

  const [
    nodesRaw,
    edgesRaw,
    progressRows,
    completionRows,
    skipQuestionRows,
    skipChallengeRows,
    skipAttemptRows,
    cfProfileRows,
    peerGroupRows,
    recentContestRows,
    issuedTrackCertRows,
  ] = await Promise.all([
    prisma.skillNode.findMany({
      where: editor ? undefined : { isPublished: true },
      include: {
        problems: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
      },
      orderBy: [{ tier: "asc" }, { posY: "asc" }, { posX: "asc" }],
    }),
    prisma.skillEdge.findMany({
      orderBy: [{ createdAt: "asc" }],
    }),
    prisma.memberSkillNodeProgress.findMany({
      where: { userId: actor.id },
    }),
    prisma.memberSkillProblemCompletion.findMany({
      where: { userId: actor.id },
    }),
    hasSkipModels
      ? prisma.skillSkipQuestion.findMany({
          select: { nodeId: true },
        })
      : Promise.resolve([] as Array<{ nodeId: string }>),
    hasSkipModels
      ? prisma.skillSkipChallengeProblem.findMany({
          select: { nodeId: true },
        })
      : Promise.resolve([] as Array<{ nodeId: string }>),
    hasSkipModels
      ? prisma.skillSkipAttempt.findMany({
          where: { userId: actor.id },
          orderBy: [{ startedAt: "desc" }],
        })
      : Promise.resolve(
          [] as Array<{
            id: string
            nodeId: string
            status: SkillSkipAttemptStatus
            startedAt: Date
            expiresAt: Date
            cooldownUntil: Date | null
            durationMinutes: number
          }>,
        ),
    hasCfProfileModel
      ? prisma.codeforcesProfile.findMany({
          where: { userId: actor.id },
          take: 1,
        })
      : Promise.resolve(
          [] as Array<{
            maxRating?: number | null
            activitySyncedAt?: Date | null
            ratingsSyncedAt?: Date | null
          }>,
        ),
    hasProgressGroupBy
      ? prisma.memberSkillNodeProgress.groupBy({
          by: ["nodeId", "status"],
          _count: { _all: true },
        })
      : Promise.resolve(
          [] as Array<{
            nodeId: string
            status: SkillNodeProgressStatus
            _count: { _all: number }
          }>,
        ),
    hasContestModel
      ? prisma.academyContest.findMany({
          where: {
            status: ContestStatus.COMPLETED,
            endsAt: { gte: recentCutoff },
            problems: { some: {} },
          },
          select: {
            id: true,
            title: true,
            endsAt: true,
            problems: {
              select: {
                id: true,
                indexLabel: true,
                progresses: {
                  where: { userId: actor.id },
                  select: { state: true },
                },
              },
            },
          },
          orderBy: { endsAt: "desc" },
          take: 5,
        })
      : Promise.resolve(
          [] as Array<{
            id: string
            title: string
            endsAt: Date
            problems: Array<{
              id: string
              indexLabel: string
              progresses: Array<{ state: ContestProblemSolveState }>
            }>
          }>,
        ),
    hasCertificateModel
      ? prisma.certificate.findMany({
          where: {
            userId: actor.id,
            kind: CertificateKind.SKILL_TRACK,
            revokedAt: null,
            skillTrackKey: { not: null },
          },
          select: {
            id: true,
            certCode: true,
            skillTrackKey: true,
            issuedAt: true,
          },
        })
      : Promise.resolve(
          [] as Array<{
            id: string
            certCode: string
            skillTrackKey: string | null
            issuedAt: Date
          }>,
        ),
  ])

  const peerStatsByNodeId = new Map<
    string,
    { masteredCount: number; activeCount: number }
  >()
  for (const grp of peerGroupRows) {
    const entry = peerStatsByNodeId.get(grp.nodeId) ?? {
      masteredCount: 0,
      activeCount: 0,
    }
    if (
      grp.status === SkillNodeProgressStatus.COMPLETED ||
      grp.status === SkillNodeProgressStatus.SKIPPED_BY_TEST
    ) {
      entry.masteredCount += grp._count._all
    } else if (grp.status === SkillNodeProgressStatus.IN_PROGRESS) {
      entry.activeCount += grp._count._all
    }
    peerStatsByNodeId.set(grp.nodeId, entry)
  }

  const skipQCountByNodeId = new Map<string, number>()
  for (const row of skipQuestionRows) {
    skipQCountByNodeId.set(
      row.nodeId,
      (skipQCountByNodeId.get(row.nodeId) ?? 0) + 1,
    )
  }
  const skipChallengeCountByNodeId = new Map<string, number>()
  for (const row of skipChallengeRows) {
    skipChallengeCountByNodeId.set(
      row.nodeId,
      (skipChallengeCountByNodeId.get(row.nodeId) ?? 0) + 1,
    )
  }
  const skipAttemptsByNodeId = new Map<
    string,
    typeof skipAttemptRows
  >()
  for (const row of skipAttemptRows) {
    const existing = skipAttemptsByNodeId.get(row.nodeId) ?? []
    existing.push(row)
    skipAttemptsByNodeId.set(row.nodeId, existing)
  }

  const visibleNodeIds = new Set(nodesRaw.map((n) => n.id))
  const edges = edgesRaw.filter(
    (e) => visibleNodeIds.has(e.fromNodeId) && visibleNodeIds.has(e.toNodeId),
  )

  const incomingByNodeId = new Map<string, string[]>()
  const outgoingByNodeId = new Map<string, string[]>()
  for (const edge of edges) {
    const incoming = incomingByNodeId.get(edge.toNodeId) ?? []
    incoming.push(edge.fromNodeId)
    incomingByNodeId.set(edge.toNodeId, incoming)

    const outgoing = outgoingByNodeId.get(edge.fromNodeId) ?? []
    outgoing.push(edge.toNodeId)
    outgoingByNodeId.set(edge.fromNodeId, outgoing)
  }

  const storedProgressByNodeId = new Map(
    progressRows.map((p) => [p.nodeId, p]),
  )
  const completionByProblemId = new Map(
    completionRows.map((c) => [c.problemId, c]),
  )
  const nodeById = new Map(nodesRaw.map((n) => [n.id, n]))

  // Resolve DAG node status topologically via DFS memoization (cycle-guarded).
  const resolvedStatusMap = new Map<string, SkillNodeProgressStatus>()
  const visiting = new Set<string>()

  function resolveNodeStatus(nodeId: string): SkillNodeProgressStatus {
    const cached = resolvedStatusMap.get(nodeId)
    if (cached) return cached

    const node = nodeById.get(nodeId)
    if (!node) return SkillNodeProgressStatus.LOCKED

    const stored = storedProgressByNodeId.get(nodeId)
    if (stored?.status === SkillNodeProgressStatus.SKIPPED_BY_TEST) {
      resolvedStatusMap.set(nodeId, SkillNodeProgressStatus.SKIPPED_BY_TEST)
      return SkillNodeProgressStatus.SKIPPED_BY_TEST
    }

    if (visiting.has(nodeId)) {
      return SkillNodeProgressStatus.LOCKED
    }
    visiting.add(nodeId)

    const parentIds = incomingByNodeId.get(nodeId) ?? []
    const allParentsMastered = parentIds.every((pid) =>
      isMasteredStatus(resolveNodeStatus(pid)),
    )

    visiting.delete(nodeId)

    const solvedProblemsCount = node.problems.filter((p) =>
      completionByProblemId.has(p.id),
    ).length
    const requiredProblems = node.problems.filter((p) => p.required)
    const requiredSolvedCount = requiredProblems.filter((p) =>
      completionByProblemId.has(p.id),
    ).length

    const targetCount =
      node.minRequiredCount !== null && node.problems.length > 0
        ? Math.min(node.minRequiredCount, node.problems.length)
        : requiredProblems.length

    const problemsSatisfied =
      node.problems.length > 0 &&
      (node.minRequiredCount !== null
        ? solvedProblemsCount >= targetCount
        : requiredSolvedCount >= requiredProblems.length)

    let effective: SkillNodeProgressStatus
    if (stored?.status === SkillNodeProgressStatus.COMPLETED) {
      effective = SkillNodeProgressStatus.COMPLETED
    } else if (!allParentsMastered) {
      effective = SkillNodeProgressStatus.LOCKED
    } else if (problemsSatisfied) {
      effective = SkillNodeProgressStatus.COMPLETED
    } else if (
      solvedProblemsCount > 0 ||
      stored?.status === SkillNodeProgressStatus.IN_PROGRESS
    ) {
      effective = SkillNodeProgressStatus.IN_PROGRESS
    } else {
      effective = SkillNodeProgressStatus.UNLOCKED
    }

    resolvedStatusMap.set(nodeId, effective)
    return effective
  }

  for (const node of nodesRaw) {
    resolveNodeStatus(node.id)
  }

  let masteredCount = 0
  let skippedCount = 0
  let inProgressCount = 0
  let unlockedCount = 0
  let lockedCount = 0
  let solvedProblemsTotal = 0

  const nodes = nodesRaw.map((node) => {
    const status = resolvedStatusMap.get(node.id) ?? SkillNodeProgressStatus.LOCKED
    if (status === SkillNodeProgressStatus.COMPLETED) masteredCount += 1
    else if (status === SkillNodeProgressStatus.SKIPPED_BY_TEST) skippedCount += 1
    else if (status === SkillNodeProgressStatus.IN_PROGRESS) inProgressCount += 1
    else if (status === SkillNodeProgressStatus.UNLOCKED) unlockedCount += 1
    else lockedCount += 1

    const prerequisiteIds = incomingByNodeId.get(node.id) ?? []
    const blockingPrerequisiteIds = prerequisiteIds.filter(
      (pid) => !isMasteredStatus(resolvedStatusMap.get(pid) ?? SkillNodeProgressStatus.LOCKED),
    )

    const problems = node.problems.map((p) => {
      const comp = completionByProblemId.get(p.id)
      if (comp) solvedProblemsTotal += 1
      return {
        id: p.id,
        title: p.title,
        platform: p.platform,
        externalId: p.externalId,
        url: p.url,
        difficulty: p.difficulty,
        difficultyTag: (p as { difficultyTag?: string | null }).difficultyTag ?? null,
        hintMarkdown: (p as { hintMarkdown?: string | null }).hintMarkdown ?? null,
        required: p.required,
        solved: Boolean(comp),
        source: comp?.source ?? null,
        submissionUrl: comp?.submissionUrl ?? null,
        verifiedAt: comp ? comp.verifiedAt.toISOString() : null,
      }
    })

    const solvedCount = problems.filter((p) => p.solved).length
    const requiredTarget =
      node.minRequiredCount !== null && problems.length > 0
        ? Math.min(node.minRequiredCount, problems.length)
        : problems.filter((p) => p.required).length

    const stored = storedProgressByNodeId.get(node.id)
    const now = new Date()
    const nodeAttempts = skipAttemptsByNodeId.get(node.id) ?? []
    const activeSkip = nodeAttempts.find(
      (a) => a.status === SkillSkipAttemptStatus.ACTIVE && a.expiresAt > now,
    )
    let effectiveCooldown: Date | null = null
    for (const att of nodeAttempts) {
      if (att.cooldownUntil && att.cooldownUntil > now) {
        if (!effectiveCooldown || att.cooldownUntil > effectiveCooldown) {
          effectiveCooldown = att.cooldownUntil
        }
      } else if (
        att.status === SkillSkipAttemptStatus.ACTIVE &&
        att.expiresAt <= now
      ) {
        const expCd = new Date(att.expiresAt.getTime() + 24 * 60 * 60_000)
        if (expCd > now && (!effectiveCooldown || expCd > effectiveCooldown)) {
          effectiveCooldown = expCd
        }
      }
    }
    const latestAtt = nodeAttempts[0]
    const lastAttemptStatus: SkillSkipAttemptStatus | null = latestAtt
      ? latestAtt.status === SkillSkipAttemptStatus.ACTIVE &&
        latestAtt.expiresAt <= now
        ? SkillSkipAttemptStatus.FAILED
        : latestAtt.status
      : null
    const qCount = skipQCountByNodeId.get(node.id) ?? 0
    const chCount = skipChallengeCountByNodeId.get(node.id) ?? 0

    return {
      id: node.id,
      slug: node.slug,
      title: node.title,
      category: node.category,
      summary: node.summary,
      guideMarkdown: node.guideMarkdown,
      tier: node.tier,
      posX: node.posX,
      posY: node.posY,
      minRequiredCount: node.minRequiredCount,
      requiredTarget,
      solvedCount,
      isPublished: node.isPublished,
      resources: parseResourcesJson(node.resources),
      status,
      prerequisiteIds,
      blockingPrerequisiteIds,
      unlocksNodeIds: outgoingByNodeId.get(node.id) ?? [],
      completedAt: stored?.completedAt ? stored.completedAt.toISOString() : null,
      skippedAt: stored?.skippedAt ? stored.skippedAt.toISOString() : null,
      peerStats: peerStatsByNodeId.get(node.id) ?? {
        masteredCount: 0,
        activeCount: 0,
      },
      problems,
      skipTest: {
        questionCount: qCount,
        challengeCount: chCount,
        available: chCount > 0,
        durationMinutes: 35,
        activeAttempt: activeSkip
          ? {
              id: activeSkip.id,
              startedAt: activeSkip.startedAt.toISOString(),
              expiresAt: activeSkip.expiresAt.toISOString(),
            }
          : null,
        cooldownUntil: effectiveCooldown ? effectiveCooldown.toISOString() : null,
        lastAttemptStatus,
      },
    }
  })

  const cfProfile = cfProfileRows[0] ?? null
  const cfSyncCandidates = [
    cfProfile?.activitySyncedAt ?? null,
    cfProfile?.ratingsSyncedAt ?? null,
  ].filter((d): d is Date => d instanceof Date)
  const cfLastSyncedAt =
    cfSyncCandidates.length > 0
      ? new Date(Math.max(...cfSyncCandidates.map((d) => d.getTime())))
      : null

  const passedSkipNodeIds = new Set(
    skipAttemptRows
      .filter((a) => a.status === SkillSkipAttemptStatus.PASSED)
      .map((a) => a.nodeId),
  )

  const certByTrackKey = new Map<
    string,
    { id: string; certCode: string; issuedAt: string }
  >()
  for (const cert of issuedTrackCertRows) {
    if (cert.skillTrackKey && !certByTrackKey.has(cert.skillTrackKey)) {
      certByTrackKey.set(cert.skillTrackKey, {
        id: cert.id,
        certCode: cert.certCode,
        issuedAt: cert.issuedAt.toISOString(),
      })
    }
  }

  const publishedNodesForMilestones = nodes.filter((n) => n.isPublished)
  const categoryGroups = new Map<string, typeof nodes>()
  const tierGroups = new Map<number, typeof nodes>()

  for (const node of publishedNodesForMilestones) {
    const catList = categoryGroups.get(node.category) ?? []
    catList.push(node)
    categoryGroups.set(node.category, catList)

    const tierList = tierGroups.get(node.tier) ?? []
    tierList.push(node)
    tierGroups.set(node.tier, tierList)
  }

  const isCertCreditable = (node: (typeof nodes)[number]) =>
    node.status === SkillNodeProgressStatus.COMPLETED ||
    (node.status === SkillNodeProgressStatus.SKIPPED_BY_TEST &&
      passedSkipNodeIds.has(node.id))

  const milestones: Array<{
    trackKey: string
    label: string
    kind: "CATEGORY" | "TIER"
    completedNodes: number
    totalNodes: number
    eligible: boolean
    certificate: { id: string; certCode: string; issuedAt: string } | null
  }> = []

  for (const [tier, groupNodes] of Array.from(tierGroups.entries()).sort(
    (a, b) => a[0] - b[0],
  )) {
    const trackKey = `tier:${tier}`
    const completedNodes = groupNodes.filter(isCertCreditable).length
    const totalNodes = groupNodes.length
    milestones.push({
      trackKey,
      label: `Tier ${tier} Mastery`,
      kind: "TIER",
      completedNodes,
      totalNodes,
      eligible: totalNodes > 0 && completedNodes >= totalNodes,
      certificate: certByTrackKey.get(trackKey) ?? null,
    })
  }

  for (const [category, groupNodes] of Array.from(
    categoryGroups.entries(),
  ).sort((a, b) => a[0].localeCompare(b[0]))) {
    const slug = category
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
    const trackKey = `category:${slug}`
    const completedNodes = groupNodes.filter(isCertCreditable).length
    const totalNodes = groupNodes.length
    milestones.push({
      trackKey,
      label: `${category} Track`,
      kind: "CATEGORY",
      completedNodes,
      totalNodes,
      eligible: totalNodes > 0 && completedNodes >= totalNodes,
      certificate: certByTrackKey.get(trackKey) ?? null,
    })
  }

  const recommendations: Array<{
    id: string
    kind: "LINK_CF" | "TOPIC_ALMOST_DONE" | "CONTEST_UPSOLVE" | "FAST_TRACK_TIER1"
    title: string
    description: string
    ctaLabel: string
    topicId?: string
    contestId?: string
  }> = []

  if (!actor.cfHandle?.trim()) {
    recommendations.push({
      id: "rec:link-cf",
      kind: "LINK_CF",
      title: "Link your Codeforces handle",
      description:
        "Connect your Codeforces handle to auto-verify Skill Tree solves and track contest upsolving.",
      ctaLabel: "Link Handle",
    })
  }

  const nearCompleteNodes = nodes
    .filter(
      (n) =>
        n.isPublished &&
        (n.status === SkillNodeProgressStatus.IN_PROGRESS ||
          n.status === SkillNodeProgressStatus.UNLOCKED) &&
        n.requiredTarget > 0,
    )
    .map((n) => ({
      node: n,
      remaining: Math.max(0, n.requiredTarget - n.solvedCount),
    }))
    .filter((item) => item.remaining > 0)
    .sort((a, b) => {
      const aActive = a.node.status === SkillNodeProgressStatus.IN_PROGRESS ? 0 : 1
      const bActive = b.node.status === SkillNodeProgressStatus.IN_PROGRESS ? 0 : 1
      if (aActive !== bActive) return aActive - bActive
      if (a.remaining !== b.remaining) return a.remaining - b.remaining
      return a.node.tier - b.node.tier
    })

  if (nearCompleteNodes.length > 0) {
    const top = nearCompleteNodes[0]
    recommendations.push({
      id: `rec:topic:${top.node.id}`,
      kind: "TOPIC_ALMOST_DONE",
      title:
        top.remaining === 1
          ? `1 solve away from mastering ${top.node.title}`
          : `${top.remaining} solves left to master ${top.node.title}`,
      description: `Continue ${top.node.category} (Tier ${top.node.tier}) to unlock downstream topics.`,
      ctaLabel: "Open Topic",
      topicId: top.node.id,
    })
  }

  for (const contest of recentContestRows) {
    const unsolvedIndices = contest.problems
      .filter((p) => {
        const st = p.progresses[0]?.state
        return !st || st === ContestProblemSolveState.UNSOLVED
      })
      .map((p) => p.indexLabel)
    if (unsolvedIndices.length > 0 && unsolvedIndices.length < contest.problems.length) {
      recommendations.push({
        id: `rec:upsolve:${contest.id}`,
        kind: "CONTEST_UPSOLVE",
        title: `Upsolve ${unsolvedIndices.length} problem${unsolvedIndices.length === 1 ? "" : "s"} from ${contest.title}`,
        description: `Remaining: ${unsolvedIndices.slice(0, 4).join(", ")}${unsolvedIndices.length > 4 ? "…" : ""}`,
        ctaLabel: "Upsolve Checklist",
        contestId: contest.id,
      })
      break
    }
  }

  const tier1Pending = nodes.some(
    (n) =>
      n.isPublished &&
      n.tier === 1 &&
      n.status !== SkillNodeProgressStatus.COMPLETED &&
      n.status !== SkillNodeProgressStatus.SKIPPED_BY_TEST,
  )
  const cfMaxRating =
    typeof (cfProfile as { maxRating?: number | null } | null)?.maxRating === "number"
      ? (cfProfile as { maxRating: number }).maxRating
      : null
  if (actor.cfHandle?.trim() && tier1Pending && cfMaxRating !== null && cfMaxRating >= 1300) {
    recommendations.push({
      id: "rec:fast-track",
      kind: "FAST_TRACK_TIER1",
      title: `Fast-Track Tier 1 Foundations (Max ${cfMaxRating})`,
      description:
        "Your verified Codeforces rating qualifies you to skip Tier 1 basics directly.",
      ctaLabel: "Fast-Track Tier 1",
    })
  }

  return {
    summary: {
      totalNodes: nodes.length,
      masteredCount: masteredCount + skippedCount,
      completedCount: masteredCount,
      skippedCount,
      inProgressCount,
      unlockedCount,
      lockedCount,
      solvedProblemsTotal,
      completionPct:
        nodes.length > 0
          ? Math.round(((masteredCount + skippedCount) / nodes.length) * 100)
          : 0,
    },
    canEditCurriculum: editor,
    viewerHandles: {
      cfHandle: actor.cfHandle,
      leetcodeHandle: actor.leetcodeHandle,
      codechefHandle: actor.codechefHandle,
      atcoderHandle: actor.atcoderHandle,
      githubHandle: actor.githubHandle,
    },
    judgeSync: {
      cfLastSyncedAt: cfLastSyncedAt ? cfLastSyncedAt.toISOString() : null,
    },
    recommendations: recommendations.slice(0, 3),
    milestones,
    nodes,
    edges: edges.map((e) => ({
      id: e.id,
      fromNodeId: e.fromNodeId,
      toNodeId: e.toNodeId,
    })),
  }
}

export async function recomputeStoredNodeProgress(params: {
  tx: Prisma.TransactionClient
  userId: string
  nodeId: string
}) {
  const [node, existing] = await Promise.all([
    params.tx.skillNode.findUnique({
      where: { id: params.nodeId },
      include: { problems: true },
    }),
    params.tx.memberSkillNodeProgress.findUnique({
      where: {
        userId_nodeId: {
          userId: params.userId,
          nodeId: params.nodeId,
        },
      },
    }),
  ])
  if (!node) return

  if (existing?.status === SkillNodeProgressStatus.SKIPPED_BY_TEST) {
    return
  }

  const completions = await params.tx.memberSkillProblemCompletion.findMany({
    where: {
      userId: params.userId,
      problemId: { in: node.problems.map((p) => p.id) },
    },
    select: { problemId: true },
  })
  const solvedSet = new Set(completions.map((c) => c.problemId))
  const solvedCount = node.problems.filter((p) => solvedSet.has(p.id)).length
  const requiredProblems = node.problems.filter((p) => p.required)
  const requiredSolvedCount = requiredProblems.filter((p) =>
    solvedSet.has(p.id),
  ).length

  const satisfied =
    node.problems.length > 0 &&
    (node.minRequiredCount !== null
      ? solvedCount >= Math.min(node.minRequiredCount, node.problems.length)
      : requiredSolvedCount >= requiredProblems.length)

  const nextStatus = satisfied
    ? SkillNodeProgressStatus.COMPLETED
    : solvedCount > 0 || existing?.status === SkillNodeProgressStatus.IN_PROGRESS
      ? SkillNodeProgressStatus.IN_PROGRESS
      : SkillNodeProgressStatus.UNLOCKED

  await params.tx.memberSkillNodeProgress.upsert({
    where: {
      userId_nodeId: {
        userId: params.userId,
        nodeId: params.nodeId,
      },
    },
    create: {
      userId: params.userId,
      nodeId: params.nodeId,
      status: nextStatus,
      completedAt: satisfied ? new Date() : null,
    },
    update: {
      status: nextStatus,
      completedAt: satisfied ? (existing?.completedAt ?? new Date()) : null,
    },
  })
}

/** Pin an unlocked frontier topic into the member's Active Learning queue (IN_PROGRESS). */
export async function unlockSkillNode(params: {
  actor: AuthUser
  nodeId: string
}) {
  const tree = await getAcademySkillTree(params.actor)
  const nodeState = tree.nodes.find((n) => n.id === params.nodeId)
  if (!nodeState) {
    throw new HttpError(404, "Skill tree topic node not found.")
  }
  if (nodeState.status === SkillNodeProgressStatus.LOCKED) {
    throw new HttpError(
      409,
      `Unlock "${nodeState.title}" by mastering prerequisite topics first.`,
    )
  }
  if (
    nodeState.status === SkillNodeProgressStatus.IN_PROGRESS ||
    nodeState.status === SkillNodeProgressStatus.COMPLETED ||
    nodeState.status === SkillNodeProgressStatus.SKIPPED_BY_TEST
  ) {
    return tree
  }

  const prisma = requirePrismaClient()
  await prisma.$transaction(async (tx) => {
    await tx.memberSkillNodeProgress.upsert({
      where: {
        userId_nodeId: {
          userId: params.actor.id,
          nodeId: nodeState.id,
        },
      },
      create: {
        userId: params.actor.id,
        nodeId: nodeState.id,
        status: SkillNodeProgressStatus.IN_PROGRESS,
      },
      update: {
        status: SkillNodeProgressStatus.IN_PROGRESS,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_NODE_UNLOCKED",
        metadata: {
          nodeId: nodeState.id,
          slug: nodeState.slug,
          title: nodeState.title,
        },
      },
    })
  })

  return getAcademySkillTree(params.actor)
}

export async function toggleSkillProblemCompletion(params: {
  actor: AuthUser
  problemId: string
  input: z.infer<typeof toggleProblemSchema>
}) {
  const prisma = requirePrismaClient()
  const problem = await prisma.skillNodeProblem.findUnique({
    where: { id: params.problemId },
    include: {
      node: {
        select: { id: true, title: true, isPublished: true },
      },
    },
  })

  if (!problem || (!problem.node.isPublished && !canManageCurriculum(params.actor))) {
    throw new HttpError(404, "Skill tree problem not found.")
  }

  if (problem.platform === SkillProblemPlatform.CODEFORCES) {
    throw new HttpError(
      400,
      "Codeforces problems are verified automatically from your Codeforces handle. Click Verify ACs instead.",
    )
  }
  if (problem.platform === SkillProblemPlatform.ATCODER) {
    throw new HttpError(
      400,
      "AtCoder problems are verified automatically from your AtCoder handle. Click Verify ACs instead.",
    )
  }

  const treeBefore = await getAcademySkillTree(params.actor)
  const nodeState = treeBefore.nodes.find((n) => n.id === problem.nodeId)
  if (!nodeState) {
    throw new HttpError(404, "Topic node not found.")
  }
  if (nodeState.status === SkillNodeProgressStatus.LOCKED) {
    throw new HttpError(
      409,
      `Unlock "${nodeState.title}" by completing or testing out of its prerequisite topics first.`,
    )
  }

  const currentlySolved =
    nodeState.problems.find((p) => p.id === problem.id)?.solved ?? false
  const nextCompleted = params.input.completed ?? !currentlySolved
  const cleanUrl = params.input.submissionUrl?.trim() || null

  await prisma.$transaction(async (tx) => {
    if (nextCompleted) {
      await tx.memberSkillProblemCompletion.upsert({
        where: {
          userId_problemId: {
            userId: params.actor.id,
            problemId: problem.id,
          },
        },
        create: {
          userId: params.actor.id,
          problemId: problem.id,
          source: "MANUAL",
          submissionUrl: cleanUrl,
        },
        update: {
          source: "MANUAL",
          ...(cleanUrl !== null ? { submissionUrl: cleanUrl } : {}),
          verifiedAt: new Date(),
        },
      })
    } else {
      await tx.memberSkillProblemCompletion.deleteMany({
        where: {
          userId: params.actor.id,
          problemId: problem.id,
        },
      })
    }

    await recomputeStoredNodeProgress({
      tx,
      userId: params.actor.id,
      nodeId: problem.nodeId,
    })
  })

  return getAcademySkillTree(params.actor)
}

export async function verifySkillNodeProblems(params: {
  actor: AuthUser
  nodeId: string
}) {
  const treeBefore = await getAcademySkillTree(params.actor)
  const nodeState = treeBefore.nodes.find((n) => n.id === params.nodeId)
  if (!nodeState) {
    throw new HttpError(404, "Skill tree topic node not found.")
  }
  if (nodeState.status === SkillNodeProgressStatus.LOCKED) {
    throw new HttpError(
      409,
      `Unlock "${nodeState.title}" by completing or testing out of prerequisites before verifying problems.`,
    )
  }

  const unsolvedCf = nodeState.problems.filter(
    (p) => !p.solved && p.platform === SkillProblemPlatform.CODEFORCES,
  )
  const unsolvedLc = nodeState.problems.filter(
    (p) => !p.solved && p.platform === SkillProblemPlatform.LEETCODE,
  )
  const unsolvedAt = nodeState.problems.filter(
    (p) => !p.solved && p.platform === SkillProblemPlatform.ATCODER,
  )

  const cfHandle = params.actor.cfHandle?.trim() || ""
  const lcHandle = params.actor.leetcodeHandle?.trim() || ""
  const atHandle = params.actor.atcoderHandle?.trim() || ""

  if (
    unsolvedCf.length === 0 &&
    unsolvedLc.length === 0 &&
    unsolvedAt.length === 0
  ) {
    return {
      ...treeBefore,
      verification: {
        verifiedCount: 0,
        verifiedTitles: [] as string[],
        message:
          "All auto-verifiable Codeforces, LeetCode, and AtCoder problems in this topic are already completed.",
      },
    }
  }

  if (
    (unsolvedCf.length > 0 && !cfHandle && unsolvedLc.length === 0 && unsolvedAt.length === 0) ||
    (unsolvedLc.length > 0 && !lcHandle && unsolvedCf.length === 0 && unsolvedAt.length === 0) ||
    (unsolvedAt.length > 0 && !atHandle && unsolvedCf.length === 0 && unsolvedLc.length === 0) ||
    (!cfHandle && !lcHandle && !atHandle)
  ) {
    throw new HttpError(
      400,
      "Link your Codeforces, LeetCode, or AtCoder handle before verifying accepted submissions.",
    )
  }

  const [cfResult, lcResult, atResult] = await Promise.all([
    unsolvedCf.length > 0 && cfHandle
      ? fetchCodeforcesAcceptedSubmissions(cfHandle).catch((err) => ({
          error:
            err instanceof Error ? err.message : "Codeforces verification failed",
          solvedCodes: new Set<string>(),
        }))
      : Promise.resolve({ solvedCodes: new Set<string>(), error: undefined }),
    unsolvedLc.length > 0 && lcHandle
      ? fetchLeetCodeRecentAcceptedSlugs(lcHandle)
      : Promise.resolve({ ok: true, slugs: new Set<string>(), error: undefined }),
    unsolvedAt.length > 0 && atHandle
      ? fetchAtCoderAcceptedProblems(atHandle)
      : Promise.resolve({ solvedCodes: new Set<string>(), error: undefined }),
  ])

  const matched: Array<{
    problemId: string
    title: string
    source: "CODEFORCES_API" | "LEETCODE_API" | "ATCODER_API"
  }> = []

  for (const p of unsolvedCf) {
    if (cfResult.solvedCodes.has(normalizeCfProblemCode(p.externalId))) {
      matched.push({
        problemId: p.id,
        title: p.title,
        source: "CODEFORCES_API",
      })
    }
  }

  for (const p of unsolvedLc) {
    if (lcResult.slugs.has(p.externalId.trim().toLowerCase())) {
      matched.push({
        problemId: p.id,
        title: p.title,
        source: "LEETCODE_API",
      })
    }
  }

  for (const p of unsolvedAt) {
    if (atResult.solvedCodes.has(normalizeAtCoderProblemCode(p.externalId))) {
      matched.push({
        problemId: p.id,
        title: p.title,
        source: "ATCODER_API",
      })
    }
  }

  if (matched.length > 0) {
    const prisma = requirePrismaClient()
    await prisma.$transaction(async (tx) => {
      for (const item of matched) {
        await tx.memberSkillProblemCompletion.upsert({
          where: {
            userId_problemId: {
              userId: params.actor.id,
              problemId: item.problemId,
            },
          },
          create: {
            userId: params.actor.id,
            problemId: item.problemId,
            source: item.source,
          },
          update: {
            source: item.source,
            verifiedAt: new Date(),
          },
        })
      }

      await recomputeStoredNodeProgress({
        tx,
        userId: params.actor.id,
        nodeId: nodeState.id,
      })

      await tx.auditLog.create({
        data: {
          actorUserId: params.actor.id,
          action: "SKILL_NODE_PROBLEMS_VERIFIED",
          metadata: {
            nodeId: nodeState.id,
            nodeSlug: nodeState.slug,
            verifiedCount: matched.length,
          },
        },
      })
    })
  }

  const nextTree = await getAcademySkillTree(params.actor)
  const notices: string[] = []
  if ("error" in cfResult && cfResult.error) notices.push(`CF: ${cfResult.error}`)
  if ("error" in lcResult && lcResult.error) notices.push(`LC: ${lcResult.error}`)
  if ("error" in atResult && atResult.error) notices.push(`AtCoder: ${atResult.error}`)

  return {
    ...nextTree,
    verification: {
      verifiedCount: matched.length,
      verifiedTitles: matched.map((m) => m.title),
      message:
        matched.length > 0
          ? `Verified ${matched.length} solved problem(s): ${matched.map((m) => m.title).join(", ")}.`
          : notices.length > 0
            ? `No new ACs recorded (${notices.join(" · ")}).`
            : "No matching new accepted submissions found yet (note: LeetCode checks recent ~25 ACs; use checkbox for older solves).",
    },
  }
}

export function isHttpUrl(val: string): boolean {
  try {
    const parsed = new URL(val)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

export function assertCurriculumManager(actor: AuthUser) {
  if (!canManageCurriculum(actor)) {
    throw new HttpError(
      403,
      "Missing required permission: academy:manage_curriculum",
    )
  }
}

/**
 * Fetch the actor's full Codeforces AC history once and cascade completions
 * iteratively across all unlocked Skill Tree frontiers until convergence.
 */
export async function syncSkillTreeFromCfHistory(actor: AuthUser) {
  await ensureDefaultSkillTreeSeeded()
  const cfHandle = actor.cfHandle?.trim() || ""
  if (!cfHandle) {
    throw new HttpError(
      400,
      "Link your Codeforces handle before importing prior solved problems.",
    )
  }

  const cfResult = await fetchCodeforcesAcceptedSubmissions(cfHandle)
  const prisma = requirePrismaClient()
  const editor = canManageCurriculum(actor)

  let verifiedCount = 0
  const newlyMasteredTitles: string[] = []

  await prisma.$transaction(
    async (tx) => {
      const [nodes, edges, progressRows, completionRows] = await Promise.all([
        tx.skillNode.findMany({
          where: editor ? undefined : { isPublished: true },
          include: { problems: true },
        }),
        tx.skillEdge.findMany(),
        tx.memberSkillNodeProgress.findMany({
          where: { userId: actor.id },
        }),
        tx.memberSkillProblemCompletion.findMany({
          where: { userId: actor.id },
        }),
      ])

      const visibleIds = new Set(nodes.map((n) => n.id))
      const prereqsByNodeId = new Map<string, string[]>()
      for (const n of nodes) prereqsByNodeId.set(n.id, [])
      for (const e of edges) {
        if (visibleIds.has(e.fromNodeId) && visibleIds.has(e.toNodeId)) {
          prereqsByNodeId.get(e.toNodeId)?.push(e.fromNodeId)
        }
      }

      const progressByNodeId = new Map(progressRows.map((p) => [p.nodeId, p]))
      const masteredSet = new Set<string>()
      for (const row of progressRows) {
        if (
          row.status === SkillNodeProgressStatus.COMPLETED ||
          row.status === SkillNodeProgressStatus.SKIPPED_BY_TEST
        ) {
          masteredSet.add(row.nodeId)
        }
      }
      const solvedProblemIds = new Set(completionRows.map((c) => c.problemId))
      const touchedInProgress = new Set<string>()
      const now = new Date()

      let changed = true
      while (changed) {
        changed = false
        for (const node of nodes) {
          const prereqs = prereqsByNodeId.get(node.id) ?? []
          const unlocked = prereqs.every((pid) => masteredSet.has(pid))
          if (!unlocked) continue

          for (const prob of node.problems) {
            if (
              prob.platform === SkillProblemPlatform.CODEFORCES &&
              !solvedProblemIds.has(prob.id) &&
              cfResult.solvedCodes.has(normalizeCfProblemCode(prob.externalId))
            ) {
              await tx.memberSkillProblemCompletion.upsert({
                where: {
                  userId_problemId: { userId: actor.id, problemId: prob.id },
                },
                create: {
                  userId: actor.id,
                  problemId: prob.id,
                  source: "CODEFORCES_API",
                },
                update: {
                  source: "CODEFORCES_API",
                  verifiedAt: now,
                },
              })
              solvedProblemIds.add(prob.id)
              verifiedCount += 1
              changed = true
            }
          }

          if (!masteredSet.has(node.id) && node.problems.length > 0) {
            const solvedCount = node.problems.filter((p) =>
              solvedProblemIds.has(p.id),
            ).length
            const requiredProblems = node.problems.filter((p) => p.required)
            const requiredSolved = requiredProblems.filter((p) =>
              solvedProblemIds.has(p.id),
            ).length
            const satisfied =
              node.minRequiredCount !== null
                ? solvedCount >=
                  Math.min(node.minRequiredCount, node.problems.length)
                : requiredSolved >= requiredProblems.length

            if (satisfied) {
              await tx.memberSkillNodeProgress.upsert({
                where: {
                  userId_nodeId: { userId: actor.id, nodeId: node.id },
                },
                create: {
                  userId: actor.id,
                  nodeId: node.id,
                  status: SkillNodeProgressStatus.COMPLETED,
                  completedAt: now,
                },
                update: {
                  status: SkillNodeProgressStatus.COMPLETED,
                  completedAt: now,
                },
              })
              masteredSet.add(node.id)
              newlyMasteredTitles.push(node.title)
              changed = true
            } else if (
              solvedCount > 0 &&
              progressByNodeId.get(node.id)?.status !==
                SkillNodeProgressStatus.IN_PROGRESS &&
              !touchedInProgress.has(node.id)
            ) {
              await tx.memberSkillNodeProgress.upsert({
                where: {
                  userId_nodeId: { userId: actor.id, nodeId: node.id },
                },
                create: {
                  userId: actor.id,
                  nodeId: node.id,
                  status: SkillNodeProgressStatus.IN_PROGRESS,
                },
                update: {
                  status: SkillNodeProgressStatus.IN_PROGRESS,
                },
              })
              touchedInProgress.add(node.id)
            }
          }
        }
      }

      if (verifiedCount > 0 || newlyMasteredTitles.length > 0) {
        await tx.auditLog.create({
          data: {
            actorUserId: actor.id,
            action: "SKILL_TREE_CF_CASCADE_SYNC",
            metadata: {
              cfHandle,
              verifiedCount,
              newlyMasteredCount: newlyMasteredTitles.length,
            },
          },
        })
      }
    },
    { maxWait: 10_000, timeout: 30_000 },
  )

  const tree = await getAcademySkillTree(actor)
  const message =
    verifiedCount > 0
      ? `Synced ${verifiedCount} Codeforces solve(s)${
          newlyMasteredTitles.length > 0
            ? ` and mastered ${newlyMasteredTitles.join(", ")}`
            : ""
        }.`
      : "No new matching Codeforces solves found on unlocked Skill Tree topics."

  return {
    ...tree,
    sweep: {
      verifiedCount,
      newlyMasteredTitles,
      message,
    },
  }
}

const FAST_TRACK_MIN_CF_MAX_RATING = 1300

/**
 * Fast-Track Tier 1 Foundations for experienced members whose verified
 * Codeforces maxRating meets the threshold (>= 1300).
 */
export async function fastTrackFoundationsPlacement(actor: AuthUser) {
  await ensureDefaultSkillTreeSeeded()
  const cfHandle = actor.cfHandle?.trim() || ""
  if (!cfHandle) {
    throw new HttpError(
      400,
      "Link your Codeforces handle before running Fast-Track Foundations Placement.",
    )
  }

  const prisma = requirePrismaClient()
  let verifiedMaxRating: number | null = null

  try {
    const { profilesByLowerHandle } = await fetchCodeforcesUserInfos([cfHandle])
    const info = profilesByLowerHandle.get(cfHandle.toLowerCase())
    if (info) {
      verifiedMaxRating = info.maxRating ?? info.rating ?? null
    }
  } catch {
    // Fallback to synced profile row if CF API is temporarily unreachable
    if (typeof prisma.codeforcesProfile?.findMany === "function") {
      const profiles = await prisma.codeforcesProfile.findMany({
        where: { userId: actor.id },
        take: 1,
      })
      verifiedMaxRating =
        profiles[0]?.maxRating ?? profiles[0]?.rating ?? null
    }
  }

  if (
    verifiedMaxRating === null ||
    verifiedMaxRating < FAST_TRACK_MIN_CF_MAX_RATING
  ) {
    throw new HttpError(
      409,
      `Fast-Track Foundations requires a verified Codeforces max rating >= ${FAST_TRACK_MIN_CF_MAX_RATING} (found ${verifiedMaxRating ?? "unrated"}). Use individual Skip Tests to bypass specific topics.`,
    )
  }

  const skippedTitles: string[] = []
  const now = new Date()

  await prisma.$transaction(async (tx) => {
    const tier1Nodes = await tx.skillNode.findMany({
      where: { isPublished: true, tier: 1 },
      select: { id: true, title: true },
    })

    const existing = await tx.memberSkillNodeProgress.findMany({
      where: {
        userId: actor.id,
        nodeId: { in: tier1Nodes.map((n) => n.id) },
      },
    })
    const statusByNodeId = new Map(existing.map((e) => [e.nodeId, e.status]))

    for (const node of tier1Nodes) {
      const st = statusByNodeId.get(node.id)
      if (
        st !== SkillNodeProgressStatus.COMPLETED &&
        st !== SkillNodeProgressStatus.SKIPPED_BY_TEST
      ) {
        await tx.memberSkillNodeProgress.upsert({
          where: { userId_nodeId: { userId: actor.id, nodeId: node.id } },
          create: {
            userId: actor.id,
            nodeId: node.id,
            status: SkillNodeProgressStatus.SKIPPED_BY_TEST,
            skippedAt: now,
          },
          update: {
            status: SkillNodeProgressStatus.SKIPPED_BY_TEST,
            skippedAt: now,
          },
        })
        skippedTitles.push(node.title)
      }
    }

    if (skippedTitles.length > 0) {
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          action: "SKILL_PLACEMENT_FAST_TRACK",
          metadata: {
            cfHandle,
            verifiedMaxRating,
            skippedCount: skippedTitles.length,
          },
        },
      })
    }
  })

  const tree = await getAcademySkillTree(actor)
  return {
    ...tree,
    placement: {
      verifiedMaxRating,
      skippedTitles,
    },
  }
}
