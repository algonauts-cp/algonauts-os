import { z } from "zod"
import {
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
import { wouldCreateCycle } from "../workflows/workflows.service.js"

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
    nodes,
    edges: edges.map((e) => ({
      id: e.id,
      fromNodeId: e.fromNodeId,
      toNodeId: e.toNodeId,
    })),
  }
}

async function recomputeStoredNodeProgress(params: {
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

const httpUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine(isHttpUrl, "URL must start with http:// or https://.")

export const skillResourceSchema = z.object({
  title: z.string().trim().min(1).max(120),
  url: httpUrlSchema,
  kind: z.enum(["article", "video", "reference"]).default("article"),
})

export const skillProblemInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  title: z.string().trim().min(1).max(160),
  platform: z.nativeEnum(SkillProblemPlatform),
  externalId: z.string().trim().min(1).max(120),
  url: z.string().trim().max(500).optional().nullable(),
  difficulty: z.string().trim().max(40).optional().nullable(),
  difficultyTag: z.enum(["WARMUP", "CORE", "STRETCH"]).optional().nullable(),
  hintMarkdown: z.string().trim().max(1500).optional().nullable(),
  required: z.boolean().default(true),
})

export const createSkillNodeSchema = z.object({
  title: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(80).optional(),
  category: z.string().trim().min(2).max(60).default("Core Techniques"),
  summary: z.string().trim().max(500).optional().nullable(),
  guideMarkdown: z.string().trim().max(6000).optional().nullable(),
  tier: z.number().int().min(0).max(20).default(1),
  posX: z.number().int().min(0).max(8000).default(120),
  posY: z.number().int().min(0).max(8000).default(120),
  minRequiredCount: z.number().int().min(1).max(100).optional().nullable(),
  isPublished: z.boolean().default(true),
  resources: z.array(skillResourceSchema).max(12).default([]),
  prerequisiteIds: z.array(z.string().trim().min(1)).max(20).default([]),
  problems: z.array(skillProblemInputSchema).max(25).default([]),
})

export const updateSkillNodeSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  slug: z.string().trim().min(2).max(80).optional(),
  category: z.string().trim().min(2).max(60).optional(),
  summary: z.string().trim().max(500).optional().nullable(),
  guideMarkdown: z.string().trim().max(6000).optional().nullable(),
  tier: z.number().int().min(0).max(20).optional(),
  posX: z.number().int().min(0).max(8000).optional(),
  posY: z.number().int().min(0).max(8000).optional(),
  minRequiredCount: z.number().int().min(1).max(100).optional().nullable(),
  isPublished: z.boolean().optional(),
  resources: z.array(skillResourceSchema).max(12).optional(),
  problems: z.array(skillProblemInputSchema).max(25).optional(),
})

export const createSkillEdgeSchema = z.object({
  fromNodeId: z.string().trim().min(1),
  toNodeId: z.string().trim().min(1),
})

export const saveSkillTreeLayoutSchema = z.object({
  positions: z
    .array(
      z.object({
        nodeId: z.string().trim().min(1),
        posX: z.number().int().min(0).max(8000),
        posY: z.number().int().min(0).max(8000),
        tier: z.number().int().min(0).max(20).optional(),
      }),
    )
    .min(1)
    .max(200),
})

export const resetSkillTreeSchema = z.object({
  mode: z.enum(["MERGE_MISSING", "REPLACE_ALL"]).default("MERGE_MISSING"),
})

export function assertCurriculumManager(actor: AuthUser) {
  if (!canManageCurriculum(actor)) {
    throw new HttpError(
      403,
      "Missing required permission: academy:manage_curriculum",
    )
  }
}

function toNodeSlug(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
  return clean || "topic-node"
}

async function resolveUniqueNodeSlug(
  tx: Prisma.TransactionClient,
  desired: string,
  excludeNodeId?: string,
): Promise<string> {
  const base = toNodeSlug(desired)
  const existingRows = await tx.skillNode.findMany({
    select: { id: true, slug: true },
  })
  const taken = new Set(
    existingRows
      .filter((r) => !excludeNodeId || r.id !== excludeNodeId)
      .map((r) => r.slug),
  )
  if (!taken.has(base)) return base
  let suffix = 2
  while (taken.has(`${base}-${suffix}`)) {
    suffix += 1
  }
  return `${base}-${suffix}`
}

function normalizeProblemInput(
  problem: z.infer<typeof skillProblemInputSchema>,
  sortOrder: number,
) {
  const externalId =
    problem.platform === SkillProblemPlatform.CODEFORCES
      ? normalizeCfProblemCode(problem.externalId)
      : problem.externalId.trim()
  const rawUrl = problem.url?.trim() || ""

  let resolvedUrl: string
  if (rawUrl) {
    if (!isHttpUrl(rawUrl)) {
      throw new HttpError(
        400,
        `Problem "${problem.title}" has an invalid URL (must start with http:// or https://).`,
      )
    }
    resolvedUrl = rawUrl
  } else if (problem.platform === SkillProblemPlatform.CODEFORCES) {
    const m = externalId.match(/^(\d+)([A-Z]\d*)$/)
    resolvedUrl = m
      ? `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`
      : "https://codeforces.com/problemset"
  } else if (problem.platform === SkillProblemPlatform.LEETCODE) {
    resolvedUrl = `https://leetcode.com/problems/${encodeURIComponent(externalId.toLowerCase())}/`
  } else if (problem.platform === SkillProblemPlatform.CSES) {
    resolvedUrl = `https://cses.fi/problemset/task/${encodeURIComponent(externalId)}`
  } else if (problem.platform === SkillProblemPlatform.ATCODER) {
    const cleanAt = normalizeAtCoderProblemCode(externalId)
    const contestSlug = cleanAt.split("_")[0] || ""
    resolvedUrl = contestSlug
      ? `https://atcoder.jp/contests/${encodeURIComponent(contestSlug)}/tasks/${encodeURIComponent(cleanAt)}`
      : "https://atcoder.jp"
  } else {
    throw new HttpError(
      400,
      `Provide a valid URL for external problem "${problem.title}".`,
    )
  }

  return {
    id: problem.id,
    title: problem.title.trim(),
    platform: problem.platform,
    externalId:
      problem.platform === SkillProblemPlatform.ATCODER
        ? normalizeAtCoderProblemCode(externalId)
        : externalId,
    url: resolvedUrl,
    difficulty: problem.difficulty?.trim() || null,
    difficultyTag: problem.difficultyTag ?? null,
    hintMarkdown: problem.hintMarkdown?.trim() || null,
    required: problem.required,
    sortOrder,
  }
}

function mapSkillEdgesForCycleCheck(
  edges: Array<{ fromNodeId: string; toNodeId: string }>,
) {
  return edges.map((e) => ({
    taskId: e.toNodeId,
    dependsOnTaskId: e.fromNodeId,
  }))
}

/** Create a custom Skill Tree topic node with optional problems and prerequisite links. */
export async function createSkillNode(params: {
  actor: AuthUser
  input: z.infer<typeof createSkillNodeSchema>
}) {
  assertCurriculumManager(params.actor)
  await ensureDefaultSkillTreeSeeded()
  const prisma = requirePrismaClient()

  const normalizedProblems = params.input.problems.map((p, idx) =>
    normalizeProblemInput(p, idx),
  )
  const uniquePrereqIds = Array.from(new Set(params.input.prerequisiteIds))

  await prisma.$transaction(async (tx) => {
    if (uniquePrereqIds.length > 0) {
      const existingNodes = await tx.skillNode.findMany({
        select: { id: true },
      })
      const nodeIdSet = new Set(existingNodes.map((n) => n.id))
      for (const pid of uniquePrereqIds) {
        if (!nodeIdSet.has(pid)) {
          throw new HttpError(404, `Prerequisite topic "${pid}" not found.`)
        }
      }
    }

    const slug = await resolveUniqueNodeSlug(
      tx,
      params.input.slug || params.input.title,
    )

    const created = await tx.skillNode.create({
      data: {
        slug,
        title: params.input.title,
        category: params.input.category,
        summary: params.input.summary?.trim() || null,
        guideMarkdown: params.input.guideMarkdown?.trim() || null,
        tier: params.input.tier,
        posX: params.input.posX,
        posY: params.input.posY,
        minRequiredCount: params.input.minRequiredCount ?? null,
        resources: params.input.resources as unknown as Prisma.InputJsonValue,
        isPublished: params.input.isPublished,
        createdByUserId: params.actor.id,
        problems: {
          create: normalizedProblems.map((p) => ({
            title: p.title,
            platform: p.platform,
            externalId: p.externalId,
            url: p.url,
            difficulty: p.difficulty,
            difficultyTag: p.difficultyTag,
            hintMarkdown: p.hintMarkdown,
            required: p.required,
            sortOrder: p.sortOrder,
          })),
        },
      },
      select: { id: true, slug: true, title: true },
    })

    if (uniquePrereqIds.length > 0) {
      await tx.skillEdge.createMany({
        data: uniquePrereqIds.map((fromNodeId) => ({
          fromNodeId,
          toNodeId: created.id,
        })),
        skipDuplicates: true,
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_NODE_CREATED",
        metadata: {
          nodeId: created.id,
          slug: created.slug,
          title: created.title,
        },
      },
    })
  })

  return getAcademySkillTree(params.actor)
}

/** Update topic metadata, canvas coordinates, resources, and curated problems while preserving existing completions. */
export async function updateSkillNode(params: {
  actor: AuthUser
  nodeId: string
  input: z.infer<typeof updateSkillNodeSchema>
}) {
  assertCurriculumManager(params.actor)
  const prisma = requirePrismaClient()

  const normalizedProblems = params.input.problems
    ? params.input.problems.map((p, idx) => normalizeProblemInput(p, idx))
    : null

  await prisma.$transaction(async (tx) => {
    const existing = await tx.skillNode.findUnique({
      where: { id: params.nodeId },
      include: { problems: true },
    })
    if (!existing) {
      throw new HttpError(404, "Skill tree topic node not found.")
    }

    const nextSlug = params.input.slug
      ? await resolveUniqueNodeSlug(tx, params.input.slug, existing.id)
      : undefined

    await tx.skillNode.update({
      where: { id: existing.id },
      data: {
        ...(params.input.title !== undefined ? { title: params.input.title } : {}),
        ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
        ...(params.input.category !== undefined
          ? { category: params.input.category }
          : {}),
        ...(params.input.summary !== undefined
          ? { summary: params.input.summary?.trim() || null }
          : {}),
        ...(params.input.guideMarkdown !== undefined
          ? { guideMarkdown: params.input.guideMarkdown?.trim() || null }
          : {}),
        ...(params.input.tier !== undefined ? { tier: params.input.tier } : {}),
        ...(params.input.posX !== undefined ? { posX: params.input.posX } : {}),
        ...(params.input.posY !== undefined ? { posY: params.input.posY } : {}),
        ...(params.input.minRequiredCount !== undefined
          ? { minRequiredCount: params.input.minRequiredCount ?? null }
          : {}),
        ...(params.input.isPublished !== undefined
          ? { isPublished: params.input.isPublished }
          : {}),
        ...(params.input.resources !== undefined
          ? {
              resources:
                params.input.resources as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    })

    if (normalizedProblems !== null) {
      const existingProblemIds = new Set(existing.problems.map((p) => p.id))
      const retainedIds = normalizedProblems
        .map((p) => p.id)
        .filter((id): id is string => Boolean(id && existingProblemIds.has(id)))

      await tx.skillNodeProblem.deleteMany({
        where: {
          nodeId: existing.id,
          ...(retainedIds.length > 0 ? { id: { notIn: retainedIds } } : {}),
        },
      })

      for (const prob of normalizedProblems) {
        if (prob.id && existingProblemIds.has(prob.id)) {
          await tx.skillNodeProblem.update({
            where: { id: prob.id },
            data: {
              title: prob.title,
              platform: prob.platform,
              externalId: prob.externalId,
              url: prob.url,
              difficulty: prob.difficulty,
              difficultyTag: prob.difficultyTag,
              hintMarkdown: prob.hintMarkdown,
              required: prob.required,
              sortOrder: prob.sortOrder,
            },
          })
        } else {
          await tx.skillNodeProblem.create({
            data: {
              nodeId: existing.id,
              title: prob.title,
              platform: prob.platform,
              externalId: prob.externalId,
              url: prob.url,
              difficulty: prob.difficulty,
              difficultyTag: prob.difficultyTag,
              hintMarkdown: prob.hintMarkdown,
              required: prob.required,
              sortOrder: prob.sortOrder,
            },
          })
        }
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_NODE_UPDATED",
        metadata: {
          nodeId: existing.id,
          title: params.input.title ?? existing.title,
        },
      },
    })
  })

  return getAcademySkillTree(params.actor)
}

/** Delete any Skill Tree topic node (pre-seeded or custom) and cascade edges/problems. */
export async function deleteSkillNode(params: {
  actor: AuthUser
  nodeId: string
}) {
  assertCurriculumManager(params.actor)
  const prisma = requirePrismaClient()

  await prisma.$transaction(async (tx) => {
    const existing = await tx.skillNode.findUnique({
      where: { id: params.nodeId },
      select: { id: true, slug: true, title: true },
    })
    if (!existing) {
      throw new HttpError(404, "Skill tree topic node not found.")
    }

    await tx.skillNode.delete({
      where: { id: existing.id },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_NODE_DELETED",
        metadata: {
          nodeId: existing.id,
          slug: existing.slug,
          title: existing.title,
        },
      },
    })
  })

  return getAcademySkillTree(params.actor)
}

/** Connect a directed prerequisite edge fromNodeId -> toNodeId with cycle detection. */
export async function createSkillEdge(params: {
  actor: AuthUser
  input: z.infer<typeof createSkillEdgeSchema>
}) {
  assertCurriculumManager(params.actor)
  const prisma = requirePrismaClient()

  const { fromNodeId, toNodeId } = params.input

  await prisma.$transaction(async (tx) => {
    const [nodes, edges] = await Promise.all([
      tx.skillNode.findMany({ select: { id: true, title: true } }),
      tx.skillEdge.findMany({ select: { id: true, fromNodeId: true, toNodeId: true } }),
    ])

    const nodeMap = new Map(nodes.map((n) => [n.id, n]))
    if (!nodeMap.has(fromNodeId) || !nodeMap.has(toNodeId)) {
      throw new HttpError(404, "One or both Skill Tree nodes were not found.")
    }

    const dup = edges.some(
      (e) => e.fromNodeId === fromNodeId && e.toNodeId === toNodeId,
    )
    if (dup) {
      throw new HttpError(409, "This prerequisite connection already exists.")
    }

    if (
      wouldCreateCycle(mapSkillEdgesForCycleCheck(edges), toNodeId, fromNodeId)
    ) {
      throw new HttpError(
        400,
        "Cannot connect prerequisite: this link would create a dependency cycle in the Skill Tree.",
      )
    }

    const created = await tx.skillEdge.create({
      data: { fromNodeId, toNodeId },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_EDGE_CREATED",
        metadata: {
          edgeId: created.id,
          fromNodeId,
          toNodeId,
        },
      },
    })
  })

  return getAcademySkillTree(params.actor)
}

/** Remove a prerequisite dependency edge between two Skill Tree nodes. */
export async function deleteSkillEdge(params: {
  actor: AuthUser
  edgeId: string
}) {
  assertCurriculumManager(params.actor)
  const prisma = requirePrismaClient()

  await prisma.$transaction(async (tx) => {
    const existing = await tx.skillEdge.findUnique({
      where: { id: params.edgeId },
      select: { id: true, fromNodeId: true, toNodeId: true },
    })
    if (!existing) {
      throw new HttpError(404, "Prerequisite link not found.")
    }

    await tx.skillEdge.delete({
      where: { id: existing.id },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_EDGE_DELETED",
        metadata: {
          edgeId: existing.id,
          fromNodeId: existing.fromNodeId,
          toNodeId: existing.toNodeId,
        },
      },
    })
  })

  return getAcademySkillTree(params.actor)
}

/** Persist batch DAG node coordinates (used by Auto-Layout or multi-node canvas arrange). */
export async function saveSkillTreeLayout(params: {
  actor: AuthUser
  input: z.infer<typeof saveSkillTreeLayoutSchema>
}) {
  assertCurriculumManager(params.actor)
  const prisma = requirePrismaClient()

  await prisma.$transaction(async (tx) => {
    const existing = await tx.skillNode.findMany({ select: { id: true } })
    const validIds = new Set(existing.map((n) => n.id))

    for (const pos of params.input.positions) {
      if (!validIds.has(pos.nodeId)) continue
      await tx.skillNode.update({
        where: { id: pos.nodeId },
        data: {
          posX: pos.posX,
          posY: pos.posY,
          ...(pos.tier !== undefined ? { tier: pos.tier } : {}),
        },
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_TREE_LAYOUT_SAVED",
        metadata: { updatedCount: params.input.positions.length },
      },
    })
  })

  return getAcademySkillTree(params.actor)
}

/** Restore default Algonauts CP topics either non-destructively (MERGE_MISSING) or cleanly (REPLACE_ALL). */
export async function resetSkillTreeToDefaults(params: {
  actor: AuthUser
  input: z.infer<typeof resetSkillTreeSchema>
}) {
  assertCurriculumManager(params.actor)
  const prisma = requirePrismaClient()

  await prisma.$transaction(async (tx) => {
    if (params.input.mode === "REPLACE_ALL") {
      await tx.skillNode.deleteMany({})
    }

    const existingNodes = await tx.skillNode.findMany({
      select: { id: true, slug: true },
    })
    const nodeIdBySlug = new Map(existingNodes.map((n) => [n.slug, n.id]))

    for (const def of DEFAULT_CP_SKILL_TREE_SEED) {
      if (nodeIdBySlug.has(def.slug)) continue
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
          createdByUserId: params.actor.id,
          problems: {
            create: def.problems.map((p, idx) => ({
              title: p.title,
              platform: p.platform,
              externalId: p.externalId,
              url: p.url,
              difficulty: p.difficulty,
              required: p.required ?? true,
              sortOrder: idx,
            })),
          },
        },
        select: { id: true, slug: true },
      })
      nodeIdBySlug.set(created.slug, created.id)
    }

    const existingEdges = await tx.skillEdge.findMany({
      select: { fromNodeId: true, toNodeId: true },
    })
    const edgePairSet = new Set(
      existingEdges.map((e) => `${e.fromNodeId}::${e.toNodeId}`),
    )
    const mutableEdges = [...existingEdges]

    for (const def of DEFAULT_CP_SKILL_TREE_SEED) {
      const toId = nodeIdBySlug.get(def.slug)
      if (!toId) continue
      for (const prereqSlug of def.prerequisites) {
        const fromId = nodeIdBySlug.get(prereqSlug)
        if (!fromId || fromId === toId) continue
        const key = `${fromId}::${toId}`
        if (edgePairSet.has(key)) continue
        if (wouldCreateCycle(mapSkillEdgesForCycleCheck(mutableEdges), toId, fromId)) {
          continue
        }
        await tx.skillEdge.create({
          data: { fromNodeId: fromId, toNodeId: toId },
        })
        edgePairSet.add(key)
        mutableEdges.push({ fromNodeId: fromId, toNodeId: toId })
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_TREE_DEFAULTS_RESTORED",
        metadata: { mode: params.input.mode },
      },
    })
  },
  { maxWait: 10_000, timeout: 30_000 },
  )

  return getAcademySkillTree(params.actor)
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
