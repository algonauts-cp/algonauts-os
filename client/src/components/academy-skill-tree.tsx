import { useEffect, useMemo, useRef, useState } from "react"
import {
  AlertCircle,
  ArrowRight,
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
  Maximize2,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Unlock,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { SkillNodeCreateDialog } from "@/components/skill-node-create-dialog"
import { SkillNodeEditorPanel } from "@/components/skill-node-editor-panel"
import { SkillSkipTestDialog } from "@/components/skill-skip-test-dialog"
import { SkillTopicStudyView } from "@/components/skill-topic-study-view"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  type AcademySkillTreeResponse,
  ApiError,
  createSkillEdge,
  createSkillNode,
  type CreateSkillNodeInput,
  deleteSkillEdge,
  deleteSkillNode,
  getAcademySkillTree,
  resetSkillTreeToDefaults,
  saveSkillTreeLayout,
  type SkillNodeProgressStatus,
  type SkillTreeNodeRecord,
  type SkillTreeProblemRecord,
  toggleSkillProblemCompletion,
  unlockSkillNode,
  updateSkillNode,
  type UpdateSkillNodeInput,
  verifySkillNodeProblems,
} from "@/lib/api"
import { computeAutoDagLayout } from "@/lib/skill-tree-editor"
import {
  buildCleanEdgePaths,
  GAME_NODE_H,
  GAME_NODE_W,
  MEDALLION_CX_OFFSET,
  MEDALLION_CY_OFFSET,
  MEDALLION_R,
} from "@/lib/skill-tree-routing"

interface AcademySkillTreeViewProps {
  externalTree?: AcademySkillTreeResponse | null
  externalLoading?: boolean
  externalError?: string | null
  onExternalTreeChange?: (tree: AcademySkillTreeResponse) => void
  onExternalReload?: () => void
  activeStudyNodeId?: string | null
  onActiveStudyNodeChange?: (nodeId: string | null) => void
}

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

function isNodeMastered(status: SkillNodeProgressStatus): boolean {
  return status === "COMPLETED" || status === "SKIPPED_BY_TEST"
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

export function AcademySkillTreeView({
  externalTree,
  externalLoading,
  externalError,
  onExternalTreeChange,
  onExternalReload,
  activeStudyNodeId,
  onActiveStudyNodeChange,
}: AcademySkillTreeViewProps) {
  const isControlled = externalTree !== undefined

  const [localTree, setLocalTree] = useState<AcademySkillTreeResponse | null>(
    null,
  )
  const [localLoading, setLocalLoading] = useState(!isControlled)
  const [refreshing, setRefreshing] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)
  const [localStudyNodeId, setLocalStudyNodeId] = useState<string | null>(null)

  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL")
  const [zoom, setZoom] = useState<number>(0.78)

  const [unlockingNodeId, setUnlockingNodeId] = useState<string | null>(null)
  const [verifyingNodeId, setVerifyingNodeId] = useState<string | null>(null)
  const [togglingProblemId, setTogglingProblemId] = useState<string | null>(
    null,
  )

  const [banner, setBanner] = useState<{
    type: "success" | "warning" | "error"
    message: string
  } | null>(null)

  const [editMode, setEditMode] = useState(false)
  const [editorBusy, setEditorBusy] = useState(false)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [skipDialogOpenForNode, setSkipDialogOpenForNode] = useState<{
    id: string
    title: string
  } | null>(null)
  const [connectingFromNodeId, setConnectingFromNodeId] = useState<
    string | null
  >(null)
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null)
  const [dragNodePreview, setDragNodePreview] = useState<{
    nodeId: string
    posX: number
    posY: number
  } | null>(null)

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const hasAutoFittedRef = useRef(false)
  const nodeDragRef = useRef<{
    nodeId: string
    startClientX: number
    startClientY: number
    origX: number
    origY: number
    moved: boolean
  } | null>(null)
  const dragStateRef = useRef<{
    dragging: boolean
    moved: boolean
    startX: number
    startY: number
    scrollLeft: number
    scrollTop: number
  }>({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  })

  const tree = isControlled ? externalTree : localTree
  const loading = isControlled ? Boolean(externalLoading) : localLoading
  const studyNodeId =
    activeStudyNodeId !== undefined ? activeStudyNodeId : localStudyNodeId

  const applyTreeUpdate = (next: AcademySkillTreeResponse) => {
    if (isControlled) {
      onExternalTreeChange?.(next)
    } else {
      setLocalTree(next)
    }
  }

  const triggerReload = () => {
    if (isControlled) {
      onExternalReload?.()
    } else {
      setRefreshing(true)
      setLocalLoading(tree === null)
      setBanner(null)
      setReloadSeq((s) => s + 1)
    }
  }

  const openStudyNode = (nodeId: string | null) => {
    if (onActiveStudyNodeChange) {
      onActiveStudyNodeChange(nodeId)
    } else {
      setLocalStudyNodeId(nodeId)
    }
  }

  useEffect(() => {
    if (isControlled) return
    const controller = new AbortController()
    getAcademySkillTree(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setLocalTree(res)
        setLocalLoading(false)
        setRefreshing(false)
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setBanner({
            type: "error",
            message:
              err instanceof ApiError
                ? err.message
                : "Could not load Academy Skill Tree.",
          })
          setLocalLoading(false)
          setRefreshing(false)
        }
      })
    return () => controller.abort()
  }, [isControlled, reloadSeq])

  const canvasMetrics = useMemo(() => {
    const nodes = tree?.nodes ?? []
    let maxX = 1280
    let maxY = 660
    for (const n of nodes) {
      const px =
        dragNodePreview?.nodeId === n.id ? dragNodePreview.posX : n.posX
      const py =
        dragNodePreview?.nodeId === n.id ? dragNodePreview.posY : n.posY
      maxX = Math.max(maxX, px + GAME_NODE_W + 100)
      maxY = Math.max(maxY, py + GAME_NODE_H + 90)
    }
    return { width: maxX, height: maxY }
  }, [tree?.nodes, dragNodePreview])

  useEffect(() => {
    const el = viewportRef.current
    if (!el || !tree || hasAutoFittedRef.current) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect || rect.width < 240 || hasAutoFittedRef.current) return
      hasAutoFittedRef.current = true
      const fitX = (rect.width - 36) / canvasMetrics.width
      const fitY = (rect.height - 36) / canvasMetrics.height
      const computed = Math.max(
        0.48,
        Math.min(0.95, +Math.min(fitX, fitY).toFixed(2)),
      )
      setZoom(computed)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [tree, canvasMetrics.width, canvasMetrics.height])

  const nodeMap = useMemo(() => {
    const map = new Map<string, SkillTreeNodeRecord>()
    for (const node of tree?.nodes ?? []) {
      map.set(node.id, node)
    }
    return map
  }, [tree?.nodes])

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const node of tree?.nodes ?? []) {
      set.add(node.category)
    }
    return ["ALL", ...Array.from(set)]
  }, [tree?.nodes])

  const selectedNode = useMemo(() => {
    if (!tree || !selectedNodeId) return null
    return nodeMap.get(selectedNodeId) ?? null
  }, [tree, selectedNodeId, nodeMap])

  const studyNode = useMemo(() => {
    if (!tree || !studyNodeId) return null
    return nodeMap.get(studyNodeId) ?? null
  }, [tree, studyNodeId, nodeMap])

  const matchingNodeIds = useMemo(() => {
    const q = search.trim().toLowerCase()
    const set = new Set<string>()
    for (const node of tree?.nodes ?? []) {
      const catOk =
        categoryFilter === "ALL" || node.category === categoryFilter
      const queryOk =
        !q ||
        node.title.toLowerCase().includes(q) ||
        (node.summary ?? "").toLowerCase().includes(q) ||
        node.problems.some((p) => p.title.toLowerCase().includes(q))
      if (catOk && queryOk) set.add(node.id)
    }
    return set
  }, [tree?.nodes, search, categoryFilter])

  const routedEdgesMap = useMemo(() => {
    if (!tree) return new Map()
    return buildCleanEdgePaths(tree.edges, tree.nodes, (node) =>
      dragNodePreview?.nodeId === node.id
        ? { posX: dragNodePreview.posX, posY: dragNodePreview.posY }
        : { posX: node.posX, posY: node.posY },
    )
  }, [tree, dragNodePreview])

  const handleFitView = () => {
    const el = viewportRef.current
    if (!el) {
      setZoom(0.68)
      return
    }
    const fitX = (el.clientWidth - 36) / canvasMetrics.width
    const fitY = (el.clientHeight - 36) / canvasMetrics.height
    const nextZoom = Math.max(0.45, Math.min(1.0, +Math.min(fitX, fitY).toFixed(2)))
    setZoom(nextZoom)
    el.scrollTo({ left: 0, top: 0, behavior: "smooth" })
  }

  const runEditorMutation = async (
    action: () => Promise<AcademySkillTreeResponse>,
    successMessage?: string,
    after?: (next: AcademySkillTreeResponse) => void,
  ) => {
    setEditorBusy(true)
    setBanner(null)
    try {
      const next = await action()
      applyTreeUpdate(next)
      setSelectedNodeId((prev) =>
        prev && next.nodes.some((n) => n.id === prev) ? prev : null,
      )
      after?.(next)
      if (successMessage) {
        setBanner({ type: "success", message: successMessage })
      }
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Skill tree update failed.",
      })
    } finally {
      setEditorBusy(false)
      setDragNodePreview(null)
    }
  }

  const handleCreateNode = async (input: CreateSkillNodeInput) => {
    const prevIds = new Set((tree?.nodes ?? []).map((n) => n.id))
    await runEditorMutation(
      () => createSkillNode(input),
      `Added topic "${input.title}".`,
      (next) => {
        setCreateDialogOpen(false)
        const created = next.nodes.find((n) => !prevIds.has(n.id))
        if (created) setSelectedNodeId(created.id)
      },
    )
  }

  const handleSaveNode = async (
    nodeId: string,
    input: UpdateSkillNodeInput,
  ) => {
    await runEditorMutation(
      () => updateSkillNode(nodeId, input),
      "Saved topic node changes.",
    )
  }

  const handleDeleteNode = async (nodeId: string) => {
    const title = nodeMap.get(nodeId)?.title ?? "topic node"
    await runEditorMutation(
      () => deleteSkillNode(nodeId),
      `Deleted "${title}" from the Skill Tree.`,
    )
  }

  const handleCreateEdge = async (fromNodeId: string, toNodeId: string) => {
    const fromTitle = nodeMap.get(fromNodeId)?.title ?? "source"
    const toTitle = nodeMap.get(toNodeId)?.title ?? "target"
    await runEditorMutation(
      () => createSkillEdge({ fromNodeId, toNodeId }),
      `Connected prerequisite: ${fromTitle} -> ${toTitle}.`,
    )
  }

  const handleDeleteEdge = async (edgeId: string) => {
    await runEditorMutation(
      () => deleteSkillEdge(edgeId),
      "Removed prerequisite connection.",
    )
  }

  const handleAutoLayout = async () => {
    if (!tree || tree.nodes.length === 0) return
    const positions = computeAutoDagLayout(tree.nodes, tree.edges)
    await runEditorMutation(
      () => saveSkillTreeLayout(positions),
      "Arranged Skill Tree tiers into clean grid corridors.",
    )
  }

  const handleRestoreDefaults = async () => {
    await runEditorMutation(
      () => resetSkillTreeToDefaults("MERGE_MISSING"),
      "Restored missing default Algonauts CP topics.",
    )
  }

  const getNodeCoords = (node: SkillTreeNodeRecord) =>
    dragNodePreview?.nodeId === node.id
      ? { posX: dragNodePreview.posX, posY: dragNodePreview.posY }
      : { posX: node.posX, posY: node.posY }

  const handleSelectNode = (nodeId: string) => {
    if (dragStateRef.current.moved) return
    if (editMode && connectingFromNodeId) {
      if (connectingFromNodeId === nodeId) {
        setConnectingFromNodeId(null)
        return
      }
      const sourceId = connectingFromNodeId
      setConnectingFromNodeId(null)
      void handleCreateEdge(sourceId, nodeId)
    }
    setSelectedNodeId(nodeId)
  }

  const handleUnlockNode = async (nodeId: string) => {
    setUnlockingNodeId(nodeId)
    setBanner(null)
    try {
      const next = await unlockSkillNode(nodeId)
      applyTreeUpdate(next)
      const unlockedTitle = nodeMap.get(nodeId)?.title ?? "Topic"
      setBanner({
        type: "success",
        message: `"${unlockedTitle}" unlocked and pinned to your Active Learning sidebar!`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not unlock topic right now.",
      })
    } finally {
      setUnlockingNodeId(null)
    }
  }

  const handleVerifyNode = async (nodeId: string) => {
    setVerifyingNodeId(nodeId)
    setBanner(null)
    try {
      const next = await verifySkillNodeProblems(nodeId)
      applyTreeUpdate(next)
      if (next.verification) {
        setBanner({
          type:
            next.verification.verifiedCount > 0 ? "success" : "warning",
          message: next.verification.message,
        })
      }
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Verification check failed right now.",
      })
    } finally {
      setVerifyingNodeId(null)
    }
  }

  const handleToggleProblem = async (
    problem: SkillTreeProblemRecord,
    nextCompleted: boolean,
    submissionUrl?: string | null,
  ) => {
    setTogglingProblemId(problem.id)
    setBanner(null)
    try {
      const proof = submissionUrl?.trim() || null
      const next = await toggleSkillProblemCompletion(problem.id, {
        completed: nextCompleted,
        ...(proof ? { submissionUrl: proof } : {}),
      })
      applyTreeUpdate(next)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not update problem completion.",
      })
    } finally {
      setTogglingProblemId(null)
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-card p-12 text-center font-mono text-xs text-muted-foreground">
        Initializing Algonauts Academy Skill Map...
      </div>
    )
  }

  const effectiveError = externalError ?? banner?.message

  if (!tree) {
    return (
      <div className="space-y-3 rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
        <div className="flex flex-col items-center gap-2">
          <AlertCircle className="size-5 text-destructive" />
          <p className="font-medium text-foreground">
            Could not load Skill Tree curriculum.
          </p>
          {effectiveError && (
            <p className="max-w-md font-mono text-[11px] text-destructive">
              {effectiveError}
            </p>
          )}
        </div>
        <div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs"
            onClick={triggerReload}
          >
            <RefreshCw className="size-3.5" />
            <span>Retry Loading Skill Tree</span>
          </Button>
        </div>
      </div>
    )
  }

  if (studyNode) {
    return (
      <>
        {banner && (
          <div
            role={banner.type === "error" ? "alert" : "status"}
            className={`mx-auto mb-4 flex max-w-4xl items-start justify-between gap-2 rounded-lg border p-3 text-xs ${
              banner.type === "error"
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : banner.type === "warning"
                  ? "border-amber-500/40 bg-amber-500/10 text-foreground"
                  : "border-emerald-500/35 bg-emerald-500/10 text-foreground"
            }`}
          >
            <span>{banner.message}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
            >
              Dismiss
            </button>
          </div>
        )}

        <SkillTopicStudyView
          node={studyNode}
          nodeMap={nodeMap}
          verifyingNodeId={verifyingNodeId}
          togglingProblemId={togglingProblemId}
          unlockingNodeId={unlockingNodeId}
          onBackToMap={() => openStudyNode(null)}
          onSelectTopic={(id) => {
            openStudyNode(id)
            setSelectedNodeId(id)
          }}
          onUnlockNode={handleUnlockNode}
          onVerifyNode={handleVerifyNode}
          onToggleProblem={handleToggleProblem}
          onOpenSkipTest={(node) =>
            setSkipDialogOpenForNode({ id: node.id, title: node.title })
          }
        />

        {skipDialogOpenForNode && (
          <SkillSkipTestDialog
            open={Boolean(skipDialogOpenForNode)}
            onOpenChange={(isOpen) => {
              if (!isOpen) setSkipDialogOpenForNode(null)
            }}
            nodeId={skipDialogOpenForNode.id}
            nodeTitle={skipDialogOpenForNode.title}
            onTreeUpdated={(nextTree) => {
              applyTreeUpdate(nextTree)
              const updated = nextTree.nodes.find(
                (n) => n.id === skipDialogOpenForNode.id,
              )
              if (updated?.status === "SKIPPED_BY_TEST") {
                setBanner({
                  type: "success",
                  message: `Bypassed "${updated.title}" via Skip Test — downstream topics are ready!`,
                })
              }
            }}
          />
        )}
      </>
    )
  }

  const focusNodeId = hoveredNodeId ?? selectedNodeId

  return (
    <div
      className="space-y-3"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          if (connectingFromNodeId) setConnectingFromNodeId(null)
          else if (selectedNodeId && !editMode) setSelectedNodeId(null)
        }
      }}
    >
      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : banner.type === "warning"
                ? "border-amber-500/40 bg-amber-500/10 text-foreground"
                : "border-emerald-500/35 bg-emerald-500/10 text-foreground"
          }`}
        >
          <span>{banner.message}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Slim Game HUD & Controls */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/90 px-3.5 py-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-border/80 bg-muted/25 px-2.5 py-1">
            <span className="font-mono text-[11px] font-semibold">
              {tree.summary.masteredCount}/{tree.summary.totalNodes} Mastered
            </span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width]"
                style={{ width: `${tree.summary.completionPct}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-muted-foreground">
              {tree.summary.completionPct}%
            </span>
          </div>

          <div className="relative w-48 sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find topic..."
              className="h-7 pl-8 text-xs"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter topics by category"
            className="h-7 rounded-md border border-border bg-background px-2 font-mono text-[11px] text-foreground outline-none"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "ALL" ? "All Tracks" : cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            title="Zoom out"
            onClick={() =>
              setZoom((z) => Math.max(0.42, +(z - 0.1).toFixed(2)))
            }
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <span className="w-11 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            title="Zoom in"
            onClick={() =>
              setZoom((z) => Math.min(1.3, +(z + 0.1).toFixed(2)))
            }
          >
            <ZoomIn className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            onClick={handleFitView}
          >
            <Maximize2 className="size-3" />
            <span>Fit Map</span>
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            disabled={refreshing}
            onClick={triggerReload}
            title="Refresh Skill Map"
          >
            <RefreshCw
              className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
          </Button>

          {tree.canEditCurriculum && (
            <>
              <div className="mx-1 h-4 w-px bg-border" />
              <Button
                type="button"
                size="sm"
                variant={editMode ? "default" : "outline"}
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={() => {
                  setEditMode((v) => !v)
                  setConnectingFromNodeId(null)
                  setHoveredEdgeId(null)
                }}
              >
                <Pencil className="size-3" />
                <span>{editMode ? "Done Editing" : "Edit Map"}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {tree.canEditCurriculum && editMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-500/35 bg-indigo-500/[0.06] px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={editorBusy}
              onClick={() => setCreateDialogOpen(true)}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <Plus className="size-3.5" />
              <span>Add Topic</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={editorBusy || tree.nodes.length === 0}
              onClick={() => void handleAutoLayout()}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <Network className="size-3.5" />
              <span>Auto-Layout</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={editorBusy}
              onClick={() => void handleRestoreDefaults()}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <RotateCcw className="size-3.5" />
              <span>Restore Seed</span>
            </Button>
          </div>

          <div className="font-mono text-[11px] text-muted-foreground">
            {connectingFromNodeId ? (
              <div className="flex items-center gap-2 rounded-md border border-indigo-500/50 bg-background px-2.5 py-0.5 text-foreground">
                <span>
                  Click destination node to require{" "}
                  <strong>
                    {nodeMap.get(connectingFromNodeId)?.title ?? "Source"}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setConnectingFromNodeId(null)}
                  className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              </div>
            ) : (
              <span>
                Drag medallions · Click port ● to connect · Click path × to
                disconnect
              </span>
            )}
          </div>
        </div>
      )}

      {/* Full-Viewport Game Map + Floating Overlay Card / Edit Drawer */}
      <div className="relative overflow-hidden rounded-xl border border-border bg-card">
        <div
          ref={viewportRef}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault()
              const delta = e.deltaY > 0 ? -0.06 : 0.06
              setZoom((z) =>
                Math.min(1.3, Math.max(0.42, +(z + delta).toFixed(2))),
              )
            }
          }}
          onPointerDown={(e) => {
            if (
              e.target instanceof Element &&
              (e.target.closest("[data-skill-node='true']") ||
                e.target.closest("[data-skill-edge='true']"))
            ) {
              return
            }
            const el = viewportRef.current
            if (!el) return
            dragStateRef.current = {
              dragging: true,
              moved: false,
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: el.scrollLeft,
              scrollTop: el.scrollTop,
            }
          }}
          onPointerMove={(e) => {
            const activeNodeDrag = nodeDragRef.current
            if (activeNodeDrag && editMode) {
              const dx = (e.clientX - activeNodeDrag.startClientX) / zoom
              const dy = (e.clientY - activeNodeDrag.startClientY) / zoom
              if (Math.hypot(dx, dy) > 4) {
                activeNodeDrag.moved = true
              }
              const posX = Math.max(
                20,
                Math.round((activeNodeDrag.origX + dx) / 10) * 10,
              )
              const posY = Math.max(
                20,
                Math.round((activeNodeDrag.origY + dy) / 10) * 10,
              )
              setDragNodePreview({
                nodeId: activeNodeDrag.nodeId,
                posX,
                posY,
              })
              return
            }

            const el = viewportRef.current
            const st = dragStateRef.current
            if (!el || !st.dragging) return
            const dx = e.clientX - st.startX
            const dy = e.clientY - st.startY
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
              st.moved = true
            }
            el.scrollLeft = st.scrollLeft - dx
            el.scrollTop = st.scrollTop - dy
          }}
          onPointerUp={() => {
            const activeNodeDrag = nodeDragRef.current
            nodeDragRef.current = null
            if (activeNodeDrag && editMode) {
              const preview = dragNodePreview
              if (
                activeNodeDrag.moved &&
                preview &&
                preview.nodeId === activeNodeDrag.nodeId &&
                (preview.posX !== activeNodeDrag.origX ||
                  preview.posY !== activeNodeDrag.origY)
              ) {
                dragStateRef.current.moved = true
                void runEditorMutation(() =>
                  updateSkillNode(preview.nodeId, {
                    posX: preview.posX,
                    posY: preview.posY,
                  }),
                )
              } else {
                setDragNodePreview(null)
              }
            }

            dragStateRef.current.dragging = false
            window.setTimeout(() => {
              dragStateRef.current.moved = false
            }, 40)
          }}
          onPointerLeave={() => {
            dragStateRef.current.dragging = false
            nodeDragRef.current = null
            setDragNodePreview(null)
          }}
          className="h-[calc(100vh-12.5rem)] min-h-[520px] w-full cursor-grab overflow-auto bg-background bg-dot-grid active:cursor-grabbing dark:bg-[#07080d]"
        >
          <svg
            width={Math.round(canvasMetrics.width * zoom)}
            height={Math.round(canvasMetrics.height * zoom)}
            viewBox={`0 0 ${canvasMetrics.width} ${canvasMetrics.height}`}
            role="img"
            aria-label="Algonauts Academy Interactive Skill Map"
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !dragStateRef.current.moved &&
                !editMode
              ) {
                setSelectedNodeId(null)
              }
            }}
            className="select-none"
          >
            <defs>
              <marker
                id="gm-arrow-ambient"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto"
              >
                <path
                  d="M 0 1.5 L 8 5 L 0 8.5 z"
                  className="fill-muted-foreground/70"
                />
              </marker>
              <marker
                id="gm-arrow-mastered"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path
                  d="M 0 1.5 L 8 5 L 0 8.5 z"
                  className="fill-emerald-500"
                />
              </marker>
              <marker
                id="gm-arrow-focus"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6.5"
                markerHeight="6.5"
                orient="auto"
              >
                <path
                  d="M 0 1.5 L 8 5 L 0 8.5 z"
                  className="fill-indigo-400"
                />
              </marker>
            </defs>

            {/* Layer 1: Obstacle-Free Orthogonal Circuit Paths */}
            {tree.edges.map((edge) => {
              const routed = routedEdgesMap.get(edge.id)
              const fromNode = nodeMap.get(edge.fromNodeId)
              const toNode = nodeMap.get(edge.toNodeId)
              if (!routed || !fromNode || !toNode) return null

              const touchesFocus =
                focusNodeId !== null &&
                (focusNodeId === fromNode.id || focusNodeId === toNode.id)
              const isEdgeHovered = editMode && hoveredEdgeId === edge.id
              const parentMastered = isNodeMastered(fromNode.status)
              const bothMastered =
                parentMastered && isNodeMastered(toNode.status)

              const opacity = isEdgeHovered
                ? 1
                : focusNodeId
                  ? touchesFocus
                    ? 0.95
                    : 0.09
                  : editMode
                    ? 0.55
                    : parentMastered
                      ? 0.6
                      : 0.24

              return (
                <g
                  key={edge.id}
                  data-skill-edge="true"
                  opacity={opacity}
                  onMouseEnter={() => {
                    if (editMode) setHoveredEdgeId(edge.id)
                  }}
                  onMouseLeave={() => {
                    if (hoveredEdgeId === edge.id) setHoveredEdgeId(null)
                  }}
                >
                  <path
                    d={routed.d}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={
                      isEdgeHovered
                        ? 3
                        : touchesFocus
                          ? 2.4
                          : bothMastered
                            ? 2
                            : 1.4
                    }
                    strokeDasharray={
                      parentMastered || touchesFocus ? undefined : "5 5"
                    }
                    className={
                      isEdgeHovered
                        ? "stroke-destructive"
                        : touchesFocus
                          ? parentMastered
                            ? "stroke-emerald-400"
                            : "stroke-indigo-400"
                          : bothMastered
                            ? "stroke-emerald-500"
                            : "stroke-muted-foreground"
                    }
                    markerEnd={
                      touchesFocus
                        ? parentMastered
                          ? "url(#gm-arrow-mastered)"
                          : "url(#gm-arrow-focus)"
                        : bothMastered
                          ? "url(#gm-arrow-mastered)"
                          : "url(#gm-arrow-ambient)"
                    }
                  />

                  {editMode && (
                    <>
                      <path
                        d={routed.d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={16}
                        className="cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation()
                          if (!editorBusy) void handleDeleteEdge(edge.id)
                        }}
                      />
                      {(isEdgeHovered || touchesFocus) && (
                        <g
                          onClick={(e) => {
                            e.stopPropagation()
                            if (!editorBusy) void handleDeleteEdge(edge.id)
                          }}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={routed.midpoint.x}
                            cy={routed.midpoint.y}
                            r={9}
                            className="fill-background stroke-destructive"
                            strokeWidth={1.5}
                          />
                          <text
                            x={routed.midpoint.x}
                            y={routed.midpoint.y + 3.5}
                            textAnchor="middle"
                            className="fill-destructive font-mono text-[11px] font-bold"
                          >
                            ×
                          </text>
                        </g>
                      )}
                    </>
                  )}
                </g>
              )
            })}

            {/* Layer 2: Game Medallion Nodes */}
            {tree.nodes.map((node) => {
              const { posX: nx, posY: ny } = getNodeCoords(node)
              const cx = nx + MEDALLION_CX_OFFSET
              const cy = ny + MEDALLION_CY_OFFSET
              const isSelected = selectedNodeId === node.id
              const isHovered = hoveredNodeId === node.id
              const isWiringSource =
                editMode && connectingFromNodeId === node.id
              const isDimmed = !matchingNodeIds.has(node.id)
              const [line1, line2] = wrapMedallionLabel(node.title)

              const target = Math.max(
                1,
                node.requiredTarget || node.problems.length,
              )
              const pct =
                node.status === "COMPLETED" ||
                node.status === "SKIPPED_BY_TEST"
                  ? 1
                  : node.problems.length > 0
                    ? Math.min(1, node.solvedCount / target)
                    : node.status === "IN_PROGRESS"
                      ? 0.25
                      : 0

              const circumference = 2 * Math.PI * (MEDALLION_R + 4)
              const dashOffset = circumference * (1 - pct)

              const discClass = isWiringSource
                ? "fill-indigo-600/25 stroke-indigo-400"
                : node.status === "COMPLETED"
                  ? "fill-emerald-500/20 stroke-emerald-500"
                  : node.status === "SKIPPED_BY_TEST"
                    ? "fill-amber-500/20 stroke-amber-400"
                    : node.status === "IN_PROGRESS"
                      ? "fill-indigo-500/25 stroke-indigo-400"
                      : node.status === "UNLOCKED"
                        ? "fill-card stroke-cyan-400"
                        : "fill-card/75 stroke-border"

              const iconColorClass =
                node.status === "COMPLETED"
                  ? "text-emerald-400"
                  : node.status === "SKIPPED_BY_TEST"
                    ? "text-amber-400"
                    : node.status === "IN_PROGRESS"
                      ? "text-indigo-400"
                      : node.status === "UNLOCKED"
                        ? "text-cyan-400"
                        : "text-muted-foreground/60"

              const ringStrokeClass =
                node.status === "COMPLETED"
                  ? "stroke-emerald-400"
                  : node.status === "SKIPPED_BY_TEST"
                    ? "stroke-amber-400"
                    : "stroke-indigo-400"

              return (
                <g
                  key={node.id}
                  data-skill-node="true"
                  opacity={
                    isDimmed
                      ? 0.2
                      : node.status === "LOCKED" && !isSelected && !isHovered
                        ? 0.65
                        : 1
                  }
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => {
                    if (hoveredNodeId === node.id) setHoveredNodeId(null)
                  }}
                  onPointerDown={(e) => {
                    if (!editMode || connectingFromNodeId || editorBusy) return
                    e.stopPropagation()
                    nodeDragRef.current = {
                      nodeId: node.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: node.posX,
                      origY: node.posY,
                      moved: false,
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleSelectNode(node.id)
                  }}
                  className={
                    editMode
                      ? connectingFromNodeId
                        ? "cursor-crosshair"
                        : "cursor-move"
                      : "cursor-pointer"
                  }
                >
                  {/* Selection / Ready Frontier Ambient Aura */}
                  {(isSelected ||
                    isHovered ||
                    isWiringSource ||
                    node.status === "UNLOCKED" ||
                    node.status === "IN_PROGRESS") && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={MEDALLION_R + 10}
                      fill="none"
                      strokeWidth={isSelected ? 2 : 1.25}
                      strokeDasharray={
                        node.status === "UNLOCKED" && !isSelected
                          ? "4 4"
                          : undefined
                      }
                      className={
                        isSelected
                          ? "stroke-indigo-400/80"
                          : node.status === "UNLOCKED"
                            ? "stroke-cyan-400/55"
                            : node.status === "IN_PROGRESS"
                              ? "stroke-indigo-400/45"
                              : "stroke-foreground/25"
                      }
                    />
                  )}

                  {/* Outer Progress Ring */}
                  {pct > 0 && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={MEDALLION_R + 4}
                      fill="none"
                      strokeWidth={2.5}
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      strokeLinecap="round"
                      transform={`rotate(-90 ${cx} ${cy})`}
                      className={ringStrokeClass}
                    />
                  )}

                  {/* Main Game Medallion Disc */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={MEDALLION_R}
                    strokeWidth={isSelected ? 2.5 : 1.75}
                    className={discClass}
                  />

                  {/* Centered Icon inside Medallion */}
                  <foreignObject
                    x={cx - 12}
                    y={cy - 12}
                    width={24}
                    height={24}
                    className="pointer-events-none"
                  >
                    <div className="flex size-6 items-center justify-center">
                      {renderCategoryIcon(
                        node.category,
                        node.status,
                        `size-5 ${iconColorClass}`,
                      )}
                    </div>
                  </foreignObject>

                  {/* Compact Corner Status Chip */}
                  {(node.status === "UNLOCKED" ||
                    node.status === "IN_PROGRESS" ||
                    !node.isPublished) && (
                    <g>
                      <circle
                        cx={cx + MEDALLION_R - 3}
                        cy={cy - MEDALLION_R + 5}
                        r={8}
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
                        x={cx + MEDALLION_R - 3}
                        y={cy - MEDALLION_R + 8.5}
                        textAnchor="middle"
                        className="fill-white font-mono text-[9px] font-bold"
                      >
                        {!node.isPublished
                          ? "D"
                          : node.status === "IN_PROGRESS"
                            ? node.solvedCount
                            : "+"}
                      </text>
                    </g>
                  )}

                  {/* Clean Label Underneath Medallion */}
                  <text
                    x={cx}
                    y={ny + 78}
                    textAnchor="middle"
                    className={`text-[11px] font-semibold ${
                      isSelected ? "fill-indigo-400" : "fill-foreground"
                    }`}
                  >
                    {line1}
                  </text>
                  {line2 && (
                    <text
                      x={cx}
                      y={ny + 92}
                      textAnchor="middle"
                      className={`text-[11px] font-semibold ${
                        isSelected ? "fill-indigo-400" : "fill-foreground"
                      }`}
                    >
                      {line2}
                    </text>
                  )}

                  {/* Edit Mode Output Connection Port */}
                  {editMode && (
                    <g
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        setConnectingFromNodeId((prev) =>
                          prev === node.id ? null : node.id,
                        )
                      }}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={cx + MEDALLION_R + 4}
                        cy={cy}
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
            })}
          </svg>
        </div>

        {/* Map Legend Pill (bottom-left) */}
        <div className="pointer-events-none absolute bottom-3 left-3 hidden flex-wrap items-center gap-3 rounded-lg border border-border/80 bg-background/85 px-3 py-1.5 font-mono text-[10px] text-muted-foreground backdrop-blur-md sm:flex">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-cyan-400" />
            Ready to Unlock
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-indigo-400" />
            Active Learning
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-500" />
            Mastered
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-amber-400" />
            Skipped via Test
          </span>
        </div>

        {/* Slim Floating Node Action Card (when a node is clicked, non-edit mode) */}
        {selectedNode && !editMode && (
          <div className="absolute right-3 bottom-3 z-20 w-[calc(100%-1.5rem)] max-w-xs rounded-xl border border-border bg-card/95 p-4 shadow-xl backdrop-blur-md sm:top-3 sm:bottom-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant={
                    selectedNode.status === "COMPLETED"
                      ? "emerald"
                      : selectedNode.status === "SKIPPED_BY_TEST"
                        ? "amber"
                        : selectedNode.status === "IN_PROGRESS" ||
                            selectedNode.status === "UNLOCKED"
                          ? "indigo"
                          : "outline"
                  }
                  className="font-mono text-[10px]"
                >
                  {selectedNode.status === "UNLOCKED"
                    ? "READY TO UNLOCK"
                    : selectedNode.status === "IN_PROGRESS"
                      ? "ACTIVE LEARNING"
                      : selectedNode.status.replaceAll("_", " ")}
                </Badge>
                <span className="font-mono text-[10px] text-muted-foreground">
                  T{selectedNode.tier} · {selectedNode.solvedCount}/
                  {selectedNode.requiredTarget || selectedNode.problems.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                aria-label="Close topic quick card"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>

            <div className="mt-2 space-y-1">
              <h3 className="text-sm font-semibold leading-snug">
                {selectedNode.title}
              </h3>
              {selectedNode.summary && (
                <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                  {selectedNode.summary}
                </p>
              )}
            </div>

            {selectedNode.status === "LOCKED" &&
              selectedNode.blockingPrerequisiteIds.length > 0 && (
                <div className="mt-3 space-y-1.5 rounded-lg border border-border/70 bg-muted/25 p-2.5">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    Unlock Prerequisites First:
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {selectedNode.blockingPrerequisiteIds.map((pid) => {
                      const parent = nodeMap.get(pid)
                      if (!parent) return null
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => setSelectedNodeId(pid)}
                          className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-[10px] hover:border-indigo-400"
                        >
                          <Lock className="size-2.5 text-muted-foreground" />
                          <span>{parent.title}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

            <div className="mt-3.5 flex flex-col gap-2">
              {selectedNode.status === "UNLOCKED" && (
                <Button
                  type="button"
                  size="sm"
                  disabled={unlockingNodeId === selectedNode.id}
                  onClick={() => void handleUnlockNode(selectedNode.id)}
                  className="w-full gap-1.5 text-xs"
                >
                  <Unlock className="size-3.5" />
                  <span>
                    {unlockingNodeId === selectedNode.id
                      ? "Unlocking..."
                      : "Unlock Topic to Sidebar"}
                  </span>
                </Button>
              )}

              {(selectedNode.status === "IN_PROGRESS" ||
                isNodeMastered(selectedNode.status) ||
                selectedNode.status === "UNLOCKED" ||
                selectedNode.status === "LOCKED") && (
                <Button
                  type="button"
                  size="sm"
                  variant={
                    selectedNode.status === "UNLOCKED" ? "outline" : "default"
                  }
                  onClick={() => openStudyNode(selectedNode.id)}
                  className="w-full justify-between text-xs"
                >
                  <span>
                    {selectedNode.status === "IN_PROGRESS"
                      ? "Open Study & Problems"
                      : isNodeMastered(selectedNode.status)
                        ? "Review Lesson & Solutions"
                        : "Preview Topic & Checklist"}
                  </span>
                  <ArrowRight className="size-3.5" />
                </Button>
              )}

              {(selectedNode.status === "UNLOCKED" ||
                selectedNode.status === "IN_PROGRESS") &&
                selectedNode.skipTest?.available && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setSkipDialogOpenForNode({
                        id: selectedNode.id,
                        title: selectedNode.title,
                      })
                    }
                    className="w-full gap-1.5 text-xs"
                  >
                    <Zap className="size-3.5 text-amber-500" />
                    <span>
                      {selectedNode.skipTest.activeAttempt
                        ? "Resume Skip Test"
                        : selectedNode.skipTest.cooldownUntil
                          ? "Skip Cooldown Active"
                          : "Test Out (Skip Topic)"}
                    </span>
                  </Button>
                )}
            </div>
          </div>
        )}

        {/* Floating Curriculum Editor Drawer in Edit Mode */}
        {editMode && tree.canEditCurriculum && selectedNode && (
          <div className="absolute top-3 right-3 bottom-3 z-20 w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-xl shadow-2xl">
            <SkillNodeEditorPanel
              key={selectedNode.id}
              node={selectedNode}
              allNodes={tree.nodes}
              edges={tree.edges}
              busy={editorBusy}
              onSaveNode={handleSaveNode}
              onDeleteNode={handleDeleteNode}
              onCreateEdge={handleCreateEdge}
              onDeleteEdge={handleDeleteEdge}
              onStartWireFrom={(fromId) => {
                setConnectingFromNodeId(fromId)
                setSelectedNodeId(fromId)
              }}
              onRefreshTree={triggerReload}
            />
          </div>
        )}
      </div>

      {tree.canEditCurriculum && (
        <SkillNodeCreateDialog
          open={createDialogOpen}
          onOpenChange={setCreateDialogOpen}
          existingNodes={tree.nodes}
          busy={editorBusy}
          onCreateNode={handleCreateNode}
        />
      )}

      {skipDialogOpenForNode && (
        <SkillSkipTestDialog
          open={Boolean(skipDialogOpenForNode)}
          onOpenChange={(isOpen) => {
            if (!isOpen) setSkipDialogOpenForNode(null)
          }}
          nodeId={skipDialogOpenForNode.id}
          nodeTitle={skipDialogOpenForNode.title}
          onTreeUpdated={(nextTree) => {
            applyTreeUpdate(nextTree)
            const target = nextTree.nodes.find(
              (n) => n.id === skipDialogOpenForNode.id,
            )
            if (target?.status === "SKIPPED_BY_TEST") {
              setBanner({
                type: "success",
                message: `Bypassed "${target.title}" via Skip-Topic Test — downstream topics unlocked!`,
              })
            }
          }}
        />
      )}
    </div>
  )
}
