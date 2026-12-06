import type {
  SkillProblemDraftInput,
  SkillProblemPlatform,
  SkillTreeEdgeRecord,
  SkillTreeNodeRecord,
  SkillTreeResource,
} from "@/lib/api"

export interface SkillNodeDraftProblem {
  localKey: string
  id?: string
  title: string
  platform: SkillProblemPlatform
  externalId: string
  url: string
  difficulty: string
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
        required: item["required"] !== false,
      })
    }
    if (parsedProblems.length > 0) {
      next.problems = parsedProblems
    }
  }

  return next
}

/** Topologically compute clean horizontal DAG coordinates (tier columns + vertical spacing). */
export function computeAutoDagLayout(
  nodes: SkillTreeNodeRecord[],
  edges: SkillTreeEdgeRecord[],
): Array<{ nodeId: string; posX: number; posY: number; tier: number }> {
  const incoming = new Map<string, string[]>()
  for (const node of nodes) {
    incoming.set(node.id, [])
  }
  for (const edge of edges) {
    const list = incoming.get(edge.toNodeId)
    if (list) list.push(edge.fromNodeId)
  }

  const layerMemo = new Map<string, number>()
  const visiting = new Set<string>()

  const getLayer = (nodeId: string): number => {
    const cached = layerMemo.get(nodeId)
    if (cached !== undefined) return cached
    if (visiting.has(nodeId)) return 0
    visiting.add(nodeId)
    const parents = incoming.get(nodeId) ?? []
    let depth = 0
    for (const pid of parents) {
      depth = Math.max(depth, getLayer(pid) + 1)
    }
    visiting.delete(nodeId)
    layerMemo.set(nodeId, depth)
    return depth
  }

  const byLayer = new Map<number, SkillTreeNodeRecord[]>()
  for (const node of nodes) {
    const layer = getLayer(node.id)
    const list = byLayer.get(layer) ?? []
    list.push(node)
    byLayer.set(layer, list)
  }

  const updates: Array<{
    nodeId: string
    posX: number
    posY: number
    tier: number
  }> = []

  const sortedLayers = Array.from(byLayer.keys()).sort((a, b) => a - b)
  for (const layer of sortedLayers) {
    const colNodes = (byLayer.get(layer) ?? []).sort(
      (a, b) => a.posY - b.posY || a.title.localeCompare(b.title),
    )
    colNodes.forEach((node, rowIdx) => {
      updates.push({
        nodeId: node.id,
        posX: 40 + layer * 300,
        posY: 60 + rowIdx * 135,
        tier: layer + 1,
      })
    })
  }

  return updates
}
