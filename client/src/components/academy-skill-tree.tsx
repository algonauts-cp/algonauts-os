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
  Orbit,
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
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import { SkillNodeCreateDialog } from "@/components/skill-node-create-dialog"
import { SkillNodeEditorPanel } from "@/components/skill-node-editor-panel"
import { SkillSkipTestDialog } from "@/components/skill-skip-test-dialog"
import { SkillTopicStudyView } from "@/components/skill-topic-study-view"
import { Badge } from "@/components/ui/badge"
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
  type SkillTreeEdgeRecord,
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
  buildConstellationEdgePaths,
  computeConstellationLayout,
  computeGraphMetrics,
  isRigidGridLayout,
  MEDALLION_R,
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

  const connectedNeighborIdsMap = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const node of tree?.nodes ?? []) {
      map.set(node.id, new Set())
    }
    for (const edge of tree?.edges ?? []) {
      map.get(edge.fromNodeId)?.add(edge.toNodeId)
      map.get(edge.toNodeId)?.add(edge.fromNodeId)
    }
    return map
  }, [tree?.nodes, tree?.edges])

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
  const focusNeighbors = focusNodeId
    ? connectedNeighborIdsMap.get(focusNodeId)
    : undefined
  const hasPersonalCustomization = Object.keys(personalLayout).length > 0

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

      {/* Slim Constellation HUD & Controls */}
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

          <div className="relative w-44 sm:w-52">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find topic..."
              className="h-7 pl-8 text-xs"
            />
          </div>

          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger
              aria-label="Filter topics by category"
              className="h-7 w-36 font-mono text-[11px]"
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
          {!editMode && (
            <>
              <Button
                type="button"
                size="sm"
                variant={physicsEnabled ? "secondary" : "outline"}
                onClick={() => setPhysicsEnabled((v) => !v)}
                title={
                  physicsEnabled
                    ? "Live spring physics active while dragging nodes"
                    : "Fixed drag mode (neighbors stay stationary)"
                }
                className="h-7 gap-1 px-2 text-xs"
              >
                <Orbit className="size-3" />
                <span>{physicsEnabled ? "Physics On" : "Fixed Drag"}</span>
              </Button>

              {hasPersonalCustomization && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleResetPersonalLayout}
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
            onClick={() => handleZoomBy(-0.1)}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <span className="w-10 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
            {Math.round(camera.zoom * 100)}%
          </span>
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            title="Zoom in"
            onClick={() => handleZoomBy(0.1)}
          >
            <ZoomIn className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => handleFitView()}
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
              <div className="mx-0.5 h-4 w-px bg-border" />
              <Button
                type="button"
                size="sm"
                variant={editMode ? "default" : "outline"}
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={() => {
                  stopPhysicsLoop()
                  setPhysicsCenters(null)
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

                const isIncomingFocus = focusNodeId === toNode.id
                const isOutgoingFocus = focusNodeId === fromNode.id
                const touchesFocus = isIncomingFocus || isOutgoingFocus
                const isEdgeHovered = editMode && hoveredEdgeId === edge.id
                const parentMastered = isNodeMastered(fromNode.status)
                const bothMastered =
                  parentMastered && isNodeMastered(toNode.status)

                const opacity = isEdgeHovered
                  ? 1
                  : focusNodeId
                    ? touchesFocus
                      ? 0.92
                      : 0.055
                    : editMode
                      ? 0.42
                      : bothMastered
                        ? 0.45
                        : parentMastered
                          ? 0.34
                          : 0.16

                const strokeClass = isEdgeHovered
                  ? "stroke-destructive"
                  : touchesFocus
                    ? parentMastered
                      ? "stroke-emerald-400"
                      : isIncomingFocus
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
                    : isIncomingFocus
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
                const isNeighborOfFocus =
                  focusNodeId !== null &&
                  (focusNodeId === node.id ||
                    Boolean(focusNeighbors?.has(node.id)))
                const isFilteredOut = !matchingNodeIds.has(node.id)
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
                  ? "fill-indigo-600/30 stroke-indigo-400"
                  : node.status === "COMPLETED"
                    ? "fill-emerald-500/20 stroke-emerald-500"
                    : node.status === "SKIPPED_BY_TEST"
                      ? "fill-amber-500/20 stroke-amber-400"
                      : node.status === "IN_PROGRESS"
                        ? "fill-indigo-500/25 stroke-indigo-400"
                        : node.status === "UNLOCKED"
                          ? "fill-card stroke-cyan-400"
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
                          : "text-muted-foreground/65"

                const ringStrokeClass =
                  node.status === "COMPLETED"
                    ? "stroke-emerald-400"
                    : node.status === "SKIPPED_BY_TEST"
                      ? "stroke-amber-400"
                      : "stroke-indigo-400"

                const nodeOpacity = isFilteredOut
                  ? 0.18
                  : focusNodeId && !isNeighborOfFocus
                    ? 0.34
                    : node.status === "LOCKED" &&
                        !isSelected &&
                        !isHovered &&
                        !isNeighborOfFocus
                      ? 0.68
                      : 1

                return (
                  <g
                    key={node.id}
                    transform={`translate(${cx}, ${cy})`}
                    data-skill-node="true"
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.title} — ${node.status.toLowerCase().replaceAll("_", " ")} (${node.solvedCount}/${Math.max(1, node.requiredTarget || node.problems.length)} solved)`}
                    aria-pressed={isSelected}
                    opacity={nodeOpacity}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        handleSelectNode(node.id)
                      }
                    }}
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
                    onClick={(e) => {
                      e.stopPropagation()
                      handleSelectNode(node.id)
                    }}
                    className={
                      editMode && connectingFromNodeId
                        ? "cursor-crosshair"
                        : "cursor-grab active:cursor-grabbing"
                    }
                  >
                    {/* Soft Frontier / Selection Glow Halo */}
                    {(isSelected ||
                      isHovered ||
                      isWiringSource ||
                      node.status === "UNLOCKED" ||
                      node.status === "IN_PROGRESS") && (
                      <circle
                        cx={0}
                        cy={0}
                        r={MEDALLION_R + 10}
                        fill="none"
                        strokeWidth={isSelected ? 2 : 1.15}
                        strokeDasharray={
                          node.status === "UNLOCKED" && !isSelected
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
                                : "stroke-foreground/25"
                        }
                      />
                    )}

                    {/* Outer Progress Ring */}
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

                    {/* Main Game Medallion Disc */}
                    <circle
                      cx={0}
                      cy={0}
                      r={MEDALLION_R}
                      strokeWidth={isSelected ? 2.4 : 1.65}
                      className={discClass}
                    />

                    {/* Centered Icon inside Medallion */}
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

                    {/* Compact Corner Status Chip */}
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

                    {/* Clean Label Underneath with Background Halo */}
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
