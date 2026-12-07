import {
  Link2,
  Maximize2,
  Orbit,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  formatRelativeSyncTime,
  GOAL_LENSES,
  type GoalLensId,
} from "@/lib/skill-tree-routing"

export interface SkillTreeControlsProps {
  masteredCount: number
  totalNodes: number
  completionPct: number
  search: string
  onSearchChange: (value: string) => void
  goalLens: GoalLensId
  onGoalLensChange: (value: GoalLensId) => void
  categoryFilter: string
  onCategoryFilterChange: (value: string) => void
  categories: string[]
  editMode: boolean
  canEditCurriculum: boolean
  physicsEnabled: boolean
  onTogglePhysics: () => void
  hasPersonalCustomization: boolean
  onResetPersonalLayout: () => void
  zoom: number
  onZoomBy: (delta: number) => void
  onFitView: () => void
  refreshing: boolean
  onRefresh: () => void
  onToggleEditMode: () => void
  cfHandle: string | null
  leetcodeHandle: string | null
  cfLastSyncedAt: string | null
  onOpenJudgeSetup?: () => void
}

export function SkillTreeControls({
  masteredCount,
  totalNodes,
  completionPct,
  search,
  onSearchChange,
  goalLens,
  onGoalLensChange,
  categoryFilter,
  onCategoryFilterChange,
  categories,
  editMode,
  canEditCurriculum,
  physicsEnabled,
  onTogglePhysics,
  hasPersonalCustomization,
  onResetPersonalLayout,
  zoom,
  onZoomBy,
  onFitView,
  refreshing,
  onRefresh,
  onToggleEditMode,
  cfHandle,
  leetcodeHandle,
  cfLastSyncedAt,
  onOpenJudgeSetup,
}: SkillTreeControlsProps) {
  const hasAnyJudge = Boolean(cfHandle || leetcodeHandle)

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/90 px-3.5 py-2.5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-lg border border-border/80 bg-muted/25 px-2.5 py-1">
          <span className="font-mono text-[11px] font-semibold">
            {masteredCount}/{totalNodes} Mastered
          </span>
          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:w-20">
            <div
              className="h-full rounded-full bg-emerald-500 transition-[width]"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <span className="font-mono text-[10px] text-muted-foreground">
            {completionPct}%
          </span>
        </div>

        <div className="relative w-40 sm:w-48">
          <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Find topic..."
            className="h-7 pl-8 text-xs"
          />
        </div>

        <Select
          value={goalLens}
          onValueChange={(v) => onGoalLensChange(v as GoalLensId)}
        >
          <SelectTrigger
            aria-label="Select goal study lens"
            className="h-7 w-36 font-mono text-[11px]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {GOAL_LENSES.map((lens) => (
              <SelectItem key={lens.id} value={lens.id} className="text-xs">
                {lens.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={categoryFilter} onValueChange={onCategoryFilterChange}>
          <SelectTrigger
            aria-label="Filter topics by category"
            className="h-7 w-32 font-mono text-[11px]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {categories.map((cat) => (
              <SelectItem key={cat} value={cat} className="text-xs">
                {cat === "ALL" ? "All Tracks" : cat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {onOpenJudgeSetup && !editMode && (
          <Button
            type="button"
            size="sm"
            variant={hasAnyJudge ? "outline" : "default"}
            onClick={onOpenJudgeSetup}
            title={
              hasAnyJudge
                ? `Linked handles — ${formatRelativeSyncTime(cfLastSyncedAt)}`
                : "Link your Codeforces / LeetCode handles to enable auto-verification"
            }
            className="h-7 gap-1.5 px-2.5 text-xs"
          >
            <Link2 className="size-3" />
            <span>
              {hasAnyJudge
                ? cfHandle
                  ? `CF: ${cfHandle}`
                  : `LC: ${leetcodeHandle}`
                : "Link Judges"}
            </span>
            {cfHandle && (
              <span className="hidden font-mono text-[10px] text-muted-foreground xl:inline">
                · {formatRelativeSyncTime(cfLastSyncedAt)}
              </span>
            )}
          </Button>
        )}

        {!editMode && (
          <>
            <Button
              type="button"
              size="sm"
              variant={physicsEnabled ? "secondary" : "outline"}
              onClick={onTogglePhysics}
              title={
                physicsEnabled
                  ? "Live spring physics active while dragging nodes"
                  : "Fixed drag mode (neighbors stay stationary)"
              }
              className="h-7 gap-1 px-2 text-xs"
            >
              <Orbit className="size-3" />
              <span className="hidden sm:inline">
                {physicsEnabled ? "Physics On" : "Fixed Drag"}
              </span>
            </Button>

            {hasPersonalCustomization && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onResetPersonalLayout}
                title="Reset custom node arrangement back to constellation"
                className="h-7 gap-1 px-2 text-xs"
              >
                <RotateCcw className="size-3" />
                <span>Reset Layout</span>
              </Button>
            )}
          </>
        )}

        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          title="Zoom out"
          onClick={() => onZoomBy(-0.1)}
        >
          <ZoomOut className="size-3.5" />
        </Button>
        <span className="w-10 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          title="Zoom in"
          onClick={() => onZoomBy(0.1)}
        >
          <ZoomIn className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-xs"
          onClick={onFitView}
        >
          <Maximize2 className="size-3" />
          <span>Fit Map</span>
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          disabled={refreshing}
          onClick={onRefresh}
          title="Refresh Skill Map"
        >
          <RefreshCw
            className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
          />
        </Button>

        {canEditCurriculum && (
          <>
            <div className="mx-0.5 h-4 w-px bg-border" />
            <Button
              type="button"
              size="sm"
              variant={editMode ? "default" : "outline"}
              className="h-7 gap-1 px-2.5 text-xs"
              onClick={onToggleEditMode}
            >
              <Pencil className="size-3" />
              <span>{editMode ? "Done Editing" : "Edit Map"}</span>
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
