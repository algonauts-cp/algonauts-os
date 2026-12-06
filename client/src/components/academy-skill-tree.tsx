import { useEffect, useMemo, useRef, useState } from "react"
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  ExternalLink,
  GitBranch,
  Link2,
  Lock,
  Maximize2,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { SkillNodeCreateDialog } from "@/components/skill-node-create-dialog"
import { SkillNodeEditorPanel } from "@/components/skill-node-editor-panel"
import { SkillSkipTestDialog } from "@/components/skill-skip-test-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { BentoStatCard } from "@/components/ui/page-header"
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
  type SkillProblemPlatform,
  type SkillTreeNodeRecord,
  type SkillTreeProblemRecord,
  toggleSkillProblemCompletion,
  updateSkillNode,
  type UpdateSkillNodeInput,
  verifySkillNodeProblems,
} from "@/lib/api"
import { computeAutoDagLayout } from "@/lib/skill-tree-editor"

const NODE_W = 240
const NODE_H = 100

function wrapNodeTitle(title: string, maxChars = 27): [string, string | null] {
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

function formatStatusLabel(node: SkillTreeNodeRecord): string {
  switch (node.status) {
    case "COMPLETED":
      return "✓ MASTERED"
    case "SKIPPED_BY_TEST":
      return "⚡ SKIPPED BY TEST"
    case "IN_PROGRESS":
      return "● IN PROGRESS"
    case "UNLOCKED":
      return "○ READY"
    case "LOCKED":
      return `🔒 NEEDS ${node.blockingPrerequisiteIds.length}`
  }
}

function getStatusBadgeVariant(
  status: SkillNodeProgressStatus,
): "emerald" | "indigo" | "amber" | "outline" {
  if (status === "COMPLETED") return "emerald"
  if (status === "SKIPPED_BY_TEST") return "amber"
  if (status === "IN_PROGRESS" || status === "UNLOCKED") return "indigo"
  return "outline"
}

function getPlatformBadgeLabel(platform: SkillProblemPlatform): string {
  if (platform === "CODEFORCES") return "CF"
  if (platform === "LEETCODE") return "LC"
  if (platform === "CSES") return "CSES"
  return "EXT"
}

export function AcademySkillTreeView() {
  const [tree, setTree] = useState<AcademySkillTreeResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL")
  const [zoom, setZoom] = useState<number>(0.9)
  const [verifyingNodeId, setVerifyingNodeId] = useState<string | null>(null)
  const [togglingProblemId, setTogglingProblemId] = useState<string | null>(null)
  const [proofUrlByProblemId, setProofUrlByProblemId] = useState<
    Record<string, string>
  >({})
  const [expandedProofProblemId, setExpandedProofProblemId] = useState<
    string | null
  >(null)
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

  useEffect(() => {
    const controller = new AbortController()
    getAcademySkillTree(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setTree(res)
        setSelectedNodeId((prev) =>
          prev && res.nodes.some((n) => n.id === prev)
            ? prev
            : (res.nodes.find(
                (n) => n.status === "IN_PROGRESS" || n.status === "UNLOCKED",
              )?.id ??
              res.nodes[0]?.id ??
              null),
        )
        setLoading(false)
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
          setLoading(false)
          setRefreshing(false)
        }
      })
    return () => controller.abort()
  }, [reloadSeq])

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
    if (!tree || tree.nodes.length === 0) return null
    return (
      (selectedNodeId ? nodeMap.get(selectedNodeId) : undefined) ??
      tree.nodes[0]
    )
  }, [tree, selectedNodeId, nodeMap])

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

  const canvasMetrics = useMemo(() => {
    const nodes = tree?.nodes ?? []
    let maxX = 1200
    let maxY = 640
    for (const n of nodes) {
      const px = dragNodePreview?.nodeId === n.id ? dragNodePreview.posX : n.posX
      const py = dragNodePreview?.nodeId === n.id ? dragNodePreview.posY : n.posY
      maxX = Math.max(maxX, px + NODE_W + 90)
      maxY = Math.max(maxY, py + NODE_H + 80)
    }
    return { width: maxX, height: maxY }
  }, [tree?.nodes, dragNodePreview])

  const runEditorMutation = async (
    action: () => Promise<AcademySkillTreeResponse>,
    successMessage?: string,
    after?: (next: AcademySkillTreeResponse) => void,
  ) => {
    setEditorBusy(true)
    setBanner(null)
    try {
      const next = await action()
      setTree(next)
      setSelectedNodeId((prev) =>
        prev && next.nodes.some((n) => n.id === prev)
          ? prev
          : (next.nodes[0]?.id ?? null),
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
      "Arranged Skill Tree layers topologically.",
    )
  }

  const handleRestoreDefaults = async () => {
    await runEditorMutation(
      () => resetSkillTreeToDefaults("MERGE_MISSING"),
      "Restored any missing default Algonauts CP topics.",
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

  const handleVerifyNode = async (nodeId: string) => {
    setVerifyingNodeId(nodeId)
    setBanner(null)
    try {
      const next = await verifySkillNodeProblems(nodeId)
      setTree(next)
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
  ) => {
    setTogglingProblemId(problem.id)
    setBanner(null)
    try {
      const proof = proofUrlByProblemId[problem.id]?.trim() || null
      const next = await toggleSkillProblemCompletion(problem.id, {
        completed: nextCompleted,
        ...(proof ? { submissionUrl: proof } : {}),
      })
      setTree(next)
      setExpandedProofProblemId(null)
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
        Initializing Algonauts CP Skill Tree DAG...
      </div>
    )
  }

  if (!tree) {
    return (
      <div className="space-y-3 rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
        <div className="flex flex-col items-center gap-2">
          <AlertCircle className="size-5 text-destructive" />
          <p className="font-medium text-foreground">
            Could not load Skill Tree curriculum.
          </p>
          {banner?.message && (
            <p className="max-w-md font-mono text-[11px] text-destructive">
              {banner.message}
            </p>
          )}
        </div>
        <div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5 text-xs"
            onClick={() => {
              setLoading(true)
              setBanner(null)
              setReloadSeq((s) => s + 1)
            }}
          >
            <RefreshCw className="size-3.5" />
            <span>Retry Loading Skill Tree</span>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div
      className="space-y-5"
      onKeyDown={(e) => {
        if (e.key === "Escape" && connectingFromNodeId) {
          setConnectingFromNodeId(null)
        }
      }}
    >
      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-2 rounded-lg border p-3 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : banner.type === "warning"
                ? "border-amber-500/40 bg-amber-500/10 text-foreground"
                : "border-emerald-500/35 bg-emerald-500/10 text-foreground"
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.type === "error" ? (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BentoStatCard
          label="Topics Mastered"
          sublabel="Completed + skipped"
          value={`${tree.summary.masteredCount} / ${tree.summary.totalNodes}`}
          badge={`${tree.summary.completionPct}%`}
          badgeVariant={
            tree.summary.masteredCount > 0 ? "emerald" : "outline"
          }
          icon={<GitBranch className="size-4" />}
          footer={`${tree.summary.skippedCount} bypassed via skip tests`}
        />
        <BentoStatCard
          label="Ready to Explore"
          sublabel="Unlocked frontier nodes"
          value={tree.summary.unlockedCount + tree.summary.inProgressCount}
          badge={`${tree.summary.inProgressCount} in progress`}
          badgeVariant="indigo"
          icon={<Compass className="size-4" />}
          footer={`${tree.summary.lockedCount} gated downstream`}
        />
        <BentoStatCard
          label="Problems Verified"
          sublabel="Across CF · LC · CSES"
          value={tree.summary.solvedProblemsTotal}
          badge="Progress"
          badgeVariant="emerald"
          icon={<CheckCircle2 className="size-4" />}
          footer="Auto-verified + honor proof"
        />
        <BentoStatCard
          label="Linked Judges"
          sublabel="For auto-verification"
          value={
            tree.viewerHandles.cfHandle || tree.viewerHandles.leetcodeHandle
              ? "Ready"
              : "Setup Needed"
          }
          badge={tree.viewerHandles.cfHandle ? "CF Linked" : "No CF"}
          badgeVariant={tree.viewerHandles.cfHandle ? "emerald" : "amber"}
          icon={<Sparkles className="size-4" />}
          footer={
            tree.viewerHandles.leetcodeHandle
              ? `LC: ${tree.viewerHandles.leetcodeHandle}`
              : "Link handles in My Profile"
          }
        />
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter topics or problems..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md border px-2 py-1 font-mono text-[10px] transition-colors ${
                  categoryFilter === cat
                    ? "border-foreground bg-foreground text-background"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            title="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.1).toFixed(2)))}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <span className="w-12 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            title="Zoom in"
            onClick={() => setZoom((z) => Math.min(1.35, +(z + 0.1).toFixed(2)))}
          >
            <ZoomIn className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => {
              setZoom(0.9)
              if (viewportRef.current) {
                viewportRef.current.scrollTo({ left: 0, top: 0, behavior: "smooth" })
              }
            }}
          >
            <Maximize2 className="size-3" />
            <span>Reset View</span>
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true)
              setReloadSeq((s) => s + 1)
            }}
            title="Refresh Skill Tree"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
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
                <span>{editMode ? "Done Editing" : "Edit Graph"}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {tree.canEditCurriculum && editMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-500/35 bg-indigo-500/[0.06] p-2.5 text-xs">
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
              <span>Auto-Layout DAG</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={editorBusy}
              onClick={() => void handleRestoreDefaults()}
              title="Re-add any missing default seed topics without overwriting custom nodes"
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <RotateCcw className="size-3.5" />
              <span>Restore Seed</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
            {connectingFromNodeId ? (
              <div className="flex items-center gap-2 rounded-md border border-indigo-500/50 bg-background px-2.5 py-1 text-foreground">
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
                Drag nodes to reposition · Click right-side port (●) to connect
                prerequisite · Click an edge to unlink
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Split: Mindustry Graph Canvas + Selected Node Inspector */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7 overflow-hidden">
          <CardHeader className="border-b border-border/70 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-muted-foreground">
              <span>
                ALGORITHMS RESEARCH GRAPH ({tree.nodes.length} nodes ·{" "}
                {tree.edges.length} prerequisites)
              </span>
              <span>Drag background to pan · Click any node to inspect</span>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div
              ref={viewportRef}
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
              className="h-[580px] w-full cursor-grab overflow-auto bg-background bg-dot-grid active:cursor-grabbing dark:bg-[#09090d]"
            >
              <svg
                width={Math.round(canvasMetrics.width * zoom)}
                height={Math.round(canvasMetrics.height * zoom)}
                viewBox={`0 0 ${canvasMetrics.width} ${canvasMetrics.height}`}
                role="img"
                aria-label="Algonauts Competitive Programming Skill Tree"
                className="select-none"
              >
                <defs>
                  <marker
                    id="st-arrow-muted"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path
                      d="M 0 1 L 8 5 L 0 9 z"
                      className="fill-muted-foreground/60"
                    />
                  </marker>
                  <marker
                    id="st-arrow-active"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 8 5 L 0 9 z" className="fill-emerald-500" />
                  </marker>
                  <marker
                    id="st-arrow-focus"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 8 5 L 0 9 z" className="fill-indigo-400" />
                  </marker>
                </defs>

                {tree.edges.map((edge) => {
                  const fromNode = nodeMap.get(edge.fromNodeId)
                  const toNode = nodeMap.get(edge.toNodeId)
                  if (!fromNode || !toNode) return null

                  const fromCoords = getNodeCoords(fromNode)
                  const toCoords = getNodeCoords(toNode)
                  const x1 = fromCoords.posX + NODE_W
                  const y1 = fromCoords.posY + NODE_H / 2
                  const x2 = toCoords.posX
                  const y2 = toCoords.posY + NODE_H / 2
                  const dx = Math.max(42, Math.abs(x2 - x1) * 0.45)
                  const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
                  const midX = (x1 + x2) / 2
                  const midY = (y1 + y2) / 2

                  const touchesSelected =
                    selectedNode?.id === fromNode.id ||
                    selectedNode?.id === toNode.id
                  const parentDone = isNodeMastered(fromNode.status)
                  const bothDone =
                    parentDone && isNodeMastered(toNode.status)
                  const isEdgeHovered = editMode && hoveredEdgeId === edge.id

                  return (
                    <g
                      key={edge.id}
                      data-skill-edge="true"
                      onMouseEnter={() => {
                        if (editMode) setHoveredEdgeId(edge.id)
                      }}
                      onMouseLeave={() => {
                        if (hoveredEdgeId === edge.id) setHoveredEdgeId(null)
                      }}
                    >
                      <path
                        d={d}
                        fill="none"
                        strokeWidth={
                          isEdgeHovered
                            ? 3
                            : touchesSelected
                              ? 2.5
                              : parentDone
                                ? 1.8
                                : 1.3
                        }
                        strokeDasharray={parentDone ? undefined : "5 4"}
                        className={
                          isEdgeHovered
                            ? "stroke-destructive"
                            : touchesSelected
                              ? "stroke-indigo-400"
                              : bothDone
                                ? "stroke-emerald-500/80"
                                : parentDone
                                  ? "stroke-emerald-500/45"
                                  : "stroke-muted-foreground/35"
                        }
                        markerEnd={
                          touchesSelected
                            ? "url(#st-arrow-focus)"
                            : parentDone
                              ? "url(#st-arrow-active)"
                              : "url(#st-arrow-muted)"
                        }
                      />

                      {editMode && (
                        <>
                          <path
                            d={d}
                            fill="none"
                            stroke="transparent"
                            strokeWidth={16}
                            className="cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation()
                              if (!editorBusy) void handleDeleteEdge(edge.id)
                            }}
                          >
                            <title>
                              Click to disconnect {fromNode.title} -&gt;{" "}
                              {toNode.title}
                            </title>
                          </path>
                          {(isEdgeHovered || touchesSelected) && (
                            <g
                              onClick={(e) => {
                                e.stopPropagation()
                                if (!editorBusy) void handleDeleteEdge(edge.id)
                              }}
                              className="cursor-pointer"
                            >
                              <circle
                                cx={midX}
                                cy={midY}
                                r={9}
                                className="fill-background stroke-destructive"
                                strokeWidth={1.5}
                              />
                              <text
                                x={midX}
                                y={midY + 3.5}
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

                {tree.nodes.map((node) => {
                  const isSelected = selectedNode?.id === node.id
                  const isWiringSource =
                    editMode && connectingFromNodeId === node.id
                  const isDimmed = !matchingNodeIds.has(node.id)
                  const [line1, line2] = wrapNodeTitle(node.title)
                  const { posX: nx, posY: ny } = getNodeCoords(node)
                  const pct =
                    node.problems.length > 0
                      ? Math.min(
                          1,
                          node.solvedCount /
                            Math.max(1, node.requiredTarget || node.problems.length),
                        )
                      : 0

                  const boxClass = isWiringSource
                    ? "fill-indigo-500/20 stroke-indigo-500"
                    : isSelected
                      ? "fill-zinc-900 stroke-indigo-400 dark:fill-zinc-100 dark:stroke-indigo-500"
                      : !node.isPublished
                        ? "fill-amber-500/10 stroke-amber-500/70"
                        : node.status === "COMPLETED"
                          ? "fill-emerald-500/12 stroke-emerald-500/70"
                          : node.status === "SKIPPED_BY_TEST"
                            ? "fill-amber-500/12 stroke-amber-500/75"
                            : node.status === "IN_PROGRESS"
                              ? "fill-indigo-500/12 stroke-indigo-400/75"
                              : node.status === "UNLOCKED"
                                ? "fill-card stroke-foreground/45 hover:stroke-indigo-400"
                                : "fill-card/70 stroke-border"

                  const titleClass = isSelected
                    ? "fill-zinc-50 dark:fill-zinc-950"
                    : "fill-foreground"
                  const subClass = isSelected
                    ? "fill-zinc-300 dark:fill-zinc-600"
                    : "fill-muted-foreground"

                  return (
                    <g
                      key={node.id}
                      data-skill-node="true"
                      opacity={isDimmed ? 0.28 : 1}
                      onPointerDown={(e) => {
                        if (!editMode || connectingFromNodeId || editorBusy) {
                          return
                        }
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
                      onClick={() => handleSelectNode(node.id)}
                      className={
                        editMode
                          ? connectingFromNodeId
                            ? "cursor-crosshair transition-opacity"
                            : "cursor-move transition-opacity"
                          : "cursor-pointer transition-opacity"
                      }
                    >
                      <rect
                        x={nx}
                        y={ny}
                        width={NODE_W}
                        height={NODE_H}
                        rx={10}
                        strokeWidth={isSelected || isWiringSource ? 2.5 : 1.5}
                        strokeDasharray={
                          !node.isPublished ||
                          (node.status === "LOCKED" && !isSelected)
                            ? "4 3"
                            : undefined
                        }
                        className={boxClass}
                      />

                      <text
                        x={nx + 12}
                        y={ny + 20}
                        className={`${subClass} font-mono text-[9px] font-bold`}
                      >
                        {node.isPublished ? formatStatusLabel(node) : "DRAFT"}
                      </text>

                      <text
                        x={nx + NODE_W - 12}
                        y={ny + 20}
                        textAnchor="end"
                        className={`${subClass} font-mono text-[9px]`}
                      >
                        T{node.tier} · {node.category.slice(0, 12)}
                      </text>

                      <text
                        x={nx + 12}
                        y={ny + 42}
                        className={`${titleClass} text-[12px] font-semibold`}
                      >
                        {line1}
                      </text>
                      {line2 && (
                        <text
                          x={nx + 12}
                          y={ny + 57}
                          className={`${titleClass} text-[12px] font-semibold`}
                        >
                          {line2}
                        </text>
                      )}

                      <text
                        x={nx + 12}
                        y={ny + NODE_H - 14}
                        className={`${subClass} font-mono text-[10px]`}
                      >
                        {node.problems.length > 0
                          ? `${node.solvedCount}/${node.requiredTarget || node.problems.length} target (${node.problems.length} total)`
                          : "Study topic"}
                      </text>

                      {node.prerequisiteIds.length > 1 && (
                        <text
                          x={nx + NODE_W - 12}
                          y={ny + NODE_H - 14}
                          textAnchor="end"
                          className={`${subClass} font-mono text-[9px]`}
                        >
                          {node.prerequisiteIds.length} prereqs
                        </text>
                      )}

                      {node.problems.length > 0 && (
                        <>
                          <rect
                            x={nx + 10}
                            y={ny + NODE_H - 7}
                            width={NODE_W - 20}
                            height={3}
                            rx={1.5}
                            className="fill-muted-foreground/20"
                          />
                          <rect
                            x={nx + 10}
                            y={ny + NODE_H - 7}
                            width={Math.round((NODE_W - 20) * pct)}
                            height={3}
                            rx={1.5}
                            className={
                              isNodeMastered(node.status)
                                ? "fill-emerald-500"
                                : "fill-indigo-400"
                            }
                          />
                        </>
                      )}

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
                            cx={nx + NODE_W}
                            cy={ny + NODE_H / 2}
                            r={7.5}
                            strokeWidth={2}
                            className={
                              isWiringSource
                                ? "fill-indigo-500 stroke-background"
                                : "fill-background stroke-indigo-500 hover:fill-indigo-500"
                            }
                          />
                          <title>
                            Wire prerequisite from {node.title} to another
                            topic
                          </title>
                        </g>
                      )}
                    </g>
                  )
                })}
              </svg>
            </div>
          </CardContent>
        </Card>

        {/* Right-Hand Node Inspector */}
        <div className="xl:col-span-5">
          {selectedNode ? (
            editMode && tree.canEditCurriculum ? (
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
                onRefreshTree={() => setReloadSeq((s) => s + 1)}
              />
            ) : (
              <Card className="h-full">
              <CardHeader className="border-b border-border/70 space-y-2 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={getStatusBadgeVariant(selectedNode.status)}
                      className="font-mono text-[10px]"
                    >
                      {selectedNode.status.replaceAll("_", " ")}
                    </Badge>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      Tier {selectedNode.tier} · {selectedNode.category}
                    </Badge>
                  </div>
                  {selectedNode.status === "SKIPPED_BY_TEST" ? (
                    <Badge variant="amber" className="gap-1 font-mono text-[10px]">
                      <Zap className="size-3" />
                      <span>Bypassed</span>
                    </Badge>
                  ) : (
                    (selectedNode.status === "UNLOCKED" ||
                      selectedNode.status === "IN_PROGRESS") &&
                    selectedNode.skipTest?.available && (
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          selectedNode.skipTest.activeAttempt
                            ? "default"
                            : "outline"
                        }
                        onClick={() =>
                          setSkipDialogOpenForNode({
                            id: selectedNode.id,
                            title: selectedNode.title,
                          })
                        }
                        className="h-7 gap-1 px-2.5 text-xs"
                      >
                        <Zap className="size-3 text-amber-500" />
                        <span>
                          {selectedNode.skipTest.activeAttempt
                            ? "Resume Skip Test"
                            : selectedNode.skipTest.cooldownUntil
                              ? "Cooldown Active"
                              : "Skip via Test"}
                        </span>
                      </Button>
                    )
                  )}
                </div>

                <div>
                  <CardTitle className="text-lg">{selectedNode.title}</CardTitle>
                  {selectedNode.summary && (
                    <CardDescription className="mt-1 text-xs leading-relaxed">
                      {selectedNode.summary}
                    </CardDescription>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-4">
                {/* Prerequisites & Downstream DAG links */}
                <div className="space-y-3 rounded-lg border border-border/80 bg-muted/15 p-3">
                  <div className="space-y-1.5">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      Prerequisites ({selectedNode.prerequisiteIds.length})
                    </p>
                    {selectedNode.prerequisiteIds.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Entry topic — unlocked immediately for every member.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedNode.prerequisiteIds.map((pid) => {
                          const parent = nodeMap.get(pid)
                          if (!parent) return null
                          const met = isNodeMastered(parent.status)
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => setSelectedNodeId(pid)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                                met
                                  ? "border-emerald-500/40 bg-emerald-500/10 text-foreground"
                                  : "border-border bg-background text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {met ? (
                                <Check className="size-3 text-emerald-500" />
                              ) : (
                                <Lock className="size-3" />
                              )}
                              <span>{parent.title}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {selectedNode.unlocksNodeIds.length > 0 && (
                    <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                        Unlocks Downstream ({selectedNode.unlocksNodeIds.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedNode.unlocksNodeIds.map((cid) => {
                          const child = nodeMap.get(cid)
                          if (!child) return null
                          return (
                            <button
                              key={cid}
                              type="button"
                              onClick={() => setSelectedNodeId(cid)}
                              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <span>{child.title}</span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Guide & Resources */}
                {(selectedNode.guideMarkdown ||
                  selectedNode.resources.length > 0) && (
                  <div className="space-y-2 rounded-lg border border-border/70 p-3">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <BookOpen className="size-3.5" />
                      <span>Notes &amp; Reference</span>
                    </div>
                    {selectedNode.guideMarkdown && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {selectedNode.guideMarkdown}
                      </p>
                    )}
                    {selectedNode.resources.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {selectedNode.resources.map((res) => (
                          <a
                            key={res.url}
                            href={res.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/30 px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                          >
                            <span>{res.title}</span>
                            <ExternalLink className="size-3" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Locked Warning */}
                {selectedNode.status === "LOCKED" && (
                  <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                    <Lock className="mt-0.5 size-4 shrink-0" />
                    <span>
                      Complete or test out of all prerequisite nodes above to
                      unlock practice tracking for{" "}
                      <strong className="text-foreground">
                        {selectedNode.title}
                      </strong>
                      .
                    </span>
                  </div>
                )}

                {/* Curated Problems */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold">
                        Practice Checklist ({selectedNode.solvedCount}/
                        {selectedNode.requiredTarget ||
                          selectedNode.problems.length}{" "}
                        to master)
                      </h4>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        CF verifies full history · LC verifies recent 25 ACs ·
                        CSES uses checkbox
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        selectedNode.status === "LOCKED" ||
                        verifyingNodeId === selectedNode.id
                      }
                      onClick={() => void handleVerifyNode(selectedNode.id)}
                      className="h-7 gap-1.5 px-2.5 text-xs"
                    >
                      <RefreshCw
                        className={`size-3 ${
                          verifyingNodeId === selectedNode.id ? "animate-spin" : ""
                        }`}
                      />
                      <span>
                        {verifyingNodeId === selectedNode.id
                          ? "Checking..."
                          : "Verify CF & LC ACs"}
                      </span>
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {selectedNode.problems.map((problem) => {
                      const isCf = problem.platform === "CODEFORCES"
                      const canToggle =
                        selectedNode.status !== "LOCKED" && !isCf
                      const busy = togglingProblemId === problem.id

                      return (
                        <div
                          key={problem.id}
                          className={`space-y-2 rounded-lg border p-2.5 text-xs ${
                            problem.solved
                              ? "border-emerald-500/35 bg-emerald-500/5"
                              : "border-border bg-card"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2.5">
                              {isCf ? (
                                <span
                                  title={
                                    problem.solved
                                      ? "Auto-verified via Codeforces API"
                                      : "Solve on Codeforces, then click Verify CF & LC ACs"
                                  }
                                  className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded border font-mono text-[10px] ${
                                    problem.solved
                                      ? "border-emerald-500 bg-emerald-500 text-white"
                                      : "border-border text-muted-foreground"
                                  }`}
                                >
                                  {problem.solved ? (
                                    <Check className="size-3" />
                                  ) : (
                                    "CF"
                                  )}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canToggle || busy}
                                  onClick={() =>
                                    void handleToggleProblem(
                                      problem,
                                      !problem.solved,
                                    )
                                  }
                                  title={
                                    selectedNode.status === "LOCKED"
                                      ? "Unlock topic first"
                                      : problem.solved
                                        ? "Mark incomplete"
                                        : "Mark problem solved"
                                  }
                                  className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded border transition-colors ${
                                    problem.solved
                                      ? "border-emerald-500 bg-emerald-500 text-white"
                                      : "border-border hover:border-foreground disabled:opacity-40"
                                  }`}
                                >
                                  {problem.solved && <Check className="size-3" />}
                                </button>
                              )}

                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge
                                    variant="outline"
                                    className="font-mono text-[9px]"
                                  >
                                    {getPlatformBadgeLabel(problem.platform)}{" "}
                                    {problem.externalId}
                                  </Badge>
                                  {problem.difficulty && (
                                    <span className="font-mono text-[10px] text-muted-foreground">
                                      {problem.difficulty}
                                    </span>
                                  )}
                                  {problem.solved && problem.source && (
                                    <Badge
                                      variant="emerald"
                                      className="font-mono text-[9px]"
                                    >
                                      {problem.source === "CODEFORCES_API"
                                        ? "CF API"
                                        : problem.source === "LEETCODE_API"
                                          ? "LC Recent AC"
                                          : "Checked"}
                                    </Badge>
                                  )}
                                </div>

                                <a
                                  href={problem.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-medium hover:underline"
                                >
                                  <span>{problem.title}</span>
                                  <ExternalLink className="size-3 text-muted-foreground" />
                                </a>
                              </div>
                            </div>

                            {!isCf && selectedNode.status !== "LOCKED" && (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                title="Attach optional submission link"
                                onClick={() =>
                                  setExpandedProofProblemId((prev) =>
                                    prev === problem.id ? null : problem.id,
                                  )
                                }
                              >
                                <Link2 className="size-3.5" />
                              </Button>
                            )}
                          </div>

                          {expandedProofProblemId === problem.id && (
                            <div className="flex items-center gap-2 pt-1">
                              <Input
                                type="url"
                                value={
                                  proofUrlByProblemId[problem.id] ??
                                  problem.submissionUrl ??
                                  ""
                                }
                                onChange={(e) =>
                                  setProofUrlByProblemId((prev) => ({
                                    ...prev,
                                    [problem.id]: e.target.value,
                                  }))
                                }
                                placeholder="https://cses.fi/problemset/result/..."
                                className="h-7 text-xs"
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={busy}
                                className="h-7 px-2.5 text-xs"
                                onClick={() =>
                                  void handleToggleProblem(problem, true)
                                }
                              >
                                Save
                              </Button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
            )
          ) : (
            <Card>
              <CardContent className="p-10 text-center text-xs text-muted-foreground">
                Select a topic node on the Skill Tree graph to inspect
                prerequisites, notes, and practice problems.
              </CardContent>
            </Card>
          )}
        </div>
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
            setTree(nextTree)
            const targetNode = nextTree.nodes.find(
              (n) => n.id === skipDialogOpenForNode.id,
            )
            if (targetNode?.status === "SKIPPED_BY_TEST") {
              setBanner({
                type: "success",
                message: `Bypassed "${targetNode.title}" via Skip-Topic Test — downstream DAG topics unlocked!`,
              })
            }
          }}
        />
      )}
    </div>
  )
}
