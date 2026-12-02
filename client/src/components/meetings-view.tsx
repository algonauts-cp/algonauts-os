import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  Hash,
  Link2Off,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Video,
  XCircle,
} from "lucide-react"
import {
  MeetingAnnounceDialog,
  MeetingEditorDialog,
} from "@/components/meeting-dialogs"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/ui/page-header"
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
  cancelMeeting,
  clearMeetingHistory,
  deleteMeeting,
  disconnectGoogleCalendar,
  dispatchDueMeetingReminders,
  getGoogleCalendarAuthUrl,
  getGoogleCalendarStatus,
  getMeetingSchedulerOptions,
  type GoogleCalendarIntegrationStatus,
  type GoogleCalendarSummary,
  listGoogleCalendars,
  listMeetings,
  type MeetingRecord,
  type MeetingRsvpStatus,
  type MeetingSchedulerOptions,
  rsvpToMeeting,
  selectGoogleCalendar,
  syncMeetingToGoogle,
  updateMeeting,
  updateMeetingAttendance,
} from "@/lib/api"

type MeetingsSubTab = "schedule" | "google-sync"
type MeetingTimeFilter = "upcoming" | "past" | "all"

function formatMeetingRange(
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
    return `${startPart} – ${endPart} (${timezone})`
  } catch {
    return `${start.toLocaleString()} – ${end.toLocaleTimeString()}`
  }
}

function getAudienceLabel(meeting: MeetingRecord): string {
  switch (meeting.audienceKind) {
    case "CLUB_WIDE":
      return "Club-wide"
    case "DEPARTMENT":
      return meeting.department ? `Dept: ${meeting.department.name}` : "Department"
    case "CUSTOM":
      return `Custom (${meeting.counts.total})`
  }
}

function getRsvpBadgeVariant(
  status: MeetingRsvpStatus,
): "default" | "secondary" | "outline" {
  switch (status) {
    case "GOING":
      return "default"
    case "MAYBE":
      return "secondary"
    default:
      return "outline"
  }
}

export function MeetingsView({
  actor,
  initialBanner,
}: {
  actor: AuthUser
  initialBanner?: { type: "success" | "error"; message: string } | null
}) {
  const canSchedule =
    actor.isAdmin || actor.permissions.includes("meetings:schedule")

  const [subTab, setSubTab] = useState<MeetingsSubTab>("schedule")
  const [filter, setFilter] = useState<MeetingTimeFilter>("upcoming")
  const [search, setSearch] = useState("")
  const [meetings, setMeetings] = useState<MeetingRecord[]>([])
  const [googleStatus, setGoogleStatus] =
    useState<GoogleCalendarIntegrationStatus | null>(null)
  const [options, setOptions] = useState<MeetingSchedulerOptions | null>(null)
  const [calendars, setCalendars] = useState<GoogleCalendarSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{
    type: "success" | "warning" | "error"
    message: string
  } | null>(
    initialBanner
      ? { type: initialBanner.type, message: initialBanner.message }
      : null,
  )

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingMeeting, setEditingMeeting] = useState<MeetingRecord | null>(
    null,
  )
  const [announceTarget, setAnnounceTarget] = useState<MeetingRecord | null>(
    null,
  )
  const [deleteTarget, setDeleteTarget] = useState<MeetingRecord | null>(null)
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [notesDraftById, setNotesDraftById] = useState<Record<string, string>>(
    {},
  )
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null)

  const fetchWorkspaceData = useCallback(
    async (signal?: AbortSignal) => {
      const [meetingsRes, statusRes, optionsRes] = await Promise.all([
        listMeetings(filter, signal),
        getGoogleCalendarStatus(signal),
        canSchedule ? getMeetingSchedulerOptions(signal) : Promise.resolve(null),
      ])
      return {
        meetings: meetingsRes.meetings,
        googleStatus: statusRes,
        options: optionsRes,
      }
    },
    [canSchedule, filter],
  )

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchWorkspaceData()
      setMeetings(data.meetings)
      setGoogleStatus(data.googleStatus)
      if (data.options) {
        setOptions(data.options)
      }
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to load meetings.",
      })
    } finally {
      setLoading(false)
    }
  }, [fetchWorkspaceData])

  useEffect(() => {
    const controller = new AbortController()
    fetchWorkspaceData(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) {
          return
        }
        setMeetings(data.meetings)
        setGoogleStatus(data.googleStatus)
        if (data.options) {
          setOptions(data.options)
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          return
        }
        setBanner({
          type: "error",
          message:
            err instanceof ApiError ? err.message : "Failed to load meetings.",
        })
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [fetchWorkspaceData])

  const filteredMeetings = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) {
      return meetings
    }
    return meetings.filter(
      (meeting) =>
        meeting.title.toLowerCase().includes(q) ||
        (meeting.description ?? "").toLowerCase().includes(q) ||
        (meeting.agenda ?? "").toLowerCase().includes(q) ||
        (meeting.location ?? "").toLowerCase().includes(q) ||
        (meeting.department?.name ?? "").toLowerCase().includes(q),
    )
  }, [meetings, search])

  const syncedCount = useMemo(
    () => meetings.filter((m) => m.googleSyncStatus === "SYNCED").length,
    [meetings],
  )

  const handleSavedMeeting = (message: string, warning?: string | null) => {
    setEditorOpen(false)
    setEditingMeeting(null)
    setBanner({
      type: warning ? "warning" : "success",
      message: warning ? `${message} Google sync note: ${warning}` : message,
    })
    void loadWorkspaceData()
  }

  const handleRsvp = async (
    meetingId: string,
    status: "GOING" | "MAYBE" | "DECLINED",
  ) => {
    setBusyActionKey(`rsvp:${meetingId}:${status}`)
    try {
      const res = await rsvpToMeeting(meetingId, status)
      setMeetings((prev) =>
        prev.map((item) => (item.id === meetingId ? res.meeting : item)),
      )
    } catch (err) {
      setBanner({
        type: "error",
        message: err instanceof ApiError ? err.message : "Failed to update RSVP.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleToggleAttended = async (
    meetingId: string,
    userId: string,
    nextAttended: boolean,
  ) => {
    setBusyActionKey(`att:${meetingId}:${userId}`)
    try {
      const res = await updateMeetingAttendance(meetingId, [
        { userId, attended: nextAttended },
      ])
      setMeetings((prev) =>
        prev.map((item) => (item.id === meetingId ? res.meeting : item)),
      )
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to save attendance.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleSaveNotes = async (meeting: MeetingRecord) => {
    const draft = notesDraftById[meeting.id] ?? meeting.notesSummary ?? ""
    setBusyActionKey(`notes:${meeting.id}`)
    try {
      const res = await updateMeeting(meeting.id, {
        notesSummary: draft.trim() || null,
      })
      setMeetings((prev) =>
        prev.map((item) => (item.id === meeting.id ? res.meeting : item)),
      )
      setBanner({
        type: "success",
        message: `Saved meeting notes for "${meeting.title}".`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message: err instanceof ApiError ? err.message : "Failed to save notes.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleMarkCompleted = async (meeting: MeetingRecord) => {
    setBusyActionKey(`complete:${meeting.id}`)
    try {
      const res = await updateMeeting(meeting.id, { status: "COMPLETED" })
      setBanner({
        type: "success",
        message: `Marked "${res.meeting.title}" as completed.`,
      })
      void loadWorkspaceData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to mark completed.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleCancelMeeting = async (meeting: MeetingRecord) => {
    setBusyActionKey(`cancel:${meeting.id}`)
    try {
      const res = await cancelMeeting(meeting.id)
      setBanner({
        type: res.syncWarning ? "warning" : "success",
        message: res.syncWarning
          ? `Cancelled "${meeting.title}". Google note: ${res.syncWarning}`
          : `Cancelled "${meeting.title}".`,
      })
      void loadWorkspaceData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to cancel meeting.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleConfirmDeleteMeeting = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setBusyActionKey(`delete:${target.id}`)
    try {
      const res = await deleteMeeting(target.id)
      setDeleteTarget(null)
      setBanner({
        type: res.syncWarning ? "warning" : "success",
        message: res.syncWarning
          ? `Deleted "${res.title}". Google note: ${res.syncWarning}`
          : `Permanently deleted meeting "${res.title}".`,
      })
      void loadWorkspaceData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to delete meeting.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleConfirmClearHistory = async () => {
    setBusyActionKey("clear-history")
    try {
      const res = await clearMeetingHistory()
      setClearHistoryOpen(false)
      setBanner({
        type: res.syncWarning ? "warning" : "success",
        message:
          res.deletedCount === 0
            ? "No past, completed, or cancelled meetings found in history."
            : res.syncWarning
              ? `Cleared ${res.deletedCount} historical meeting(s). ${res.syncWarning}`
              : `Cleared ${res.deletedCount} meeting(s) from history.`,
      })
      void loadWorkspaceData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to clear meeting history.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleSyncToGoogle = async (meeting: MeetingRecord) => {
    setBusyActionKey(`sync:${meeting.id}`)
    try {
      const res = await syncMeetingToGoogle(meeting.id, true)
      setMeetings((prev) =>
        prev.map((item) => (item.id === meeting.id ? res.meeting : item)),
      )
      setBanner({
        type: res.syncWarning ? "warning" : "success",
        message: res.syncWarning
          ? `Google Calendar sync failed: ${res.syncWarning}`
          : `Synced "${meeting.title}" with Google Calendar & Meet.`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to sync meeting.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setBanner({ type: "success", message: `${label} copied to clipboard.` })
    } catch {
      setBanner({ type: "error", message: `Could not copy ${label}.` })
    }
  }

  const handleConnectGoogle = async () => {
    setBusyActionKey("google:connect")
    try {
      const { authUrl } = await getGoogleCalendarAuthUrl()
      window.location.assign(authUrl)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not start Google Calendar OAuth.",
      })
      setBusyActionKey(null)
    }
  }

  const handleLoadCalendars = async () => {
    setBusyActionKey("google:calendars")
    try {
      const data = await listGoogleCalendars()
      setCalendars(data.calendars)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to fetch calendars from Google.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleSelectCalendar = async (calendarId: string) => {
    setBusyActionKey("google:select-cal")
    try {
      const nextStatus = await selectGoogleCalendar(calendarId)
      setGoogleStatus(nextStatus)
      setBanner({
        type: "success",
        message: `Updated target Google Calendar to "${calendarId}".`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to select calendar.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleDisconnectGoogle = async () => {
    setBusyActionKey("google:disconnect")
    try {
      await disconnectGoogleCalendar()
      setCalendars([])
      setBanner({
        type: "success",
        message: "Disconnected club Google Calendar integration.",
      })
      void loadWorkspaceData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to disconnect Google Calendar.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  const handleRunRemindersNow = async () => {
    setBusyActionKey("google:reminders")
    try {
      const res = await dispatchDueMeetingReminders()
      setBanner({
        type: "success",
        message: `Checked due reminders: ${res.processedCount} meeting reminder batch(es) processed.`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to run meeting reminders.",
      })
    } finally {
      setBusyActionKey(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Club Calendar & Video"
        liveDot={Boolean(googleStatus?.connected)}
        title="Meetings & Google Sync"
        description={`Schedule club and department sessions, auto-generate Google Meet links via ${googleStatus?.clubEmailHint ?? "algonautscp@gmail.com"}, and track RSVPs & attendance.`}
        badge={
          <Badge
            variant={googleStatus?.connected ? "emerald" : "outline"}
            className="font-mono text-[11px]"
          >
            {googleStatus?.connected
              ? `Google Sync: ${googleStatus.connection?.accountEmail}`
              : "Google Sync: Not connected"}
          </Badge>
        }
        actions={
          canSchedule && (
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                setEditingMeeting(null)
                setEditorOpen(true)
              }}
            >
              <Plus className="size-3.5" />
              Schedule Meeting
            </Button>
          )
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

      {canSchedule && (
        <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-1 w-fit">
          <button
            type="button"
            onClick={() => setSubTab("schedule")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              subTab === "schedule"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Schedule & Meet ({meetings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("google-sync")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              subTab === "google-sync"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Google Sync & Reminders
          </button>
        </div>
      )}

      {subTab === "schedule" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card>
              <CardHeader className="py-3">
                <CardDescription className="font-mono text-[11px] uppercase">
                  Showing ({filter})
                </CardDescription>
                <CardTitle className="text-xl">{meetings.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="py-3">
                <CardDescription className="font-mono text-[11px] uppercase">
                  Google Meet Synced
                </CardDescription>
                <CardTitle className="text-xl">{syncedCount}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="py-3">
                <CardDescription className="font-mono text-[11px] uppercase">
                  Your RSVPs (Going)
                </CardDescription>
                <CardTitle className="text-xl">
                  {meetings.filter((m) => m.myRsvp === "GOING").length}
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["upcoming", "past", "all"] as MeetingTimeFilter[]).map(
                (item) => (
                  <Button
                    key={item}
                    type="button"
                    size="sm"
                    variant={filter === item ? "default" : "outline"}
                    onClick={() => {
                      setLoading(true)
                      setFilter(item)
                    }}
                    className="capitalize text-xs"
                  >
                    {item}
                  </Button>
                ),
              )}
              {actor.isAdmin && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setClearHistoryOpen(true)}
                  disabled={busyActionKey === "clear-history"}
                  className="gap-1.5 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                  title="Delete all past, completed, and cancelled meetings"
                >
                  <Trash2 className="size-3.5" />
                  Clear History
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title, agenda, location..."
                  className="pl-8 text-xs"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => void loadWorkspaceData()}
                title="Refresh meetings"
              >
                <RefreshCw className="size-3.5" />
              </Button>
            </div>
          </div>

          {loading ? (
            <Card>
              <CardContent className="p-8 text-center font-mono text-xs text-muted-foreground">
                Loading meetings...
              </CardContent>
            </Card>
          ) : filteredMeetings.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center space-y-2">
                <p className="text-sm font-medium">No meetings found</p>
                <p className="font-mono text-xs text-muted-foreground">
                  {filter === "upcoming"
                    ? "Nothing scheduled yet for your scope."
                    : "Try switching filter or search query."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredMeetings.map((meeting) => {
                const isExpanded = expandedId === meeting.id
                const canRsvp = meeting.status === "SCHEDULED"
                const notesValue =
                  notesDraftById[meeting.id] ?? meeting.notesSummary ?? ""

                return (
                  <Card key={meeting.id}>
                    <CardHeader className="pb-3 space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CardTitle className="text-base">
                              {meeting.title}
                            </CardTitle>
                            <Badge
                              variant={
                                meeting.status === "SCHEDULED"
                                  ? "default"
                                  : "outline"
                              }
                              className="font-mono text-[10px]"
                            >
                              {meeting.status}
                            </Badge>
                            <Badge
                              variant="secondary"
                              className="font-mono text-[10px]"
                            >
                              {getAudienceLabel(meeting)}
                            </Badge>
                            <Badge
                              variant="outline"
                              className="font-mono text-[10px]"
                            >
                              {meeting.googleSyncStatus === "SYNCED"
                                ? "Google Meet Synced"
                                : meeting.googleSyncStatus === "SYNC_FAILED"
                                  ? "Google Sync Failed"
                                  : meeting.googleSyncStatus === "CANCELLED"
                                    ? "Calendar Cancelled"
                                    : "Local Only"}
                            </Badge>
                            {meeting.notesSummary && (
                              <Badge
                                variant="indigo"
                                className="font-mono text-[10px]"
                              >
                                MOM Summary
                              </Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="size-3" />
                              {formatMeetingRange(
                                meeting.startsAt,
                                meeting.endsAt,
                                meeting.timezone,
                              )}
                            </span>
                            {meeting.location && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="size-3" />
                                {meeting.location}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Users className="size-3" />
                              {meeting.counts.going} going ·{" "}
                              {meeting.counts.maybe} maybe ·{" "}
                              {meeting.counts.attended}/{meeting.counts.total}{" "}
                              attended
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {meeting.meetUrl && (
                            <>
                              <Button
                                asChild
                                size="sm"
                                className="gap-1.5 text-xs"
                              >
                                <a
                                  href={meeting.meetUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <Video className="size-3.5" />
                                  Join Meet
                                  <ExternalLink className="size-3" />
                                </a>
                              </Button>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="outline"
                                title="Copy Google Meet link"
                                onClick={() =>
                                  void handleCopyText(
                                    meeting.meetUrl!,
                                    "Google Meet URL",
                                  )
                                }
                              >
                                <Copy className="size-3.5" />
                              </Button>
                            </>
                          )}
                          {meeting.googleCalendarHtmlLink && (
                            <Button
                              asChild
                              size="sm"
                              variant="outline"
                              className="gap-1 text-xs"
                            >
                              <a
                                href={meeting.googleCalendarHtmlLink}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Calendar
                                <ExternalLink className="size-3" />
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="pt-0 space-y-3">
                      {meeting.googleSyncError && (
                        <p className="rounded-md border border-border bg-muted/30 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">
                          Google sync note: {meeting.googleSyncError}
                        </p>
                      )}

                      {!isExpanded && meeting.notesSummary && (
                        <div className="rounded-md border border-indigo-500/20 bg-indigo-500/[0.03] px-3 py-2 text-xs">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                            Meet Summary / MOM:{" "}
                          </span>
                          <span className="line-clamp-2 text-muted-foreground">
                            {meeting.notesSummary}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-muted-foreground mr-1">
                            Your RSVP:
                          </span>
                          {(["GOING", "MAYBE", "DECLINED"] as const).map(
                            (status) => {
                              const selected = meeting.myRsvp === status
                              return (
                                <Button
                                  key={status}
                                  type="button"
                                  size="sm"
                                  variant={selected ? "default" : "outline"}
                                  disabled={
                                    !canRsvp ||
                                    busyActionKey ===
                                      `rsvp:${meeting.id}:${status}`
                                  }
                                  onClick={() =>
                                    void handleRsvp(meeting.id, status)
                                  }
                                  className="h-7 px-2.5 text-[11px]"
                                >
                                  {status === "GOING"
                                    ? "Going"
                                    : status === "MAYBE"
                                      ? "Maybe"
                                      : "Decline"}
                                </Button>
                              )
                            },
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {canSchedule && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2 text-xs"
                                onClick={() => setAnnounceTarget(meeting)}
                              >
                                <Hash className="size-3" />
                                Slack Notice
                              </Button>

                              {meeting.status === "SCHEDULED" &&
                                googleStatus?.connected &&
                                meeting.googleSyncStatus !== "SYNCED" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1 px-2 text-xs"
                                    disabled={
                                      busyActionKey === `sync:${meeting.id}`
                                    }
                                    onClick={() =>
                                      void handleSyncToGoogle(meeting)
                                    }
                                  >
                                    <Video className="size-3" />
                                    Sync Google Meet
                                  </Button>
                                )}

                              {meeting.status !== "CANCELLED" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-xs"
                                  onClick={() => {
                                    setEditingMeeting(meeting)
                                    setEditorOpen(true)
                                  }}
                                >
                                  <Pencil className="size-3" />
                                  Edit
                                </Button>
                              )}

                              {meeting.status === "SCHEDULED" && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1 px-2 text-xs"
                                    disabled={
                                      busyActionKey ===
                                      `complete:${meeting.id}`
                                    }
                                    onClick={() =>
                                      void handleMarkCompleted(meeting)
                                    }
                                  >
                                    <Check className="size-3" />
                                    Complete
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1 px-2 text-xs text-destructive"
                                    disabled={
                                      busyActionKey === `cancel:${meeting.id}`
                                    }
                                    onClick={() =>
                                      void handleCancelMeeting(meeting)
                                    }
                                  >
                                    <XCircle className="size-3" />
                                    Cancel
                                  </Button>
                                </>
                              )}
                            </>
                          )}

                          {actor.isAdmin && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 border-destructive/40 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                              disabled={
                                busyActionKey === `delete:${meeting.id}`
                              }
                              onClick={() => setDeleteTarget(meeting)}
                            >
                              <Trash2 className="size-3" />
                              Delete
                            </Button>
                          )}

                          <Button
                            type="button"
                            size="sm"
                            variant={meeting.notesSummary ? "secondary" : "outline"}
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() => setExpandedId(meeting.id)}
                          >
                            <FileText className="size-3" />
                            {meeting.notesSummary
                              ? "View MOM"
                              : canSchedule
                                ? "Add Summary"
                                : "Summary / MOM"}
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() =>
                              setExpandedId(isExpanded ? null : meeting.id)
                            }
                          >
                            {isExpanded ? (
                              <>
                                Hide Details
                                <ChevronUp className="size-3.5" />
                              </>
                            ) : (
                              <>
                                Details & Attendance
                                <ChevronDown className="size-3.5" />
                              </>
                            )}
                          </Button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="space-y-4 border-t border-border pt-4">
                          {(meeting.description || meeting.agenda) && (
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                              {meeting.agenda && (
                                <div className="rounded-lg border border-border p-3 space-y-1">
                                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                                    Agenda
                                  </p>
                                  <p className="whitespace-pre-wrap text-xs">
                                    {meeting.agenda}
                                  </p>
                                </div>
                              )}
                              {meeting.description && (
                                <div className="rounded-lg border border-border p-3 space-y-1">
                                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                                    Description
                                  </p>
                                  <p className="whitespace-pre-wrap text-xs">
                                    {meeting.description}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}

                          <div className="rounded-lg border border-border p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <Label className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                                <FileText className="size-3.5" />
                                Meeting Summary / MOM
                              </Label>
                              {canSchedule &&
                                meeting.status !== "CANCELLED" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-xs"
                                    disabled={
                                      busyActionKey === `notes:${meeting.id}`
                                    }
                                    onClick={() => void handleSaveNotes(meeting)}
                                  >
                                    {busyActionKey === `notes:${meeting.id}`
                                      ? "Saving..."
                                      : "Save Summary"}
                                  </Button>
                                )}
                            </div>
                            {canSchedule && meeting.status !== "CANCELLED" ? (
                              <>
                                <AiAutofillBar
                                  formKey="meeting_summary"
                                  getCurrentValues={() => ({
                                    notesSummary: notesValue,
                                  })}
                                  context={{
                                    title: meeting.title,
                                    agenda: meeting.agenda ?? "",
                                    description: meeting.description ?? "",
                                    attendees: meeting.attendees.map(
                                      (a) => a.name,
                                    ),
                                  }}
                                  onApply={(fields) => {
                                    if (typeof fields.notesSummary === "string") {
                                      setNotesDraftById((prev) => ({
                                        ...prev,
                                        [meeting.id]: fields.notesSummary as string,
                                      }))
                                    }
                                  }}
                                  placeholder="Paste raw discussion notes or Meet transcript to format Summary, Decisions & Action Items..."
                                  buttonLabel="AI Summarize"
                                />
                                <textarea
                                  rows={5}
                                  value={notesValue}
                                  onChange={(e) =>
                                    setNotesDraftById((prev) => ({
                                      ...prev,
                                      [meeting.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Record executive summary, key decisions, action items & recording link..."
                                  className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                                />
                              </>
                            ) : (
                              <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                                {meeting.notesSummary ||
                                  "No post-meeting summary / MOM recorded yet."}
                              </p>
                            )}
                          </div>

                          <div className="rounded-lg border border-border overflow-hidden">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="text-xs">
                                    Member ({meeting.attendees.length})
                                  </TableHead>
                                  <TableHead className="text-xs">
                                    Batch
                                  </TableHead>
                                  <TableHead className="text-xs">RSVP</TableHead>
                                  <TableHead className="text-right text-xs">
                                    Attended
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {meeting.attendees.length === 0 ? (
                                  <TableRow>
                                    <TableCell
                                      colSpan={4}
                                      className="text-center font-mono text-xs text-muted-foreground py-6"
                                    >
                                      No invited attendees recorded.
                                    </TableCell>
                                  </TableRow>
                                ) : (
                                  meeting.attendees.map((attendee) => (
                                    <TableRow key={attendee.userId}>
                                      <TableCell className="py-2">
                                        <p className="text-xs font-medium">
                                          {attendee.name}
                                        </p>
                                        <p className="font-mono text-[11px] text-muted-foreground">
                                          {attendee.email}
                                        </p>
                                      </TableCell>
                                      <TableCell className="font-mono text-xs text-muted-foreground">
                                        {attendee.graduationYear ?? "—"}
                                      </TableCell>
                                      <TableCell>
                                        <Badge
                                          variant={getRsvpBadgeVariant(
                                            attendee.rsvpStatus,
                                          )}
                                          className="font-mono text-[10px]"
                                        >
                                          {attendee.rsvpStatus}
                                        </Badge>
                                      </TableCell>
                                      <TableCell className="text-right">
                                        {canSchedule ? (
                                          <input
                                            type="checkbox"
                                            checked={attendee.attended}
                                            disabled={
                                              busyActionKey ===
                                              `att:${meeting.id}:${attendee.userId}`
                                            }
                                            onChange={(e) =>
                                              void handleToggleAttended(
                                                meeting.id,
                                                attendee.userId,
                                                e.target.checked,
                                              )
                                            }
                                            aria-label={`Mark ${attendee.name} attended`}
                                            className="size-4 accent-foreground"
                                          />
                                        ) : (
                                          <span className="font-mono text-xs text-muted-foreground">
                                            {attendee.attended ? "Yes" : "No"}
                                          </span>
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  ))
                                )}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </div>
      )}

      {subTab === "google-sync" && canSchedule && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Video className="size-4 text-muted-foreground" />
                Club Google Calendar OAuth
              </CardTitle>
              <CardDescription className="text-xs">
                Connect the dedicated club account (
                <span className="font-mono">
                  {googleStatus?.clubEmailHint ?? "algonautscp@gmail.com"}
                </span>
                ) to generate Open Google Meet links and calendar invites.
                If previously connected, click Reconnect once and enable Google
                Meet REST API in Cloud Console so Meet links default to Open
                access (anyone with link can join without asking).
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-4 text-xs">
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">OAuth Env Setup</span>
                  <Badge
                    variant={
                      googleStatus?.oauthConfigured ? "default" : "outline"
                    }
                    className="font-mono text-[10px]"
                  >
                    {googleStatus?.oauthConfigured
                      ? "Configured"
                      : "Missing GOOGLE_CLIENT_SECRET"}
                  </Badge>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Redirect URI</span>
                  <button
                    type="button"
                    onClick={() =>
                      googleStatus?.redirectUri &&
                      void handleCopyText(
                        googleStatus.redirectUri,
                        "OAuth Redirect URI",
                      )
                    }
                    className="inline-flex items-center gap-1 truncate font-mono text-[11px] hover:underline"
                    title="Copy Authorized Redirect URI for Google Cloud Console"
                  >
                    <span className="truncate max-w-64">
                      {googleStatus?.redirectUri ?? "—"}
                    </span>
                    <Copy className="size-3 shrink-0" />
                  </button>
                </div>
              </div>

              {googleStatus?.connected && googleStatus.connection ? (
                <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      Connected Account
                    </span>
                    <span className="font-mono font-medium">
                      {googleStatus.connection.accountEmail}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Calendar ID</span>
                    <span className="font-mono">
                      {googleStatus.connection.calendarId}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Last Synced</span>
                    <span className="font-mono text-muted-foreground">
                      {googleStatus.connection.lastSyncedAt
                        ? new Date(
                            googleStatus.connection.lastSyncedAt,
                          ).toLocaleString()
                        : "Never"}
                    </span>
                  </div>
                  {googleStatus.connection.lastError && (
                    <p className="rounded border border-destructive/30 bg-destructive/10 p-2 font-mono text-[11px] text-destructive">
                      {googleStatus.connection.lastError}
                    </p>
                  )}

                  {actor.isAdmin && (
                    <div className="space-y-2 pt-2 border-t border-border/60">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyActionKey === "google:calendars"}
                          onClick={() => void handleLoadCalendars()}
                        >
                          {busyActionKey === "google:calendars"
                            ? "Loading..."
                            : "Choose Target Calendar"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyActionKey === "google:connect"}
                          onClick={() => void handleConnectGoogle()}
                        >
                          Reconnect Account
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="gap-1 text-destructive"
                          disabled={busyActionKey === "google:disconnect"}
                          onClick={() => void handleDisconnectGoogle()}
                        >
                          <Link2Off className="size-3.5" />
                          Disconnect
                        </Button>
                      </div>

                      {calendars.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          <Label className="text-[11px]">
                            Select Google Calendar for Club Meetings
                          </Label>
                          <Select
                            value={googleStatus.connection.calendarId}
                            onValueChange={(val) =>
                              void handleSelectCalendar(val)
                            }
                          >
                            <SelectTrigger className="text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {calendars.map((cal) => (
                                <SelectItem key={cal.id} value={cal.id}>
                                  {cal.summary} {cal.primary ? "(Primary)" : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3 rounded-lg border border-dashed border-border p-4 text-center">
                  <p className="text-muted-foreground">
                    No Google Calendar account is currently connected. Meetings
                    work locally and with manual links until you connect{" "}
                    <span className="font-mono text-foreground">
                      {googleStatus?.clubEmailHint ?? "algonautscp@gmail.com"}
                    </span>
                    .
                  </p>
                  {actor.isAdmin ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        !googleStatus?.oauthConfigured ||
                        busyActionKey === "google:connect"
                      }
                      onClick={() => void handleConnectGoogle()}
                    >
                      {busyActionKey === "google:connect"
                        ? "Redirecting..."
                        : "Connect Club Google Account"}
                    </Button>
                  ) : (
                    <p className="font-mono text-[11px] text-muted-foreground">
                      Ask a club administrator to connect the club Google
                      account.
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <BellRing className="size-4 text-muted-foreground" />
                Automated Slack Meeting Reminders
              </CardTitle>
              <CardDescription className="text-xs">
                24-hour and 1-hour reminders for scheduled meetings that have
                Slack channels attached.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-4 text-xs">
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">
                    Cron Webhook Secret
                  </span>
                  <Badge
                    variant={
                      googleStatus?.cronConfigured ? "default" : "outline"
                    }
                    className="font-mono text-[10px]"
                  >
                    {googleStatus?.cronConfigured
                      ? "CRON_SECRET active"
                      : "Optional CRON_SECRET unset"}
                  </Badge>
                </div>
                <p className="font-mono text-[11px] text-muted-foreground">
                  POST /api/meetings/reminders/dispatch with header
                  Authorization: Bearer &lt;CRON_SECRET&gt;
                </p>
              </div>

              <p className="text-muted-foreground leading-relaxed">
                On the $0 Render Free setup, point a scheduled ping (for example
                cron-job.org every 15 minutes during daytime hours) to{" "}
                <span className="font-mono text-foreground">
                  /api/meetings/reminders/dispatch
                </span>{" "}
                or trigger a manual check below.
              </p>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={busyActionKey === "google:reminders"}
                onClick={() => void handleRunRemindersNow()}
              >
                <BellRing className="size-3.5" />
                {busyActionKey === "google:reminders"
                  ? "Checking due reminders..."
                  : "Run Due Reminders Now"}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <MeetingEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        meeting={editingMeeting}
        options={options}
        googleStatus={googleStatus}
        onSaved={handleSavedMeeting}
      />

      <MeetingAnnounceDialog
        meeting={announceTarget}
        onOpenChange={(open) => {
          if (!open) {
            setAnnounceTarget(null)
          }
        }}
        options={options}
        onSent={(message) => {
          setAnnounceTarget(null)
          setBanner({ type: "success", message })
        }}
      />

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !busyActionKey?.startsWith("delete:")) {
            setDeleteTarget(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Trash2 className="size-4 text-destructive" />
              Delete Meeting Permanently
            </DialogTitle>
            <DialogDescription className="text-xs">
              This will permanently remove{" "}
              <strong className="text-foreground">
                {deleteTarget?.title ?? "this meeting"}
              </strong>
              , its RSVP/attendance log, and its MOM summary (plus remove any
              active Google Calendar event).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={busyActionKey?.startsWith("delete:")}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmDeleteMeeting()}
              disabled={Boolean(busyActionKey?.startsWith("delete:"))}
            >
              {busyActionKey?.startsWith("delete:")
                ? "Deleting..."
                : "Delete Meeting"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={clearHistoryOpen}
        onOpenChange={(open) => {
          if (!open && busyActionKey !== "clear-history") {
            setClearHistoryOpen(false)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Trash2 className="size-4 text-destructive" />
              Clear Meeting History
            </DialogTitle>
            <DialogDescription className="text-xs">
              Permanently deletes all past, completed, and cancelled meetings
              along with their MOM notes and attendance logs. Upcoming scheduled
              meetings are preserved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setClearHistoryOpen(false)}
              disabled={busyActionKey === "clear-history"}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmClearHistory()}
              disabled={busyActionKey === "clear-history"}
            >
              {busyActionKey === "clear-history"
                ? "Clearing History..."
                : "Clear History"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
