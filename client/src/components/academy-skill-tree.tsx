import { useEffect, useMemo, useRef, useState } from "react"
import {
  AlertCircle,
  ArrowRight,
  Lock,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  Unlock,
  X,
  Zap,
} from "lucide-react"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import { SkillMilestonesDialog } from "@/components/skill-milestones-dialog"
import { SkillNodeCreateDialog } from "@/components/skill-node-create-dialog"
import { SkillNodeEditorPanel } from "@/components/skill-node-editor-panel"
import { SkillSkipTestDialog } from "@/components/skill-skip-test-dialog"
import { SkillTopicStudyView } from "@/components/skill-topic-study-view"
import { SkillTreeControls } from "@/components/skill-tree-controls"
import { SkillTreeMedallion } from "@/components/skill-tree-node"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  type AcademySkillTreeResponse,
  ApiError,
  createSkillEdge,
  createSkillNode,
  type CreateSkillNodeInput,
  deleteSkillEdge,
  deleteSkillNode,
  fastTrackFoundationsPlacement,
  getAcademySkillTree,
  resetSkillTreeToDefaults,
  saveSkillTreeLayout,
  type SkillNodeProgressStatus,
  type SkillTreeEdgeRecord,
  type SkillTreeNodeRecord,
  type SkillTreeProblemRecord,
  syncSkillTreeFromCfHistory,
  toggleSkillProblemCompletion,
  unlockSkillNode,
  updateSkillNode,
  type UpdateSkillNodeInput,
  verifySkillNodeProblems,
} from "@/lib/api"
import { computeAutoDagLayout } from "@/lib/skill-tree-editor"
import {
  buildConstellationEdgePaths,
  computeConstellationLayout,
  computeFocusCone,
  computeGraphMetrics,
  computeNodeProximity,
  type GoalLensId,
  isRigidGridLayout,
  matchesGoalLens,
  type PhysicsNodeState,
  type Point2D,
  stepConstellationPhysics,
} from "@/lib/skill-tree-routing"

interface AcademySkillTreeViewProps {
  externalTree?: AcademySkillTreeResponse | null
  externalLoading?: boolean
  externalError?: string | null
  onExternalTreeChange?: (tree: AcademySkillTreeResponse) => void
  onExternalReload?: () => void
  activeStudyNodeId?: string | null
  onActiveStudyNodeChange?: (nodeId: string | null) => void
  onOpenJudgeSetup?: () => void
}

interface SavedNodeLayoutEntry {
  x: number
  y: number
  pinned?: boolean
}

const PERSONAL_LAYOUT_STORAGE_KEY = "algonauts.skillMap.personalLayout.v2"

function readPersonalLayout(): Record<string, SavedNodeLayoutEntry> {
  if (typeof window === "undefined") return {}
  try {
    const raw = window.localStorage.getItem(PERSONAL_LAYOUT_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const result: Record<string, SavedNodeLayoutEntry> = {}
    for (const [id, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as SavedNodeLayoutEntry).x === "number" &&
        typeof (entry as SavedNodeLayoutEntry).y === "number" &&
        Number.isFinite((entry as SavedNodeLayoutEntry).x) &&
        Number.isFinite((entry as SavedNodeLayoutEntry).y)
      ) {
        result[id] = {
          x: (entry as SavedNodeLayoutEntry).x,
          y: (entry as SavedNodeLayoutEntry).y,
          pinned: Boolean((entry as SavedNodeLayoutEntry).pinned),
        }
      }
    }
    return result
  } catch {
    return {}
  }
}

function writePersonalLayout(map: Record<string, SavedNodeLayoutEntry>) {
  if (typeof window === "undefined") return
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(PERSONAL_LAYOUT_STORAGE_KEY)
    } else {
      window.localStorage.setItem(
        PERSONAL_LAYOUT_STORAGE_KEY,
        JSON.stringify(map),
      )
    }
  } catch {
    // Ignore storage quota or private-mode restrictions cleanly
  }
}

function computeConstellationBounds(centers: Record<string, Point2D>): {
  minX: number
  minY: number
  width: number
  height: number
} {
  const pts = Object.values(centers)
  if (pts.length === 0) {
    return { minX: 0, minY: 0, width: 920, height: 640 }
  }
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const pt of pts) {
    minX = Math.min(minX, pt.x)
    maxX = Math.max(maxX, pt.x)
    minY = Math.min(minY, pt.y)
    maxY = Math.max(maxY, pt.y)
  }
  const padX = 115
  const padTop = 72
  const padBottom = 94
  const left = minX - padX
  const top = minY - padTop
  return {
    minX: left,
    minY: top,
    width: Math.max(360, maxX + padX - left),
    height: Math.max(280, maxY + padBottom - top),
  }
}

function computeCameraForCenters(
  viewportWidth: number,
  viewportHeight: number,
  centers: Record<string, Point2D>,
): { panX: number; panY: number; zoom: number } {
  const bounds = computeConstellationBounds(centers)
  const pad = 24
  const usableW = Math.max(220, viewportWidth - pad * 2)
  const usableH = Math.max(220, viewportHeight - pad * 2)
  const zoom = Math.max(
    0.34,
    Math.min(1.06, +Math.min(usableW / bounds.width, usableH / bounds.height).toFixed(3)),
  )
  const panX = (viewportWidth - bounds.width * zoom) / 2 - bounds.minX * zoom
  const panY = (viewportHeight - bounds.height * zoom) / 2 - bounds.minY * zoom
  return { panX, panY, zoom }
}

function isNodeMastered(status: SkillNodeProgressStatus): boolean {
  return status === "COMPLETED" || status === "SKIPPED_BY_TEST"
}

export function AcademySkillTreeView({
  externalTree,
  externalLoading,
  externalError,
  onExternalTreeChange,
  onExternalReload,
  activeStudyNodeId,
  onActiveStudyNodeChange,
  onOpenJudgeSetup,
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
  const [goalLens, setGoalLens] = useState<GoalLensId>("ALL")
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL")

  const [physicsEnabled, setPhysicsEnabled] = useState(true)
  const [personalLayout, setPersonalLayout] = useState<
    Record<string, SavedNodeLayoutEntry>
  >(() => readPersonalLayout())
  const [physicsCenters, setPhysicsCenters] = useState<Record<
    string,
    Point2D
  > | null>(null)
  const [camera, setCamera] = useState<{
    panX: number
    panY: number
    zoom: number
  }>({
    panX: 30,
    panY: 20,
    zoom: 0.78,
  })

  const [unlockingNodeId, setUnlockingNodeId] = useState<string | null>(null)
  const [verifyingNodeId, setVerifyingNodeId] = useState<string | null>(null)
  const [togglingProblemId, setTogglingProblemId] = useState<string | null>(
    null,
  )
  const [syncingCascade, setSyncingCascade] = useState(false)
  const [placingFastTrack, setPlacingFastTrack] = useState(false)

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
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false)
  const [milestonesOpen, setMilestonesOpen] = useState(false)

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const hasAutoFittedRef = useRef(false)
  const simStatesRef = useRef<Map<string, PhysicsNodeState>>(new Map())
  const rafIdRef = useRef<number | null>(null)
  const latestEdgesRef = useRef<SkillTreeEdgeRecord[]>([])

  const nodeDragRef = useRef<{
    nodeId: string
    startClientX: number
    startClientY: number
    origX: number
    origY: number
    moved: boolean
  } | null>(null)
  const panDragRef = useRef<{
    dragging: boolean
    moved: boolean
    startX: number
    startY: number
    startPanX: number
    startPanY: number
  }>({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
  })

  const tree = isControlled ? externalTree : localTree
  const loading = isControlled ? Boolean(externalLoading) : localLoading
  const studyNodeId =
    activeStudyNodeId !== undefined ? activeStudyNodeId : localStudyNodeId

  const stopPhysicsLoop = () => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }
  }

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

  useEffect(() => {
    latestEdgesRef.current = tree?.edges ?? []
  }, [tree?.edges])

  useEffect(() => stopPhysicsLoop, [])

  const nodeMap = useMemo(() => {
    const map = new Map<string, SkillTreeNodeRecord>()
    for (const node of tree?.nodes ?? []) {
      map.set(node.id, node)
    }
    return map
  }, [tree?.nodes])

  const graphMetrics = useMemo(
    () => computeGraphMetrics(tree?.nodes ?? [], tree?.edges ?? []),
    [tree?.nodes, tree?.edges],
  )

  const canonicalCenters = useMemo(() => {
    const nodes = tree?.nodes ?? []
    const edges = tree?.edges ?? []
    if (nodes.length === 0) return {}
    if (isRigidGridLayout(nodes)) {
      return computeConstellationLayout(nodes, edges)
    }
    const out: Record<string, Point2D> = {}
    for (const n of nodes) {
      out[n.id] = { x: n.posX, y: n.posY }
    }
    return out
  }, [tree?.nodes, tree?.edges])

  const resolvedCenters = useMemo(() => {
    const out: Record<string, Point2D> = {}
    for (const node of tree?.nodes ?? []) {
      const livePt = physicsCenters?.[node.id]
      const savedPt = !editMode ? personalLayout[node.id] : undefined
      const basePt = canonicalCenters[node.id] ?? {
        x: node.posX,
        y: node.posY,
      }
      out[node.id] = livePt ?? (savedPt ? { x: savedPt.x, y: savedPt.y } : basePt)
    }
    return out
  }, [tree?.nodes, physicsCenters, editMode, personalLayout, canonicalCenters])

  const routedEdgesMap = useMemo(() => {
    if (!tree) return new Map()
    return buildConstellationEdgePaths(
      tree.edges,
      tree.nodes,
      (node) => resolvedCenters[node.id] ?? { x: node.posX, y: node.posY },
    )
  }, [tree, resolvedCenters])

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
      const lensOk = matchesGoalLens(node, goalLens)
      const catOk =
        categoryFilter === "ALL" || node.category === categoryFilter
      const queryOk =
        !q ||
        node.title.toLowerCase().includes(q) ||
        (node.summary ?? "").toLowerCase().includes(q) ||
        node.problems.some((p) => p.title.toLowerCase().includes(q))
      if (lensOk && catOk && queryOk) set.add(node.id)
    }
    return set
  }, [tree?.nodes, search, categoryFilter, goalLens])

  const focusNodeId = hoveredNodeId ?? selectedNodeId
  const focusCone = useMemo(() => {
    const edges = tree?.edges ?? []
    return computeFocusCone(focusNodeId, edges)
  }, [focusNodeId, tree?.edges])

  // Auto-center & fit constellation cleanly whenever canvas mounts with a loaded tree
  useEffect(() => {
    const el = viewportRef.current
    if (!el || !tree || tree.nodes.length === 0 || hasAutoFittedRef.current) {
      return
    }
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect || rect.width < 220 || hasAutoFittedRef.current) return
      hasAutoFittedRef.current = true
      setCamera(computeCameraForCenters(rect.width, rect.height, resolvedCenters))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [tree, resolvedCenters])

  // Native non-passive wheel listener for smooth pinch-to-zoom & trackpad panning
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        const anchorX = e.clientX - rect.left
        const anchorY = e.clientY - rect.top
        const factor = e.deltaY > 0 ? 0.92 : 1.08
        setCamera((prev) => {
          const nextZoom = Math.max(
            0.28,
            Math.min(1.85, +(prev.zoom * factor).toFixed(3)),
          )
          const ratio = nextZoom / prev.zoom
          return {
            zoom: nextZoom,
            panX: anchorX - (anchorX - prev.panX) * ratio,
            panY: anchorY - (anchorY - prev.panY) * ratio,
          }
        })
      } else {
        setCamera((prev) => ({
          ...prev,
          panX: prev.panX - e.deltaX,
          panY: prev.panY - e.deltaY,
        }))
      }
    }
    el.addEventListener("wheel", handleWheel, { passive: false })
    return () => el.removeEventListener("wheel", handleWheel)
  }, [tree, studyNodeId])

  const snapshotSimCenters = (): Record<string, Point2D> => {
    const snap: Record<string, Point2D> = {}
    for (const [id, st] of simStatesRef.current.entries()) {
      snap[id] = { x: st.x, y: st.y }
    }
    return snap
  }

  const persistSettledPersonalLayout = () => {
    const next: Record<string, SavedNodeLayoutEntry> = {}
    for (const [id, st] of simStatesRef.current.entries()) {
      next[id] = {
        x: Math.round(st.x),
        y: Math.round(st.y),
        pinned: st.pinned,
      }
    }
    writePersonalLayout(next)
    setPersonalLayout(next)
  }

  const startPhysicsTickLoop = () => {
    if (rafIdRef.current !== null) return
    const step = () => {
      const activeDragId = nodeDragRef.current?.nodeId ?? null
      const stillMoving = stepConstellationPhysics(
        simStatesRef.current,
        latestEdgesRef.current,
        activeDragId,
      )
      setPhysicsCenters(snapshotSimCenters())

      if (activeDragId !== null || stillMoving) {
        rafIdRef.current = window.requestAnimationFrame(step)
      } else {
        rafIdRef.current = null
        if (!editMode) {
          persistSettledPersonalLayout()
        }
      }
    }
    rafIdRef.current = window.requestAnimationFrame(step)
  }

  const initializeSimStatesFromResolved = () => {
    const states = new Map<string, PhysicsNodeState>()
    for (const node of tree?.nodes ?? []) {
      const pt = resolvedCenters[node.id] ?? { x: node.posX, y: node.posY }
      states.set(node.id, {
        id: node.id,
        x: pt.x,
        y: pt.y,
        vx: 0,
        vy: 0,
        pinned: Boolean(personalLayout[node.id]?.pinned),
        depth: graphMetrics.depthById.get(node.id) ?? 0,
        degree: graphMetrics.degreeById.get(node.id) ?? 0,
      })
    }
    simStatesRef.current = states
  }

  const handleZoomBy = (delta: number) => {
    const el = viewportRef.current
    const cx = (el?.clientWidth ?? 900) / 2
    const cy = (el?.clientHeight ?? 560) / 2
    setCamera((prev) => {
      const nextZoom = Math.max(
        0.28,
        Math.min(1.85, +(prev.zoom + delta).toFixed(3)),
      )
      const ratio = nextZoom / prev.zoom
      return {
        zoom: nextZoom,
        panX: cx - (cx - prev.panX) * ratio,
        panY: cy - (cy - prev.panY) * ratio,
      }
    })
  }

  const handleFitView = (customCenters?: Record<string, Point2D>) => {
    const el = viewportRef.current
    if (!el) return
    setCamera(
      computeCameraForCenters(
        el.clientWidth,
        el.clientHeight,
        customCenters ?? resolvedCenters,
      ),
    )
  }

  const handleResetPersonalLayout = () => {
    stopPhysicsLoop()
    writePersonalLayout({})
    setPersonalLayout({})
    setPhysicsCenters(null)
    if (tree) {
      const base = isRigidGridLayout(tree.nodes)
        ? computeConstellationLayout(tree.nodes, tree.edges)
        : Object.fromEntries(
            tree.nodes.map((n) => [n.id, { x: n.posX, y: n.posY }]),
          )
      handleFitView(base)
    }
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
      setPhysicsCenters(null)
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
    writePersonalLayout({})
    setPersonalLayout({})
    await runEditorMutation(
      () => saveSkillTreeLayout(positions),
      "Arranged topics into balanced Obsidian constellation clusters.",
      (next) => {
        const freshCenters = Object.fromEntries(
          next.nodes.map((n) => [n.id, { x: n.posX, y: n.posY }]),
        )
        handleFitView(freshCenters)
      },
    )
  }

  const handleRestoreDefaults = async () => {
    writePersonalLayout({})
    setPersonalLayout({})
    await runEditorMutation(
      () => resetSkillTreeToDefaults("MERGE_MISSING"),
      "Restored missing default Algonauts CP topics.",
    )
    setConfirmRestoreOpen(false)
  }

  const handleSelectNode = (nodeId: string) => {
    if (panDragRef.current.moved || nodeDragRef.current?.moved) return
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
        Initializing Algonauts Constellation Skill Map...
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
          hasLinkedJudge={Boolean(
            tree.viewerHandles.cfHandle || tree.viewerHandles.leetcodeHandle,
          )}
          cfLastSyncedAt={tree.judgeSync?.cfLastSyncedAt ?? null}
          onOpenJudgeSetup={onOpenJudgeSetup}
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

  const hasPersonalCustomization = Object.keys(personalLayout).length > 0
  const canFastTrackTier1 = tree.nodes.some(
    (n) =>
      n.tier === 1 &&
      n.isPublished &&
      n.status !== "COMPLETED" &&
      n.status !== "SKIPPED_BY_TEST",
  )

  const handleSyncCfHistory = async () => {
    setSyncingCascade(true)
    setBanner(null)
    try {
      const next = await syncSkillTreeFromCfHistory()
      applyTreeUpdate(next)
      setBanner({
        type: next.sweep && next.sweep.verifiedCount > 0 ? "success" : "warning",
        message:
          next.sweep?.message ?? "Completed Codeforces history cascade check.",
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not sync prior Codeforces solves.",
      })
    } finally {
      setSyncingCascade(false)
    }
  }

  const handleFastTrackTier1 = async () => {
    setPlacingFastTrack(true)
    setBanner(null)
    try {
      const next = await fastTrackFoundationsPlacement()
      applyTreeUpdate(next)
      const count = next.placement?.skippedTitles.length ?? 0
      setBanner({
        type: "success",
        message:
          count > 0
            ? `Fast-Tracked ${count} Tier 1 topic(s) using verified CF maxRating ${next.placement?.verifiedMaxRating}.`
            : "Tier 1 Foundations are already mastered.",
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not complete Fast-Track placement.",
      })
    } finally {
      setPlacingFastTrack(false)
    }
  }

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

      <SkillTreeControls
        masteredCount={tree.summary.masteredCount}
        totalNodes={tree.summary.totalNodes}
        completionPct={tree.summary.completionPct}
        search={search}
        onSearchChange={setSearch}
        goalLens={goalLens}
        onGoalLensChange={setGoalLens}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        categories={categories}
        editMode={editMode}
        canEditCurriculum={tree.canEditCurriculum}
        physicsEnabled={physicsEnabled}
        onTogglePhysics={() => setPhysicsEnabled((v) => !v)}
        hasPersonalCustomization={hasPersonalCustomization}
        onResetPersonalLayout={handleResetPersonalLayout}
        zoom={camera.zoom}
        onZoomBy={handleZoomBy}
        onFitView={() => handleFitView()}
        refreshing={refreshing}
        onRefresh={triggerReload}
        onToggleEditMode={() => {
          stopPhysicsLoop()
          setPhysicsCenters(null)
          setEditMode((v) => !v)
          setConnectingFromNodeId(null)
          setHoveredEdgeId(null)
        }}
        cfHandle={tree.viewerHandles.cfHandle}
        leetcodeHandle={tree.viewerHandles.leetcodeHandle}
        cfLastSyncedAt={tree.judgeSync?.cfLastSyncedAt ?? null}
        onOpenJudgeSetup={onOpenJudgeSetup}
        canFastTrackTier1={canFastTrackTier1}
        syncingCascade={syncingCascade}
        placingFastTrack={placingFastTrack}
        onSyncCfHistory={() => void handleSyncCfHistory()}
        onFastTrackTier1={() => void handleFastTrackTier1()}
        claimableMilestonesCount={
          (tree.milestones ?? []).filter((m) => m.eligible && !m.certificate)
            .length
        }
        onOpenMilestones={() => setMilestonesOpen(true)}
      />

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
              <span>Constellation Layout</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={editorBusy}
              onClick={() => setConfirmRestoreOpen(true)}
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
                Drag medallions to save shared map · Click port ● to connect ·
                Click link × to remove
              </span>
            )}
          </div>
        </div>
      )}

      {/* Open Infinite 2D Constellation Canvas + Floating Overlays */}
      <div className="relative overflow-hidden rounded-xl border border-border bg-background dark:bg-[#07080d]">
        {/* Ambient nebula glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(99,102,241,0.075)_0%,transparent_68%)] dark:bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.07)_0%,rgba(99,102,241,0.04)_40%,transparent_72%)]"
        />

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
            panDragRef.current = {
              dragging: true,
              moved: false,
              startX: e.clientX,
              startY: e.clientY,
              startPanX: camera.panX,
              startPanY: camera.panY,
            }
          }}
          onPointerMove={(e) => {
            const activeNodeDrag = nodeDragRef.current
            if (activeNodeDrag) {
              const rawDx = e.clientX - activeNodeDrag.startClientX
              const rawDy = e.clientY - activeNodeDrag.startClientY
              if (!activeNodeDrag.moved && Math.hypot(rawDx, rawDy) > 4) {
                activeNodeDrag.moved = true
                if (!editMode && physicsEnabled) {
                  initializeSimStatesFromResolved()
                  startPhysicsTickLoop()
                }
              }
              if (!activeNodeDrag.moved) return

              const nextX = activeDragWorldX(activeNodeDrag, e.clientX, camera.zoom)
              const nextY = activeDragWorldY(activeNodeDrag, e.clientY, camera.zoom)

              if (editMode) {
                setPhysicsCenters((prev) => ({
                  ...(prev ?? resolvedCenters),
                  [activeNodeDrag.nodeId]: {
                    x: Math.max(40, Math.round(nextX)),
                    y: Math.max(40, Math.round(nextY)),
                  },
                }))
              } else if (physicsEnabled) {
                const st = simStatesRef.current.get(activeNodeDrag.nodeId)
                if (st) {
                  st.x = nextX
                  st.y = nextY
                  st.vx = 0
                  st.vy = 0
                  st.pinned = true
                  startPhysicsTickLoop()
                }
              } else {
                setPhysicsCenters((prev) => ({
                  ...(prev ?? resolvedCenters),
                  [activeNodeDrag.nodeId]: { x: nextX, y: nextY },
                }))
              }
              return
            }

            const st = panDragRef.current
            if (!st.dragging) return
            const dx = e.clientX - st.startX
            const dy = e.clientY - st.startY
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
              st.moved = true
            }
            setCamera((prev) => ({
              ...prev,
              panX: st.startPanX + dx,
              panY: st.startPanY + dy,
            }))
          }}
          onPointerUp={() => {
            const activeNodeDrag = nodeDragRef.current
            nodeDragRef.current = null
            panDragRef.current.dragging = false

            if (activeNodeDrag?.moved) {
              const pt =
                (!editMode && physicsEnabled
                  ? simStatesRef.current.get(activeNodeDrag.nodeId)
                  : physicsCenters?.[activeNodeDrag.nodeId]) ??
                resolvedCenters[activeNodeDrag.nodeId]

              if (editMode && tree) {
                const targetX = Math.max(40, Math.round(pt?.x ?? activeNodeDrag.origX))
                const targetY = Math.max(40, Math.round(pt?.y ?? activeNodeDrag.origY))
                if (isRigidGridLayout(tree.nodes)) {
                  const full = computeAutoDagLayout(tree.nodes, tree.edges).map(
                    (pos) =>
                      pos.nodeId === activeNodeDrag.nodeId
                        ? { ...pos, posX: targetX, posY: targetY }
                        : {
                            ...pos,
                            posX: Math.max(
                              40,
                              Math.round(
                                resolvedCenters[pos.nodeId]?.x ?? pos.posX,
                              ),
                            ),
                            posY: Math.max(
                              40,
                              Math.round(
                                resolvedCenters[pos.nodeId]?.y ?? pos.posY,
                              ),
                            ),
                          },
                  )
                  void runEditorMutation(() => saveSkillTreeLayout(full))
                } else {
                  void runEditorMutation(() =>
                    updateSkillNode(activeNodeDrag.nodeId, {
                      posX: targetX,
                      posY: targetY,
                    }),
                  )
                }
              } else if (!editMode && pt) {
                const updated: Record<string, SavedNodeLayoutEntry> = {
                  ...personalLayout,
                }
                if (physicsEnabled) {
                  for (const [id, s] of simStatesRef.current.entries()) {
                    updated[id] = {
                      x: Math.round(s.x),
                      y: Math.round(s.y),
                      pinned: id === activeNodeDrag.nodeId ? true : s.pinned,
                    }
                  }
                } else {
                  updated[activeNodeDrag.nodeId] = {
                    x: Math.round(pt.x),
                    y: Math.round(pt.y),
                    pinned: true,
                  }
                }
                writePersonalLayout(updated)
                setPersonalLayout(updated)
              }
            }

            window.setTimeout(() => {
              panDragRef.current.moved = false
            }, 40)
          }}
          onPointerLeave={() => {
            panDragRef.current.dragging = false
            if (nodeDragRef.current && editMode) {
              nodeDragRef.current = null
              setPhysicsCenters(null)
            } else {
              nodeDragRef.current = null
            }
          }}
          className="relative h-[calc(100vh-11.8rem)] min-h-[540px] w-full cursor-grab overflow-hidden active:cursor-grabbing"
        >
          <svg
            width="100%"
            height="100%"
            role="img"
            aria-label="Algonauts Academy Interactive Constellation Skill Map"
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !panDragRef.current.moved &&
                !editMode
              ) {
                setSelectedNodeId(null)
              }
            }}
            className="block select-none touch-none"
          >
            <defs>
              <marker
                id="gm-arrow-ambient"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="4.6"
                markerHeight="4.6"
                orient="auto"
              >
                <path
                  d="M 1 2 L 8.5 5 L 1 8 z"
                  className="fill-muted-foreground/75"
                />
              </marker>
              <marker
                id="gm-arrow-mastered"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.2"
                markerHeight="5.2"
                orient="auto"
              >
                <path
                  d="M 1 2 L 8.5 5 L 1 8 z"
                  className="fill-emerald-400"
                />
              </marker>
              <marker
                id="gm-arrow-focus"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto"
              >
                <path
                  d="M 1 2 L 8.5 5 L 1 8 z"
                  className="fill-indigo-400"
                />
              </marker>
              <marker
                id="gm-arrow-cyan"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto"
              >
                <path
                  d="M 1 2 L 8.5 5 L 1 8 z"
                  className="fill-cyan-400"
                />
              </marker>
            </defs>

            <g
              transform={`translate(${camera.panX}, ${camera.panY}) scale(${camera.zoom})`}
            >
              {/* Layer 1: Smooth Obsidian Vector Curves */}
              {tree.edges.map((edge) => {
                const routed = routedEdgesMap.get(edge.id)
                const fromNode = nodeMap.get(edge.fromNodeId)
                const toNode = nodeMap.get(edge.toNodeId)
                if (!routed || !fromNode || !toNode) return null

                const isAncestorFocus = Boolean(
                  focusCone?.ancestorEdgeIds.has(edge.id),
                )
                const isUnlockFocus = Boolean(
                  focusCone?.unlockEdgeIds.has(edge.id),
                )
                const touchesFocus = isAncestorFocus || isUnlockFocus
                const isEdgeHovered = editMode && hoveredEdgeId === edge.id
                const parentMastered = isNodeMastered(fromNode.status)
                const bothMastered =
                  parentMastered && isNodeMastered(toNode.status)
                const frontierEdge =
                  fromNode.status === "UNLOCKED" ||
                  fromNode.status === "IN_PROGRESS" ||
                  toNode.status === "UNLOCKED" ||
                  toNode.status === "IN_PROGRESS"

                const opacity = isEdgeHovered
                  ? 1
                  : focusNodeId
                    ? touchesFocus
                      ? 0.92
                      : 0.055
                    : editMode
                      ? 0.42
                      : bothMastered
                        ? 0.46
                        : frontierEdge || parentMastered
                          ? 0.34
                          : 0.14

                const strokeClass = isEdgeHovered
                  ? "stroke-destructive"
                  : touchesFocus
                    ? parentMastered
                      ? "stroke-emerald-400"
                      : isAncestorFocus
                        ? "stroke-cyan-400"
                        : "stroke-indigo-400"
                    : bothMastered
                      ? "stroke-emerald-500"
                      : parentMastered
                        ? "stroke-cyan-400/75"
                        : "stroke-muted-foreground"

                const markerEnd = touchesFocus
                  ? parentMastered
                    ? "url(#gm-arrow-mastered)"
                    : isAncestorFocus
                      ? "url(#gm-arrow-cyan)"
                      : "url(#gm-arrow-focus)"
                  : bothMastered
                    ? "url(#gm-arrow-mastered)"
                    : parentMastered
                      ? "url(#gm-arrow-cyan)"
                      : "url(#gm-arrow-ambient)"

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
                      strokeWidth={
                        isEdgeHovered
                          ? 2.8
                          : touchesFocus
                            ? 2
                            : bothMastered
                              ? 1.5
                              : 1.15
                      }
                      className={strokeClass}
                      markerEnd={markerEnd}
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

              {/* Layer 2: Draggable Constellation Medallions */}
              {tree.nodes.map((node) => {
                const center = resolvedCenters[node.id] ?? {
                  x: node.posX,
                  y: node.posY,
                }
                const cx = center.x
                const cy = center.y
                const isSelected = selectedNodeId === node.id
                const isHovered = hoveredNodeId === node.id
                const isWiringSource =
                  editMode && connectingFromNodeId === node.id
                const isInFocusCone = Boolean(
                  focusCone?.focusedNodeIds.has(node.id),
                )
                const isFilteredOut = !matchingNodeIds.has(node.id)
                const proximity = computeNodeProximity(node, nodeMap)

                const nodeOpacity = isFilteredOut
                  ? 0.18
                  : focusNodeId && !isInFocusCone
                    ? 0.2
                    : node.status === "LOCKED" &&
                        !isSelected &&
                        !isHovered &&
                        !isInFocusCone
                      ? proximity?.kind === "almost_ready"
                        ? 0.88
                        : 0.68
                      : 1

                return (
                  <SkillTreeMedallion
                    key={node.id}
                    node={node}
                    cx={cx}
                    cy={cy}
                    isSelected={isSelected}
                    isHovered={isHovered}
                    isWiringSource={isWiringSource}
                    isWiringActive={Boolean(editMode && connectingFromNodeId)}
                    nodeOpacity={nodeOpacity}
                    proximity={proximity}
                    editMode={editMode}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => {
                      if (hoveredNodeId === node.id) setHoveredNodeId(null)
                    }}
                    onPointerDown={(e) => {
                      if (editMode && (connectingFromNodeId || editorBusy)) {
                        return
                      }
                      e.stopPropagation()
                      nodeDragRef.current = {
                        nodeId: node.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origX: cx,
                        origY: cy,
                        moved: false,
                      }
                    }}
                    onClick={() => handleSelectNode(node.id)}
                    onStartConnect={() => {
                      setConnectingFromNodeId((prev) =>
                        prev === node.id ? null : node.id,
                      )
                    }}
                  />
                )
              })}
            </g>
          </svg>
        </div>

        {/* Map Legend & Free-Form Interaction Hint Pill (bottom-left) */}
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
          <span className="hidden text-muted-foreground/75 lg:inline">
            · Drag nodes freely · Scroll/Drag to pan · Pinch to zoom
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

      <ConfirmActionDialog
        open={confirmRestoreOpen}
        onOpenChange={setConfirmRestoreOpen}
        title="Restore Default Skill Tree Seed"
        destructive={false}
        description="Reset your personal constellation layout and re-add any missing default Algonauts CP curriculum topics and prerequisite links?"
        confirmLabel="Restore Seed Topics"
        busy={editorBusy}
        onConfirm={handleRestoreDefaults}
      />

      <SkillMilestonesDialog
        open={milestonesOpen}
        onOpenChange={setMilestonesOpen}
        milestones={tree.milestones ?? []}
        onClaimed={() => {
          triggerReload()
        }}
      />
    </div>
  )
}

function activeDragWorldX(
  drag: { startClientX: number; origX: number },
  clientX: number,
  zoom: number,
): number {
  return drag.origX + (clientX - drag.startClientX) / zoom
}

function activeDragWorldY(
  drag: { startClientY: number; origY: number },
  clientY: number,
  zoom: number,
): number {
  return drag.origY + (clientY - drag.startClientY) / zoom
}
