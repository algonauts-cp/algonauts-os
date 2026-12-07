import { type PointerEvent as ReactPointerEvent } from "react"
import {
  Binary,
  Check,
  Compass,
  Cpu,
  Database,
  GitBranch,
  Hash,
  Layers,
  ListTree,
  Lock,
  Network,
  Sparkles,
  Zap,
} from "lucide-react"
import type { SkillNodeProgressStatus, SkillTreeNodeRecord } from "@/lib/api"
import {
  MEDALLION_R,
  type NodeProximityInfo,
} from "@/lib/skill-tree-routing"

function wrapMedallionLabel(
  title: string,
  maxChars = 22,
): [string, string | null] {
  const clean = title.trim()
  if (clean.length <= maxChars) return [clean, null]
  const words = clean.split(/\s+/)
  let line1 = ""
  let idx = 0
  while (idx < words.length) {
    const next = line1 ? `${line1} ${words[idx]}` : words[idx]
    if (next.length <= maxChars) {
      line1 = next
      idx += 1
    } else {
      break
    }
  }
  if (!line1) return [`${clean.slice(0, maxChars - 1)}…`, null]
  const rest = words.slice(idx).join(" ")
  if (!rest) return [line1, null]
  return [
    line1,
    rest.length <= maxChars ? rest : `${rest.slice(0, maxChars - 1)}…`,
  ]
}

function renderCategoryIcon(
  category: string,
  status: SkillNodeProgressStatus,
  className: string,
) {
  if (status === "LOCKED") return <Lock className={className} />
  if (status === "COMPLETED") return <Check className={className} />
  if (status === "SKIPPED_BY_TEST") return <Zap className={className} />

  const lower = category.toLowerCase()
  if (lower.includes("foundation")) return <Layers className={className} />
  if (lower.includes("core")) return <Compass className={className} />
  if (lower.includes("linear")) return <ListTree className={className} />
  if (lower.includes("advanced")) return <Network className={className} />
  if (lower.includes("tree") || lower.includes("graph")) {
    return <GitBranch className={className} />
  }
  if (lower.includes("dynamic")) return <Cpu className={className} />
  if (lower.includes("range")) return <Database className={className} />
  if (lower.includes("math")) return <Binary className={className} />
  if (lower.includes("string")) return <Hash className={className} />
  return <Sparkles className={className} />
}

export interface SkillTreeMedallionProps {
  node: SkillTreeNodeRecord
  cx: number
  cy: number
  isSelected: boolean
  isHovered: boolean
  isWiringSource: boolean
  isWiringActive: boolean
  nodeOpacity: number
  proximity: NodeProximityInfo | null
  editMode: boolean
  onMouseEnter: () => void
  onMouseLeave: () => void
  onPointerDown: (e: ReactPointerEvent<SVGGElement>) => void
  onClick: () => void
  onStartConnect: () => void
}

export function SkillTreeMedallion({
  node,
  cx,
  cy,
  isSelected,
  isHovered,
  isWiringSource,
  isWiringActive,
  nodeOpacity,
  proximity,
  editMode,
  onMouseEnter,
  onMouseLeave,
  onPointerDown,
  onClick,
  onStartConnect,
}: SkillTreeMedallionProps) {
  const [line1, line2] = wrapMedallionLabel(node.title)

  const target = Math.max(1, node.requiredTarget || node.problems.length)
  const pct =
    node.status === "COMPLETED" || node.status === "SKIPPED_BY_TEST"
      ? 1
      : node.problems.length > 0
        ? Math.min(1, node.solvedCount / target)
        : node.status === "IN_PROGRESS"
          ? 0.25
          : 0

  const circumference = 2 * Math.PI * (MEDALLION_R + 4)
  const dashOffset = circumference * (1 - pct)

  const isAlmostReady = proximity?.kind === "almost_ready"

  const discClass = isWiringSource
    ? "fill-indigo-600/30 stroke-indigo-400"
    : node.status === "COMPLETED"
      ? "fill-emerald-500/20 stroke-emerald-500"
      : node.status === "SKIPPED_BY_TEST"
        ? "fill-amber-500/20 stroke-amber-400"
        : node.status === "IN_PROGRESS"
          ? "fill-indigo-500/25 stroke-indigo-400"
          : node.status === "UNLOCKED"
            ? "fill-card stroke-cyan-400"
            : isAlmostReady
              ? "fill-card/90 stroke-amber-400/75"
              : "fill-card/85 stroke-border"

  const iconColorClass =
    node.status === "COMPLETED"
      ? "text-emerald-400"
      : node.status === "SKIPPED_BY_TEST"
        ? "text-amber-400"
        : node.status === "IN_PROGRESS"
          ? "text-indigo-400"
          : node.status === "UNLOCKED"
            ? "text-cyan-400"
            : isAlmostReady
              ? "text-amber-400/85"
              : "text-muted-foreground/65"

  const ringStrokeClass =
    node.status === "COMPLETED"
      ? "stroke-emerald-400"
      : node.status === "SKIPPED_BY_TEST"
        ? "stroke-amber-400"
        : "stroke-indigo-400"

  const proximityY = line2 ? MEDALLION_R + 43 : MEDALLION_R + 30

  return (
    <g
      transform={`translate(${cx}, ${cy})`}
      data-skill-node="true"
      role="button"
      tabIndex={0}
      aria-label={`${node.title} — ${node.status.toLowerCase().replaceAll("_", " ")} (${node.solvedCount}/${target} solved)`}
      aria-pressed={isSelected}
      opacity={nodeOpacity}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onClick()
        }
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={
        isWiringActive
          ? "cursor-crosshair"
          : "cursor-grab active:cursor-grabbing"
      }
    >
      {(isSelected ||
        isHovered ||
        isWiringSource ||
        node.status === "UNLOCKED" ||
        node.status === "IN_PROGRESS" ||
        isAlmostReady) && (
        <circle
          cx={0}
          cy={0}
          r={MEDALLION_R + 10}
          fill="none"
          strokeWidth={isSelected ? 2 : 1.15}
          strokeDasharray={
            (node.status === "UNLOCKED" || isAlmostReady) && !isSelected
              ? "3.5 3.5"
              : undefined
          }
          className={
            isSelected
              ? "stroke-indigo-400/85"
              : node.status === "UNLOCKED"
                ? "stroke-cyan-400/60"
                : node.status === "IN_PROGRESS"
                  ? "stroke-indigo-400/50"
                  : isAlmostReady
                    ? "stroke-amber-400/45"
                    : "stroke-foreground/25"
          }
        />
      )}

      {pct > 0 && (
        <circle
          cx={0}
          cy={0}
          r={MEDALLION_R + 4}
          fill="none"
          strokeWidth={2.4}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          transform="rotate(-90)"
          className={ringStrokeClass}
        />
      )}

      <circle
        cx={0}
        cy={0}
        r={MEDALLION_R}
        strokeWidth={isSelected ? 2.4 : 1.65}
        className={discClass}
      />

      <foreignObject
        x={-11}
        y={-11}
        width={22}
        height={22}
        className="pointer-events-none"
      >
        <div className="flex size-[22px] items-center justify-center">
          {renderCategoryIcon(
            node.category,
            node.status,
            `size-[18px] ${iconColorClass}`,
          )}
        </div>
      </foreignObject>

      {(node.status === "UNLOCKED" ||
        node.status === "IN_PROGRESS" ||
        !node.isPublished) && (
        <g>
          <circle
            cx={MEDALLION_R - 3}
            cy={-MEDALLION_R + 4}
            r={7.5}
            className={
              !node.isPublished
                ? "fill-amber-500 stroke-background"
                : node.status === "IN_PROGRESS"
                  ? "fill-indigo-500 stroke-background"
                  : "fill-cyan-500 stroke-background"
            }
            strokeWidth={1.75}
          />
          <text
            x={MEDALLION_R - 3}
            y={-MEDALLION_R + 7.2}
            textAnchor="middle"
            className="fill-white font-mono text-[8.5px] font-bold"
          >
            {!node.isPublished
              ? "D"
              : node.status === "IN_PROGRESS"
                ? node.solvedCount
                : "+"}
          </text>
        </g>
      )}

      <text
        x={0}
        y={MEDALLION_R + 17}
        textAnchor="middle"
        style={{ paintOrder: "stroke" }}
        strokeWidth={4.5}
        strokeLinejoin="round"
        className={`stroke-background text-[11px] font-semibold dark:stroke-[#07080d] ${
          isSelected ? "fill-indigo-400" : "fill-foreground"
        }`}
      >
        {line1}
      </text>
      {line2 && (
        <text
          x={0}
          y={MEDALLION_R + 30}
          textAnchor="middle"
          style={{ paintOrder: "stroke" }}
          strokeWidth={4.5}
          strokeLinejoin="round"
          className={`stroke-background text-[11px] font-semibold dark:stroke-[#07080d] ${
            isSelected ? "fill-indigo-400" : "fill-foreground"
          }`}
        >
          {line2}
        </text>
      )}

      {proximity && (
        <text
          x={0}
          y={proximityY}
          textAnchor="middle"
          style={{ paintOrder: "stroke" }}
          strokeWidth={3.5}
          strokeLinejoin="round"
          className={`stroke-background font-mono text-[9.5px] dark:stroke-[#07080d] ${
            isAlmostReady
              ? "fill-amber-400 font-semibold"
              : "fill-muted-foreground/80"
          }`}
        >
          {isAlmostReady ? `Almost Ready · ${proximity.label}` : proximity.label}
        </text>
      )}

      {editMode && (
        <g
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onStartConnect()
          }}
          className="cursor-pointer"
        >
          <circle
            cx={MEDALLION_R + 4}
            cy={0}
            r={6.5}
            strokeWidth={2}
            className={
              isWiringSource
                ? "fill-indigo-500 stroke-background"
                : "fill-background stroke-indigo-500 hover:fill-indigo-500"
            }
          />
          <title>Connect prerequisite edge from {node.title}</title>
        </g>
      )}
    </g>
  )
}
