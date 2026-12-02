import { useState, type ChangeEvent, type FormEvent } from "react"
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  FileSpreadsheet,
  UserCheck,
} from "lucide-react"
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
  type CheckinStatus,
  createRunsheetItem,
  type EventExecutionWorkspace,
  type EventIncidentRecord,
  type EventRunsheetItemRecord,
  importEventCheckinsCsv,
  type IncidentCategory,
  type IncidentSeverity,
  type IncidentStatus,
  registerEventParticipant,
  reportEventIncident,
  type RunsheetStatus,
  updateEventIncident,
  updateRunsheetItem,
} from "@/lib/api"

const INCIDENT_SEVERITIES: IncidentSeverity[] = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]

const INCIDENT_CATEGORIES: IncidentCategory[] = [
  "TECH_AV",
  "NETWORK_JUDGE",
  "FACILITY_SEATING",
  "LOGISTICS_SUPPLIES",
  "PARTICIPANT_DISCIPLINE",
  "OTHER",
]

const INCIDENT_STATUSES: IncidentStatus[] = [
  "OPEN",
  "INVESTIGATING",
  "RESOLVED",
]

const RUNSHEET_STATUSES: RunsheetStatus[] = [
  "UPCOMING",
  "ACTIVE",
  "COMPLETED",
  "DELAYED",
  "SKIPPED",
]

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function CheckinCreateForm({
  workspace,
  onWorkspaceUpdated,
  onClose,
}: {
  workspace: EventExecutionWorkspace
  onWorkspaceUpdated: (
    next: EventExecutionWorkspace,
    message: string,
  ) => void
  onClose: () => void
}) {
  const [participantName, setParticipantName] = useState("")
  const [participantEmail, setParticipantEmail] = useState("")
  const [rollNumber, setRollNumber] = useState("")
  const [batch, setBatch] = useState("")
  const [teamOrHandle, setTeamOrHandle] = useState("")
  const [status, setStatus] = useState<CheckinStatus>("CHECKED_IN")
  const [roomChoice, setRoomChoice] = useState("auto")
  const [notes, setNotes] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const next = await registerEventParticipant(workspace.eventId, {
        participantName: participantName.trim(),
        participantEmail: participantEmail.trim(),
        rollNumber: rollNumber.trim() || null,
        batch: batch.trim() || null,
        teamOrHandle: teamOrHandle.trim() || null,
        status,
        assignedRoomId:
          roomChoice === "auto" || roomChoice === "none" ? null : roomChoice,
        autoAssignRoom: roomChoice === "auto",
        notes: notes.trim() || null,
      })
      onWorkspaceUpdated(
        next,
        status === "CHECKED_IN"
          ? `Checked in ${participantName.trim()}.`
          : `Registered ${participantName.trim()}.`,
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to register participant.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="execution_checkin"
        context={{ eventTitle: workspace.eventTitle }}
        getCurrentValues={() => ({
          participantName,
          participantEmail,
          rollNumber,
          batch,
          teamOrHandle,
          notes,
        })}
        onApply={(fields) => {
          if (typeof fields.participantName === "string")
            setParticipantName(fields.participantName)
          if (typeof fields.participantEmail === "string")
            setParticipantEmail(fields.participantEmail)
          if (typeof fields.rollNumber === "string")
            setRollNumber(fields.rollNumber)
          if (typeof fields.batch === "string") setBatch(fields.batch)
          if (typeof fields.teamOrHandle === "string")
            setTeamOrHandle(fields.teamOrHandle)
          if (typeof fields.notes === "string") setNotes(fields.notes)
        }}
        placeholder="Paste walk-in message (name, email, roll no, handle)..."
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="chk-name">Participant / Lead Name</Label>
          <Input
            id="chk-name"
            required
            minLength={2}
            value={participantName}
            onChange={(e) => setParticipantName(e.target.value)}
            placeholder="e.g. Rohan Sharma"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="chk-email">Email</Label>
          <Input
            id="chk-email"
            type="email"
            required
            value={participantEmail}
            onChange={(e) => setParticipantEmail(e.target.value)}
            placeholder="rohan@newtonschool.co"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="chk-roll">Roll / URN</Label>
          <Input
            id="chk-roll"
            value={rollNumber}
            onChange={(e) => setRollNumber(e.target.value)}
            placeholder="Optional"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="chk-batch">Batch / Year</Label>
          <Input
            id="chk-batch"
            value={batch}
            onChange={(e) => setBatch(e.target.value)}
            placeholder="e.g. 2027"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="chk-handle">Team / Handle</Label>
          <Input
            id="chk-handle"
            value={teamOrHandle}
            onChange={(e) => setTeamOrHandle(e.target.value)}
            placeholder="CF handle or Team"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Desk Action</Label>
          <Select
            value={status}
            onValueChange={(v) => setStatus(v as CheckinStatus)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="CHECKED_IN">Check In Now</SelectItem>
              <SelectItem value="REGISTERED">Pre-Register Only</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Assigned Campus Room</Label>
          <Select value={roomChoice} onValueChange={setRoomChoice}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">
                Auto-assign open seat
              </SelectItem>
              <SelectItem value="none">Unassigned</SelectItem>
              {workspace.rooms.map((rm) => (
                <SelectItem key={rm.id} value={rm.id}>
                  {rm.roomCode} · {rm.allocatedCount}/{rm.capacity} seats (
                  {rm.status})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="chk-notes">Desk Note (Optional)</Label>
        <Input
          id="chk-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Walk-in, laptop adapter issued, etc."
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting
            ? "Saving..."
            : status === "CHECKED_IN"
              ? "Check In Participant"
              : "Register Participant"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ExecutionCheckinDialog({
  open,
  onOpenChange,
  workspace,
  onWorkspaceUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspace: EventExecutionWorkspace
  onWorkspaceUpdated: (
    next: EventExecutionWorkspace,
    message: string,
  ) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserCheck className="size-4" />
            Register / Check In Participant
          </DialogTitle>
          <DialogDescription className="text-xs">
            Generates a unique <code className="font-mono">ALG-XXX</code> desk
            pass and synchronizes seat occupancy on mapped rooms.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <CheckinCreateForm
            key={`checkin-${workspace.eventId}`}
            workspace={workspace}
            onWorkspaceUpdated={onWorkspaceUpdated}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function CsvImportForm({
  eventId,
  onWorkspaceUpdated,
  onClose,
}: {
  eventId: string
  onWorkspaceUpdated: (
    next: EventExecutionWorkspace,
    message: string,
  ) => void
  onClose: () => void
}) {
  const [csvText, setCsvText] = useState(
    "name,email,rollNumber,batch,teamOrHandle\n",
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setCsvText(text)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await importEventCheckinsCsv(eventId, csvText)
      onWorkspaceUpdated(
        res.workspace,
        `Imported ${res.importedCount} registration(s) (${res.skippedCount} skipped/duplicate).`,
      )
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to import CSV roster.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="csv_import"
        context={{ csvMode: "checkin" }}
        getCurrentValues={() => ({ csvText })}
        onApply={(fields) => {
          if (typeof fields.csvText === "string") setCsvText(fields.csvText)
        }}
        placeholder="Paste unstructured participant lines to convert into check-in CSV..."
        buttonLabel="Convert to CSV"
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
        <Label htmlFor="csv-file">Upload CSV File (Optional)</Label>
        <Input
          id="csv-file"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void handleFileUpload(e)}
          className="text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="csv-body">
          Or Paste Rows (<code className="font-mono">name,email,rollNumber,batch,teamOrHandle</code>)
        </Label>
        <textarea
          id="csv-body"
          rows={7}
          required
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Importing..." : "Import Registrants"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ExecutionCsvImportDialog({
  open,
  onOpenChange,
  eventId,
  onWorkspaceUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  eventId: string
  onWorkspaceUpdated: (
    next: EventExecutionWorkspace,
    message: string,
  ) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileSpreadsheet className="size-4" />
            Import Event Registration CSV
          </DialogTitle>
          <DialogDescription className="text-xs">
            Bulk-load Unstop or Google Form registrants with duplicate email
            protection and automatic desk pass codes.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <CsvImportForm
            key={`csv-${eventId}`}
            eventId={eventId}
            onWorkspaceUpdated={onWorkspaceUpdated}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RunsheetItemForm({
  workspace,
  item,
  onWorkspaceUpdated,
  onClose,
}: {
  workspace: EventExecutionWorkspace
  item: EventRunsheetItemRecord | null
  onWorkspaceUpdated: (
    next: EventExecutionWorkspace,
    message: string,
  ) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(item?.title ?? "")
  const [description, setDescription] = useState(item?.description ?? "")
  const [scheduledAt, setScheduledAt] = useState(
    toLocalDateTimeInput(item?.scheduledAt ?? workspace.startsAt),
  )
  const [durationMinutes, setDurationMinutes] = useState(
    String(item?.durationMinutes ?? 30),
  )
  const [roomId, setRoomId] = useState(item?.room?.id ?? "none")
  const [ownerUserId, setOwnerUserId] = useState(item?.owner?.id ?? "none")
  const [status, setStatus] = useState<RunsheetStatus>(
    item?.status ?? "UPCOMING",
  )
  const [delayMinutes, setDelayMinutes] = useState(
    String(item?.delayMinutes ?? 0),
  )
  const [notes, setNotes] = useState(item?.notes ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsedTime = new Date(scheduledAt)
    if (Number.isNaN(parsedTime.getTime())) {
      setError("Enter a valid scheduled timestamp.")
      return
    }
    const dur = Number(durationMinutes)
    if (!Number.isInteger(dur) || dur < 5) {
      setError("Duration must be at least 5 minutes.")
      return
    }
    const delay = Number(delayMinutes)
    if (!Number.isInteger(delay) || delay < 0) {
      setError("Delay minutes must be 0 or greater.")
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        scheduledAt: parsedTime.toISOString(),
        durationMinutes: dur,
        roomId: roomId === "none" ? null : roomId,
        ownerUserId: ownerUserId === "none" ? null : ownerUserId,
        notes: notes.trim() || null,
      }
      if (item) {
        const next = await updateRunsheetItem(workspace.eventId, item.id, {
          ...payload,
          status,
          delayMinutes: delay,
        })
        onWorkspaceUpdated(next, `Updated runsheet block "${title.trim()}".`)
      } else {
        const next = await createRunsheetItem(workspace.eventId, payload)
        onWorkspaceUpdated(next, `Added runsheet block "${title.trim()}".`)
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save runsheet block.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="execution_runsheet"
        context={{ eventTitle: workspace.eventTitle }}
        getCurrentValues={() => ({
          title,
          description,
          scheduledAt,
          durationMinutes,
          notes,
        })}
        onApply={(fields) => {
          if (typeof fields.title === "string") setTitle(fields.title)
          if (typeof fields.description === "string")
            setDescription(fields.description)
          if (typeof fields.scheduledAt === "string")
            setScheduledAt(fields.scheduledAt)
          if (typeof fields.durationMinutes === "string")
            setDurationMinutes(fields.durationMinutes)
          if (typeof fields.notes === "string") setNotes(fields.notes)
        }}
        placeholder="e.g. Opening ceremony & judge demo 20 mins with stage mic"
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
        <Label htmlFor="rs-title">Block Title</Label>
        <Input
          id="rs-title"
          required
          minLength={2}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Opening Briefing & Problem Window Open"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rs-time">Scheduled Time</Label>
          <Input
            id="rs-time"
            type="datetime-local"
            required
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="rs-dur">Duration (Minutes)</Label>
          <Input
            id="rs-dur"
            type="number"
            min={5}
            max={720}
            required
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Target Campus Room (Optional)</Label>
          <Select value={roomId} onValueChange={setRoomId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">All / Venue-wide</SelectItem>
              {workspace.rooms.map((rm) => (
                <SelectItem key={rm.id} value={rm.id}>
                  {rm.roomCode} · {rm.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {item && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select
                value={status}
                onValueChange={(v) => setStatus(v as RunsheetStatus)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RUNSHEET_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rs-delay">Delay (min)</Label>
              <Input
                id="rs-delay"
                type="number"
                min={0}
                value={delayMinutes}
                onChange={(e) => setDelayMinutes(e.target.value)}
              />
            </div>
          </div>
        )}
      </div>

      <SearchableMemberPicker
        label="Cue Owner"
        members={workspace.options.members}
        value={ownerUserId}
        onChange={setOwnerUserId}
        allowUnassigned
        placeholder="Search block owner..."
      />

      <div className="space-y-1.5">
        <Label htmlFor="rs-desc">Cue Description / Notes</Label>
        <textarea
          id="rs-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rs-notes">Live Adjustment Note</Label>
        <Input
          id="rs-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : item ? "Save Cue" : "Add Runsheet Block"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ExecutionRunsheetDialog({
  open,
  onOpenChange,
  workspace,
  item,
  onWorkspaceUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspace: EventExecutionWorkspace
  item: EventRunsheetItemRecord | null
  onWorkspaceUpdated: (
    next: EventExecutionWorkspace,
    message: string,
  ) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Clock className="size-4" />
            {item ? "Edit Runsheet Cue" : "Add Runsheet Block"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Minute-by-minute schedule cues and live timing tracking for{" "}
            {workspace.eventTitle}.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <RunsheetItemForm
            key={item?.id ?? "new-runsheet-item"}
            workspace={workspace}
            item={item}
            onWorkspaceUpdated={onWorkspaceUpdated}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function IncidentForm({
  workspace,
  incident,
  onWorkspaceUpdated,
  onClose,
}: {
  workspace: EventExecutionWorkspace
  incident: EventIncidentRecord | null
  onWorkspaceUpdated: (
    next: EventExecutionWorkspace,
    message: string,
  ) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(incident?.title ?? "")
  const [description, setDescription] = useState(incident?.description ?? "")
  const [severity, setSeverity] = useState<IncidentSeverity>(
    incident?.severity ?? "HIGH",
  )
  const [category, setCategory] = useState<IncidentCategory>(
    incident?.category ?? "TECH_AV",
  )
  const [status, setStatus] = useState<IncidentStatus>(
    incident?.status ?? "OPEN",
  )
  const [roomId, setRoomId] = useState(incident?.room?.id ?? "none")
  const [assignedToUserId, setAssignedToUserId] = useState(
    incident?.assignedTo?.id ?? "none",
  )
  const [resolutionNote, setResolutionNote] = useState(
    incident?.resolutionNote ?? "",
  )
  const [escalateToSlack, setEscalateToSlack] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      if (incident) {
        const next = await updateEventIncident(workspace.eventId, incident.id, {
          status,
          severity,
          assignedToUserId:
            assignedToUserId === "none" ? null : assignedToUserId,
          resolutionNote: resolutionNote.trim() || null,
        })
        onWorkspaceUpdated(next, `Updated incident "${incident.title}".`)
      } else {
        const next = await reportEventIncident(workspace.eventId, {
          title: title.trim(),
          description: description.trim() || null,
          severity,
          category,
          roomId: roomId === "none" ? null : roomId,
          assignedToUserId:
            assignedToUserId === "none" ? null : assignedToUserId,
          escalateToSlack,
        })
        onWorkspaceUpdated(next, `Logged live incident "${title.trim()}".`)
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save incident.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="execution_incident"
        context={{ eventTitle: workspace.eventTitle }}
        getCurrentValues={() => ({
          title,
          description,
          severity,
          category,
          resolutionNote,
        })}
        onApply={(fields) => {
          if (typeof fields.title === "string") setTitle(fields.title)
          if (typeof fields.description === "string")
            setDescription(fields.description)
          if (
            fields.severity === "LOW" ||
            fields.severity === "MEDIUM" ||
            fields.severity === "HIGH" ||
            fields.severity === "CRITICAL"
          ) {
            setSeverity(fields.severity)
          }
          if (
            fields.category === "TECH_AV" ||
            fields.category === "NETWORK_JUDGE" ||
            fields.category === "FACILITY_SEATING" ||
            fields.category === "LOGISTICS_SUPPLIES" ||
            fields.category === "PARTICIPANT_DISCIPLINE" ||
            fields.category === "OTHER"
          ) {
            setCategory(fields.category)
          }
          if (typeof fields.resolutionNote === "string")
            setResolutionNote(fields.resolutionNote)
        }}
        placeholder="e.g. Lab 302 projector HDMI cut out — urgent hardware backup needed"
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

      {!incident ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="inc-title">Incident Summary</Label>
            <Input
              id="inc-title"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Lab 306 HDMI splitter failing on main projector"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Severity</Label>
              <Select
                value={severity}
                onValueChange={(v) => setSeverity(v as IncidentSeverity)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INCIDENT_SEVERITIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as IncidentCategory)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INCIDENT_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c.replaceAll("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Room (Optional)</Label>
              <Select value={roomId} onValueChange={setRoomId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">General Venue</SelectItem>
                  {workspace.rooms.map((rm) => (
                    <SelectItem key={rm.id} value={rm.id}>
                      {rm.roomCode} · {rm.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inc-desc">Details / Location</Label>
            <textarea
              id="inc-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            />
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Resolution Status</Label>
            <Select
              value={status}
              onValueChange={(v) => setStatus(v as IncidentStatus)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INCIDENT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Severity</Label>
            <Select
              value={severity}
              onValueChange={(v) => setSeverity(v as IncidentSeverity)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INCIDENT_SEVERITIES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      <SearchableMemberPicker
        label="Assign Responder"
        members={workspace.options.members}
        value={assignedToUserId}
        onChange={setAssignedToUserId}
        allowUnassigned
        placeholder="Search Tech Support or Room-In-Charge..."
      />

      {incident ? (
        <div className="space-y-1.5">
          <Label htmlFor="inc-res-note">Resolution / Handoff Note</Label>
          <textarea
            id="inc-res-note"
            rows={2}
            value={resolutionNote}
            onChange={(e) => setResolutionNote(e.target.value)}
            placeholder="Swapped HDMI adapter from 3F Store Room, display stable."
            className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          />
        </div>
      ) : (
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
          <input
            type="checkbox"
            checked={escalateToSlack}
            onChange={(e) => setEscalateToSlack(e.target.checked)}
            className="size-3.5 accent-foreground"
          />
          <span>
            Escalate immediately to Admin Audit Slack channels
          </span>
        </label>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting
            ? "Saving..."
            : incident
              ? "Update Incident"
              : "Log Incident"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ExecutionIncidentDialog({
  open,
  onOpenChange,
  workspace,
  incident,
  onWorkspaceUpdated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspace: EventExecutionWorkspace
  incident: EventIncidentRecord | null
  onWorkspaceUpdated: (
    next: EventExecutionWorkspace,
    message: string,
  ) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="size-4" />
            {incident ? `Triage: ${incident.title}` : "Log Live Incident"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Track live hardware, network, seating, or logistics issues during{" "}
            {workspace.eventTitle}.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <IncidentForm
            key={incident?.id ?? "new-incident"}
            workspace={workspace}
            incident={incident}
            onWorkspaceUpdated={onWorkspaceUpdated}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
