import { useState, type FormEvent } from "react"
import { AlertCircle, GitBranch, Lock, PackageCheck } from "lucide-react"
import { SearchableMemberPicker } from "@/components/searchable-member-picker"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ApiError,
  type AssetStage,
  createEventAsset,
  createWorkflowTask,
  type EventAssetRecord,
  type EventAssetType,
  type EventWorkflowWorkspace,
  type TaskPriority,
  updateEventAsset,
  updateWorkflowTask,
  type WorkflowPhase,
  type WorkflowTaskRecord,
  type WorkflowTaskStatus,
} from "@/lib/api"

const PHASES: WorkflowPhase[] = [
  "PRE_EVENT",
  "DAY_BEFORE",
  "EVENT_DAY",
  "POST_EVENT",
]

const PRIORITIES: TaskPriority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"]

const TASK_STATUSES: WorkflowTaskStatus[] = [
  "BACKLOG",
  "READY",
  "IN_PROGRESS",
  "IN_REVIEW",
  "VERIFIED",
  "BLOCKED",
]

const ASSET_TYPES: EventAssetType[] = [
  "POSTER_DESIGN",
  "BANNER_PRINT",
  "PROBLEM_SET",
  "EDITORIAL_SOLUTIONS",
  "RULEBOOK",
  "SLIDE_DECK",
  "RUNBOOK",
  "FORM_LINK",
  "OTHER",
]

const ASSET_STAGES: AssetStage[] = [
  "DRAFT",
  "STAGING",
  "REVIEW",
  "PRINT_READY",
  "LOCKED",
]

function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function WorkflowTaskForm({
  workspace,
  task,
  onWorkspaceUpdated,
  onClose,
}: {
  workspace: EventWorkflowWorkspace
  task: WorkflowTaskRecord | null
  onWorkspaceUpdated: (
    next: EventWorkflowWorkspace,
    message: string,
  ) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(task?.title ?? "")
  const [description, setDescription] = useState(task?.description ?? "")
  const [phase, setPhase] = useState<WorkflowPhase>(
    task?.phase ?? "PRE_EVENT",
  )
  const [priority, setPriority] = useState<TaskPriority>(
    task?.priority ?? "MEDIUM",
  )
  const [status, setStatus] = useState<WorkflowTaskStatus>(
    task?.status ?? "READY",
  )
  const [ownerUserId, setOwnerUserId] = useState(task?.owner?.id ?? "none")
  const [backupUserId, setBackupUserId] = useState(
    task?.backupOwner?.id ?? "none",
  )
  const [departmentId, setDepartmentId] = useState(
    task?.department?.id ?? "none",
  )
  const [roomId, setRoomId] = useState(task?.room?.id ?? "none")
  const [dueAt, setDueAt] = useState(toLocalDateTimeInput(task?.dueAt ?? null))
  const [estimatedMinutes, setEstimatedMinutes] = useState(
    task?.estimatedMinutes ? String(task.estimatedMinutes) : "",
  )
  const [verificationNote, setVerificationNote] = useState(
    task?.verificationNote ?? "",
  )
  const [dependsOnTaskIds, setDependsOnTaskIds] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const togglePrereq = (id: string) => {
    setDependsOnTaskIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (
      ownerUserId !== "none" &&
      backupUserId !== "none" &&
      ownerUserId === backupUserId
    ) {
      setError("Backup owner must be a different member from Primary owner.")
      return
    }

    const parsedMins = estimatedMinutes.trim()
      ? Number(estimatedMinutes.trim())
      : null
    if (
      parsedMins !== null &&
      (!Number.isInteger(parsedMins) || parsedMins < 5)
    ) {
      setError("Estimated duration must be at least 5 minutes.")
      return
    }

    const dueIso = dueAt.trim() ? new Date(dueAt).toISOString() : null

    setSubmitting(true)
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        phase,
        priority,
        status,
        ownerUserId: ownerUserId === "none" ? null : ownerUserId,
        backupUserId: backupUserId === "none" ? null : backupUserId,
        departmentId: departmentId === "none" ? null : departmentId,
        roomId: roomId === "none" ? null : roomId,
        dueAt: dueIso,
        estimatedMinutes: parsedMins,
        verificationNote: verificationNote.trim() || null,
      }
      if (task) {
        const next = await updateWorkflowTask(workspace.eventId, task.id, payload)
        onWorkspaceUpdated(next, `Updated task "${title.trim()}".`)
      } else {
        const next = await createWorkflowTask(workspace.eventId, {
          ...payload,
          dependsOnTaskIds,
        })
        onWorkspaceUpdated(next, `Added workflow task "${title.trim()}".`)
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save workflow task.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="workflow_task"
        context={{ eventTitle: workspace.eventTitle }}
        getCurrentValues={() => ({
          title,
          description,
          phase,
          priority,
          dueAt,
          estimatedMinutes,
          verificationNote,
        })}
        onApply={(fields) => {
          if (typeof fields.title === "string") setTitle(fields.title)
          if (typeof fields.description === "string")
            setDescription(fields.description)
          if (
            fields.phase === "PRE_EVENT" ||
            fields.phase === "DAY_BEFORE" ||
            fields.phase === "EVENT_DAY" ||
            fields.phase === "POST_EVENT"
          ) {
            setPhase(fields.phase)
          }
          if (
            fields.priority === "LOW" ||
            fields.priority === "MEDIUM" ||
            fields.priority === "HIGH" ||
            fields.priority === "CRITICAL"
          ) {
            setPriority(fields.priority)
          }
          if (typeof fields.dueAt === "string") setDueAt(fields.dueAt)
          if (typeof fields.estimatedMinutes === "string")
            setEstimatedMinutes(fields.estimatedMinutes)
          if (typeof fields.verificationNote === "string")
            setVerificationNote(fields.verificationNote)
        }}
        placeholder="e.g. Set up 250 CF handle accounts & print room seating posters before day-before dry run"
      />
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="wf-task-title">Task Title</Label>
        <Input
          id="wf-task-title"
          required
          minLength={2}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Print door signage and verify judge scoreboard"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>Execution Phase</Label>
          <Select
            value={phase}
            onValueChange={(v) => setPhase(v as WorkflowPhase)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PHASES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Priority</Label>
          <Select
            value={priority}
            onValueChange={(v) => setPriority(v as TaskPriority)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select
            value={status}
            onValueChange={(v) => setStatus(v as WorkflowTaskStatus)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TASK_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SearchableMemberPicker
          label="Primary Owner"
          members={workspace.options.members}
          value={ownerUserId}
          onChange={setOwnerUserId}
          allowUnassigned
          placeholder="Search primary owner..."
        />

        <SearchableMemberPicker
          label="Backup Owner"
          members={workspace.options.members}
          value={backupUserId}
          onChange={setBackupUserId}
          allowUnassigned
          placeholder="Search backup owner..."
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Department</Label>
          <Select value={departmentId} onValueChange={setDepartmentId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">General / Cross-team</SelectItem>
              {workspace.options.departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Target Campus Room (Optional)</Label>
          <Select value={roomId} onValueChange={setRoomId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No specific room</SelectItem>
              {workspace.options.rooms.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.roomCode} · {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wf-due">Deadline (Optional)</Label>
          <Input
            id="wf-due"
            type="datetime-local"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wf-mins">Estimated Minutes</Label>
          <Input
            id="wf-mins"
            type="number"
            min={5}
            value={estimatedMinutes}
            onChange={(e) => setEstimatedMinutes(e.target.value)}
            placeholder="e.g. 60"
          />
        </div>
      </div>

      {!task && workspace.tasks.length > 0 && (
        <div className="space-y-2">
          <Label>Upstream Prerequisites (DAG Blockers)</Label>
          <div className="max-h-32 overflow-y-auto divide-y divide-border/60 rounded-lg border border-border bg-muted/10 p-1">
            {workspace.tasks.map((candidate) => (
              <label
                key={candidate.id}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs hover:bg-muted/50"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={dependsOnTaskIds.includes(candidate.id)}
                    onChange={() => togglePrereq(candidate.id)}
                    className="size-3.5 accent-foreground"
                  />
                  <span className="truncate">{candidate.title}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {candidate.status}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="wf-desc">Execution Notes / Checklist</Label>
        <textarea
          id="wf-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="wf-ver-note">Verification / Handoff Note</Label>
        <Input
          id="wf-ver-note"
          value={verificationNote}
          onChange={(e) => setVerificationNote(e.target.value)}
          placeholder="Proof, location, or handoff status..."
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : task ? "Save Task" : "Create Task"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function WorkflowTaskDialog({
  open,
  onOpenChange,
  workspace,
  task,
  onWorkspaceUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspace: EventWorkflowWorkspace
  task: WorkflowTaskRecord | null
  onWorkspaceUpdated: (
    next: EventWorkflowWorkspace,
    message: string,
  ) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <GitBranch className="size-4" />
            {task ? "Edit Workflow Task" : "Create Workflow Task"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Assign Primary + Backup owners and wire dependency blockers inside{" "}
            {workspace.eventTitle}.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <WorkflowTaskForm
            key={task?.id ?? "new-wf-task"}
            workspace={workspace}
            task={task}
            onWorkspaceUpdated={onWorkspaceUpdated}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function WorkflowAssetForm({
  workspace,
  asset,
  onWorkspaceUpdated,
  onClose,
}: {
  workspace: EventWorkflowWorkspace
  asset: EventAssetRecord | null
  onWorkspaceUpdated: (
    next: EventWorkflowWorkspace,
    message: string,
  ) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(asset?.title ?? "")
  const [assetType, setAssetType] = useState<EventAssetType>(
    asset?.assetType ?? "POSTER_DESIGN",
  )
  const [stage, setStage] = useState<AssetStage>(asset?.stage ?? "DRAFT")
  const [versionLabel, setVersionLabel] = useState(
    asset?.versionLabel ?? "v1.0",
  )
  const [stagingUrl, setStagingUrl] = useState(asset?.stagingUrl ?? "")
  const [finalUrl, setFinalUrl] = useState(asset?.finalUrl ?? "")
  const [specs, setSpecs] = useState(asset?.specs ?? "")
  const [notes, setNotes] = useState(asset?.notes ?? "")
  const [linkedTaskId, setLinkedTaskId] = useState(
    asset?.linkedTask?.id ?? "none",
  )
  const [inventoryItemId, setInventoryItemId] = useState(
    asset?.inventoryItem?.id ?? "none",
  )
  const [ownerUserId, setOwnerUserId] = useState(asset?.owner?.id ?? "none")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canApprove = workspace.permissions.canApproveAssets
  const availableStages = canApprove
    ? ASSET_STAGES
    : ASSET_STAGES.filter((s) => s !== "PRINT_READY" && s !== "LOCKED")

  const isLockedExisting = asset?.stage === "LOCKED"

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const payload = {
        title: title.trim(),
        assetType,
        stage,
        versionLabel: versionLabel.trim() || "v1.0",
        stagingUrl: stagingUrl.trim() || null,
        finalUrl: finalUrl.trim() || null,
        specs: specs.trim() || null,
        notes: notes.trim() || null,
        linkedTaskId: linkedTaskId === "none" ? null : linkedTaskId,
        inventoryItemId: inventoryItemId === "none" ? null : inventoryItemId,
        ownerUserId: ownerUserId === "none" ? null : ownerUserId,
      }
      if (asset) {
        const next = await updateEventAsset(
          workspace.eventId,
          asset.id,
          isLockedExisting ? { stage } : payload,
        )
        onWorkspaceUpdated(next, `Updated asset "${title.trim()}".`)
      } else {
        const next = await createEventAsset(workspace.eventId, payload)
        onWorkspaceUpdated(next, `Registered asset "${title.trim()}".`)
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save event asset.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="workflow_asset"
        context={{ eventTitle: workspace.eventTitle }}
        getCurrentValues={() => ({
          title,
          assetType,
          versionLabel,
          stagingUrl,
          finalUrl,
          specs,
          notes,
        })}
        onApply={(fields) => {
          if (typeof fields.title === "string") setTitle(fields.title)
          if (
            fields.assetType === "POSTER_DESIGN" ||
            fields.assetType === "BANNER_PRINT" ||
            fields.assetType === "PROBLEM_SET" ||
            fields.assetType === "EDITORIAL_SOLUTIONS" ||
            fields.assetType === "RULEBOOK" ||
            fields.assetType === "SLIDE_DECK" ||
            fields.assetType === "RUNBOOK" ||
            fields.assetType === "FORM_LINK" ||
            fields.assetType === "OTHER"
          ) {
            setAssetType(fields.assetType)
          }
          if (typeof fields.versionLabel === "string")
            setVersionLabel(fields.versionLabel)
          if (typeof fields.stagingUrl === "string")
            setStagingUrl(fields.stagingUrl)
          if (typeof fields.finalUrl === "string") setFinalUrl(fields.finalUrl)
          if (typeof fields.specs === "string") setSpecs(fields.specs)
          if (typeof fields.notes === "string") setNotes(fields.notes)
        }}
        placeholder="e.g. 6ft standee banner CMYK print spec or Canva staging link..."
      />
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLockedExisting && (
        <div className="flex items-start gap-2 rounded-lg border border-foreground/30 bg-muted/40 p-3 text-xs">
          <Lock className="mt-0.5 size-4 shrink-0" />
          <span>
            This asset is currently <strong>LOCKED</strong>. Change its stage
            below with <code className="font-mono">docs:approve_lock</code> to
            unlock before editing fields.
          </span>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="asset-title">Asset Title</Label>
        <Input
          id="asset-title"
          required
          minLength={2}
          disabled={isLockedExisting}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Official Contest Rulebook PDF"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>Asset Type</Label>
          <Select
            disabled={isLockedExisting}
            value={assetType}
            onValueChange={(v) => setAssetType(v as EventAssetType)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ASSET_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Pipeline Stage</Label>
          <Select
            value={stage}
            onValueChange={(v) => setStage(v as AssetStage)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableStages.map((s) => (
                <SelectItem key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="asset-ver">Version Tag</Label>
          <Input
            id="asset-ver"
            disabled={isLockedExisting}
            value={versionLabel}
            onChange={(e) => setVersionLabel(e.target.value)}
            placeholder="v1.0"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="asset-staging-url">Staging URL (Drive / Figma / Canva)</Label>
          <Input
            id="asset-staging-url"
            disabled={isLockedExisting}
            value={stagingUrl}
            onChange={(e) => setStagingUrl(e.target.value)}
            placeholder="https://drive.google.com/..."
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="asset-final-url">Final Print-Ready / Locked URL</Label>
          <Input
            id="asset-final-url"
            disabled={isLockedExisting}
            value={finalUrl}
            onChange={(e) => setFinalUrl(e.target.value)}
            placeholder="https://drive.google.com/..."
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Linked Workflow Task (Optional)</Label>
          <Select
            disabled={isLockedExisting}
            value={linkedTaskId}
            onValueChange={setLinkedTaskId}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No linked task</SelectItem>
              {workspace.tasks.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Linked Store Item (Optional)</Label>
          <Select
            disabled={isLockedExisting}
            value={inventoryItemId}
            onValueChange={setInventoryItemId}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Digital / Not stocked in Store</SelectItem>
              {workspace.options.inventoryItems.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                  {item.sku ? ` (${item.sku})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!isLockedExisting && (
        <SearchableMemberPicker
          label="Asset Owner"
          members={workspace.options.members}
          value={ownerUserId}
          onChange={setOwnerUserId}
          allowUnassigned
          unassignedLabel="Current user"
          placeholder="Search designer or problem author..."
        />
      )}

      <div className="space-y-1.5">
        <Label htmlFor="asset-specs">Print / Format Specifications</Label>
        <Input
          id="asset-specs"
          disabled={isLockedExisting}
          value={specs}
          onChange={(e) => setSpecs(e.target.value)}
          placeholder="e.g. A3 matte 300gsm · 12 prints"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="asset-notes">Review / Lock Notes</Label>
        <textarea
          id="asset-notes"
          rows={2}
          disabled={isLockedExisting}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting
            ? "Saving..."
            : isLockedExisting
              ? "Apply Stage Change"
              : asset
                ? "Save Asset"
                : "Register Asset"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function WorkflowAssetDialog({
  open,
  onOpenChange,
  workspace,
  asset,
  onWorkspaceUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspace: EventWorkflowWorkspace
  asset: EventAssetRecord | null
  onWorkspaceUpdated: (
    next: EventWorkflowWorkspace,
    message: string,
  ) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <PackageCheck className="size-4" />
            {asset ? "Manage Event Deliverable" : "Register Event Deliverable"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Track staging links, print specifications, and{" "}
            <code className="font-mono">docs:approve_lock</code> promotion into
            final print-ready / locked deliverables.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <WorkflowAssetForm
            key={asset?.id ?? "new-wf-asset"}
            workspace={workspace}
            asset={asset}
            onWorkspaceUpdated={onWorkspaceUpdated}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
