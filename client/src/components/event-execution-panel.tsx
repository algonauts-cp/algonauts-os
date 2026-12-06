import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  QrCode,
  ScanLine,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
} from "lucide-react"
import {
  ExecutionCheckinDialog,
  ExecutionCsvImportDialog,
  ExecutionIncidentDialog,
  ExecutionRunsheetDialog,
} from "@/components/execution-dialogs"
import {
  EventPassQrDialog,
  EventQrScannerDialog,
} from "@/components/event-qr-dialogs"
import { IssueCertificatesDialog } from "@/components/issue-certificates-dialog"
import { SlackPingDialog } from "@/components/slack-ping-dialog"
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
  type CheckinStatus,
  deleteEventCheckin,
  deleteRunsheetItem,
  downloadEventCheckinsCsv,
  type EventCheckinRecord,
  type EventExecutionWorkspace,
  type EventIncidentRecord,
  type EventRecord,
  type EventRunsheetItemRecord,
  getEventExecutionWorkspace,
  type IncidentStatus,
  type RunsheetStatus,
  seedRunsheetTemplate,
  updateEventCheckin,
  updateEventIncident,
  updateRunsheetItem,
} from "@/lib/api"
import { canSendSlackPing } from "@/lib/roles"

type ExecutionSection = "checkin" | "runsheet" | "incidents"

function formatTimeOnly(iso: string, timezone: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  try {
    return d.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: timezone,
    })
  } catch {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  }
}

export function EventExecutionPanel({
  actor,
  event,
  onSyncEventFromServer,
}: {
  actor: AuthUser
  event: EventRecord
  onSyncEventFromServer?: () => void
}) {
  const allowSlackPing = canSendSlackPing(actor)
  const [workspace, setWorkspace] = useState<EventExecutionWorkspace | null>(
    null,
  )
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  const [section, setSection] = useState<ExecutionSection>("checkin")
  const [search, setSearch] = useState("")
  const [checkinStatusFilter, setCheckinStatusFilter] = useState<
    "ALL" | CheckinStatus
  >("ALL")
  const [deskRoomChoice, setDeskRoomChoice] = useState<string>("auto")

  const [incidentFilter, setIncidentFilter] = useState<"OPEN_ONLY" | "ALL">(
    "OPEN_ONLY",
  )

  const [initialScanCode] = useState<string | null>(() => {
    if (typeof window === "undefined") return null
    return new URLSearchParams(window.location.search).get("scan")?.trim() || null
  })
  const [scannerOpen, setScannerOpen] = useState(() => Boolean(initialScanCode))
  const [certDialogOpen, setCertDialogOpen] = useState(false)
  const [qrPassTarget, setQrPassTarget] = useState<EventCheckinRecord | null>(
    null,
  )
  const [exportingCsv, setExportingCsv] = useState(false)
  const [checkinDialogOpen, setCheckinDialogOpen] = useState(false)
  const [csvDialogOpen, setCsvDialogOpen] = useState(false)
  const [runsheetDialogOpen, setRunsheetDialogOpen] = useState(false)
  const [editingRunsheet, setEditingRunsheet] =
    useState<EventRunsheetItemRecord | null>(null)
  const [incidentDialogOpen, setIncidentDialogOpen] = useState(false)
  const [editingIncident, setEditingIncident] =
    useState<EventIncidentRecord | null>(null)
  const [pingState, setPingState] = useState<{
    id: string
    name: string
    email: string
    message: string
  } | null>(null)

  const applyWorkspace = useCallback(
    (next: EventExecutionWorkspace, message?: string, syncParent = false) => {
      setWorkspace(next)
      if (syncParent) {
        onSyncEventFromServer?.()
      }
      if (message) {
        setBanner({ type: "success", message })
      }
    },
    [onSyncEventFromServer],
  )

  useEffect(() => {
    const controller = new AbortController()
    getEventExecutionWorkspace(event.id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setWorkspace(res)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setBanner({
            type: "error",
            message:
              err instanceof ApiError
                ? err.message
                : "Failed to load live execution console.",
          })
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [event.id])

  const filteredCheckins = useMemo(() => {
    if (!workspace) return []
    const q = search.trim().toLowerCase()
    return workspace.checkins.filter((c) => {
      if (checkinStatusFilter !== "ALL" && c.status !== checkinStatusFilter) {
        return false
      }
      if (!q) return true
      return (
        c.passCode.toLowerCase().includes(q) ||
        c.participantName.toLowerCase().includes(q) ||
        c.participantEmail.toLowerCase().includes(q) ||
        (c.rollNumber ?? "").toLowerCase().includes(q) ||
        (c.teamOrHandle ?? "").toLowerCase().includes(q)
      )
    })
  }, [checkinStatusFilter, search, workspace])

  const filteredIncidents = useMemo(() => {
    if (!workspace) return []
    if (incidentFilter === "ALL") return workspace.incidents
    return workspace.incidents.filter((i) => i.status !== "RESOLVED")
  }, [incidentFilter, workspace])

  const handleCheckinAction = async (
    row: EventCheckinRecord,
    nextStatus: CheckinStatus,
  ) => {
    setBusyKey(`chk:${row.id}`)
    setBanner(null)
    try {
      const next = await updateEventCheckin(event.id, row.id, {
        status: nextStatus,
        ...(nextStatus === "CHECKED_IN"
          ? deskRoomChoice === "auto"
            ? { autoAssignRoom: !row.assignedRoom }
            : deskRoomChoice === "none"
              ? { assignedRoomId: null }
              : { assignedRoomId: deskRoomChoice }
          : {}),
      })
      applyWorkspace(
        next,
        nextStatus === "CHECKED_IN"
          ? `Checked in ${row.participantName} (${row.passCode}).`
          : `Updated ${row.participantName} (${row.passCode}) to ${nextStatus.replaceAll("_", " ")}.`,
        true,
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to update check-in.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleAssignRoom = async (
    row: EventCheckinRecord,
    nextRoomId: string,
  ) => {
    setBusyKey(`chk-rm:${row.id}`)
    setBanner(null)
    try {
      const next = await updateEventCheckin(event.id, row.id, {
        assignedRoomId: nextRoomId === "none" ? null : nextRoomId,
      })
      applyWorkspace(
        next,
        `Updated room placement for ${row.participantName}.`,
        true,
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to assign room seat.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleDeleteCheckin = async (row: EventCheckinRecord) => {
    setBusyKey(`chk-del:${row.id}`)
    setBanner(null)
    try {
      const next = await deleteEventCheckin(event.id, row.id)
      applyWorkspace(
        next,
        `Removed ${row.participantName} (${row.passCode}).`,
        true,
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to delete registration.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleSeedRunsheet = async () => {
    setBusyKey("rs-seed")
    setBanner(null)
    try {
      const next = await seedRunsheetTemplate(event.id)
      applyWorkspace(next, "Loaded event-day runsheet cues.")
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to seed runsheet.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleRunsheetStatus = async (
    item: EventRunsheetItemRecord,
    status: RunsheetStatus,
    extraDelay = 0,
  ) => {
    setBusyKey(`rs:${item.id}`)
    setBanner(null)
    try {
      const next = await updateRunsheetItem(event.id, item.id, {
        status,
        ...(extraDelay > 0
          ? { delayMinutes: item.delayMinutes + extraDelay }
          : {}),
      })
      applyWorkspace(next, `"${item.title}" marked ${status}.`)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to update cue.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleDeleteRunsheet = async (item: EventRunsheetItemRecord) => {
    setBusyKey(`rs-del:${item.id}`)
    setBanner(null)
    try {
      const next = await deleteRunsheetItem(event.id, item.id)
      applyWorkspace(next, `Removed runsheet block "${item.title}".`)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to delete cue.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleQuickIncidentStatus = async (
    inc: EventIncidentRecord,
    nextStatus: IncidentStatus,
  ) => {
    setBusyKey(`inc:${inc.id}`)
    setBanner(null)
    try {
      const next = await updateEventIncident(event.id, inc.id, {
        status: nextStatus,
      })
      applyWorkspace(
        next,
        `Incident "${inc.title}" marked ${nextStatus}.`,
        true,
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to update incident.",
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
            : "Loading Event-Day execution console..."}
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

      <Card>
        <CardHeader className="border-b border-border/70 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-semibold">
                Pre-Show Readiness Gate · {workspace.summary.readinessScorePct}%
              </CardTitle>
              <CardDescription className="text-xs">
                Live operational readiness across mapped rooms, critical DAG
                tasks, locked rules, desk crew, and incidents.
              </CardDescription>
            </div>
            <Badge
              variant={
                workspace.summary.readinessScorePct === 100
                  ? "default"
                  : "outline"
              }
              className="font-mono text-xs"
            >
              {workspace.readinessChecks.filter((c) => c.passed).length} /{" "}
              {workspace.readinessChecks.length} checks green
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-2 pt-3 sm:grid-cols-2 lg:grid-cols-5">
          {workspace.readinessChecks.map((check) => (
            <div
              key={check.key}
              className={`rounded-lg border p-2.5 text-xs ${
                check.passed
                  ? "border-foreground/30 bg-muted/25"
                  : "border-dashed border-border bg-background"
              }`}
            >
              <div className="flex items-center justify-between gap-1 font-medium">
                <span className="truncate">{check.label}</span>
                <span className="font-mono text-[10px]">
                  {check.passed ? "READY" : "PENDING"}
                </span>
              </div>
              <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                {check.detail}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">
            Checked In
          </div>
          <div className="mt-1 font-mono text-lg font-semibold">
            {workspace.summary.checkedInCount} /{" "}
            {workspace.summary.totalCheckins}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">
            Room Occupancy
          </div>
          <div className="mt-1 font-mono text-lg font-semibold">
            {workspace.summary.totalOccupiedSeats} /{" "}
            {workspace.summary.totalCapacity}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">
            Runsheet Cues
          </div>
          <div className="mt-1 font-mono text-lg font-semibold">
            {workspace.summary.runsheetCompleted} /{" "}
            {workspace.summary.runsheetTotal}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">
            Open Incidents
          </div>
          <div className="mt-1 font-mono text-lg font-semibold">
            {workspace.summary.openIncidentsCount}
            {workspace.summary.criticalIncidentsCount > 0
              ? ` (${workspace.summary.criticalIncidentsCount} crit)`
              : ""}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-1">
          <button
            type="button"
            onClick={() => setSection("checkin")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              section === "checkin"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <UserCheck className="size-3.5" />
            Check-In Desk ({workspace.summary.checkedInCount})
          </button>
          <button
            type="button"
            onClick={() => setSection("runsheet")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              section === "runsheet"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Clock className="size-3.5" />
            Runsheet ({workspace.runsheet.length})
          </button>
          <button
            type="button"
            onClick={() => setSection("incidents")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              section === "incidents"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <AlertTriangle className="size-3.5" />
            Incidents ({workspace.summary.openIncidentsCount})
          </button>
        </div>

        {section === "checkin" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {workspace.checkins.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                disabled={exportingCsv}
                onClick={() => {
                  setExportingCsv(true)
                  void downloadEventCheckinsCsv(event.id, event.title)
                    .catch((err) => {
                      setBanner({
                        type: "error",
                        message:
                          err instanceof ApiError
                            ? err.message
                            : "CSV export failed.",
                      })
                    })
                    .finally(() => setExportingCsv(false))
                }}
              >
                <Download className="size-3.5" />
                {exportingCsv ? "Exporting..." : "Export CSV"}
              </Button>
            )}
            {workspace.permissions.canOperateCheckin && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => setScannerOpen(true)}
                >
                  <ScanLine className="size-3.5" />
                  Scan QR / Pass
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => setCsvDialogOpen(true)}
                >
                  <FileSpreadsheet className="size-3.5" />
                  Import CSV
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={() => setCheckinDialogOpen(true)}
                >
                  <Plus className="size-3.5" />
                  Walk-In / Check In
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => setCertDialogOpen(true)}
                >
                  <Award className="size-3.5" />
                  Issue Certificates
                </Button>
              </>
            )}
          </div>
        )}

        {section === "runsheet" && workspace.permissions.canManageExecution && (
          <div className="flex flex-wrap items-center gap-1.5">
            {workspace.runsheet.length === 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                disabled={busyKey === "rs-seed"}
                onClick={() => void handleSeedRunsheet()}
              >
                <Sparkles className="size-3.5" />
                {busyKey === "rs-seed" ? "Loading..." : "Seed Event Runsheet"}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={() => {
                setEditingRunsheet(null)
                setRunsheetDialogOpen(true)
              }}
            >
              <Plus className="size-3.5" />
              Add Schedule Cue
            </Button>
          </div>
        )}

        {section === "incidents" &&
          workspace.permissions.canReportIncident && (
            <Button
              type="button"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={() => {
                setEditingIncident(null)
                setIncidentDialogOpen(true)
              }}
            >
              <Plus className="size-3.5" />
              Report Live Incident
            </Button>
          )}
      </div>

      {section === "checkin" && (
        <Card>
          <CardHeader className="border-b border-border/70 pb-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search pass (ALG-001), name, roll..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <Select
                  value={checkinStatusFilter}
                  onValueChange={(v) =>
                    setCheckinStatusFilter(v as "ALL" | CheckinStatus)
                  }
                >
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Statuses</SelectItem>
                    <SelectItem value="REGISTERED">Registered</SelectItem>
                    <SelectItem value="CHECKED_IN">Checked In</SelectItem>
                    <SelectItem value="NO_SHOW">No Show</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {workspace.permissions.canOperateCheckin && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono text-[10px] uppercase text-muted-foreground">
                    Desk Placement:
                  </span>
                  <Select
                    value={deskRoomChoice}
                    onValueChange={setDeskRoomChoice}
                  >
                    <SelectTrigger className="h-8 w-56 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">
                        Auto-assign next open room
                      </SelectItem>
                      <SelectItem value="none">Leave unassigned</SelectItem>
                      {workspace.rooms.map((rm) => (
                        <SelectItem key={rm.id} value={rm.id}>
                          {rm.roomCode} · {rm.allocatedCount}/{rm.capacity}{" "}
                          seats
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {filteredCheckins.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No participant registrations match this filter. Import a
                registration CSV or register walk-ins directly at the desk.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pass</TableHead>
                    <TableHead>Participant & Handle</TableHead>
                    <TableHead>Cohort</TableHead>
                    <TableHead>Assigned Room</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Desk Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCheckins.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        {row.passCode}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{row.participantName}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {row.participantEmail}
                          {row.teamOrHandle ? ` · ${row.teamOrHandle}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        {[row.rollNumber, row.batch]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </TableCell>
                      <TableCell>
                        {workspace.permissions.canOperateCheckin ? (
                          <Select
                            value={row.assignedRoom?.id ?? "none"}
                            disabled={busyKey === `chk-rm:${row.id}`}
                            onValueChange={(val) =>
                              void handleAssignRoom(row, val)
                            }
                          >
                            <SelectTrigger className="h-7 w-44 font-mono text-[11px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">Unassigned</SelectItem>
                              {workspace.rooms.map((rm) => (
                                <SelectItem key={rm.id} value={rm.id}>
                                  {rm.roomCode} ({rm.allocatedCount}/
                                  {rm.capacity})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className="font-mono text-xs">
                            {row.assignedRoom?.roomCode ?? "—"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            row.status === "CHECKED_IN"
                              ? "default"
                              : row.status === "NO_SHOW"
                                ? "outline"
                                : "secondary"
                          }
                          className="font-mono text-[10px]"
                        >
                          {row.status.replaceAll("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            title="Show Event QR Pass"
                            onClick={() => setQrPassTarget(row)}
                          >
                            <QrCode className="size-3.5" />
                          </Button>
                          {workspace.permissions.canOperateCheckin &&
                            row.status !== "CHECKED_IN" && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 gap-1 px-2.5 text-[11px]"
                                disabled={busyKey === `chk:${row.id}`}
                                onClick={() =>
                                  void handleCheckinAction(row, "CHECKED_IN")
                                }
                              >
                                <UserCheck className="size-3.5" />
                                Check In
                              </Button>
                            )}
                          {workspace.permissions.canOperateCheckin &&
                            row.status === "CHECKED_IN" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px]"
                                disabled={busyKey === `chk:${row.id}`}
                                onClick={() =>
                                  void handleCheckinAction(row, "REGISTERED")
                                }
                              >
                                Undo
                              </Button>
                            )}
                          {workspace.permissions.canOperateCheckin &&
                            row.status === "REGISTERED" && (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                disabled={busyKey === `chk:${row.id}`}
                                onClick={() =>
                                  void handleCheckinAction(row, "NO_SHOW")
                                }
                                title="Mark No-Show"
                              >
                                <UserX className="size-3.5" />
                              </Button>
                            )}
                          {workspace.permissions.canManageExecution && (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              disabled={busyKey === `chk-del:${row.id}`}
                              onClick={() => void handleDeleteCheckin(row)}
                              title="Delete registration"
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

      {section === "runsheet" && (
        <Card>
          <CardContent className="p-0">
            {workspace.runsheet.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No event-day schedule blocks yet. Seed the standard timeline or
                add custom cues.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time & Duration</TableHead>
                    <TableHead>Runsheet Cue</TableHead>
                    <TableHead>Room & Owner</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Controls</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {workspace.runsheet.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs">
                        <div className="font-semibold">
                          {formatTimeOnly(item.scheduledAt, workspace.timezone)}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {item.durationMinutes} min
                          {item.delayMinutes > 0
                            ? ` (+${item.delayMinutes}m delay)`
                            : ""}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{item.title}</div>
                        {item.description && (
                          <div className="text-xs text-muted-foreground">
                            {item.description}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-mono">
                          {item.room ? `Room ${item.room.roomCode}` : "All venue"}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {item.owner?.name ?? "Unassigned"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            item.status === "COMPLETED"
                              ? "default"
                              : item.status === "ACTIVE"
                                ? "secondary"
                                : item.status === "DELAYED"
                                  ? "destructive"
                                  : "outline"
                          }
                          className="font-mono text-[10px]"
                        >
                          {item.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {workspace.permissions.canManageExecution && (
                          <div className="inline-flex items-center gap-1">
                            {item.status !== "ACTIVE" &&
                              item.status !== "COMPLETED" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  disabled={busyKey === `rs:${item.id}`}
                                  onClick={() =>
                                    void handleRunsheetStatus(item, "ACTIVE")
                                  }
                                >
                                  <Play className="size-3" />
                                  Go Live
                                </Button>
                              )}
                            {item.status !== "COMPLETED" && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 gap-1 px-2 text-[11px]"
                                disabled={busyKey === `rs:${item.id}`}
                                onClick={() =>
                                  void handleRunsheetStatus(item, "COMPLETED")
                                }
                              >
                                <CheckCircle2 className="size-3" />
                                Done
                              </Button>
                            )}
                            {item.status !== "COMPLETED" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 font-mono text-[10px]"
                                disabled={busyKey === `rs:${item.id}`}
                                onClick={() =>
                                  void handleRunsheetStatus(item, "DELAYED", 10)
                                }
                              >
                                +10m
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => {
                                setEditingRunsheet(item)
                                setRunsheetDialogOpen(true)
                              }}
                              title="Edit cue"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              disabled={busyKey === `rs-del:${item.id}`}
                              onClick={() => void handleDeleteRunsheet(item)}
                              title="Delete cue"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {section === "incidents" && (
        <Card>
          <CardHeader className="border-b border-border/70 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm font-medium">
                Live Incident & Escalation Log
              </CardTitle>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={
                    incidentFilter === "OPEN_ONLY" ? "default" : "outline"
                  }
                  className="h-7 text-xs"
                  onClick={() => setIncidentFilter("OPEN_ONLY")}
                >
                  Open Only ({workspace.summary.openIncidentsCount})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={incidentFilter === "ALL" ? "default" : "outline"}
                  className="h-7 text-xs"
                  onClick={() => setIncidentFilter("ALL")}
                >
                  All ({workspace.incidents.length})
                </Button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {filteredIncidents.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                No incidents matching this view. Everything running smoothly.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Severity</TableHead>
                    <TableHead>Incident & Location</TableHead>
                    <TableHead>Reporter / Responder</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Triage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredIncidents.map((inc) => (
                    <TableRow key={inc.id}>
                      <TableCell>
                        <Badge
                          variant={
                            inc.severity === "CRITICAL" ||
                            inc.severity === "HIGH"
                              ? "destructive"
                              : "outline"
                          }
                          className="font-mono text-[10px]"
                        >
                          {inc.severity}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{inc.title}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          {inc.category.replaceAll("_", " ")}
                          {inc.room ? ` · Room ${inc.room.roomCode}` : ""}
                        </div>
                        {inc.resolutionNote && (
                          <div className="mt-1 text-xs text-muted-foreground">
                            Resolution: {inc.resolutionNote}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div>
                          From: {inc.reportedBy?.name ?? "Crew"}
                        </div>
                        <div className="font-mono text-[10px] text-muted-foreground">
                          Owner: {inc.assignedTo?.name ?? "Unassigned"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            inc.status === "RESOLVED"
                              ? "default"
                              : inc.status === "INVESTIGATING"
                                ? "secondary"
                                : "outline"
                          }
                          className="font-mono text-[10px]"
                        >
                          {inc.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {workspace.permissions.canResolveIncident && (
                          <div className="inline-flex items-center gap-1">
                            {inc.status === "OPEN" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px]"
                                disabled={busyKey === `inc:${inc.id}`}
                                onClick={() =>
                                  void handleQuickIncidentStatus(
                                    inc,
                                    "INVESTIGATING",
                                  )
                                }
                              >
                                Investigate
                              </Button>
                            )}
                            {inc.status !== "RESOLVED" && (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                disabled={busyKey === `inc:${inc.id}`}
                                onClick={() =>
                                  void handleQuickIncidentStatus(
                                    inc,
                                    "RESOLVED",
                                  )
                                }
                              >
                                Resolve
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => {
                                setEditingIncident(inc)
                                setIncidentDialogOpen(true)
                              }}
                              title="Edit triage & notes"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            {allowSlackPing &&
                              (inc.assignedTo || inc.reportedBy) && (
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() => {
                                    const target =
                                      inc.assignedTo ?? inc.reportedBy!
                                    setPingState({
                                      id: target.id,
                                      name: target.name,
                                      email: target.email,
                                      message: `Live incident [${inc.severity}] on "${event.title}": "${inc.title}"${inc.room ? ` (Room ${inc.room.roomCode})` : ""}. Status: ${inc.status}.`,
                                    })
                                  }}
                                  title={`Ping ${inc.assignedTo ? inc.assignedTo.name : inc.reportedBy?.name} on Slack`}
                                >
                                  <MessageSquare className="size-3.5" />
                                </Button>
                              )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <ExecutionCheckinDialog
        open={checkinDialogOpen}
        onOpenChange={setCheckinDialogOpen}
        workspace={workspace}
        onWorkspaceUpdated={(next, msg) => {
          setCheckinDialogOpen(false)
          applyWorkspace(next, msg, true)
        }}
      />

      <ExecutionCsvImportDialog
        open={csvDialogOpen}
        onOpenChange={setCsvDialogOpen}
        eventId={event.id}
        onWorkspaceUpdated={(next, msg) => {
          setCsvDialogOpen(false)
          applyWorkspace(next, msg, true)
        }}
      />

      <ExecutionRunsheetDialog
        open={runsheetDialogOpen}
        onOpenChange={setRunsheetDialogOpen}
        workspace={workspace}
        item={editingRunsheet}
        onWorkspaceUpdated={(next, msg) => {
          setRunsheetDialogOpen(false)
          setEditingRunsheet(null)
          applyWorkspace(next, msg)
        }}
      />

      <ExecutionIncidentDialog
        open={incidentDialogOpen}
        onOpenChange={setIncidentDialogOpen}
        workspace={workspace}
        incident={editingIncident}
        onWorkspaceUpdated={(next, msg) => {
          setIncidentDialogOpen(false)
          setEditingIncident(null)
          applyWorkspace(next, msg, true)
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
              ? `${window.location.origin}/?tab=events&eventId=${event.id}&subtab=execution`
              : null
          }
        />
      )}

      <EventPassQrDialog
        open={Boolean(qrPassTarget)}
        onOpenChange={(open) => {
          if (!open) setQrPassTarget(null)
        }}
        eventId={event.id}
        eventTitle={event.title}
        checkin={qrPassTarget}
      />

      <EventQrScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        eventId={event.id}
        rooms={workspace.rooms}
        initialCode={initialScanCode}
        onCheckedIn={(next, msg) => applyWorkspace(next, msg, true)}
      />

      {certDialogOpen && (
        <IssueCertificatesDialog
          mode="event"
          targetId={event.id}
          targetTitle={event.title}
          open={certDialogOpen}
          onOpenChange={setCertDialogOpen}
        />
      )}
    </div>
  )
}
