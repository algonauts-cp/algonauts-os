import { z } from "zod"
import {
  type Prisma,
  SkillNodeProgressStatus,
  SkillProblemPlatform,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { fetchLeetCodeRecentAcceptedSlugs } from "../insights/cp-profile-fetcher.js"
import { fetchCodeforcesAcceptedSubmissions } from "./codeforces-client.js"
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

function normalizeCfProblemCode(raw: string): string {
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

export async function ensureDefaultSkillTreeSeeded(): Promise<void> {
  const prisma = requirePrismaClient()
  if (typeof prisma.skillNode?.count !== "function") {
    return
  }

  const existingCount = await prisma.skillNode.count()
  if (existingCount > 0) {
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
      })
    })().finally(() => {
      seedPromise = null
    })
  }

  await seedPromise
}

function isMasteredStatus(status: SkillNodeProgressStatus): boolean {
  return (
    status === SkillNodeProgressStatus.COMPLETED ||
    status === SkillNodeProgressStatus.SKIPPED_BY_TEST
  )
}

export async function getAcademySkillTree(actor: AuthUser) {
  await ensureDefaultSkillTreeSeeded()
  const prisma = requirePrismaClient()
  const editor = canManageCurriculum(actor)

  const [nodesRaw, edgesRaw, progressRows, completionRows] = await Promise.all([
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
  ])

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
    } else if (solvedProblemsCount > 0) {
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
      problems,
    }
  })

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
    : solvedCount > 0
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

  const cfHandle = params.actor.cfHandle?.trim() || ""
  const lcHandle = params.actor.leetcodeHandle?.trim() || ""

  if (unsolvedCf.length === 0 && unsolvedLc.length === 0) {
    return {
      ...treeBefore,
      verification: {
        verifiedCount: 0,
        verifiedTitles: [] as string[],
        message: "All auto-verifiable Codeforces/LeetCode problems in this topic are already completed.",
      },
    }
  }

  if (
    (unsolvedCf.length > 0 && !cfHandle && unsolvedLc.length === 0) ||
    (unsolvedLc.length > 0 && !lcHandle && unsolvedCf.length === 0) ||
    (!cfHandle && !lcHandle)
  ) {
    throw new HttpError(
      400,
      "Link your Codeforces or LeetCode handle under My Profile before verifying accepted submissions.",
    )
  }

  const [cfResult, lcResult] = await Promise.all([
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
  ])

  const matched: Array<{
    problemId: string
    title: string
    source: "CODEFORCES_API" | "LEETCODE_API"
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
