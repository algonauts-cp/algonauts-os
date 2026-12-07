import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  Boxes,
  Building2,
  CheckCircle2,
  GitBranch,
  Layers,
  LayoutGrid,
  MapPin,
  MessageSquare,
  PackageCheck,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react"
import { type CampusSlotTemplate } from "@/components/campus-blueprint-map"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import {
  EventDeleteDialog,
  EventEditorDialog,
  EventRoomDialog,
  EventRosterAddDialog,
  EventRosterRoleDialog,
} from "@/components/event-dialogs"
import { SlackPingDialog } from "@/components/slack-ping-dialog"

const CampusBlueprintMap = lazy(() =>
  import("@/components/campus-blueprint-map").then((m) => ({
    default: m.CampusBlueprintMap,
  })),
)
const EventExecutionPanel = lazy(() =>
  import("@/components/event-execution-panel").then((m) => ({
    default: m.EventExecutionPanel,
  })),
)
const EventLogisticsPanel = lazy(() =>
  import("@/components/event-logistics-panel").then((m) => ({
    default: m.EventLogisticsPanel,
  })),
)
const EventWorkflowPanel = lazy(() =>
  import("@/components/event-workflow-panel").then((m) => ({
    default: m.EventWorkflowPanel,
  })),
)

function EventPanelFallback({ label = "Loading module..." }: { label?: string }) {
  return (
    <div className="flex min-h-[200px] items-center justify-center rounded-xl border border-border/60 bg-card/40 font-mono text-xs text-muted-foreground">
      {label}
    </div>
  )
}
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
  PageHeader,
  SegmentedTabs,
} from "@/components/ui/page-header"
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
  ApiError,
  type AuthUser,
  deleteEventRoom,
  type EventCandidateMember,
  type EventRecord,
  type EventRoomRecord,
  type EventRosterMemberRecord,
  type EventStatus,
  listEventCandidates,
  listEvents,
  removeEventRosterMember,
  seedCampusEventRooms,
  updateEvent,
  updateEventRoom,
} from "@/lib/api"
import { canSendSlackPing } from "@/lib/roles"

type EventFilter = "active" | "completed" | "all"
type EventDetailTab =
  | "floor-map"
  | "logistics"
  | "workflow"
  | "assets"
  | "roster"
  | "execution"
type FloorDisplayMode = "blueprint" | "cards"

const LIFECYCLE_STEPS: EventStatus[] = [
  "DRAFT",
  "PLANNING",
  "READY",
  "LIVE",
  "COMPLETED",
]

function formatEventWindow(
  startsAtIso: string,
  endsAtIso: string,
  timezone: string,
): string {
  const start = new Date(startsAtIso)
  const end = new Date(endsAtIso)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return `${startsAtIso} – ${endsAtIso}`
  }
  try {
    const startPart = start.toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    })
    const endPart = end.toLocaleTimeString("en-IN", {
      timeStyle: "short",
      timeZone: timezone,
    })
    return `${startPart} – ${endPart}`
  } catch {
    return `${start.toLocaleString()} – ${end.toLocaleTimeString()}`
  }
}

export function EventsView({
  actor,
  initialEventId = null,
  initialDetailTab = "floor-map",
  onSelectionSync,
}: {
  actor: AuthUser
  initialEventId?: string | null
  initialDetailTab?: EventDetailTab
  onSelectionSync?: (eventId: string | null, subtab: EventDetailTab) => void
}) {
  const canCreateEvents =
    actor.isAdmin || actor.permissions.includes("events:create")
  const canFetchCandidates =
    canCreateEvents ||
    actor.permissions.includes("team:manage_members") ||
    actor.permissions.includes("events:manage_roles")
  const allowSlackPing = canSendSlackPing(actor)

  const [filter, setFilter] = useState<EventFilter>(() =>
    initialEventId ? "all" : "active",
  )
  const [events, setEvents] = useState<EventRecord[]>([])
  const [candidates, setCandidates] = useState<EventCandidateMember[]>([])
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    initialEventId,
  )
  const [detailTab, setDetailTab] = useState<EventDetailTab>(initialDetailTab)
  const [floorDisplayMode, setFloorDisplayMode] =
    useState<FloorDisplayMode>("blueprint")
  const [selectedFloor, setSelectedFloor] = useState<string>("ALL")
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  const [eventDialogOpen, setEventDialogOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<EventRecord | null>(null)
  const [deletingEvent, setDeletingEvent] = useState<EventRecord | null>(null)
  const [roomDialogOpen, setRoomDialogOpen] = useState(false)
  const [editingRoom, setEditingRoom] = useState<EventRoomRecord | null>(null)
  const [presetSlot, setPresetSlot] = useState<CampusSlotTemplate | null>(null)
  const [rosterAddOpen, setRosterAddOpen] = useState(false)
  const [editingRosterMember, setEditingRosterMember] =
    useState<EventRosterMemberRecord | null>(null)
  const [confirmRoomDelete, setConfirmRoomDelete] = useState<{
    event: EventRecord
    room: EventRoomRecord
  } | null>(null)
  const [confirmRosterRemove, setConfirmRosterRemove] = useState<{
    event: EventRecord
    member: EventRosterMemberRecord
  } | null>(null)
  const [pingTarget, setPingTarget] = useState<{
    id: string
    name: string
    email: string
  } | null>(null)

  const fetchEventsData = useCallback(
    async (signal?: AbortSignal) => {
      const [eventsRes, candRes] = await Promise.all([
        listEvents(filter, signal),
        canFetchCandidates
          ? listEventCandidates(signal)
          : Promise.resolve({ members: [] as EventCandidateMember[] }),
      ])
      return {
        events: eventsRes.events,
        candidates: candRes.members,
      }
    },
    [canFetchCandidates, filter],
  )

  const reloadEvents = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchEventsData()
      setEvents(data.events)
      setCandidates(data.candidates)
    } catch (err) {
      setBanner({
        type: "error",
        message: err instanceof ApiError ? err.message : "Failed to load events.",
      })
    } finally {
      setLoading(false)
    }
  }, [fetchEventsData])

  const silentSyncEvents = useCallback(async () => {
    try {
      const data = await fetchEventsData()
      setEvents(data.events)
      setCandidates(data.candidates)
    } catch {
      // Keep current event state cleanly when background sync fails
    }
  }, [fetchEventsData])

  useEffect(() => {
    const controller = new AbortController()
    fetchEventsData(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) {
          return
        }
        setEvents(data.events)
        setCandidates(data.candidates)
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          return
        }
        setBanner({
          type: "error",
          message:
            err instanceof ApiError ? err.message : "Failed to load events.",
        })
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [fetchEventsData])

  const selectedEvent = useMemo(() => {
    if (events.length === 0) return null
    return events.find((e) => e.id === selectedEventId) ?? events[0]
  }, [events, selectedEventId])

  const floorOptions = useMemo(() => {
    if (!selectedEvent) return []
    return Array.from(new Set(selectedEvent.rooms.map((r) => r.floorLabel)))
  }, [selectedEvent])

  const visibleRooms = useMemo(() => {
    if (!selectedEvent) return []
    const effectiveFloor =
      selectedFloor !== "ALL" && floorOptions.includes(selectedFloor)
        ? selectedFloor
        : "ALL"
    if (effectiveFloor === "ALL") {
      return selectedEvent.rooms
    }
    return selectedEvent.rooms.filter((r) => r.floorLabel === effectiveFloor)
  }, [floorOptions, selectedEvent, selectedFloor])

  const replaceEventInState = (updated: EventRecord, message?: string) => {
    setEvents((prev) => {
      const exists = prev.some((e) => e.id === updated.id)
      return exists
        ? prev.map((e) => (e.id === updated.id ? updated : e))
        : [updated, ...prev]
    })
    setSelectedEventId(updated.id)
    if (message) {
      setBanner({ type: "success", message })
    }
  }

  const handleWorkspaceCountsChange = useCallback(
    (eventId: string, taskCount: number, assetCount: number) => {
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === eventId
            ? {
                ...ev,
                stats: {
                  ...ev.stats,
                  taskCount,
                  assetCount,
                },
              }
            : ev,
        ),
      )
    },
    [],
  )

  const handleLogisticsCountChange = useCallback(
    (eventId: string, logisticsCount: number) => {
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === eventId
            ? {
                ...ev,
                stats: {
                  ...ev.stats,
                  logisticsCount,
                },
              }
            : ev,
        ),
      )
    },
    [],
  )

  const handleLifecycleChange = async (
    event: EventRecord,
    nextStatus: EventStatus,
  ) => {
    setBusyKey(`ev-status:${event.id}`)
    try {
      const res = await updateEvent(event.id, { status: nextStatus })
      replaceEventInState(
        res.event,
        `Transitioned "${res.event.title}" to ${nextStatus}.`,
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to transition status.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleQuickSeatAdjust = async (
    event: EventRecord,
    room: EventRoomRecord,
    delta: number,
  ) => {
    const nextAllocated = Math.max(
      0,
      Math.min(room.capacity, room.allocatedCount + delta),
    )
    if (nextAllocated === room.allocatedCount) return
    setBusyKey(`rm-seat:${room.id}`)
    try {
      const res = await updateEventRoom(event.id, room.id, {
        allocatedCount: nextAllocated,
        ...(nextAllocated >= room.capacity && room.status !== "CLOSED"
          ? { status: "FULL" }
          : room.status === "FULL" && nextAllocated < room.capacity
            ? { status: "ACTIVE" }
            : {}),
      })
      replaceEventInState(res.event)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to adjust room allocation.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleDeleteRoom = async (
    event: EventRecord,
    room: EventRoomRecord,
  ) => {
    setBusyKey(`rm-del:${room.id}`)
    try {
      const res = await deleteEventRoom(event.id, room.id)
      replaceEventInState(res.event, `Removed room ${room.roomCode}.`)
      setConfirmRoomDelete(null)
    } catch (err) {
      setBanner({
        type: "error",
        message: err instanceof ApiError ? err.message : "Failed to remove room.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleLoadNstFloors = async (
    event: EventRecord,
    floors: Array<"Third Floor" | "Fourth Floor" | "Fifth Floor">,
  ) => {
    setBusyKey(`rm-seed:${event.id}`)
    try {
      const res = await seedCampusEventRooms(event.id, {
        floors,
        includeSupportRooms: true,
      })
      replaceEventInState(
        res.event,
        res.addedCount > 0
          ? `Loaded ${res.addedCount} NST campus space(s) into "${event.title}".`
          : "All spaces for those NST floor(s) are already mapped on this event.",
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to load NST campus floor preset.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleRemoveRosterMember = async (
    event: EventRecord,
    member: EventRosterMemberRecord,
  ) => {
    setBusyKey(`ros-del:${member.userId}`)
    try {
      const res = await removeEventRosterMember(event.id, member.userId)
      replaceEventInState(
        res.event,
        `Removed ${member.name} from "${event.title}".`,
      )
      setConfirmRosterRemove(null)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to remove crew member.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Campus Operations · Floor & DAG Engine"
        liveDot={events.some((e) => e.status === "LIVE")}
        title="Events & Floor Allocation Map"
        description="Manage event lifecycles, campus room seat capacity maps, workflow DAGs, and scoped temporary operational roles."
        actions={
          <>
            <SegmentedTabs<EventFilter>
              value={filter}
              onChange={(item) => {
                setLoading(true)
                setFilter(item)
              }}
              items={[
                { id: "active", label: "Active" },
                { id: "completed", label: "Completed" },
                { id: "all", label: "All" },
              ]}
            />

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={loading}
              onClick={() => void reloadEvents()}
              title="Refresh events"
              aria-label="Refresh events"
            >
              <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>

            {canCreateEvents && (
              <Button
                type="button"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  setEditingEvent(null)
                  setEventDialogOpen(true)
                }}
              >
                <Plus className="size-3.5" />
                New Event
              </Button>
            )}
          </>
        }
      />

      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-lg border p-3 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-muted/40 text-foreground"
          }`}
        >
          <span className="flex items-start gap-2">
            {banner.type === "error" ? (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{banner.message}</span>
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && events.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center font-mono text-xs text-muted-foreground">
            Loading event workspaces...
          </CardContent>
        </Card>
      ) : events.length === 0 ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  NST Campus Floor Plan (Preview Mode)
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {canCreateEvents
                    ? "Create an event workspace to allocate seats and assign crew across Floors 3, 4, and 5."
                    : "Previewing Third, Fourth, and Fifth Floor campus geometry."}
                </p>
              </div>
              {canCreateEvents && (
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5 shrink-0"
                  onClick={() => {
                    setEditingEvent(null)
                    setEventDialogOpen(true)
                  }}
                >
                  <Plus className="size-3.5" />
                  Create Event Workspace
                </Button>
              )}
            </CardContent>
          </Card>

          <Suspense fallback={<EventPanelFallback label="Loading floor map..." />}>
            <CampusBlueprintMap
              rooms={[]}
              roster={[]}
              canManage={false}
              previewOnly
            />
          </Suspense>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground px-1">
              Event Workspaces ({events.length})
            </p>
            {events.map((ev) => {
              const selected = selectedEvent?.id === ev.id
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    setSelectedEventId(ev.id)
                    setSelectedFloor("ALL")
                    onSelectionSync?.(ev.id, detailTab)
                  }}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    selected
                      ? "border-emerald-500/50 bg-emerald-500/[0.05] dark:bg-emerald-500/[0.08]"
                      : "border-border bg-card hover:bg-muted/20"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold">{ev.title}</span>
                    <Badge
                      variant={
                        ev.status === "LIVE"
                          ? "emerald"
                          : ev.status === "READY"
                            ? "indigo"
                            : ev.status === "PLANNING"
                              ? "amber"
                              : "outline"
                      }
                      className="font-mono text-[10px] shrink-0"
                    >
                      {ev.status}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    {formatEventWindow(ev.startsAt, ev.endsAt, ev.timezone)}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
                    <span>{ev.category}</span>
                    <span>· {ev.stats.roomCount} rooms</span>
                    <span>· {ev.stats.rosterCount} crew</span>
                    {ev.lead && <span>· Lead: {ev.lead.name}</span>}
                  </div>
                </button>
              )
            })}
          </div>

          {selectedEvent && (
            <div className="space-y-4 lg:col-span-8">
              <Card>
                <CardHeader className="pb-3 space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CardTitle className="text-lg">
                          {selectedEvent.title}
                        </CardTitle>
                        <Badge
                          variant="secondary"
                          className="font-mono text-[10px]"
                        >
                          {selectedEvent.category}
                        </Badge>
                        {selectedEvent.capabilities.isLeadOfEvent && (
                          <Badge className="font-mono text-[10px]">
                            You Lead This Event
                          </Badge>
                        )}
                      </div>
                      <CardDescription className="font-mono text-[11px]">
                        {formatEventWindow(
                          selectedEvent.startsAt,
                          selectedEvent.endsAt,
                          selectedEvent.timezone,
                        )}
                        {selectedEvent.venueSummary
                          ? ` · ${selectedEvent.venueSummary}`
                          : ""}
                      </CardDescription>
                    </div>

                    {selectedEvent.capabilities.canManageWorkspace && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={selectedEvent.status}
                          disabled={
                            busyKey === `ev-status:${selectedEvent.id}`
                          }
                          onValueChange={(val) =>
                            void handleLifecycleChange(
                              selectedEvent,
                              val as EventStatus,
                            )
                          }
                        >
                          <SelectTrigger className="h-8 w-36 font-mono text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[...LIFECYCLE_STEPS, "CANCELLED"].map((s) => (
                              <SelectItem key={s} value={s}>
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 text-xs"
                          onClick={() => {
                            setEditingEvent(selectedEvent)
                            setEventDialogOpen(true)
                          }}
                        >
                          <Pencil className="size-3.5" />
                          Edit
                        </Button>

                        {actor.isAdmin && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                            onClick={() => setDeletingEvent(selectedEvent)}
                          >
                            <Trash2 className="size-3.5" />
                            Delete
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {LIFECYCLE_STEPS.map((step, index) => {
                      const activeIdx = LIFECYCLE_STEPS.indexOf(
                        selectedEvent.status,
                      )
                      const isCurrent = selectedEvent.status === step
                      const reached =
                        selectedEvent.status !== "CANCELLED" &&
                        activeIdx >= index
                      return (
                        <span
                          key={step}
                          className={`rounded-md border px-2.5 py-0.5 font-mono text-[10px] ${
                            isCurrent
                              ? "border-emerald-500/45 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300"
                              : reached
                                ? "border-emerald-500/30 text-foreground/90"
                                : "border-border text-muted-foreground"
                          }`}
                        >
                          {step}
                        </span>
                      )
                    })}
                    {selectedEvent.status === "CANCELLED" && (
                      <Badge
                        variant="destructive"
                        className="font-mono text-[10px]"
                      >
                        CANCELLED
                      </Badge>
                    )}
                  </div>

                  {selectedEvent.description && (
                    <p className="text-xs text-muted-foreground">
                      {selectedEvent.description}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/60 sm:grid-cols-5 text-xs">
                    <div>
                      <span className="font-mono text-[10px] uppercase text-muted-foreground block">
                        Primary Lead
                      </span>
                      <span className="font-medium">
                        {selectedEvent.lead?.name ?? "Unassigned"}
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] uppercase text-muted-foreground block">
                        Mapped Seats
                      </span>
                      <span className="font-mono font-medium">
                        {selectedEvent.stats.totalAllocatedSeats} /{" "}
                        {selectedEvent.stats.totalRoomCapacity}
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] uppercase text-muted-foreground block">
                        Expected Target
                      </span>
                      <span className="font-mono font-medium">
                        {selectedEvent.expectedParticipants ?? "—"}
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] uppercase text-muted-foreground block">
                        Crew Roster
                      </span>
                      <span className="font-mono font-medium">
                        {selectedEvent.stats.rosterCount} ({selectedEvent.stats.leadCount} lead)
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] uppercase text-muted-foreground block">
                        Event Logistics
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailTab("logistics")
                          onSelectionSync?.(selectedEvent.id, "logistics")
                        }}
                        className="font-mono font-medium text-indigo-600 dark:text-indigo-300 hover:underline underline-offset-2"
                      >
                        {selectedEvent.stats.logisticsCount} items
                      </button>
                    </div>
                  </div>
                </CardHeader>
              </Card>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedTabs<EventDetailTab>
                  value={detailTab}
                  onChange={(nextTab) => {
                    setDetailTab(nextTab)
                    onSelectionSync?.(selectedEvent.id, nextTab)
                  }}
                  items={[
                    {
                      id: "floor-map",
                      label: "Floor & Room Map",
                      icon: <Layers className="size-3.5" />,
                      count: selectedEvent.rooms.length,
                    },
                    {
                      id: "logistics",
                      label: "Logistics",
                      icon: <Boxes className="size-3.5" />,
                      count: selectedEvent.stats.logisticsCount,
                    },
                    {
                      id: "workflow",
                      label: "Workflow DAG",
                      icon: <GitBranch className="size-3.5" />,
                      count: selectedEvent.stats.taskCount,
                    },
                    {
                      id: "assets",
                      label: "Assets & Lock",
                      icon: <PackageCheck className="size-3.5" />,
                      count: selectedEvent.stats.assetCount,
                    },
                    {
                      id: "roster",
                      label: "Roster",
                      icon: <Users className="size-3.5" />,
                      count: selectedEvent.roster.length,
                    },
                    {
                      id: "execution",
                      label: "Execution",
                      icon: <Radio className="size-3.5" />,
                      count: selectedEvent.stats.checkinCount,
                    },
                  ]}
                />

                {detailTab === "floor-map" &&
                  selectedEvent.capabilities.canManageWorkspace && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs"
                        disabled={busyKey === `rm-seed:${selectedEvent.id}`}
                        onClick={() =>
                          void handleLoadNstFloors(selectedEvent, [
                            "Third Floor",
                            "Fourth Floor",
                            "Fifth Floor",
                          ])
                        }
                      >
                        <Building2 className="size-3.5" />
                        {busyKey === `rm-seed:${selectedEvent.id}`
                          ? "Loading..."
                          : "Load NST Floors 3–5"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="gap-1.5 text-xs"
                        onClick={() => {
                          setEditingRoom(null)
                          setPresetSlot(null)
                          setRoomDialogOpen(true)
                        }}
                      >
                        <Plus className="size-3.5" />
                        Add Room
                      </Button>
                    </div>
                  )}

                {detailTab === "roster" &&
                  selectedEvent.capabilities.canDelegateRoster && (
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5 text-xs"
                      onClick={() => setRosterAddOpen(true)}
                    >
                      <UserPlus className="size-3.5" />
                      Add Crew Member
                    </Button>
                  )}
              </div>

              {detailTab === "floor-map" ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 rounded-lg border border-border p-1">
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          floorDisplayMode === "blueprint" ? "default" : "ghost"
                        }
                        onClick={() => setFloorDisplayMode("blueprint")}
                        className="h-7 gap-1 px-2.5 text-xs"
                      >
                        <Building2 className="size-3.5" />
                        NST Floor Blueprint
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          floorDisplayMode === "cards" ? "default" : "ghost"
                        }
                        onClick={() => setFloorDisplayMode("cards")}
                        className="h-7 gap-1 px-2.5 text-xs"
                      >
                        <LayoutGrid className="size-3.5" />
                        All Room Cards ({selectedEvent.rooms.length})
                      </Button>
                    </div>

                    {floorDisplayMode === "cards" && floorOptions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={selectedFloor === "ALL" ? "default" : "outline"}
                          onClick={() => setSelectedFloor("ALL")}
                          className="h-7 px-2.5 text-xs"
                        >
                          All Floors ({selectedEvent.rooms.length})
                        </Button>
                        {floorOptions.map((fl) => (
                          <Button
                            key={fl}
                            type="button"
                            size="sm"
                            variant={
                              selectedFloor === fl ? "default" : "outline"
                            }
                            onClick={() => setSelectedFloor(fl)}
                            className="h-7 px-2.5 text-xs"
                          >
                            {fl}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>

                  {floorDisplayMode === "blueprint" ? (
                    <Suspense fallback={<EventPanelFallback label="Loading floor map..." />}>
                      <CampusBlueprintMap
                        rooms={selectedEvent.rooms}
                        roster={selectedEvent.roster}
                        canManage={selectedEvent.capabilities.canManageWorkspace}
                        onEditRoom={(room) => {
                          setPresetSlot(null)
                          setEditingRoom(room)
                          setRoomDialogOpen(true)
                        }}
                        onAddFromSlot={(slot) => {
                          setEditingRoom(null)
                          setPresetSlot(slot)
                          setRoomDialogOpen(true)
                        }}
                        onAdjustSeats={(room, delta) =>
                          void handleQuickSeatAdjust(selectedEvent, room, delta)
                        }
                      />
                    </Suspense>
                  ) : visibleRooms.length === 0 ? (
                    <Card>
                      <CardContent className="p-8 text-center font-mono text-xs text-muted-foreground">
                        No campus rooms mapped yet. Add rooms to build the event
                        floor allocation grid.
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {visibleRooms.map((room) => {
                        const utilizationPct = Math.min(
                          100,
                          Math.round((room.allocatedCount / room.capacity) * 100),
                        )
                        const roomCrew = selectedEvent.roster.filter(
                          (member) => member.assignedRoom?.id === room.id,
                        )
                        return (
                          <Card key={room.id}>
                            <CardHeader className="pb-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge className="font-mono text-[10px]">
                                      {room.roomCode}
                                    </Badge>
                                    <CardTitle className="text-sm">
                                      {room.name}
                                    </CardTitle>
                                  </div>
                                  <CardDescription className="font-mono text-[11px]">
                                    {room.floorLabel}
                                    {room.building ? ` · ${room.building}` : ""}{" "}
                                    · Grid (R{room.gridRow}, C{room.gridCol})
                                  </CardDescription>
                                </div>

                                <div className="flex items-center gap-1">
                                  <Badge
                                    variant={
                                      room.status === "FULL"
                                        ? "destructive"
                                        : "outline"
                                    }
                                    className="font-mono text-[10px]"
                                  >
                                    {room.status}
                                  </Badge>
                                  {selectedEvent.capabilities
                                    .canManageWorkspace && (
                                    <>
                                      <Button
                                        type="button"
                                        size="icon-sm"
                                        variant="ghost"
                                        aria-label={`Edit room ${room.roomCode}`}
                                        onClick={() => {
                                          setEditingRoom(room)
                                          setRoomDialogOpen(true)
                                        }}
                                      >
                                        <Pencil className="size-3.5" />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="icon-sm"
                                        variant="ghost"
                                        aria-label={`Delete room ${room.roomCode}`}
                                        disabled={
                                          busyKey === `rm-del:${room.id}`
                                        }
                                        onClick={() =>
                                          setConfirmRoomDelete({
                                            event: selectedEvent,
                                            room,
                                          })
                                        }
                                      >
                                        <Trash2 className="size-3.5" />
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </div>
                            </CardHeader>

                            <CardContent className="space-y-3 pt-2 text-xs">
                              <div className="flex items-center justify-between">
                                <Badge
                                  variant="secondary"
                                  className="font-mono text-[10px]"
                                >
                                  {room.zoneKind.replaceAll("_", " ")}
                                </Badge>
                                <span className="font-mono font-medium">
                                  {room.allocatedCount} / {room.capacity} seats (
                                  {utilizationPct}%)
                                </span>
                              </div>

                              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full bg-foreground transition-all"
                                  style={{ width: `${utilizationPct}%` }}
                                />
                              </div>

                              {selectedEvent.capabilities
                                .canManageWorkspace && (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    Quick seat adjust:
                                  </span>
                                  <div className="flex items-center gap-1">
                                    {[-10, -5, 5, 10].map((delta) => (
                                      <Button
                                        key={delta}
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-6 px-2 font-mono text-[10px]"
                                        disabled={
                                          busyKey === `rm-seat:${room.id}`
                                        }
                                        onClick={() =>
                                          void handleQuickSeatAdjust(
                                            selectedEvent,
                                            room,
                                            delta,
                                          )
                                        }
                                      >
                                        {delta > 0 ? `+${delta}` : delta}
                                      </Button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {room.facilities.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {room.facilities.map((fac) => (
                                    <Badge
                                      key={fac}
                                      variant="outline"
                                      className="font-mono text-[10px]"
                                    >
                                      {fac}
                                    </Badge>
                                  ))}
                                </div>
                              )}

                              <div className="border-t border-border/60 pt-2">
                                <p className="font-mono text-[10px] uppercase text-muted-foreground mb-1">
                                  Assigned Crew ({roomCrew.length})
                                </p>
                                {roomCrew.length === 0 ? (
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    No crew assigned to this room yet.
                                  </span>
                                ) : (
                                  <div className="flex flex-wrap gap-1">
                                    {roomCrew.map((member) => (
                                      <Badge
                                        key={member.id}
                                        variant="secondary"
                                        className="font-mono text-[10px]"
                                      >
                                        {member.name} ·{" "}
                                        {member.temporaryRole.replaceAll(
                                          "_",
                                          " ",
                                        )}
                                      </Badge>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </CardContent>
                          </Card>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : detailTab === "logistics" ? (
                <Suspense fallback={<EventPanelFallback label="Loading logistics..." />}>
                  <EventLogisticsPanel
                    key={selectedEvent.id}
                    actor={actor}
                    event={selectedEvent}
                    candidates={candidates}
                    onLogisticsCountChange={handleLogisticsCountChange}
                  />
                </Suspense>
              ) : detailTab === "workflow" || detailTab === "assets" ? (
                <Suspense fallback={<EventPanelFallback label="Loading workflow..." />}>
                  <EventWorkflowPanel
                    key={selectedEvent.id}
                    actor={actor}
                    event={selectedEvent}
                    section={detailTab}
                    onWorkspaceCountsChange={handleWorkspaceCountsChange}
                  />
                </Suspense>
              ) : detailTab === "execution" ? (
                <Suspense fallback={<EventPanelFallback label="Loading execution console..." />}>
                  <EventExecutionPanel
                    key={selectedEvent.id}
                    actor={actor}
                    event={selectedEvent}
                    onSyncEventFromServer={() => void silentSyncEvents()}
                  />
                </Suspense>
              ) : (
                <Card>
                  <CardContent className="p-0">
                    {selectedEvent.roster.length === 0 ? (
                      <div className="p-8 text-center font-mono text-xs text-muted-foreground">
                        No operational crew assigned to this event yet.
                      </div>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="text-xs">Member</TableHead>
                            <TableHead className="text-xs">
                              Temporary Operational Role
                            </TableHead>
                            <TableHead className="text-xs">
                              Assigned Room
                            </TableHead>
                            <TableHead className="text-right text-xs">
                              Actions
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {selectedEvent.roster.map((member) => (
                            <TableRow key={member.id}>
                              <TableCell className="py-2.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs font-medium">
                                    {member.name}
                                  </span>
                                  {member.isEventLead && (
                                    <Badge className="font-mono text-[10px]">
                                      Lead
                                    </Badge>
                                  )}
                                </div>
                                <p className="font-mono text-[11px] text-muted-foreground">
                                  {member.email}
                                </p>
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="secondary"
                                  className="font-mono text-[10px]"
                                >
                                  {member.temporaryRole.replaceAll("_", " ")}
                                </Badge>
                                {member.roleLabel && (
                                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                                    {member.roleLabel}
                                  </p>
                                )}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {member.assignedRoom ? (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="size-3 text-muted-foreground" />
                                    {member.assignedRoom.roomCode} (
                                    {member.assignedRoom.floorLabel})
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">
                                    Floater
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="inline-flex items-center gap-1">
                                  {allowSlackPing && member.canDmSlack && (
                                    <Button
                                      type="button"
                                      size="icon-sm"
                                      variant="ghost"
                                      title="Ping on Slack"
                                      onClick={() =>
                                        setPingTarget({
                                          id: member.userId,
                                          name: member.name,
                                          email: member.email,
                                        })
                                      }
                                    >
                                      <MessageSquare className="size-3.5" />
                                    </Button>
                                  )}
                                  {selectedEvent.capabilities.canManageRoles && (
                                    <Button
                                      type="button"
                                      size="icon-sm"
                                      variant="ghost"
                                      title="Edit operational role & room"
                                      onClick={() =>
                                        setEditingRosterMember(member)
                                      }
                                    >
                                      <Shield className="size-3.5" />
                                    </Button>
                                  )}
                                  {selectedEvent.capabilities
                                    .canDelegateRoster &&
                                    selectedEvent.lead?.id !== member.userId &&
                                    (selectedEvent.capabilities
                                      .canManageWorkspace ||
                                      !member.isEventLead) && (
                                      <Button
                                        type="button"
                                        size="icon-sm"
                                        variant="ghost"
                                        title="Remove from event"
                                        aria-label={`Remove ${member.name} from event`}
                                        disabled={
                                          busyKey === `ros-del:${member.userId}`
                                        }
                                        onClick={() =>
                                          setConfirmRosterRemove({
                                            event: selectedEvent,
                                            member,
                                          })
                                        }
                                      >
                                        <Trash2 className="size-3.5" />
                                      </Button>
                                    )}
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </div>
      )}

      <EventEditorDialog
        open={eventDialogOpen}
        onOpenChange={setEventDialogOpen}
        event={editingEvent}
        candidates={candidates}
        onSaved={(updated, msg) => {
          setEventDialogOpen(false)
          setEditingEvent(null)
          replaceEventInState(updated, msg)
        }}
      />

      <EventDeleteDialog
        event={deletingEvent}
        onOpenChange={(open) => {
          if (!open) setDeletingEvent(null)
        }}
        onDeleted={(deletedId, deletedTitle) => {
          setDeletingEvent(null)
          setEvents((prev) => prev.filter((e) => e.id !== deletedId))
          if (selectedEventId === deletedId) {
            setSelectedEventId(null)
          }
          setBanner({
            type: "success",
            message: `Permanently deleted event "${deletedTitle}".`,
          })
        }}
      />

      {selectedEvent && (
        <>
          <EventRoomDialog
            open={roomDialogOpen}
            onOpenChange={setRoomDialogOpen}
            eventId={selectedEvent.id}
            room={editingRoom}
            presetSlot={presetSlot}
            onSaved={(updated, msg) => {
              setRoomDialogOpen(false)
              setEditingRoom(null)
              setPresetSlot(null)
              replaceEventInState(updated, msg)
            }}
          />

          <EventRosterAddDialog
            open={rosterAddOpen}
            onOpenChange={setRosterAddOpen}
            event={selectedEvent}
            candidates={candidates}
            onSaved={(updated, msg) => {
              setRosterAddOpen(false)
              replaceEventInState(updated, msg)
            }}
          />

          <EventRosterRoleDialog
            event={selectedEvent}
            member={editingRosterMember}
            onOpenChange={(open) => {
              if (!open) setEditingRosterMember(null)
            }}
            onSaved={(updated, msg) => {
              setEditingRosterMember(null)
              replaceEventInState(updated, msg)
            }}
          />
        </>
      )}

      {pingTarget && (
        <SlackPingDialog
          open={Boolean(pingTarget)}
          onOpenChange={(open) => {
            if (!open) setPingTarget(null)
          }}
          targetUserId={pingTarget.id}
          targetName={pingTarget.name}
          targetEmail={pingTarget.email}
          defaultLinkUrl={
            selectedEvent && typeof window !== "undefined"
              ? `${window.location.origin}/?tab=events&eventId=${selectedEvent.id}&subtab=roster`
              : null
          }
        />
      )}

      <ConfirmActionDialog
        open={Boolean(confirmRoomDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmRoomDelete(null)
        }}
        title="Remove Room"
        description={
          confirmRoomDelete
            ? `Remove ${confirmRoomDelete.room.roomCode} (${confirmRoomDelete.room.floorLabel}) from "${confirmRoomDelete.event.title}"? Assigned seats and crew placements on this room will be unassigned.`
            : ""
        }
        confirmLabel="Remove Room"
        busy={Boolean(
          confirmRoomDelete && busyKey === `rm-del:${confirmRoomDelete.room.id}`,
        )}
        onConfirm={() => {
          if (confirmRoomDelete) {
            return handleDeleteRoom(
              confirmRoomDelete.event,
              confirmRoomDelete.room,
            )
          }
        }}
      />

      <ConfirmActionDialog
        open={Boolean(confirmRosterRemove)}
        onOpenChange={(open) => {
          if (!open) setConfirmRosterRemove(null)
        }}
        title="Remove Crew Member"
        description={
          confirmRosterRemove
            ? `Remove ${confirmRosterRemove.member.name} from the "${confirmRosterRemove.event.title}" operational roster?`
            : ""
        }
        confirmLabel="Remove Member"
        busy={Boolean(
          confirmRosterRemove &&
            busyKey === `ros-del:${confirmRosterRemove.member.userId}`,
        )}
        onConfirm={() => {
          if (confirmRosterRemove) {
            return handleRemoveRosterMember(
              confirmRosterRemove.event,
              confirmRosterRemove.member,
            )
          }
        }}
      />
    </div>
  )
}
