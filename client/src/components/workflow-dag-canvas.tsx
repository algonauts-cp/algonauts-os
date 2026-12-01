import { useMemo } from "react"
import type {
  WorkflowDependencyEdge,
  WorkflowPhase,
  WorkflowTaskRecord,
} from "@/lib/api"

const NODE_W = 232
const NODE_H = 92
const COL_GAP = 72
const ROW_GAP = 22
const PAD_X = 24
const PAD_TOP = 42
const PAD_BOTTOM = 24

const PHASE_SHORT: Record<WorkflowPhase, string> = {
  PRE_EVENT: "PRE",
  DAY_BEFORE: "-1D",
  EVENT_DAY: "DAY",
  POST_EVENT: "POST",
}

function wrapTitle(title: string, maxChars = 27): [string, string | null] {
  const clean = title.trim()
  if (clean.length <= maxChars) return [clean, null]

  const words = clean.split(/\s+/)
  let line1 = ""
  let idx = 0
  while (idx < words.length) {
    const candidate = line1 ? `${line1} ${words[idx]}` : words[idx]
    if (candidate.length <= maxChars) {
      line1 = candidate
      idx += 1
    } else {
      break
    }
  }
  if (!line1) {
    line1 = clean.slice(0, maxChars - 1) + "…"
    return [line1, null]
  }
  const rest = words.slice(idx).join(" ")
  if (!rest) return [line1, null]
  const line2 =
    rest.length <= maxChars ? rest : `${rest.slice(0, maxChars - 1)}…`
  return [line1, line2]
}

interface PositionedNode {
  task: WorkflowTaskRecord
  x: number
  y: number
}

export function WorkflowDagCanvas({
  tasks,
  dependencies,
  selectedTaskId,
  onSelectTask,
}: {
  tasks: WorkflowTaskRecord[]
  dependencies: WorkflowDependencyEdge[]
  selectedTaskId: string | null
  onSelectTask: (taskId: string) => void
}) {
  const layout = useMemo(() => {
    const byLayer = new Map<number, WorkflowTaskRecord[]>()
    let maxLayer = 0
    for (const task of tasks) {
      maxLayer = Math.max(maxLayer, task.dagLayer)
      const list = byLayer.get(task.dagLayer) ?? []
      list.push(task)
      byLayer.set(task.dagLayer, list)
    }

    let maxRows = 1
    const positioned = new Map<string, PositionedNode>()
    const layers = Array.from({ length: maxLayer + 1 }, (_, i) => i)

    for (const layerIdx of layers) {
      const colTasks = byLayer.get(layerIdx) ?? []
      maxRows = Math.max(maxRows, colTasks.length)
      colTasks.forEach((task, rowIdx) => {
        positioned.set(task.id, {
          task,
          x: PAD_X + layerIdx * (NODE_W + COL_GAP),
          y: PAD_TOP + rowIdx * (NODE_H + ROW_GAP),
        })
      })
    }

    const width = Math.max(
      760,
      PAD_X * 2 + (maxLayer + 1) * NODE_W + maxLayer * COL_GAP,
    )
    const height = Math.max(
      290,
      PAD_TOP + PAD_BOTTOM + maxRows * NODE_H + (maxRows - 1) * ROW_GAP,
    )

    return { layers, positioned, width, height }
  }, [tasks])

  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-muted-foreground">
        <span>
          DEPENDENCY DAG ({tasks.length} nodes · {dependencies.length} edges)
        </span>
        <span>Solid = Verified upstream · Dashed = Blocked prerequisite</span>
      </div>

      <div className="overflow-x-auto pb-1">
        <svg
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="img"
          aria-label="Event Workflow Dependency Graph"
          className="rounded-lg border border-border bg-background bg-dot-grid select-none dark:bg-[#0b0b0e]"
        >
          <defs>
            <marker
              id="wf-arrow-muted"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 8 5 L 0 9 z" className="fill-muted-foreground" />
            </marker>
            <marker
              id="wf-arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 8 5 L 0 9 z" className="fill-foreground" />
            </marker>
          </defs>

          {layout.layers.map((layerIdx) => {
            const x = PAD_X + layerIdx * (NODE_W + COL_GAP)
            return (
              <g key={`stage-${layerIdx}`}>
                <text
                  x={x}
                  y={24}
                  className="fill-muted-foreground font-mono text-[10px] font-semibold"
                >
                  STAGE {layerIdx + 1}
                </text>
                <line
                  x1={x}
                  y1={30}
                  x2={x + NODE_W}
                  y2={30}
                  className="stroke-border"
                  strokeWidth={1}
                />
              </g>
            )
          })}

          {dependencies.map((edge) => {
            const fromNode = layout.positioned.get(edge.dependsOnTaskId)
            const toNode = layout.positioned.get(edge.taskId)
            if (!fromNode || !toNode) return null

            const x1 = fromNode.x + NODE_W
            const y1 = fromNode.y + NODE_H / 2
            const x2 = toNode.x
            const y2 = toNode.y + NODE_H / 2
            const dx = Math.max(28, (x2 - x1) * 0.5)
            const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`

            const touchesSelected =
              selectedTaskId === edge.taskId ||
              selectedTaskId === edge.dependsOnTaskId
            const upstreamVerified = fromNode.task.status === "VERIFIED"

            return (
              <path
                key={edge.id}
                d={d}
                fill="none"
                strokeWidth={touchesSelected ? 2.25 : 1.5}
                strokeDasharray={upstreamVerified ? undefined : "5 4"}
                className={
                  touchesSelected
                    ? "stroke-foreground"
                    : upstreamVerified
                      ? "stroke-foreground/60"
                      : "stroke-muted-foreground/60"
                }
                markerEnd={
                  touchesSelected
                    ? "url(#wf-arrow-active)"
                    : "url(#wf-arrow-muted)"
                }
              />
            )
          })}

          {Array.from(layout.positioned.values()).map(({ task, x, y }) => {
            const isSelected = task.id === selectedTaskId
            const isVerified = task.status === "VERIFIED"
            const isBlocked = !isVerified && task.isBlockedByDependencies
            const [line1, line2] = wrapTitle(task.title)

            const rectClass = isSelected
              ? "fill-foreground stroke-foreground"
              : isVerified
                ? "fill-emerald-500/10 stroke-emerald-500/60"
                : isBlocked
                  ? "fill-red-500/5 stroke-red-500/50 group-hover:fill-red-500/10"
                  : "fill-card stroke-border group-hover:stroke-indigo-400/70"

            const primaryText = isSelected
              ? "fill-background"
              : "fill-foreground"
            const mutedText = isSelected
              ? "fill-background/75"
              : "fill-muted-foreground"

            const statusLabel =
              isBlocked && task.status !== "BLOCKED"
                ? `BLOCKED (${task.blockingPrerequisites.length})`
                : task.status.replaceAll("_", " ")

            const ownerSummary = task.owner
              ? `${task.owner.name.split(" ")[0]}${task.backupOwner ? ` / ${task.backupOwner.name.split(" ")[0]}` : ""}`
              : "Unassigned"

            return (
              <g
                key={task.id}
                onClick={() => onSelectTask(task.id)}
                className="cursor-pointer group"
              >
                <rect
                  x={x}
                  y={y}
                  width={NODE_W}
                  height={NODE_H}
                  rx={8}
                  className={rectClass}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                  strokeDasharray={isBlocked && !isSelected ? "4 3" : undefined}
                />

                <text
                  x={x + 10}
                  y={y + 18}
                  className={`${mutedText} font-mono text-[9px] font-bold`}
                >
                  {isVerified ? `✓ ${statusLabel}` : statusLabel}
                </text>

                <text
                  x={x + NODE_W - 10}
                  y={y + 18}
                  textAnchor="end"
                  className={`${mutedText} font-mono text-[9px] font-semibold`}
                >
                  {PHASE_SHORT[task.phase]} · {task.priority}
                </text>

                <text
                  x={x + 10}
                  y={y + 39}
                  className={`${primaryText} text-[12px] font-semibold`}
                >
                  {line1}
                </text>

                {line2 && (
                  <text
                    x={x + 10}
                    y={y + 54}
                    className={`${primaryText} text-[12px] font-semibold`}
                  >
                    {line2}
                  </text>
                )}

                <text
                  x={x + 10}
                  y={y + NODE_H - 12}
                  className={`${mutedText} font-mono text-[10px]`}
                >
                  {ownerSummary}
                  {task.room ? ` · ${task.room.roomCode}` : ""}
                </text>

                {task.linkedAssetCount > 0 && (
                  <text
                    x={x + NODE_W - 10}
                    y={y + NODE_H - 12}
                    textAnchor="end"
                    className={`${mutedText} font-mono text-[10px]`}
                  >
                    {task.linkedAssetCount} asset
                    {task.linkedAssetCount === 1 ? "" : "s"}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
