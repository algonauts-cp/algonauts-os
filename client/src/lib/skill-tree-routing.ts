import type { SkillTreeEdgeRecord, SkillTreeNodeRecord } from "@/lib/api"

export const GAME_NODE_W = 176
export const GAME_NODE_H = 100
export const MEDALLION_CX_OFFSET = GAME_NODE_W / 2
export const MEDALLION_CY_OFFSET = 34
export const MEDALLION_R = 29

export interface Point2D {
  x: number
  y: number
}

interface ObstacleRect {
  id: string
  left: number
  right: number
  top: number
  bottom: number
}

function segmentIntersectsRect(
  a: Point2D,
  b: Point2D,
  rect: ObstacleRect,
): boolean {
  const minX = Math.min(a.x, b.x)
  const maxX = Math.max(a.x, b.x)
  const minY = Math.min(a.y, b.y)
  const maxY = Math.max(a.y, b.y)

  if (maxX <= rect.left || minX >= rect.right) return false
  if (maxY <= rect.top || minY >= rect.bottom) return false
  return true
}

function polylineAvoidsObstacles(
  pts: Point2D[],
  obstacles: ObstacleRect[],
  fromNodeId: string,
  toNodeId: string,
): boolean {
  for (let i = 0; i < pts.length - 1; i += 1) {
    const a = pts[i]
    const b = pts[i + 1]
    const isFirstStub = i === 0
    const isLastStub = i === pts.length - 2

    for (const obs of obstacles) {
      if (isFirstStub && obs.id === fromNodeId) continue
      if (isLastStub && obs.id === toNodeId) continue
      if (segmentIntersectsRect(a, b, obs)) {
        return false
      }
    }
  }
  return true
}

function simplifyOrthogonalPoints(raw: Point2D[]): Point2D[] {
  const deduped: Point2D[] = []
  for (const pt of raw) {
    const prev = deduped[deduped.length - 1]
    if (!prev || Math.abs(prev.x - pt.x) > 0.5 || Math.abs(prev.y - pt.y) > 0.5) {
      deduped.push(pt)
    }
  }
  const clean: Point2D[] = []
  for (let i = 0; i < deduped.length; i += 1) {
    const prev = clean[clean.length - 1]
    const curr = deduped[i]
    const next = deduped[i + 1]
    if (
      prev &&
      next &&
      ((Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5) ||
        (Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5))
    ) {
      continue
    }
    clean.push(curr)
  }
  return clean
}

function buildRoundedSvgPath(points: Point2D[], radius = 10): string {
  if (points.length === 0) return ""
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`

  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1]
    const curr = points[i]
    const next = points[i + 1]

    const dx1 = curr.x - prev.x
    const dy1 = curr.y - prev.y
    const len1 = Math.hypot(dx1, dy1)

    const dx2 = next.x - curr.x
    const dy2 = next.y - curr.y
    const len2 = Math.hypot(dx2, dy2)

    const r = Math.min(radius, len1 / 2, len2 / 2)
    if (r < 1) {
      d += ` L ${curr.x} ${curr.y}`
      continue
    }

    const enterX = curr.x - (dx1 / len1) * r
    const enterY = curr.y - (dy1 / len1) * r
    const leaveX = curr.x + (dx2 / len2) * r
    const leaveY = curr.y + (dy2 / len2) * r

    d += ` L ${enterX} ${enterY} Q ${curr.x} ${curr.y}, ${leaveX} ${leaveY}`
  }

  const last = points[points.length - 1]
  d += ` L ${last.x} ${last.y}`
  return d
}

function computeMidpoint(points: Point2D[]): Point2D {
  if (points.length < 2) return points[0] ?? { x: 0, y: 0 }
  let totalLen = 0
  const segLens: number[] = []
  for (let i = 0; i < points.length - 1; i += 1) {
    const l = Math.hypot(
      points[i + 1].x - points[i].x,
      points[i + 1].y - points[i].y,
    )
    segLens.push(l)
    totalLen += l
  }
  let target = totalLen / 2
  for (let i = 0; i < segLens.length; i += 1) {
    if (target <= segLens[i] || i === segLens.length - 1) {
      const ratio = segLens[i] > 0 ? target / segLens[i] : 0.5
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
        y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
      }
    }
    target -= segLens[i]
  }
  return points[Math.floor(points.length / 2)]
}

export interface RoutedSkillEdge {
  edge: SkillTreeEdgeRecord
  d: string
  midpoint: Point2D
}

/**
 * Route prerequisite connectors along obstacle-free horizontal & vertical corridors
 * with rounded PCB/game bends so edges never cross under or over node medallions or labels.
 */
export function buildCleanEdgePaths(
  edges: SkillTreeEdgeRecord[],
  nodes: SkillTreeNodeRecord[],
  coordLookup: (node: SkillTreeNodeRecord) => { posX: number; posY: number },
): Map<string, RoutedSkillEdge> {
  const nodePosById = new Map<string, { posX: number; posY: number }>()
  for (const node of nodes) {
    nodePosById.set(node.id, coordLookup(node))
  }

  const obstacles: ObstacleRect[] = nodes.map((n) => {
    const { posX, posY } = nodePosById.get(n.id)!
    return {
      id: n.id,
      left: posX - 10,
      right: posX + GAME_NODE_W + 10,
      top: posY - 8,
      bottom: posY + GAME_NODE_H + 8,
    }
  })

  // Collect candidate horizontal corridor lanes right above/below nodes and outside graph bounds
  const rawYs = nodes.map((n) => nodePosById.get(n.id)!.posY)
  const minY = rawYs.length > 0 ? Math.min(...rawYs) : 60
  const maxY =
    rawYs.length > 0 ? Math.max(...rawYs) + GAME_NODE_H : 540

  const rawCandidates: number[] = [
    Math.max(18, minY - 28),
    Math.max(10, minY - 54),
    maxY + 28,
    maxY + 54,
  ]
  for (const obs of obstacles) {
    rawCandidates.push(obs.top - 12, obs.bottom + 12)
  }
  const baseHighways: number[] = []
  for (const candY of rawCandidates.sort((a, b) => a - b)) {
    if (
      candY >= 10 &&
      !baseHighways.some((existing) => Math.abs(existing - candY) < 16)
    ) {
      baseHighways.push(candY)
    }
  }

  // Stagger parallel edges cleanly so coincident lanes don't overlap identically
  const outIdxByNode = new Map<string, number>()
  const outCountByNode = new Map<string, number>()
  for (const e of edges) {
    outCountByNode.set(e.fromNodeId, (outCountByNode.get(e.fromNodeId) ?? 0) + 1)
  }

  const inIdxByNode = new Map<string, number>()
  const inCountByNode = new Map<string, number>()
  for (const e of edges) {
    inCountByNode.set(e.toNodeId, (inCountByNode.get(e.toNodeId) ?? 0) + 1)
  }

  const result = new Map<string, RoutedSkillEdge>()

  for (let edgeIdx = 0; edgeIdx < edges.length; edgeIdx += 1) {
    const edge = edges[edgeIdx]
    const fromPos = nodePosById.get(edge.fromNodeId)
    const toPos = nodePosById.get(edge.toNodeId)
    if (!fromPos || !toPos) continue

    const outI = outIdxByNode.get(edge.fromNodeId) ?? 0
    outIdxByNode.set(edge.fromNodeId, outI + 1)
    const outTotal = outCountByNode.get(edge.fromNodeId) ?? 1

    const inI = inIdxByNode.get(edge.toNodeId) ?? 0
    inIdxByNode.set(edge.toNodeId, inI + 1)
    const inTotal = inCountByNode.get(edge.toNodeId) ?? 1

    const outSpread = (outI - (outTotal - 1) / 2) * 5
    const inSpread = (inI - (inTotal - 1) / 2) * 5

    const x1 = fromPos.posX + MEDALLION_CX_OFFSET + MEDALLION_R + 4
    const y1 = fromPos.posY + MEDALLION_CY_OFFSET + outSpread * 0.45
    const x2 = toPos.posX + MEDALLION_CX_OFFSET - MEDALLION_R - 6
    const y2 = toPos.posY + MEDALLION_CY_OFFSET + inSpread * 0.45

    const exitX = fromPos.posX + GAME_NODE_W + 18 + (outI % 5) * 6
    const entryX = toPos.posX - 18 - (inI % 5) * 6

    const laneStagger = ((edgeIdx % 5) - 2) * 4

    let chosen: Point2D[] | null = null

    if (toPos.posX > fromPos.posX + GAME_NODE_W - 10) {
      const midCandidates = [
        (exitX + entryX) / 2 + laneStagger,
        exitX + 12,
        entryX - 12,
      ]
      for (const mx of midCandidates) {
        const cand = simplifyOrthogonalPoints([
          { x: x1, y: y1 },
          { x: mx, y: y1 },
          { x: mx, y: y2 },
          { x: x2, y: y2 },
        ])
        if (
          polylineAvoidsObstacles(
            cand,
            obstacles,
            edge.fromNodeId,
            edge.toNodeId,
          )
        ) {
          chosen = cand
          break
        }
      }
    }

    if (!chosen) {
      const sortedLanes = [...baseHighways].sort((la, lb) => {
        const distA = Math.abs(la - y1) + Math.abs(la - y2)
        const distB = Math.abs(lb - y1) + Math.abs(lb - y2)
        return distA - distB
      })

      for (const baseLaneY of sortedLanes) {
        const laneY = baseLaneY + laneStagger * 0.65
        const cand = simplifyOrthogonalPoints([
          { x: x1, y: y1 },
          { x: exitX, y: y1 },
          { x: exitX, y: laneY },
          { x: entryX, y: laneY },
          { x: entryX, y: y2 },
          { x: x2, y: y2 },
        ])
        if (
          polylineAvoidsObstacles(
            cand,
            obstacles,
            edge.fromNodeId,
            edge.toNodeId,
          )
        ) {
          chosen = cand
          break
        }
      }

      if (!chosen) {
        const fallbackLaneY =
          y1 <= (minY + maxY) / 2 ? Math.max(12, minY - 36) : maxY + 36
        chosen = simplifyOrthogonalPoints([
          { x: x1, y: y1 },
          { x: exitX, y: y1 },
          { x: exitX, y: fallbackLaneY + laneStagger },
          { x: entryX, y: fallbackLaneY + laneStagger },
          { x: entryX, y: y2 },
          { x: x2, y: y2 },
        ])
      }
    }

    result.set(edge.id, {
      edge,
      d: buildRoundedSvgPath(chosen, 10),
      midpoint: computeMidpoint(chosen),
    })
  }

  return result
}
