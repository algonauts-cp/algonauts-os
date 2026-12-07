import type {
  SkillProblemDraftInput,
  SkillProblemPlatform,
  SkillTreeEdgeRecord,
  SkillTreeNodeRecord,
  SkillTreeResource,
} from "@/lib/api"
import {
  computeConstellationLayout,
  computeGraphMetrics,
} from "@/lib/skill-tree-routing"

export interface SkillNodeDraftProblem {
  localKey: string
  id?: string
  title: string
  platform: SkillProblemPlatform
  externalId: string
  url: string
  difficulty: string
  difficultyTag: "WARMUP" | "CORE" | "STRETCH" | ""
  hintMarkdown: string
  required: boolean
}

export interface SkillNodeDraft {
  title: string
  slug: string
  category: string
  summary: string
  guideMarkdown: string
  tier: string
  minRequiredCount: string
  isPublished: boolean
  resources: SkillTreeResource[]
  problems: SkillNodeDraftProblem[]
}

export const SKILL_CATEGORIES = [
  "Foundations",
  "Core Techniques",
  "Linear Structures",
  "Trees & Graphs",
  "Dynamic Programming",
  "Range Queries",
  "Math & Bits",
  "Strings",
  "Advanced Graphs",
] as const

export const SKILL_PLATFORMS: SkillProblemPlatform[] = [
  "CODEFORCES",
  "LEETCODE",
  "CSES",
  "ATCODER",
  "OTHER",
]

let localCounter = 0
export function nextLocalKey(prefix = "row"): string {
  localCounter += 1
  return `${prefix}-${localCounter}`
}

export function createEmptySkillNodeDraft(): SkillNodeDraft {
  return {
    title: "",
    slug: "",
    category: "Core Techniques",
    summary: "",
    guideMarkdown: "",
    tier: "2",
    minRequiredCount: "2",
    isPublished: true,
    resources: [],
    problems: [
      {
        localKey: nextLocalKey("prob"),
        title: "",
        platform: "CODEFORCES",
        externalId: "",
        url: "",
        difficulty: "",
        difficultyTag: "",
        hintMarkdown: "",
        required: true,
      },
    ],
  }
}

export function draftFromSkillNode(node: SkillTreeNodeRecord): SkillNodeDraft {
  return {
    title: node.title,
    slug: node.slug,
    category: node.category,
    summary: node.summary ?? "",
    guideMarkdown: node.guideMarkdown ?? "",
    tier: String(node.tier),
    minRequiredCount:
      node.minRequiredCount !== null ? String(node.minRequiredCount) : "",
    isPublished: node.isPublished,
    resources: node.resources.map((r) => ({ ...r })),
    problems: node.problems.map((p) => ({
      localKey: p.id,
      id: p.id,
      title: p.title,
      platform: p.platform,
      externalId: p.externalId,
      url: p.url,
      difficulty: p.difficulty ?? "",
      difficultyTag:
        p.difficultyTag === "WARMUP" ||
        p.difficultyTag === "CORE" ||
        p.difficultyTag === "STRETCH"
          ? p.difficultyTag
          : "",
      hintMarkdown: p.hintMarkdown ?? "",
      required: p.required,
    })),
  }
}

export function serializeDraftProblems(
  problems: SkillNodeDraftProblem[],
): SkillProblemDraftInput[] {
  return problems
    .filter((p) => p.title.trim() && p.externalId.trim())
    .map((p) => ({
      ...(p.id ? { id: p.id } : {}),
      title: p.title.trim(),
      platform: p.platform,
      externalId: p.externalId.trim(),
      url: p.url.trim() || null,
      difficulty: p.difficulty.trim() || null,
      difficultyTag: p.difficultyTag || null,
      hintMarkdown: p.hintMarkdown.trim() || null,
      required: p.required,
    }))
}

export function serializeDraftResources(
  resources: SkillTreeResource[],
): SkillTreeResource[] {
  return resources
    .filter((r) => r.title.trim() && r.url.trim())
    .map((r) => ({
      title: r.title.trim(),
      url: r.url.trim(),
      kind: r.kind,
    }))
}

export function applyAiFieldsToSkillNodeDraft(
  prev: SkillNodeDraft,
  fields: Record<string, unknown>,
): SkillNodeDraft {
  const next: SkillNodeDraft = { ...prev }
  if (typeof fields["title"] === "string") next.title = fields["title"]
  if (typeof fields["slug"] === "string") next.slug = fields["slug"]
  if (typeof fields["category"] === "string") next.category = fields["category"]
  if (typeof fields["summary"] === "string") next.summary = fields["summary"]
  if (typeof fields["guideMarkdown"] === "string") {
    next.guideMarkdown = fields["guideMarkdown"]
  }
  if (
    typeof fields["tier"] === "string" ||
    typeof fields["tier"] === "number"
  ) {
    next.tier = String(fields["tier"])
  }
  if (
    typeof fields["minRequiredCount"] === "string" ||
    typeof fields["minRequiredCount"] === "number"
  ) {
    next.minRequiredCount = String(fields["minRequiredCount"])
  }

  if (Array.isArray(fields["resources"])) {
    const parsedResources: SkillTreeResource[] = []
    for (const raw of fields["resources"]) {
      if (!raw || typeof raw !== "object") continue
      const item = raw as Record<string, unknown>
      const title = String(item["title"] ?? "").trim()
      const url = String(item["url"] ?? "").trim()
      if (!title || !url) continue
      const rawKind = String(item["kind"] ?? "article")
      const kind: SkillTreeResource["kind"] =
        rawKind === "video" || rawKind === "reference" ? rawKind : "article"
      parsedResources.push({ title, url, kind })
    }
    if (parsedResources.length > 0) {
      next.resources = parsedResources
    }
  }

  if (Array.isArray(fields["problems"])) {
    const parsedProblems: SkillNodeDraftProblem[] = []
    for (const raw of fields["problems"]) {
      if (!raw || typeof raw !== "object") continue
      const item = raw as Record<string, unknown>
      const title = String(item["title"] ?? "").trim()
      const externalId = String(item["externalId"] ?? "").trim()
      if (!title || !externalId) continue
      const rawPlatform = String(item["platform"] ?? "CODEFORCES").toUpperCase()
      const platform: SkillProblemPlatform =
        rawPlatform === "LEETCODE" ||
        rawPlatform === "CSES" ||
        rawPlatform === "ATCODER" ||
        rawPlatform === "OTHER"
          ? rawPlatform
          : "CODEFORCES"
      parsedProblems.push({
        localKey: nextLocalKey("ai-prob"),
        title,
        platform,
        externalId,
        url: String(item["url"] ?? "").trim(),
        difficulty: String(item["difficulty"] ?? "").trim(),
        difficultyTag: "",
        hintMarkdown: "",
        required: item["required"] !== false,
      })
    }
    if (parsedProblems.length > 0) {
      next.problems = parsedProblems
    }
  }

  return next
}

/** Compute organic Obsidian-style constellation positions while updating topological tiers. */
export function computeAutoDagLayout(
  nodes: SkillTreeNodeRecord[],
  edges: SkillTreeEdgeRecord[],
): Array<{ nodeId: string; posX: number; posY: number; tier: number }> {
  if (nodes.length === 0) return []
  const centers = computeConstellationLayout(nodes, edges)
  const { depthById } = computeGraphMetrics(nodes, edges)

  return nodes.map((node) => {
    const pt = centers[node.id] ?? { x: node.posX, y: node.posY }
    return {
      nodeId: node.id,
      posX: Math.max(40, Math.round(pt.x)),
      posY: Math.max(40, Math.round(pt.y)),
      tier: (depthById.get(node.id) ?? 0) + 1,
    }
  })
}
