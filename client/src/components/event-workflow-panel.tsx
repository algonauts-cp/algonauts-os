import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Link2,
  ListChecks,
  Lock,
  LockOpen,
  MessageSquare,
  PackageCheck,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react"
import { SlackPingDialog } from "@/components/slack-ping-dialog"
import { WorkflowDagCanvas } from "@/components/workflow-dag-canvas"
import {
  WorkflowAssetDialog,
  WorkflowTaskDialog,
} from "@/components/workflow-dialogs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  addWorkflowDependency,
  ApiError,
  type AssetStage,
  type AuthUser,
  deleteEventAsset,
  deleteWorkflowTask,
  type EventAssetRecord,
  type EventRecord,
  type EventWorkflowWorkspace,
  getEventWorkflowWorkspace,
  removeWorkflowDependency,
  seedWorkflowPlaybook,
  updateEventAsset,
  updateWorkflowTask,
  type WorkflowPhase,
  type WorkflowTaskRecord,
  type WorkflowTaskStatus,
} from "@/lib/api"
import { canSendSlackPing } from "@/lib/roles"

type WorkflowViewMode = "dag" | "table"

function formatShortDate(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString("en-IN", {
    dateStyle: "short",
    timeStyle: "short",
  })
}

function taskStatusBadgeVariant(
  status: WorkflowTaskStatus,
  isBlocked: boolean,
): "default" | "secondary" | "outline" | "destructive" {
  if (status === "VERIFIED") return "default"
  if (status === "BLOCKED" || isBlocked) return "destructive"
  if (status === "IN_PROGRESS" || status === "IN_REVIEW") return "secondary"
  return "outline"
}

function assetStageBadgeVariant(
  stage: AssetStage,
): "default" | "secondary" | "outline" {
  if (stage === "LOCKED" || stage === "PRINT_READY") return "default"
  if (stage === "REVIEW") return "secondary"
  return "outline"
}

export function EventWorkflowPanel({
  actor,
  event,
  section,
  onWorkspaceCountsChange,
}: {
  actor: AuthUser
  event: EventRecord
  section: "workflow" | "assets"
  onWorkspaceCountsChange?: (
    eventId: string,
    taskCount: number,
    assetCount: number,
  ) => void
}) {
  const [workspace, setWorkspace] = useState<EventWorkflowWorkspace | null>(
    null,
  )
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  const [viewMode, setViewMode] = useState<WorkflowViewMode>("dag")
  const [phaseFilter, setPhaseFilter] = useState<"ALL" | WorkflowPhase>("ALL")
  const [mineOnly, setMineOnly] = useState(false)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [newPrereqId, setNewPrereqId] = useState<string>("none")

  const [assetStageFilter, setAssetStageFilter] = useState<"ALL" | AssetStage>(
    "ALL",
  )

  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<WorkflowTaskRecord | null>(
    null,
  )
  const [assetDialogOpen, setAssetDialogOpen] = useState(false)
  const [editingAsset, setEditingAsset] = useState<EventAssetRecord | null>(
    null,
  )
  const [pingState, setPingState] = useState<{
    id: string
    name: string
    email: string
    message: string
  } | null>(null)
  const allowSlackPing = canSendSlackPing(actor)

  const applyWorkspace = useCallback(
    (next: EventWorkflowWorkspace, message?: string) => {
      setWorkspace(next)
      onWorkspaceCountsChange?.(
        next.eventId,
        next.summary.totalTasks,
        next.summary.assetCount,
      )
      if (message) {
        setBanner({ type: "success", message })
      }
    },
    [onWorkspaceCountsChange],
  )

  useEffect(() => {
    const controller = new AbortController()
    getEventWorkflowWorkspace(event.id, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setWorkspace(res)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setBanner({
          type: "error",
          message:
            err instanceof ApiError
              ? err.message
              : "Failed to load workflow & asset workspace.",
        })
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [event.id])

  const selectedTask = useMemo(() => {
    if (!workspace || workspace.tasks.length === 0) return null
    return (
      workspace.tasks.find((t) => t.id === selectedTaskId) ?? workspace.tasks[0]
    )
  }, [selectedTaskId, workspace])

  const filteredTasks = useMemo(() => {
    if (!workspace) return []
    return workspace.tasks.filter((t) => {
      if (phaseFilter !== "ALL" && t.phase !== phaseFilter) return false
      if (
        mineOnly &&
        t.owner?.id !== actor.id &&
        t.backupOwner?.id !== actor.id
      ) {
        return false
      }
      return true
    })
  }, [actor.id, mineOnly, phaseFilter, workspace])

  const filteredAssets = useMemo(() => {
    if (!workspace) return []
    if (assetStageFilter === "ALL") return workspace.assets
    return workspace.assets.filter((a) => a.stage === assetStageFilter)
  }, [assetStageFilter, workspace])

  const availablePrereqChoices = useMemo(() => {
    if (!workspace || !selectedTask) return []
    const existingPrereqIds = new Set(
      selectedTask.prerequisites.map((p) => p.id),
    )
    return workspace.tasks.filter(
      (t) => t.id !== selectedTask.id && !existingPrereqIds.has(t.id),
    )
  }, [selectedTask, workspace])

  const handleSeedPlaybook = async () => {
    setBusyKey("seed")
    setBanner(null)
    try {
      const next = await seedWorkflowPlaybook(event.id)
      applyWorkspace(
        next,
        `Seeded ${next.summary.totalTasks} playbook tasks & ${next.summary.assetCount} deliverable slots.`,
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to seed workflow playbook.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleTaskStatus = async (
    task: WorkflowTaskRecord,
    nextStatus: WorkflowTaskStatus,
  ) => {
    setBusyKey(`task-status:${task.id}`)
    setBanner(null)
    try {
      const next = await updateWorkflowTask(event.id, task.id, {
        status: nextStatus,
      })
      applyWorkspace(
        next,
        nextStatus === "VERIFIED"
          ? `Verified task "${task.title}" and unlocked downstream steps.`
          : `Moved "${task.title}" to ${nextStatus.replaceAll("_", " ")}.`,
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to update task.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleDeleteTask = async (task: WorkflowTaskRecord) => {
    setBusyKey(`task-del:${task.id}`)
    setBanner(null)
    try {
      const next = await deleteWorkflowTask(event.id, task.id)
      if (selectedTaskId === task.id) {
        setSelectedTaskId(null)
      }
      applyWorkspace(next, `Deleted task "${task.title}".`)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to delete task.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleAddDependency = async () => {
    if (!selectedTask || newPrereqId === "none") return
    setBusyKey("dep-add")
    setBanner(null)
    try {
      const next = await addWorkflowDependency(event.id, {
        taskId: selectedTask.id,
        dependsOnTaskId: newPrereqId,
      })
      setNewPrereqId("none")
      applyWorkspace(next, "Linked prerequisite dependency edge.")
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to add dependency edge.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleRemoveDependency = async (prereqTaskId: string) => {
    if (!workspace || !selectedTask) return
    const edge = workspace.dependencies.find(
      (d) =>
        d.taskId === selectedTask.id && d.dependsOnTaskId === prereqTaskId,
    )
    if (!edge) return

    setBusyKey(`dep-del:${edge.id}`)
    setBanner(null)
    try {
      const next = await removeWorkflowDependency(event.id, edge.id)
      applyWorkspace(next, "Removed prerequisite edge.")
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to remove dependency.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleAssetStageAction = async (
    asset: EventAssetRecord,
    targetStage: AssetStage,
    label: string,
  ) => {
    setBusyKey(`asset-stage:${asset.id}`)
    setBanner(null)
    try {
      const next = await updateEventAsset(event.id, asset.id, {
        stage: targetStage,
      })
      applyWorkspace(next, `${label}: "${asset.title}".`)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to update asset stage.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleDeleteAsset = async (asset: EventAssetRecord) => {
    setBusyKey(`asset-del:${asset.id}`)
    setBanner(null)
    try {
      const next = await deleteEventAsset(event.id, asset.id)
      applyWorkspace(next, `Deleted deliverable "${asset.title}".`)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to delete asset.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  if (loading || !workspace) {
    return (
      <Card>
        <CardContent className="p-8 text-center font-mono text-xs text-muted-foreground">
          {banner?.type === "error"
            ? banner.message
            : "Loading workflow DAG & event assets..."}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {banner && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2 rounded-lg border p-3 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-muted/40 text-foreground"
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.type === "error" ? (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-mono text-[10px] text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      )}

      {section === "workflow" ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Verified Tasks
              </div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {workspace.summary.verifiedCount} /{" "}
                {workspace.summary.totalTasks}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Ready / Unblocked
              </div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {workspace.summary.readyCount}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Blocked by Prereqs
              </div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {workspace.summary.blockedCount}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Active / In Review
              </div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {workspace.summary.inProgressCount}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Critical Path Items
              </div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {workspace.summary.criticalCount}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("dag")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                    viewMode === "dag"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <GitBranch className="size-3.5" />
                  DAG Canvas
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                    viewMode === "table"
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ListChecks className="size-3.5" />
                  Task List
                </button>
              </div>

              {viewMode === "table" && (
                <>
                  <Select
                    value={phaseFilter}
                    onValueChange={(v) =>
                      setPhaseFilter(v as "ALL" | WorkflowPhase)
                    }
                  >
                    <SelectTrigger className="h-8 w-36 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Phases</SelectItem>
                      <SelectItem value="PRE_EVENT">Pre-Event</SelectItem>
                      <SelectItem value="DAY_BEFORE">Day Before</SelectItem>
                      <SelectItem value="EVENT_DAY">Event Day</SelectItem>
                      <SelectItem value="POST_EVENT">Post-Event</SelectItem>
                    </SelectContent>
                  </Select>

                  <Button
                    type="button"
                    size="sm"
                    variant={mineOnly ? "default" : "outline"}
                    className="h-8 text-xs"
                    onClick={() => setMineOnly((prev) => !prev)}
                  >
                    Assigned to Me
                  </Button>
                </>
              )}
            </div>

            {workspace.permissions.canManageTasks && (
              <div className="flex flex-wrap items-center gap-1.5">
                {workspace.tasks.length === 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5 text-xs"
                    disabled={busyKey === "seed"}
                    onClick={() => void handleSeedPlaybook()}
                  >
                    <Sparkles className="size-3.5" />
                    {busyKey === "seed"
                      ? "Seeding..."
                      : "Load Standard Contest Playbook"}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={() => {
                    setEditingTask(null)
                    setTaskDialogOpen(true)
                  }}
                >
                  <Plus className="size-3.5" />
                  Add Workflow Task
                </Button>
              </div>
            )}
          </div>

          {workspace.tasks.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm font-medium">
                  No workflow dependency tasks mapped yet
                </p>
                <p className="text-xs text-muted-foreground max-w-lg mx-auto">
                  Load the standard Algonauts event DAG playbook (Problem Freeze
                  → Posters → NST Room Prep → Store Hardware → Tech Dry-Run →
                  Check-In → Editorial) or create custom dependency nodes.
                </p>
              </CardContent>
            </Card>
          ) : viewMode === "dag" ? (
            <div className="space-y-4">
              <WorkflowDagCanvas
                tasks={workspace.tasks}
                dependencies={workspace.dependencies}
                selectedTaskId={selectedTask?.id ?? null}
                onSelectTask={(id) => {
                  setSelectedTaskId(id)
                  setNewPrereqId("none")
                }}
              />

              {selectedTask && (
                <Card>
                  <CardHeader className="border-b border-border/70 pb-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={taskStatusBadgeVariant(
                              selectedTask.status,
                              selectedTask.isBlockedByDependencies,
                            )}
                            className="font-mono text-[10px]"
                          >
                            {selectedTask.isBlockedByDependencies &&
                            selectedTask.status !== "VERIFIED"
                              ? `BLOCKED (${selectedTask.blockingPrerequisites.length})`
                              : selectedTask.status.replaceAll("_", " ")}
                          </Badge>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            Stage {selectedTask.dagLayer + 1} ·{" "}
                            {selectedTask.phase.replaceAll("_", " ")}
                          </Badge>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {selectedTask.priority}
                          </Badge>
                        </div>

                        <CardTitle className="text-base">
                          {selectedTask.title}
                        </CardTitle>
                        {selectedTask.description && (
                          <CardDescription className="text-xs">
                            {selectedTask.description}
                          </CardDescription>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(workspace.permissions.canManageTasks ||
                          selectedTask.owner?.id === actor.id ||
                          selectedTask.backupOwner?.id === actor.id) &&
                          selectedTask.status !== "VERIFIED" && (
                            <>
                              {selectedTask.status !== "IN_PROGRESS" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 gap-1 text-xs"
                                  disabled={
                                    busyKey === `task-status:${selectedTask.id}`
                                  }
                                  onClick={() =>
                                    void handleTaskStatus(
                                      selectedTask,
                                      "IN_PROGRESS",
                                    )
                                  }
                                >
                                  <Play className="size-3.5" />
                                  Start
                                </Button>
                              )}
                              {selectedTask.status !== "IN_REVIEW" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs"
                                  disabled={
                                    busyKey === `task-status:${selectedTask.id}`
                                  }
                                  onClick={() =>
                                    void handleTaskStatus(
                                      selectedTask,
                                      "IN_REVIEW",
                                    )
                                  }
                                >
                                  Submit Review
                                </Button>
                              )}
                            </>
                          )}

                        {workspace.permissions.canManageTasks && (
                          <>
                            {selectedTask.status !== "VERIFIED" && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-8 gap-1 text-xs"
                                disabled={
                                  selectedTask.isBlockedByDependencies ||
                                  busyKey === `task-status:${selectedTask.id}`
                                }
                                title={
                                  selectedTask.isBlockedByDependencies
                                    ? "Verify upstream prerequisites first"
                                    : "Verify task completion"
                                }
                                onClick={() =>
                                  void handleTaskStatus(
                                    selectedTask,
                                    "VERIFIED",
                                  )
                                }
                              >
                                <CheckCircle2 className="size-3.5" />
                                Verify Task
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 text-xs"
                              onClick={() => {
                                setEditingTask(selectedTask)
                                setTaskDialogOpen(true)
                              }}
                            >
                              <Pencil className="size-3.5" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                              disabled={
                                busyKey === `task-del:${selectedTask.id}`
                              }
                              onClick={() => void handleDeleteTask(selectedTask)}
                            >
                              <Trash2 className="size-3.5" />
                              Delete
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="pt-4 space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
                      <div>
                        <span className="block font-mono text-[10px] uppercase text-muted-foreground">
                          Primary Owner
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">
                            {selectedTask.owner?.name ?? "Unassigned"}
                          </span>
                          {allowSlackPing && selectedTask.owner && (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              className="size-6"
                              title={`Ping ${selectedTask.owner.name} on Slack`}
                              onClick={() =>
                                setPingState({
                                  id: selectedTask.owner!.id,
                                  name: selectedTask.owner!.name,
                                  email: selectedTask.owner!.email,
                                  message: `Reminder on event "${event.title}" task "${selectedTask.title}" (Status: ${selectedTask.status.replaceAll("_", " ")}).`,
                                })
                              }
                            >
                              <MessageSquare className="size-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="block font-mono text-[10px] uppercase text-muted-foreground">
                          Backup Owner
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">
                            {selectedTask.backupOwner?.name ?? "None"}
                          </span>
                          {allowSlackPing && selectedTask.backupOwner && (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              className="size-6"
                              title={`Ping backup ${selectedTask.backupOwner.name} on Slack`}
                              onClick={() =>
                                setPingState({
                                  id: selectedTask.backupOwner!.id,
                                  name: selectedTask.backupOwner!.name,
                                  email: selectedTask.backupOwner!.email,
                                  message: `Backup heads-up on event "${event.title}" task "${selectedTask.title}" (Status: ${selectedTask.status.replaceAll("_", " ")}).`,
                                })
                              }
                            >
                              <MessageSquare className="size-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="block font-mono text-[10px] uppercase text-muted-foreground">
                          Department
                        </span>
                        <span>
                          {selectedTask.department?.name ?? "Cross-team"}
                        </span>
                      </div>
                      <div>
                        <span className="block font-mono text-[10px] uppercase text-muted-foreground">
                          Room / Zone
                        </span>
                        <span className="font-mono">
                          {selectedTask.room?.roomCode ?? "Any"}
                        </span>
                      </div>
                      <div>
                        <span className="block font-mono text-[10px] uppercase text-muted-foreground">
                          Verified By
                        </span>
                        <span>
                          {selectedTask.verifiedBy
                            ? `${selectedTask.verifiedBy.name}`
                            : "Pending"}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 border-t border-border/70 pt-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <div className="font-mono text-[11px] font-medium uppercase text-muted-foreground">
                          Upstream Prerequisites (
                          {selectedTask.prerequisites.length})
                        </div>

                        {selectedTask.prerequisites.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Root task — no blocking prerequisites.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {selectedTask.prerequisites.map((pre) => (
                              <div
                                key={pre.id}
                                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/25 px-2 py-1 text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => setSelectedTaskId(pre.id)}
                                  className="font-medium hover:underline"
                                >
                                  {pre.title}
                                </button>
                                <Badge
                                  variant={
                                    pre.status === "VERIFIED"
                                      ? "default"
                                      : "outline"
                                  }
                                  className="font-mono text-[9px]"
                                >
                                  {pre.status}
                                </Badge>
                                {workspace.permissions.canManageTasks && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleRemoveDependency(pre.id)
                                    }
                                    title="Remove dependency edge"
                                    className="text-muted-foreground hover:text-destructive"
                                  >
                                    <X className="size-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {workspace.permissions.canManageTasks && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Select
                              value={newPrereqId}
                              onValueChange={setNewPrereqId}
                            >
                              <SelectTrigger className="h-8 w-64 text-xs">
                                <SelectValue placeholder="Choose upstream blocker..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="none">
                                  Select upstream prerequisite...
                                </SelectItem>
                                {availablePrereqChoices.map((cand) => (
                                  <SelectItem key={cand.id} value={cand.id}>
                                    {cand.title}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 text-xs"
                              disabled={
                                newPrereqId === "none" || busyKey === "dep-add"
                              }
                              onClick={() => void handleAddDependency()}
                            >
                              <Link2 className="size-3.5" />
                              Link Blocker
                            </Button>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <div className="font-mono text-[11px] font-medium uppercase text-muted-foreground">
                          Downstream Tasks Unlocked (
                          {selectedTask.dependents.length})
                        </div>

                        {selectedTask.dependents.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            Terminal node — no downstream tasks depend on this
                            yet.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {selectedTask.dependents.map((dep) => (
                              <button
                                key={dep.id}
                                type="button"
                                onClick={() => setSelectedTaskId(dep.id)}
                                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-xs hover:bg-muted/50"
                              >
                                <span>{dep.title}</span>
                                <Badge
                                  variant="outline"
                                  className="font-mono text-[9px]"
                                >
                                  {dep.status}
                                </Badge>
                              </button>
                            ))}
                          </div>
                        )}

                        {selectedTask.verificationNote && (
                          <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5 text-xs text-muted-foreground">
                            <span className="font-mono text-[10px] uppercase text-foreground">
                              Note:
                            </span>{" "}
                            {selectedTask.verificationNote}
                          </div>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          ) : (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Stage / Task</TableHead>
                      <TableHead>Phase & Priority</TableHead>
                      <TableHead>Owner / Backup</TableHead>
                      <TableHead>Blockers</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTasks.map((t) => {
                      const canEditTask =
                        workspace.permissions.canManageTasks ||
                        t.owner?.id === actor.id ||
                        t.backupOwner?.id === actor.id
                      return (
                        <TableRow key={t.id}>
                          <TableCell>
                            <div className="font-medium">{t.title}</div>
                            <div className="font-mono text-[10px] text-muted-foreground">
                              Stage {t.dagLayer + 1}
                              {t.room ? ` · Room ${t.room.roomCode}` : ""}
                              {t.dueAt ? ` · Due ${formatShortDate(t.dueAt)}` : ""}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-[11px]">
                            <div>{t.phase.replaceAll("_", " ")}</div>
                            <div className="text-muted-foreground">
                              {t.priority}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div>{t.owner?.name ?? "Unassigned"}</div>
                            <div className="font-mono text-[10px] text-muted-foreground">
                              Backup: {t.backupOwner?.name ?? "—"}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-[11px]">
                            {t.blockingPrerequisites.length > 0 ? (
                              <span className="text-destructive">
                                Waiting on {t.blockingPrerequisites.length}
                              </span>
                            ) : t.prerequisites.length > 0 ? (
                              "All prereqs verified"
                            ) : (
                              "Root node"
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={taskStatusBadgeVariant(
                                t.status,
                                t.isBlockedByDependencies,
                              )}
                              className="font-mono text-[10px]"
                            >
                              {t.isBlockedByDependencies &&
                              t.status !== "VERIFIED"
                                ? "BLOCKED"
                                : t.status.replaceAll("_", " ")}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              {workspace.permissions.canManageTasks &&
                                t.status !== "VERIFIED" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-[11px]"
                                    disabled={
                                      t.isBlockedByDependencies ||
                                      busyKey === `task-status:${t.id}`
                                    }
                                    onClick={() =>
                                      void handleTaskStatus(t, "VERIFIED")
                                    }
                                  >
                                    Verify
                                  </Button>
                                )}
                              {canEditTask && (
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setSelectedTaskId(t.id)
                                    setViewMode("dag")
                                  }}
                                  title="Inspect in DAG"
                                >
                                  <GitBranch className="size-3.5" />
                                </Button>
                              )}
                              {workspace.permissions.canManageTasks && (
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setEditingTask(t)
                                    setTaskDialogOpen(true)
                                  }}
                                  title="Edit task"
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Registered Assets
              </div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {workspace.summary.assetCount}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Print-Ready
              </div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {workspace.summary.printReadyCount}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Locked Finals
              </div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {workspace.summary.lockedCount}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="font-mono text-[10px] uppercase text-muted-foreground">
                Lock Authority
              </div>
              <div className="mt-1 font-mono text-xs font-semibold">
                {workspace.permissions.canApproveAssets
                  ? "docs:approve_lock active"
                  : "Staging contributor"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  "ALL",
                  "DRAFT",
                  "STAGING",
                  "REVIEW",
                  "PRINT_READY",
                  "LOCKED",
                ] as const
              ).map((st) => (
                <Button
                  key={st}
                  type="button"
                  size="sm"
                  variant={assetStageFilter === st ? "default" : "outline"}
                  className="h-7 px-2.5 font-mono text-[11px]"
                  onClick={() => setAssetStageFilter(st)}
                >
                  {st.replaceAll("_", " ")}
                </Button>
              ))}
            </div>

            {workspace.permissions.canManageAssets && (
              <Button
                type="button"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => {
                  setEditingAsset(null)
                  setAssetDialogOpen(true)
                }}
              >
                <Plus className="size-3.5" />
                Register Deliverable
              </Button>
            )}
          </div>

          {filteredAssets.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center space-y-2">
                <p className="text-sm font-medium">
                  No deliverables in this stage yet
                </p>
                <p className="text-xs text-muted-foreground">
                  Track Drive / Figma / Canva staging links and promote final
                  posters, problem sets, and rulebooks through{" "}
                  <code className="font-mono">docs:approve_lock</code>.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Deliverable & Specs</TableHead>
                      <TableHead>Stage</TableHead>
                      <TableHead>Links</TableHead>
                      <TableHead>Linked Task / Store</TableHead>
                      <TableHead>Approval & Lock</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAssets.map((asset) => {
                      const canApprove = workspace.permissions.canApproveAssets
                      const isLocked = asset.stage === "LOCKED"
                      const canEditThisAsset =
                        !isLocked &&
                        (workspace.permissions.canManageAssets ||
                          asset.owner?.id === actor.id)

                      return (
                        <TableRow key={asset.id}>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{asset.title}</span>
                              <Badge
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                {asset.versionLabel}
                              </Badge>
                            </div>
                            <div className="font-mono text-[10px] text-muted-foreground">
                              {asset.assetType.replaceAll("_", " ")}
                              {asset.specs ? ` · ${asset.specs}` : ""}
                            </div>
                          </TableCell>

                          <TableCell>
                            <Badge
                              variant={assetStageBadgeVariant(asset.stage)}
                              className="gap-1 font-mono text-[10px]"
                            >
                              {isLocked && <Lock className="size-3" />}
                              {asset.stage.replaceAll("_", " ")}
                            </Badge>
                          </TableCell>

                          <TableCell>
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                              {asset.stagingUrl ? (
                                <a
                                  href={asset.stagingUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
                                >
                                  Staging
                                  <ExternalLink className="size-3" />
                                </a>
                              ) : (
                                <span className="text-muted-foreground">
                                  No staging URL
                                </span>
                              )}
                              {asset.finalUrl && (
                                <a
                                  href={asset.finalUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2"
                                >
                                  Final
                                  <ExternalLink className="size-3" />
                                </a>
                              )}
                            </div>
                          </TableCell>

                          <TableCell className="text-xs">
                            <div>
                              {asset.linkedTask?.title ?? (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </div>
                            {asset.inventoryItem && (
                              <div className="font-mono text-[10px] text-muted-foreground">
                                Store: {asset.inventoryItem.name}
                              </div>
                            )}
                          </TableCell>

                          <TableCell className="text-xs">
                            {asset.lockedBy ? (
                              <div>
                                <div className="font-medium">
                                  Locked by {asset.lockedBy.name}
                                </div>
                                <div className="font-mono text-[10px] text-muted-foreground">
                                  {formatShortDate(asset.lockedAt)}
                                </div>
                              </div>
                            ) : asset.approvedBy ? (
                              <div>
                                <div className="font-medium">
                                  Approved by {asset.approvedBy.name}
                                </div>
                                <div className="font-mono text-[10px] text-muted-foreground">
                                  {formatShortDate(asset.approvedAt)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">
                                Owner: {asset.owner?.name ?? "Unassigned"}
                              </span>
                            )}
                          </TableCell>

                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              {canApprove &&
                                asset.stage !== "PRINT_READY" &&
                                asset.stage !== "LOCKED" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1 px-2 text-[11px]"
                                    disabled={
                                      busyKey === `asset-stage:${asset.id}`
                                    }
                                    onClick={() =>
                                      void handleAssetStageAction(
                                        asset,
                                        "PRINT_READY",
                                        "Promoted to Print-Ready",
                                      )
                                    }
                                  >
                                    <PackageCheck className="size-3.5" />
                                    Approve Print
                                  </Button>
                                )}

                              {canApprove && !isLocked && (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  disabled={
                                    busyKey === `asset-stage:${asset.id}`
                                  }
                                  onClick={() =>
                                    void handleAssetStageAction(
                                      asset,
                                      "LOCKED",
                                      "Locked final deliverable",
                                    )
                                  }
                                >
                                  <Lock className="size-3" />
                                  Lock
                                </Button>
                              )}

                              {canApprove && isLocked && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  disabled={
                                    busyKey === `asset-stage:${asset.id}`
                                  }
                                  onClick={() =>
                                    void handleAssetStageAction(
                                      asset,
                                      "PRINT_READY",
                                      "Unlocked deliverable for revision",
                                    )
                                  }
                                >
                                  <LockOpen className="size-3" />
                                  Unlock
                                </Button>
                              )}

                              {(canEditThisAsset || (isLocked && canApprove)) && (
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setEditingAsset(asset)
                                    setAssetDialogOpen(true)
                                  }}
                                  title="Edit deliverable"
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                              )}

                              {workspace.permissions.canManageAssets &&
                                !isLocked && (
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="ghost"
                                    disabled={
                                      busyKey === `asset-del:${asset.id}`
                                    }
                                    onClick={() => void handleDeleteAsset(asset)}
                                    title="Delete deliverable"
                                  >
                                    <Trash2 className="size-3.5" />
                                  </Button>
                                )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <WorkflowTaskDialog
        open={taskDialogOpen}
        onOpenChange={setTaskDialogOpen}
        workspace={workspace}
        task={editingTask}
        onWorkspaceUpdated={(next, msg) => {
          setTaskDialogOpen(false)
          setEditingTask(null)
          applyWorkspace(next, msg)
        }}
      />

      <WorkflowAssetDialog
        open={assetDialogOpen}
        onOpenChange={setAssetDialogOpen}
        workspace={workspace}
        asset={editingAsset}
        onWorkspaceUpdated={(next, msg) => {
          setAssetDialogOpen(false)
          setEditingAsset(null)
          applyWorkspace(next, msg)
        }}
      />

      {pingState && (
        <SlackPingDialog
          open={Boolean(pingState)}
          onOpenChange={(open) => {
            if (!open) setPingState(null)
          }}
          targetUserId={pingState.id}
          targetName={pingState.name}
          targetEmail={pingState.email}
          defaultMessage={pingState.message}
          defaultLinkUrl={
            typeof window !== "undefined"
              ? `${window.location.origin}/?tab=events&eventId=${event.id}&subtab=workflow`
              : null
          }
        />
      )}
    </div>
  )
}
