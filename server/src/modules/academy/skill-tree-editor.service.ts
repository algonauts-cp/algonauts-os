import { z } from "zod"
import {
  type Prisma,
  SkillProblemPlatform,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { wouldCreateCycle } from "../workflows/workflows.service.js"
import { normalizeAtCoderProblemCode } from "./codeforces-client.js"
import { DEFAULT_CP_SKILL_TREE_SEED } from "./skill-tree-seed.js"
import {
  assertCurriculumManager,
  ensureDefaultSkillTreeSeeded,
  getAcademySkillTree,
  isHttpUrl,
  normalizeCfProblemCode,
} from "./skill-tree.service.js"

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
