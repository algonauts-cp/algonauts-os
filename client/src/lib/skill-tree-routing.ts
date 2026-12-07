import type { SkillTreeEdgeRecord, SkillTreeNodeRecord } from "@/lib/api"

export const MEDALLION_R = 26
export const CONSTELLATION_NODE_HALF_W = 74
export const CONSTELLATION_NODE_TOP_R = MEDALLION_R + 10
export const CONSTELLATION_NODE_BOTTOM_H = 66

export interface Point2D {
  x: number
  y: number
}

export interface PhysicsNodeState {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  pinned: boolean
  depth: number
  degree: number
}

export interface RoutedSkillEdge {
  edge: SkillTreeEdgeRecord
  d: string
  midpoint: Point2D
  fromCenter: Point2D
  toCenter: Point2D
}

function hashStringUnit(value: string): number {
  let h = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 10000) / 10000
}

/**
 * Compute topological depth (longest prerequisite chain length from roots) and total degree
 * for every node in the DAG, safely guarding against accidental cycles.
 */
export function computeGraphMetrics(
  nodes: SkillTreeNodeRecord[],
  edges: SkillTreeEdgeRecord[],
): {
  depthById: Map<string, number>
  degreeById: Map<string, number>
  parentsById: Map<string, string[]>
  childrenById: Map<string, string[]>
} {
  const parentsById = new Map<string, string[]>()
  const childrenById = new Map<string, string[]>()
  const degreeById = new Map<string, number>()

  for (const node of nodes) {
    parentsById.set(node.id, [])
    childrenById.set(node.id, [])
    degreeById.set(node.id, 0)
  }

  for (const edge of edges) {
    parentsById.get(edge.toNodeId)?.push(edge.fromNodeId)
    childrenById.get(edge.fromNodeId)?.push(edge.toNodeId)
    degreeById.set(edge.fromNodeId, (degreeById.get(edge.fromNodeId) ?? 0) + 1)
    degreeById.set(edge.toNodeId, (degreeById.get(edge.toNodeId) ?? 0) + 1)
  }

  const depthById = new Map<string, number>()
  const visiting = new Set<string>()

  const resolveDepth = (id: string): number => {
    const cached = depthById.get(id)
    if (cached !== undefined) return cached
    if (visiting.has(id)) return 0
    visiting.add(id)
    let depth = 0
    for (const parentId of parentsById.get(id) ?? []) {
      depth = Math.max(depth, resolveDepth(parentId) + 1)
    }
    visiting.delete(id)
    depthById.set(id, depth)
    return depth
  }

  for (const node of nodes) {
    resolveDepth(node.id)
  }

  return { depthById, degreeById, parentsById, childrenById }
}

/**
 * Detect whether persisted node coordinates sit in the legacy rectangular tier-column grid
 * (e.g., 40, 350, 660, 970, 1280, 1590) rather than an organic free-form arrangement.
 */
export function isRigidGridLayout(nodes: SkillTreeNodeRecord[]): boolean {
  if (nodes.length < 6) return false
  const buckets = new Set<number>()
  for (const node of nodes) {
    buckets.add(Math.round(node.posX / 24) * 24)
  }
  return buckets.size <= Math.max(3, Math.floor(nodes.length * 0.34))
}

/**
 * Generate a clean, balanced Obsidian-style constellation layout deterministically using
 * radial topological cluster seeding followed by Fruchterman-Reingold force relaxation
 * and elliptical label-safe overlap resolution. Center coordinates are returned per nodeId.
 */
export function computeConstellationLayout(
  nodes: SkillTreeNodeRecord[],
  edges: SkillTreeEdgeRecord[],
): Record<string, Point2D> {
  if (nodes.length === 0) return {}

  const { depthById, degreeById, parentsById } = computeGraphMetrics(
    nodes,
    edges,
  )

  const categories = Array.from(new Set(nodes.map((n) => n.category))).sort()
  const categoryAngle = new Map<string, number>()
  categories.forEach((cat, idx) => {
    categoryAngle.set(
      cat,
      (idx / Math.max(1, categories.length)) * Math.PI * 2 - Math.PI * 0.65,
    )
  })

  const simNodes: PhysicsNodeState[] = []
  const nodeById = new Map<string, PhysicsNodeState>()
  const seededAngles = new Map<string, number>()

  // Seed tier by tier so children inherit the circular mean angle of their parents
  const sortedNodes = [...nodes].sort((a, b) => {
    const da = depthById.get(a.id) ?? 0
    const db = depthById.get(b.id) ?? 0
    return da - db || a.category.localeCompare(b.category) || a.title.localeCompare(b.title)
  })

  const byDepth = new Map<number, SkillTreeNodeRecord[]>()
  for (const node of sortedNodes) {
    const d = depthById.get(node.id) ?? 0
    const arr = byDepth.get(d) ?? []
    arr.push(node)
    byDepth.set(d, arr)
  }

  for (const [depth, tierNodes] of Array.from(byDepth.entries()).sort(
    (a, b) => a[0] - b[0],
  )) {
    tierNodes.forEach((node, idxInTier) => {
      const parents = (parentsById.get(node.id) ?? []).filter((pid) =>
        seededAngles.has(pid),
      )

      let angle: number
      if (parents.length === 0) {
        angle =
          (idxInTier / Math.max(1, tierNodes.length)) * Math.PI * 2 -
          Math.PI * 0.55
      } else {
        let sumCos = 0
        let sumSin = 0
        for (const pid of parents) {
          const pa = seededAngles.get(pid) ?? 0
          sumCos += Math.cos(pa)
          sumSin += Math.sin(pa)
        }
        const parentMean = Math.atan2(sumSin, sumCos)
        const trackBias = categoryAngle.get(node.category) ?? parentMean
        const catSin = Math.sin(trackBias - parentMean)
        const blendedParent = parentMean + catSin * 0.28
        const fanJitter =
          ((idxInTier - (tierNodes.length - 1) / 2) /
            Math.max(1, tierNodes.length)) *
            1.45 +
          (hashStringUnit(node.slug || node.id) - 0.5) * 0.45
        angle = blendedParent + fanJitter
      }

      seededAngles.set(node.id, angle)
      const radius =
        depth === 0
          ? tierNodes.length === 1
            ? 0
            : 105
          : 135 + depth * 124 + (hashStringUnit(node.id) - 0.5) * 32

      const state: PhysicsNodeState = {
        id: node.id,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * 0.84,
        vx: 0,
        vy: 0,
        pinned: false,
        depth,
        degree: degreeById.get(node.id) ?? 0,
      }
      simNodes.push(state)
      nodeById.set(node.id, state)
    })
  }

  // Run Fruchterman-Reingold style cooling force relaxation
  const totalSteps = 280
  for (let step = 0; step < totalSteps; step += 1) {
    const progress = step / totalSteps
    const maxStep = 18 * (1 - progress * 0.85) + 1.5
    const fx = new Map<string, number>()
    const fy = new Map<string, number>()
    for (const n of simNodes) {
      fx.set(n.id, 0)
      fy.set(n.id, 0)
    }

    // 1. All-pairs repulsion (elliptically weighted slightly vertically so labels breathe)
    for (let i = 0; i < simNodes.length; i += 1) {
      const a = simNodes[i]
      for (let j = i + 1; j < simNodes.length; j += 1) {
        const b = simNodes[j]
        const dx = b.x - a.x
        const dy = (b.y - a.y) * 1.18
        const distSq = dx * dx + dy * dy + 0.01
        const dist = Math.sqrt(distSq)
        let force = 86000 / Math.max(distSq, 1400)
        if (dist < 220) {
          force += (220 - dist) * 0.42
        }
        const ux = dx / dist
        const uy = dy / dist
        fx.set(a.id, (fx.get(a.id) ?? 0) - ux * force)
        fy.set(a.id, (fy.get(a.id) ?? 0) - uy * force)
        fx.set(b.id, (fx.get(b.id) ?? 0) + ux * force)
        fy.set(b.id, (fy.get(b.id) ?? 0) + uy * force)
      }
    }

    // 2. Spring attraction along prerequisite edges
    for (const edge of edges) {
      const from = nodeById.get(edge.fromNodeId)
      const to = nodeById.get(edge.toNodeId)
      if (!from || !to) continue
      const dx = to.x - from.x
      const dy = to.y - from.y
      const dist = Math.hypot(dx, dy) || 1
      const idealLen =
        215 + Math.min(from.degree + to.degree, 10) * 7.5
      const spring = (dist - idealLen) * 0.048
      const ux = dx / dist
      const uy = dy / dist
      fx.set(from.id, (fx.get(from.id) ?? 0) + ux * spring)
      fy.set(from.id, (fy.get(from.id) ?? 0) + uy * spring)
      fx.set(to.id, (fx.get(to.id) ?? 0) - ux * spring)
      fy.set(to.id, (fy.get(to.id) ?? 0) - uy * spring)
    }

    // 3. Soft core gravity (gently anchors Tier 1 starter hubs closer to constellation center)
    for (const n of simNodes) {
      const coreWeight = n.depth === 0 ? 0.032 : 0.011
      const gx = -n.x * coreWeight
      const gy = -n.y * (coreWeight * 1.15)
      const vx = ((fx.get(n.id) ?? 0) + gx) * 0.85
      const vy = ((fy.get(n.id) ?? 0) + gy) * 0.85
      const mag = Math.hypot(vx, vy)
      if (mag > 0) {
        const clamped = Math.min(mag, maxStep)
        n.x += (vx / mag) * clamped
        n.y += (vy / mag) * clamped
      }
    }
  }

  // 4. Deterministic non-overlapping bubble pass (respecting label space beneath discs)
  const minSepX = 186
  const minSepY = 148
  for (let pass = 0; pass < 36; pass += 1) {
    let adjusted = false
    for (let i = 0; i < simNodes.length; i += 1) {
      const a = simNodes[i]
      for (let j = i + 1; j < simNodes.length; j += 1) {
        const b = simNodes[j]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const norm = Math.hypot(dx / minSepX, dy / minSepY)
        if (norm < 1) {
          adjusted = true
          const angle =
            Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01
              ? (i + j) * 0.7
              : Math.atan2(dy / minSepY, dx / minSepX)
          const push = (1 - norm) * 0.52
          const px = Math.cos(angle) * minSepX * push
          const py = Math.sin(angle) * minSepY * push
          a.x -= px
          a.y -= py
          b.x += px
          b.y += py
        }
      }
    }
    if (!adjusted) break
  }

  // 5. Shift cleanly into positive canvas space centered nicely
  let minX = Infinity
  let minY = Infinity
  for (const n of simNodes) {
    minX = Math.min(minX, n.x)
    minY = Math.min(minY, n.y)
  }

  const offsetX = 140 - minX
  const offsetY = 105 - minY

  const centers: Record<string, Point2D> = {}
  for (const n of simNodes) {
    centers[n.id] = {
      x: Math.round(n.x + offsetX),
      y: Math.round(n.y + offsetY),
    }
  }
  return centers
}

/**
 * Advance one damped spring-physics tick for live interactive member dragging and relaxation.
 * Dragged and manually pinned nodes hold their exact coordinates while unpinned neighbors react smoothly.
 */
export function stepConstellationPhysics(
  states: Map<string, PhysicsNodeState>,
  edges: SkillTreeEdgeRecord[],
  draggingNodeId: string | null,
): boolean {
  const list = Array.from(states.values())
  if (list.length === 0) return false

  const fx = new Map<string, number>()
  const fy = new Map<string, number>()
  for (const n of list) {
    fx.set(n.id, 0)
    fy.set(n.id, 0)
  }

  // Gentle local pairwise repulsion to keep nodes clear when dragged near each other
  const safeDist = 152
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i]
    for (let j = i + 1; j < list.length; j += 1) {
      const b = list[j]
      const dx = b.x - a.x
      const dy = (b.y - a.y) * 1.15
      const dist = Math.hypot(dx, dy) || 1
      if (dist < safeDist) {
        const push = (safeDist - dist) * 0.085
        const ux = dx / dist
        const uy = dy / dist
        fx.set(a.id, (fx.get(a.id) ?? 0) - ux * push)
        fy.set(a.id, (fy.get(a.id) ?? 0) - uy * push)
        fx.set(b.id, (fx.get(b.id) ?? 0) + ux * push)
        fy.set(b.id, (fy.get(b.id) ?? 0) + uy * push)
      }
    }
  }

  // Elastic spring along connected edges (stronger when actively dragging one endpoint)
  for (const edge of edges) {
    const from = states.get(edge.fromNodeId)
    const to = states.get(edge.toNodeId)
    if (!from || !to) continue
    const dx = to.x - from.x
    const dy = to.y - from.y
    const dist = Math.hypot(dx, dy) || 1
    const targetLen = 188 + Math.min(from.degree + to.degree, 8) * 5
    const touchingDrag =
      draggingNodeId === from.id || draggingNodeId === to.id
    if (dist > targetLen || dist < 130 || touchingDrag) {
      const stiffness = touchingDrag ? 0.055 : 0.022
      const spring = (dist - targetLen) * stiffness
      const ux = dx / dist
      const uy = dy / dist
      fx.set(from.id, (fx.get(from.id) ?? 0) + ux * spring)
      fy.set(from.id, (fy.get(from.id) ?? 0) + uy * spring)
      fx.set(to.id, (fx.get(to.id) ?? 0) - ux * spring)
      fy.set(to.id, (fy.get(to.id) ?? 0) - uy * spring)
    }
  }

  let hasMotion = false
  for (const node of list) {
    if (node.id === draggingNodeId || node.pinned) {
      node.vx = 0
      node.vy = 0
      continue
    }
    node.vx = (node.vx + (fx.get(node.id) ?? 0)) * 0.78
    node.vy = (node.vy + (fy.get(node.id) ?? 0)) * 0.78
    const speed = Math.hypot(node.vx, node.vy)
    if (speed > 0.09) {
      hasMotion = true
      const cap = Math.min(speed, 14)
      node.x += (node.vx / speed) * cap
      node.y += (node.vy / speed) * cap
    } else {
      node.vx = 0
      node.vy = 0
    }
  }

  return hasMotion
}

function quadPoint(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  t: number,
): Point2D {
  const mt = 1 - t
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  }
}

/**
 * Build smooth radial quadratic curves anchored right outside circular node emblems,
 * gently curving around intermediary node discs without orthogonal circuit bends.
 */
export function buildConstellationEdgePaths(
  edges: SkillTreeEdgeRecord[],
  nodes: SkillTreeNodeRecord[],
  centerLookup: (node: SkillTreeNodeRecord) => Point2D,
): Map<string, RoutedSkillEdge> {
  const centersById = new Map<string, Point2D>()
  for (const node of nodes) {
    centersById.set(node.id, centerLookup(node))
  }

  // Detect any pair with reverse/multiple edges so curvature stays distinct
  const pairKeys = new Set<string>()
  const bidirectionalPairs = new Set<string>()
  for (const edge of edges) {
    const key = `${edge.fromNodeId}:${edge.toNodeId}`
    const rev = `${edge.toNodeId}:${edge.fromNodeId}`
    if (pairKeys.has(rev)) {
      bidirectionalPairs.add(key)
      bidirectionalPairs.add(rev)
    }
    pairKeys.add(key)
  }

  const result = new Map<string, RoutedSkillEdge>()

  for (let idx = 0; idx < edges.length; idx += 1) {
    const edge = edges[idx]
    const s = centersById.get(edge.fromNodeId)
    const t = centersById.get(edge.toNodeId)
    if (!s || !t) continue

    const dx = t.x - s.x
    const dy = t.y - s.y
    const dist = Math.hypot(dx, dy)
    if (dist < 1) continue

    const ux = dx / dist
    const uy = dy / dist
    const nx = -uy
    const ny = ux

    const midX = (s.x + t.x) / 2
    const midY = (s.y + t.y) / 2
    const baseSign =
      bidirectionalPairs.has(`${edge.fromNodeId}:${edge.toNodeId}`)
        ? 1
        : idx % 2 === 0
          ? 1
          : -1

    // Pick the gentlest smooth arc that clears every non-endpoint medallion disc
    const baseMag = Math.min(26, Math.max(10, dist * 0.068))
    const sign = baseSign
    const candidates = [
      baseMag * sign,
      -baseMag * sign,
      46 * sign,
      -46 * sign,
      78 * sign,
      -78 * sign,
      114 * sign,
      -114 * sign,
      154 * sign,
      -154 * sign,
      204 * sign,
      -204 * sign,
    ]
    let chosenCtrl: Point2D = {
      x: midX + nx * candidates[0],
      y: midY + ny * candidates[0],
    }

    const obstacleRadius = MEDALLION_R + 18
    let bestClearance = -1
    for (const bend of candidates) {
      const ctrl = { x: midX + nx * bend, y: midY + ny * bend }
      let minClearance = Infinity
      for (const other of nodes) {
        if (other.id === edge.fromNodeId || other.id === edge.toNodeId) {
          continue
        }
        const oc = centersById.get(other.id)!
        for (let tSample = 0.08; tSample <= 0.921; tSample += 0.08) {
          const p = quadPoint(s, ctrl, t, tSample)
          const d = Math.hypot(p.x - oc.x, p.y - oc.y)
          if (d < minClearance) minClearance = d
        }
      }
      if (minClearance >= obstacleRadius) {
        chosenCtrl = ctrl
        break
      }
      if (minClearance > bestClearance) {
        bestClearance = minClearance
        chosenCtrl = ctrl
      }
    }

    // Clip curve cleanly right outside source circle rim and target arrowhead rim
    const outDx = chosenCtrl.x - s.x
    const outDy = chosenCtrl.y - s.y
    const outLen = Math.hypot(outDx, outDy) || 1
    const startPt: Point2D = {
      x: s.x + (outDx / outLen) * (MEDALLION_R + 4),
      y: s.y + (outDy / outLen) * (MEDALLION_R + 4),
    }

    const inDx = t.x - chosenCtrl.x
    const inDy = t.y - chosenCtrl.y
    const inLen = Math.hypot(inDx, inDy) || 1
    const endPt: Point2D = {
      x: t.x - (inDx / inLen) * (MEDALLION_R + 9),
      y: t.y - (inDy / inLen) * (MEDALLION_R + 9),
    }

    const d = `M ${startPt.x.toFixed(1)} ${startPt.y.toFixed(1)} Q ${chosenCtrl.x.toFixed(1)} ${chosenCtrl.y.toFixed(1)} ${endPt.x.toFixed(1)} ${endPt.y.toFixed(1)}`
    const midpoint = quadPoint(startPt, chosenCtrl, endPt, 0.5)

    result.set(edge.id, {
      edge,
      d,
      midpoint,
      fromCenter: s,
      toCenter: t,
    })
  }

  return result
}

export type GoalLensId = "ALL" | "FOUNDATIONS" | "DIV2_CORE" | "INTERVIEW_CORE"

export interface GoalLensOption {
  id: GoalLensId
  label: string
}

export const GOAL_LENSES: GoalLensOption[] = [
  { id: "ALL", label: "Full Constellation" },
  { id: "FOUNDATIONS", label: "Foundations Path" },
  { id: "DIV2_CORE", label: "Div 2 Core" },
  { id: "INTERVIEW_CORE", label: "Interview Core" },
]

const INTERVIEW_CORE_SLUGS = new Set([
  "arrays-prefix-sums",
  "sorting-greedy",
  "two-pointers-sliding-window",
  "binary-search-answer",
  "recursion-backtracking",
  "stacks-queues-monotonic",
  "trees-bst",
  "graphs-bfs-dfs",
  "shortest-paths",
  "dp-foundations",
  "tries-hashing",
])

export function matchesGoalLens(
  node: SkillTreeNodeRecord,
  lensId: GoalLensId,
): boolean {
  if (lensId === "ALL") return true
  if (lensId === "FOUNDATIONS") return node.tier <= 2
  if (lensId === "DIV2_CORE") return node.tier <= 4
  if (lensId === "INTERVIEW_CORE") {
    return INTERVIEW_CORE_SLUGS.has(node.slug) || node.tier <= 2
  }
  return true
}

export interface FocusCone {
  focusedNodeIds: Set<string>
  ancestorEdgeIds: Set<string>
  unlockEdgeIds: Set<string>
}

/**
 * Compute full upstream prerequisite ancestor chain + 1-hop downstream unlocks
 * for a hovered/selected topic node so dense DAG edges stay effortless to read.
 */
export function computeFocusCone(
  focusNodeId: string | null,
  edges: SkillTreeEdgeRecord[],
): FocusCone | null {
  if (!focusNodeId) return null

  const incomingEdgesByTarget = new Map<string, SkillTreeEdgeRecord[]>()
  const outgoingEdgesBySource = new Map<string, SkillTreeEdgeRecord[]>()
  for (const edge of edges) {
    const inc = incomingEdgesByTarget.get(edge.toNodeId) ?? []
    inc.push(edge)
    incomingEdgesByTarget.set(edge.toNodeId, inc)

    const out = outgoingEdgesBySource.get(edge.fromNodeId) ?? []
    out.push(edge)
    outgoingEdgesBySource.set(edge.fromNodeId, out)
  }

  const focusedNodeIds = new Set<string>([focusNodeId])
  const ancestorEdgeIds = new Set<string>()
  const unlockEdgeIds = new Set<string>()

  const queue: string[] = [focusNodeId]
  while (queue.length > 0) {
    const curr = queue.shift()!
    for (const edge of incomingEdgesByTarget.get(curr) ?? []) {
      ancestorEdgeIds.add(edge.id)
      if (!focusedNodeIds.has(edge.fromNodeId)) {
        focusedNodeIds.add(edge.fromNodeId)
        queue.push(edge.fromNodeId)
      }
    }
  }

  for (const edge of outgoingEdgesBySource.get(focusNodeId) ?? []) {
    unlockEdgeIds.add(edge.id)
    focusedNodeIds.add(edge.toNodeId)
  }

  return {
    focusedNodeIds,
    ancestorEdgeIds,
    unlockEdgeIds,
  }
}

export interface NodeProximityInfo {
  kind: "almost_ready" | "locked"
  label: string
}

/** Compute proximity hint for LOCKED nodes so members see how close they are to unlocking. */
export function computeNodeProximity(
  node: SkillTreeNodeRecord,
  nodeMap: Map<string, SkillTreeNodeRecord>,
): NodeProximityInfo | null {
  if (node.status !== "LOCKED" || node.prerequisiteIds.length === 0) {
    return null
  }

  const unmetParents = node.prerequisiteIds
    .map((pid) => nodeMap.get(pid))
    .filter((parent): parent is SkillTreeNodeRecord => {
      if (!parent) return false
      return (
        parent.status !== "COMPLETED" && parent.status !== "SKIPPED_BY_TEST"
      )
    })

  if (unmetParents.length === 0) {
    return null
  }

  if (unmetParents.length === 1) {
    const p = unmetParents[0]
    const target = Math.max(1, p.requiredTarget || p.problems.length)
    if (p.problems.length > 0 && p.solvedCount >= target - 1) {
      return {
        kind: "almost_ready",
        label: "1 solve away",
      }
    }
    return {
      kind: "locked",
      label: "1 prereq left",
    }
  }

  return {
    kind: "locked",
    label: `${unmetParents.length} prereqs`,
  }
}

export function formatRelativeSyncTime(
  iso: string | null | undefined,
): string {
  if (!iso) return "Not synced yet"
  const ms = new Date(iso).getTime()
  if (Number.isNaN(ms)) return "Not synced yet"
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000))
  if (diffMin < 1) return "Synced just now"
  if (diffMin < 60) return `Synced ${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `Synced ${diffHr}h ago`
  return `Synced ${Math.floor(diffHr / 24)}d ago`
}
