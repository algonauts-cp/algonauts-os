import { useMemo, useState, type FormEvent } from "react"
import {
  AlertCircle,
  CalendarRange,
  Check,
  MapPin,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react"
import {
  CampusBlueprintMap,
  type CampusSlotTemplate,
} from "@/components/campus-blueprint-map"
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
  addEventRosterMember,
  ApiError,
  createEvent,
  createEventRoom,
  deleteEvent,
  type EventCandidateMember,
  type EventCategory,
  type EventRecord,
  type EventRoomRecord,
  type EventRosterMemberRecord,
  type EventStatus,
  type EventTempRole,
  type RoomAllocationStatus,
  type RoomZoneKind,
  seedCampusEventRooms,
  updateEvent,
  updateEventRoom,
  updateEventRosterMember,
} from "@/lib/api"

const EVENT_CATEGORIES: EventCategory[] = [
  "CONTEST",
  "WORKSHOP",
  "HACKATHON",
  "ORIENTATION",
  "GENERAL",
]

const EVENT_STATUSES: EventStatus[] = [
  "DRAFT",
  "PLANNING",
  "READY",
  "LIVE",
  "COMPLETED",
  "CANCELLED",
]

const ROOM_ZONES: RoomZoneKind[] = [
  "REGISTRATION",
  "MAIN_STAGE",
  "CONTEST_LAB",
  "WORKSHOP_ROOM",
  "HELP_DESK",
  "HOLDING_STORAGE",
  "REFRESHMENTS",
  "OTHER",
]

const ROOM_STATUSES: RoomAllocationStatus[] = [
  "PLANNED",
  "READY",
  "ACTIVE",
  "FULL",
  "CLOSED",
]

const TEMP_ROLES: EventTempRole[] = [
  "EVENT_LEAD",
  "STAGE_COORDINATOR",
  "ROOM_IN_CHARGE",
  "REGISTRATION_DESK",
  "TECH_SUPPORT",
  "PROBLEM_SETTER",
  "JUDGE",
  "LOGISTICS_RUNNER",
  "PHOTOGRAPHY_MEDIA",
  "VOLUNTEER",
]

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function getDefaultEventDates() {
  const start = new Date()
  start.setMinutes(0, 0, 0)
  start.setDate(start.getDate() + 7)
  start.setHours(10, 0, 0, 0)
  const end = new Date(start.getTime() + 4 * 3600_000)
  return {
    startsAt: toLocalDateTimeInput(start),
    endsAt: toLocalDateTimeInput(end),
  }
}

function SearchableMemberPicker({
  label,
  members,
  value,
  onChange,
  allowUnassigned = false,
  unassignedLabel = "Unassigned",
  placeholder = "Search member by name, email, or year...",
}: {
  label: string
  members: EventCandidateMember[]
  value: string
  onChange: (nextUserId: string) => void
  allowUnassigned?: boolean
  unassignedLabel?: string
  placeholder?: string
}) {
  const [search, setSearch] = useState("")

  const selectedMember = useMemo(
    () => members.find((m) => m.id === value) ?? null,
    [members, value],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return members
    return members.filter((m) => {
      const yearStr = m.graduationYear ? String(m.graduationYear) : ""
      const batchStr = m.batch ?? ""
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        yearStr.includes(q) ||
        batchStr.toLowerCase().includes(q)
      )
    })
  }, [members, search])

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>{label}</Label>
        {selectedMember ? (
          <div className="inline-flex items-center gap-1.5 rounded-md border border-foreground bg-foreground px-2 py-0.5 text-[11px] font-medium text-background">
            <span className="max-w-[220px] truncate">{selectedMember.name}</span>
            {allowUnassigned && (
              <button
                type="button"
                onClick={() => onChange("none")}
                aria-label="Clear selected member"
                className="rounded-sm opacity-80 hover:opacity-100"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        ) : (
          allowUnassigned && (
            <span className="font-mono text-[11px] text-muted-foreground">
              {unassignedLabel}
            </span>
          )
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          className="h-8 pl-8 pr-8 text-xs"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label="Clear search"
            className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      <div className="max-h-36 overflow-y-auto divide-y divide-border/60 rounded-lg border border-border bg-background">
        {allowUnassigned && !search.trim() && (
          <button
            type="button"
            onClick={() => onChange("none")}
            className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
              value === "none"
                ? "bg-foreground text-background"
                : "hover:bg-muted/50"
            }`}
          >
            <span className="font-medium">{unassignedLabel}</span>
            {value === "none" && <Check className="size-3.5 shrink-0" />}
          </button>
        )}

        {filtered.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs text-muted-foreground">
            {members.length === 0
              ? "No eligible members available."
              : `No club members match "${search.trim()}".`}
          </div>
        ) : (
          filtered.map((m) => {
            const isSelected = value === m.id
            const cohort = [
              m.batch,
              m.graduationYear ? `Class of ${m.graduationYear}` : null,
            ]
              .filter(Boolean)
              .join(" · ")
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChange(m.id)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                  isSelected
                    ? "bg-foreground text-background"
                    : "hover:bg-muted/50"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">{m.name}</div>
                  <div
                    className={`truncate font-mono text-[10px] ${
                      isSelected
                        ? "text-background/75"
                        : "text-muted-foreground"
                    }`}
                  >
                    {m.email}
                    {cohort ? ` · ${cohort}` : ""}
                  </div>
                </div>
                {isSelected && <Check className="size-3.5 shrink-0" />}
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}

function EventEditorForm({
  event,
  candidates,
  onSaved,
  onClose,
}: {
  event: EventRecord | null
  candidates: EventCandidateMember[]
  onSaved: (updated: EventRecord, message: string) => void
  onClose: () => void
}) {
  const defaults = getDefaultEventDates()
  const [title, setTitle] = useState(event?.title ?? "")
  const [category, setCategory] = useState<EventCategory>(
    event?.category ?? "CONTEST",
  )
  const [status, setStatus] = useState<EventStatus>(
    event?.status ?? "PLANNING",
  )
  const [startsAt, setStartsAt] = useState(
    event ? toLocalDateTimeInput(new Date(event.startsAt)) : defaults.startsAt,
  )
  const [endsAt, setEndsAt] = useState(
    event ? toLocalDateTimeInput(new Date(event.endsAt)) : defaults.endsAt,
  )
  const [venueSummary, setVenueSummary] = useState(event?.venueSummary ?? "")
  const [expectedParticipants, setExpectedParticipants] = useState(
    event?.expectedParticipants ? String(event.expectedParticipants) : "",
  )
  const [leadUserId, setLeadUserId] = useState(event?.lead?.id ?? "none")
  const [description, setDescription] = useState(event?.description ?? "")
  const [selectedRoomCodes, setSelectedRoomCodes] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const existingMappedCodes = useMemo(
    () => (event?.rooms ?? []).map((room) => room.roomCode),
    [event],
  )

  const handleToggleRoomCode = (roomCode: string) => {
    const codeUpper = roomCode.trim().toUpperCase()
    setSelectedRoomCodes((prev) =>
      prev.some((code) => code.toUpperCase() === codeUpper)
        ? prev.filter((code) => code.toUpperCase() !== codeUpper)
        : [...prev, roomCode],
    )
  }

  const handleBatchSelectRooms = (codesToAdd: string[]) => {
    setSelectedRoomCodes((prev) => {
      const seen = new Set(prev.map((c) => c.toUpperCase()))
      const existingSet = new Set(
        existingMappedCodes.map((c) => c.toUpperCase()),
      )
      const next = [...prev]
      for (const code of codesToAdd) {
        const upper = code.trim().toUpperCase()
        if (!seen.has(upper) && !existingSet.has(upper)) {
          seen.add(upper)
          next.push(code)
        }
      }
      return next
    })
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const startDate = new Date(startsAt)
    const endDate = new Date(endsAt)
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setError("Enter valid event start and end timestamps.")
      return
    }
    if (endDate <= startDate) {
      setError("End time must be after start time.")
      return
    }
    const parsedCap = expectedParticipants.trim()
      ? Number(expectedParticipants.trim())
      : null
    if (parsedCap !== null && (!Number.isInteger(parsedCap) || parsedCap < 1)) {
      setError("Expected participants must be a positive integer.")
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        title: title.trim(),
        category,
        venueSummary: venueSummary.trim() || null,
        startsAt: startDate.toISOString(),
        endsAt: endDate.toISOString(),
        timezone: "Asia/Kolkata",
        expectedParticipants: parsedCap,
        leadUserId: leadUserId === "none" ? null : leadUserId,
        description: description.trim() || null,
      }
      if (event) {
        const res = await updateEvent(event.id, { ...payload, status })
        let finalEvent = res.event
        if (selectedRoomCodes.length > 0) {
          const seeded = await seedCampusEventRooms(event.id, {
            roomCodes: selectedRoomCodes,
          })
          finalEvent = seeded.event
        }
        onSaved(
          finalEvent,
          selectedRoomCodes.length > 0
            ? `Updated event "${finalEvent.title}" and added ${selectedRoomCodes.length} selected room${selectedRoomCodes.length === 1 ? "" : "s"}.`
            : `Updated event "${finalEvent.title}".`,
        )
      } else {
        const createStatus =
          status === "COMPLETED" || status === "CANCELLED"
            ? "PLANNING"
            : (status as "DRAFT" | "PLANNING" | "READY" | "LIVE")
        const res = await createEvent({ ...payload, status: createStatus })
        let finalEvent = res.event
        if (selectedRoomCodes.length > 0) {
          const seeded = await seedCampusEventRooms(res.event.id, {
            roomCodes: selectedRoomCodes,
          })
          finalEvent = seeded.event
        }
        onSaved(
          finalEvent,
          selectedRoomCodes.length > 0
            ? `Created event workspace "${finalEvent.title}" with ${finalEvent.rooms.length} selected room${finalEvent.rooms.length === 1 ? "" : "s"}.`
            : `Created event workspace "${finalEvent.title}".`,
        )
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save event.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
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
        <Label htmlFor="ev-title">Event Title</Label>
        <Input
          id="ev-title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. CodeRush 3.0 Campus Contest"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select
            value={category}
            onValueChange={(v) => setCategory(v as EventCategory)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EVENT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Lifecycle Status</Label>
          <Select
            value={status}
            onValueChange={(v) => setStatus(v as EventStatus)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(event
                ? EVENT_STATUSES
                : EVENT_STATUSES.filter(
                    (s) => s !== "COMPLETED" && s !== "CANCELLED",
                  )
              ).map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ev-expected">Expected Footfall</Label>
          <Input
            id="ev-expected"
            type="number"
            min={1}
            value={expectedParticipants}
            onChange={(e) => setExpectedParticipants(e.target.value)}
            placeholder="e.g. 180"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ev-start">Starts At</Label>
          <Input
            id="ev-start"
            type="datetime-local"
            required
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ev-end">Ends At</Label>
          <Input
            id="ev-end"
            type="datetime-local"
            required
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="ev-venue">Campus Venue Summary</Label>
        <Input
          id="ev-venue"
          value={venueSummary}
          onChange={(e) => setVenueSummary(e.target.value)}
          placeholder="e.g. NST Campus · Third & Fourth Floors"
        />
      </div>

      <SearchableMemberPicker
        label={`Primary Event Lead (${candidates.length} members)`}
        members={candidates}
        value={leadUserId}
        onChange={setLeadUserId}
        allowUnassigned
        unassignedLabel="Unassigned"
        placeholder="Search Primary Event Lead by name, email, or graduation year..."
      />

      <div className="space-y-1.5">
        <Label htmlFor="ev-desc">Brief / Scope (Optional)</Label>
        <textarea
          id="ev-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>
            {event
              ? "Add More Campus Rooms (Click Floor Plan Spaces)"
              : "Select Campus Rooms (Interactive NST Floor Plans)"}
          </Label>
          <span className="font-mono text-[11px] text-muted-foreground">
            {selectedRoomCodes.length === 0
              ? "Optional · pick individual rooms or leave blank"
              : `${selectedRoomCodes.length} room${selectedRoomCodes.length === 1 ? "" : "s"} queued`}
          </span>
        </div>
        <CampusBlueprintMap
          rooms={event?.rooms ?? []}
          roster={event?.roster ?? []}
          canManage={true}
          selectedRoomCodes={selectedRoomCodes}
          disabledRoomCodes={existingMappedCodes}
          onToggleRoomCode={handleToggleRoomCode}
          onBatchSelectRooms={handleBatchSelectRooms}
          onClearSelectedRooms={() => setSelectedRoomCodes([])}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : event ? "Save Event" : "Create Event"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function EventEditorDialog({
  open,
  onOpenChange,
  event,
  candidates,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  event: EventRecord | null
  candidates: EventCandidateMember[]
  onSaved: (updated: EventRecord, message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <CalendarRange className="size-4" />
            {event ? "Edit Event Workspace" : "Create Event Workspace"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Configure event lifecycle, campus venue scope, expected footfall,
            and primary Event Lead.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <EventEditorForm
            key={event?.id ?? "new-event"}
            event={event}
            candidates={candidates}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function EventRoomForm({
  eventId,
  room,
  presetSlot,
  onSaved,
  onClose,
}: {
  eventId: string
  room: EventRoomRecord | null
  presetSlot: CampusSlotTemplate | null
  onSaved: (updated: EventRecord, message: string) => void
  onClose: () => void
}) {
  const [roomCode, setRoomCode] = useState(
    room?.roomCode ?? presetSlot?.roomCode ?? "",
  )
  const [name, setName] = useState(room?.name ?? presetSlot?.name ?? "")
  const [building, setBuilding] = useState(
    room?.building ?? presetSlot?.building ?? "NST Main Building",
  )
  const [floorLabel, setFloorLabel] = useState(
    room?.floorLabel ?? presetSlot?.floorLabel ?? "Third Floor",
  )
  const [zoneKind, setZoneKind] = useState<RoomZoneKind>(
    room?.zoneKind ?? presetSlot?.zoneKind ?? "CONTEST_LAB",
  )
  const [status, setStatus] = useState<RoomAllocationStatus>(
    room?.status ?? "PLANNED",
  )
  const [capacity, setCapacity] = useState(
    String(room?.capacity ?? presetSlot?.defaultCapacity ?? 60),
  )
  const [allocatedCount, setAllocatedCount] = useState(
    String(room?.allocatedCount ?? 0),
  )
  const [gridRow, setGridRow] = useState(
    String(room?.gridRow ?? presetSlot?.gridRow ?? 1),
  )
  const [gridCol, setGridCol] = useState(
    String(room?.gridCol ?? presetSlot?.gridCol ?? 1),
  )
  const [facilitiesText, setFacilitiesText] = useState(
    room?.facilities.join(", ") ?? presetSlot?.facilities.join(", ") ?? "",
  )
  const [notes, setNotes] = useState(room?.notes ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const cap = Number(capacity)
    const alloc = Number(allocatedCount)
    const row = Number(gridRow)
    const col = Number(gridCol)
    if (!Number.isInteger(cap) || cap < 1) {
      setError("Capacity must be a positive integer.")
      return
    }
    if (!Number.isInteger(alloc) || alloc < 0 || alloc > cap) {
      setError("Allocated seats must be between 0 and room capacity.")
      return
    }
    if (!Number.isInteger(row) || row < 1 || row > 12) {
      setError("Grid row must be between 1 and 12.")
      return
    }
    if (!Number.isInteger(col) || col < 1 || col > 6) {
      setError("Grid column must be between 1 and 6.")
      return
    }

    const facilities = facilitiesText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    setSubmitting(true)
    try {
      const payload = {
        roomCode: roomCode.trim().toUpperCase(),
        name: name.trim(),
        building: building.trim() || null,
        floorLabel: floorLabel.trim() || "Floor 1",
        zoneKind,
        status,
        capacity: cap,
        allocatedCount: alloc,
        gridRow: row,
        gridCol: col,
        facilities,
        notes: notes.trim() || null,
      }
      if (room) {
        const res = await updateEventRoom(eventId, room.id, payload)
        onSaved(res.event, `Updated room ${payload.roomCode}.`)
      } else {
        const res = await createEventRoom(eventId, payload)
        onSaved(res.event, `Added room ${payload.roomCode} to Floor Map.`)
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save room.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="rm-code">Room Code</Label>
          <Input
            id="rm-code"
            required
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value)}
            placeholder="B-204"
            className="font-mono text-xs"
          />
        </div>
        <div className="sm:col-span-2 space-y-1.5">
          <Label htmlFor="rm-name">Room Name</Label>
          <Input
            id="rm-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. DSA Coding Lab 2"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rm-building">Building / Wing (Optional)</Label>
          <Input
            id="rm-building"
            value={building}
            onChange={(e) => setBuilding(e.target.value)}
            placeholder="Academic Block B"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rm-floor">Floor Label</Label>
          <Input
            id="rm-floor"
            required
            value={floorLabel}
            onChange={(e) => setFloorLabel(e.target.value)}
            placeholder="Floor 2 / Ground Floor"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Zone Purpose</Label>
          <Select
            value={zoneKind}
            onValueChange={(v) => setZoneKind(v as RoomZoneKind)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROOM_ZONES.map((z) => (
                <SelectItem key={z} value={z}>
                  {z.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Allocation Status</Label>
          <Select
            value={status}
            onValueChange={(v) => setStatus(v as RoomAllocationStatus)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROOM_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="rm-cap">Capacity</Label>
          <Input
            id="rm-cap"
            type="number"
            min={1}
            required
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rm-alloc">Allocated</Label>
          <Input
            id="rm-alloc"
            type="number"
            min={0}
            required
            value={allocatedCount}
            onChange={(e) => setAllocatedCount(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rm-row">Map Row (1-12)</Label>
          <Input
            id="rm-row"
            type="number"
            min={1}
            max={12}
            required
            value={gridRow}
            onChange={(e) => setGridRow(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rm-col">Map Col (1-6)</Label>
          <Input
            id="rm-col"
            type="number"
            min={1}
            max={6}
            required
            value={gridCol}
            onChange={(e) => setGridCol(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rm-fac">
          Facilities (comma-separated, optional)
        </Label>
        <Input
          id="rm-fac"
          value={facilitiesText}
          onChange={(e) => setFacilitiesText(e.target.value)}
          placeholder="LAN, Projector, Power Strips, Mic"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="rm-notes">Room Notes (Optional)</Label>
        <Input
          id="rm-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : room ? "Save Room" : "Add Room"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function EventRoomDialog({
  open,
  onOpenChange,
  eventId,
  room,
  presetSlot,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  eventId: string
  room: EventRoomRecord | null
  presetSlot?: CampusSlotTemplate | null
  onSaved: (updated: EventRecord, message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <MapPin className="size-4" />
            {room ? "Edit Floor Map Room" : "Add Room to Floor Map"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Map campus rooms by floor, blueprint grid row/col, seat capacity,
            and equipment availability.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <EventRoomForm
            key={room?.id ?? presetSlot?.roomCode ?? "new-room"}
            eventId={eventId}
            room={room}
            presetSlot={presetSlot ?? null}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RosterAddForm({
  event,
  candidates,
  onSaved,
  onClose,
}: {
  event: EventRecord
  candidates: EventCandidateMember[]
  onSaved: (updated: EventRecord, message: string) => void
  onClose: () => void
}) {
  const existingIds = new Set(event.roster.map((r) => r.userId))
  const available = candidates.filter((c) => !existingIds.has(c.id))

  const [userId, setUserId] = useState(available[0]?.id ?? "")
  const [temporaryRole, setTemporaryRole] =
    useState<EventTempRole>("VOLUNTEER")
  const [roleLabel, setRoleLabel] = useState("")
  const [assignedRoomId, setAssignedRoomId] = useState("none")
  const [isEventLead, setIsEventLead] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectableRoles = event.capabilities.canManageWorkspace
    ? TEMP_ROLES
    : event.capabilities.canManageRoles
      ? TEMP_ROLES.filter((r) => r !== "EVENT_LEAD")
      : (["VOLUNTEER"] as EventTempRole[])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!userId) {
      setError("Select a club member.")
      return
    }
    setSubmitting(true)
    try {
      const res = await addEventRosterMember(event.id, {
        userId,
        isEventLead: event.capabilities.canManageWorkspace
          ? isEventLead
          : false,
        temporaryRole,
        roleLabel: roleLabel.trim() || null,
        assignedRoomId: assignedRoomId === "none" ? null : assignedRoomId,
      })
      onSaved(res.event, "Added member to event crew roster.")
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to add event crew.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <SearchableMemberPicker
        label={`Active Club Member (${available.length} available)`}
        members={available}
        value={userId}
        onChange={setUserId}
        placeholder="Search member by name, email, or graduation year..."
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Temporary Event Role</Label>
          <Select
            value={temporaryRole}
            onValueChange={(v) => setTemporaryRole(v as EventTempRole)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {selectableRoles.map((r) => (
                <SelectItem key={r} value={r}>
                  {r.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Assigned Room (Optional)</Label>
          <Select value={assignedRoomId} onValueChange={setAssignedRoomId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Unassigned / Floater</SelectItem>
              {event.rooms.map((rm) => (
                <SelectItem key={rm.id} value={rm.id}>
                  {rm.roomCode} · {rm.name} ({rm.floorLabel})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="ros-label">Specific Duty Label (Optional)</Label>
        <Input
          id="ros-label"
          value={roleLabel}
          onChange={(e) => setRoleLabel(e.target.value)}
          placeholder="e.g. Lab 204 Proctor or Registration Gate 1"
        />
      </div>

      {event.capabilities.canManageWorkspace && (
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={isEventLead}
            onChange={(e) => setIsEventLead(e.target.checked)}
            className="size-3.5 accent-foreground"
          />
          <span>Grant co-lead authority for this event workspace</span>
        </label>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting || available.length === 0}>
          {submitting ? "Adding..." : "Add to Event"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function EventRosterAddDialog({
  open,
  onOpenChange,
  event,
  candidates,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  event: EventRecord
  candidates: EventCandidateMember[]
  onSaved: (updated: EventRecord, message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <UserPlus className="size-4" />
            Add Event Crew Member
          </DialogTitle>
          <DialogDescription className="text-xs">
            Assign an active club member to{" "}
            <span className="font-medium">{event.title}</span> with a
            scoped temporary operational role.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <RosterAddForm
            key={event.id}
            event={event}
            candidates={candidates}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function RosterRoleForm({
  event,
  member,
  onSaved,
  onClose,
}: {
  event: EventRecord
  member: EventRosterMemberRecord
  onSaved: (updated: EventRecord, message: string) => void
  onClose: () => void
}) {
  const [temporaryRole, setTemporaryRole] = useState<EventTempRole>(
    member.temporaryRole,
  )
  const [roleLabel, setRoleLabel] = useState(member.roleLabel ?? "")
  const [assignedRoomId, setAssignedRoomId] = useState(
    member.assignedRoom?.id ?? "none",
  )
  const [isEventLead, setIsEventLead] = useState(member.isEventLead)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectableRoles = event.capabilities.canManageWorkspace
    ? TEMP_ROLES
    : TEMP_ROLES.filter((r) => r !== "EVENT_LEAD")

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await updateEventRosterMember(event.id, member.userId, {
        ...(event.capabilities.canManageWorkspace ? { isEventLead } : {}),
        temporaryRole,
        roleLabel: roleLabel.trim() || null,
        assignedRoomId: assignedRoomId === "none" ? null : assignedRoomId,
      })
      onSaved(res.event, `Updated temporary role for ${member.name}.`)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update role.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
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
        <Label>Temporary Operational Role</Label>
        <Select
          value={temporaryRole}
          onValueChange={(v) => setTemporaryRole(v as EventTempRole)}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {selectableRoles.map((r) => (
              <SelectItem key={r} value={r}>
                {r.replaceAll("_", " ")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label>Assigned Room</Label>
        <Select value={assignedRoomId} onValueChange={setAssignedRoomId}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Unassigned / Floater</SelectItem>
            {event.rooms.map((rm) => (
              <SelectItem key={rm.id} value={rm.id}>
                {rm.roomCode} · {rm.name} ({rm.floorLabel})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="role-duty-label">Duty Note (Optional)</Label>
        <Input
          id="role-duty-label"
          value={roleLabel}
          onChange={(e) => setRoleLabel(e.target.value)}
        />
      </div>

      {event.capabilities.canManageWorkspace && (
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={isEventLead}
            onChange={(e) => setIsEventLead(e.target.checked)}
            className="size-3.5 accent-foreground"
          />
          <span>Event Co-Lead authority</span>
        </label>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : "Update Role"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function EventRosterRoleDialog({
  event,
  member,
  onOpenChange,
  onSaved,
}: {
  event: EventRecord
  member: EventRosterMemberRecord | null
  onOpenChange: (open: boolean) => void
  onSaved: (updated: EventRecord, message: string) => void
}) {
  return (
    <Dialog open={Boolean(member)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Users className="size-4" />
            Edit Operational Duty
          </DialogTitle>
          <DialogDescription className="text-xs">
            Assign temporary operational role and room placement for{" "}
            <span className="font-medium">{member?.name}</span> inside{" "}
            {event.title}.
          </DialogDescription>
        </DialogHeader>
        {member && (
          <RosterRoleForm
            key={member.id}
            event={event}
            member={member}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function EventDeleteForm({
  event,
  onDeleted,
  onClose,
}: {
  event: EventRecord
  onDeleted: (deletedId: string, title: string) => void
  onClose: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setError(null)
    setSubmitting(true)
    try {
      const res = await deleteEvent(event.id)
      onDeleted(res.deletedId, res.title)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to delete event.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={submitting}
          onClick={() => void handleConfirm()}
        >
          {submitting ? "Deleting..." : "Delete Event"}
        </Button>
      </DialogFooter>
    </div>
  )
}

export function EventDeleteDialog({
  event,
  onOpenChange,
  onDeleted,
}: {
  event: EventRecord | null
  onOpenChange: (open: boolean) => void
  onDeleted: (deletedId: string, title: string) => void
}) {
  return (
    <Dialog open={Boolean(event)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Trash2 className="size-4 text-destructive" />
            Delete Event Workspace
          </DialogTitle>
          <DialogDescription className="text-xs">
            Permanently delete{" "}
            <strong className="text-foreground">{event?.title}</strong>? This
            also removes{" "}
            <span className="font-mono">{event?.stats.roomCount ?? 0}</span>{" "}
            mapped room{event?.stats.roomCount === 1 ? "" : "s"} and{" "}
            <span className="font-mono">{event?.stats.rosterCount ?? 0}</span>{" "}
            event roster assignment
            {event?.stats.rosterCount === 1 ? "" : "s"}. This action cannot be
            undone.
          </DialogDescription>
        </DialogHeader>
        {event && (
          <EventDeleteForm
            key={event.id}
            event={event}
            onDeleted={onDeleted}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
