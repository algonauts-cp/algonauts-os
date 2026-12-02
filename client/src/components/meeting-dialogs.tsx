import { useMemo, useState, type FormEvent } from "react"
import {
  AlertCircle,
  Calendar,
  Hash,
  Search,
  Video,
} from "lucide-react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
import { Badge } from "@/components/ui/badge"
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
  announceMeetingOnSlack,
  ApiError,
  createMeeting,
  type GoogleCalendarIntegrationStatus,
  type MeetingAudienceKind,
  type MeetingRecord,
  type MeetingSchedulerOptions,
  updateMeeting,
} from "@/lib/api"

const TIMEZONE_OPTIONS = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "Europe/London",
  "Asia/Singapore",
]

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (num: number) => String(num).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function getDefaultStartEndInputs(): { startsAt: string; endsAt: string } {
  const now = new Date()
  now.setMinutes(0, 0, 0)
  const start = new Date(now.getTime() + 2 * 60 * 60_000)
  const end = new Date(start.getTime() + 60 * 60_000)
  return {
    startsAt: toLocalDateTimeInputValue(start),
    endsAt: toLocalDateTimeInputValue(end),
  }
}

function MeetingEditorForm({
  meeting,
  options,
  googleStatus,
  onSaved,
  onClose,
}: {
  meeting: MeetingRecord | null
  options: MeetingSchedulerOptions | null
  googleStatus: GoogleCalendarIntegrationStatus | null
  onSaved: (message: string, warning?: string | null) => void
  onClose: () => void
}) {
  const defaults = getDefaultStartEndInputs()
  const isGoogleConnected = Boolean(googleStatus?.connected)

  const [title, setTitle] = useState(meeting?.title ?? "")
  const [audienceKind, setAudienceKind] = useState<MeetingAudienceKind>(
    meeting?.audienceKind ?? "CLUB_WIDE",
  )
  const [departmentId, setDepartmentId] = useState(
    meeting?.departmentId ?? options?.departments[0]?.id ?? "",
  )
  const [selectedAttendeeIds, setSelectedAttendeeIds] = useState<string[]>(
    meeting?.attendees.map((a) => a.userId) ?? [],
  )
  const [memberSearch, setMemberSearch] = useState("")
  const [startsAt, setStartsAt] = useState(
    meeting ? toLocalDateTimeInputValue(new Date(meeting.startsAt)) : defaults.startsAt,
  )
  const [endsAt, setEndsAt] = useState(
    meeting ? toLocalDateTimeInputValue(new Date(meeting.endsAt)) : defaults.endsAt,
  )
  const [timezone, setTimezone] = useState(meeting?.timezone ?? "Asia/Kolkata")
  const [location, setLocation] = useState(meeting?.location ?? "")
  const [meetUrl, setMeetUrl] = useState(meeting?.meetUrl ?? "")
  const [description, setDescription] = useState(meeting?.description ?? "")
  const [agenda, setAgenda] = useState(meeting?.agenda ?? "")
  const [syncToGoogle, setSyncToGoogle] = useState(
    meeting ? meeting.googleSyncStatus === "SYNCED" : isGoogleConnected,
  )
  const [sendGoogleInvites, setSendGoogleInvites] = useState(true)
  const [openMeetAccess, setOpenMeetAccess] = useState(true)
  const [reminderChannelIds, setReminderChannelIds] = useState<string[]>(
    meeting?.reminderChannelIds ?? [],
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleAiFillMeeting = (fields: Record<string, unknown>) => {
    if (typeof fields.title === "string") setTitle(fields.title)
    if (
      fields.audienceKind === "CLUB_WIDE" ||
      fields.audienceKind === "DEPARTMENT" ||
      fields.audienceKind === "CUSTOM"
    ) {
      setAudienceKind(fields.audienceKind)
    }
    if (typeof fields.startsAt === "string") setStartsAt(fields.startsAt)
    if (typeof fields.endsAt === "string") setEndsAt(fields.endsAt)
    if (typeof fields.timezone === "string") setTimezone(fields.timezone)
    if (typeof fields.location === "string") setLocation(fields.location)
    if (typeof fields.meetUrl === "string") setMeetUrl(fields.meetUrl)
    if (typeof fields.agenda === "string") setAgenda(fields.agenda)
    if (typeof fields.description === "string") setDescription(fields.description)
  }

  const filteredMembers = useMemo(() => {
    const members = options?.members ?? []
    const q = memberSearch.trim().toLowerCase()
    if (!q) {
      return members
    }
    return members.filter(
      (member) =>
        member.name.toLowerCase().includes(q) ||
        member.email.toLowerCase().includes(q),
    )
  }, [memberSearch, options?.members])

  const toggleAttendee = (userId: string) => {
    setSelectedAttendeeIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    )
  }

  const toggleReminderChannel = (channelId: string) => {
    setReminderChannelIds((prev) =>
      prev.includes(channelId)
        ? prev.filter((id) => id !== channelId)
        : [...prev, channelId],
    )
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)

    const parsedStart = new Date(startsAt)
    const parsedEnd = new Date(endsAt)
    if (Number.isNaN(parsedStart.getTime()) || Number.isNaN(parsedEnd.getTime())) {
      setError("Enter valid start and end dates and times.")
      return
    }
    if (parsedEnd <= parsedStart) {
      setError("End time must be after start time.")
      return
    }
    if (audienceKind === "DEPARTMENT" && !departmentId) {
      setError("Select a target department.")
      return
    }
    if (audienceKind === "CUSTOM" && selectedAttendeeIds.length === 0) {
      setError("Select at least one invited member.")
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        agenda: agenda.trim() || null,
        audienceKind,
        departmentId: audienceKind === "DEPARTMENT" ? departmentId : null,
        attendeeIds: audienceKind === "CUSTOM" ? selectedAttendeeIds : [],
        startsAt: parsedStart.toISOString(),
        endsAt: parsedEnd.toISOString(),
        timezone,
        location: location.trim() || null,
        meetUrl: meetUrl.trim() || null,
        syncToGoogle,
        sendGoogleInvites,
        openMeetAccess,
        reminderChannelIds,
      }

      if (meeting) {
        const result = await updateMeeting(meeting.id, payload)
        onSaved(`Updated "${result.meeting.title}".`, result.syncWarning)
      } else {
        const result = await createMeeting(payload)
        onSaved(`Scheduled "${result.meeting.title}".`, result.syncWarning)
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save meeting.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="meeting"
        onApply={handleAiFillMeeting}
        getCurrentValues={() => ({
          title,
          audienceKind,
          startsAt,
          endsAt,
          timezone,
          location,
          meetUrl,
          agenda,
          description,
        })}
        placeholder="e.g. Weekly CP editorial tomorrow 6pm in Lab 301 covering binary search & DP..."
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
        <Label htmlFor="meeting-title">Meeting Title</Label>
        <Input
          id="meeting-title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Weekly CP Editorial & Contest Planning"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Audience</Label>
          <Select
            value={audienceKind}
            onValueChange={(value) =>
              setAudienceKind(value as MeetingAudienceKind)
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="CLUB_WIDE">Club-wide (All Active)</SelectItem>
              <SelectItem value="DEPARTMENT">Specific Department</SelectItem>
              <SelectItem value="CUSTOM">Selected Members</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Timezone</Label>
          <Select value={timezone} onValueChange={setTimezone}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIMEZONE_OPTIONS.map((tz) => (
                <SelectItem key={tz} value={tz}>
                  {tz}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {audienceKind === "DEPARTMENT" && (
        <div className="space-y-1.5">
          <Label>Department</Label>
          <Select value={departmentId} onValueChange={setDepartmentId}>
            <SelectTrigger>
              <SelectValue placeholder="Choose department" />
            </SelectTrigger>
            <SelectContent>
              {(options?.departments ?? []).map((dept) => (
                <SelectItem key={dept.id} value={dept.id}>
                  {dept.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {audienceKind === "CUSTOM" && (
        <div className="space-y-2 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs">
              Select Attendees ({selectedAttendeeIds.length} selected)
            </Label>
            <div className="relative w-48">
              <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
              <Input
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Filter members..."
                className="h-7 pl-7 text-xs"
              />
            </div>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
            {filteredMembers.map((member) => {
              const checked = selectedAttendeeIds.includes(member.id)
              return (
                <label
                  key={member.id}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1 text-xs hover:bg-muted/60"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAttendee(member.id)}
                      className="size-3.5 accent-foreground"
                    />
                    <span className="truncate font-medium">{member.name}</span>
                  </span>
                  <span className="truncate font-mono text-[11px] text-muted-foreground">
                    {member.email}
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="meeting-start">Starts At</Label>
          <Input
            id="meeting-start"
            type="datetime-local"
            required
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="meeting-end">Ends At</Label>
          <Input
            id="meeting-end"
            type="datetime-local"
            required
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="meeting-location">Location (Optional)</Label>
          <Input
            id="meeting-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Room B-204 or Online"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="meeting-meet-url">Meet / Video URL (Fallback)</Label>
          <Input
            id="meeting-meet-url"
            value={meetUrl}
            onChange={(e) => setMeetUrl(e.target.value)}
            placeholder={
              syncToGoogle
                ? "Auto-generated on Google Sync"
                : "https://meet.google.com/..."
            }
          />
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
        <label className="flex cursor-pointer items-start gap-2.5 text-xs">
          <input
            type="checkbox"
            checked={syncToGoogle}
            disabled={!isGoogleConnected}
            onChange={(e) => setSyncToGoogle(e.target.checked)}
            className="mt-0.5 size-3.5 accent-foreground"
          />
          <span className="space-y-0.5">
            <span className="flex items-center gap-1.5 font-medium">
              <Video className="size-3.5" />
              Sync to Club Google Calendar & auto-generate Google Meet link
            </span>
            <span className="block text-[11px] text-muted-foreground">
              {isGoogleConnected
                ? `Connected via ${googleStatus?.connection?.accountEmail}.`
                : "Connect the club Google account under Google Sync to enable automatic Meet links."}
            </span>
          </span>
        </label>

        {syncToGoogle && isGoogleConnected && (
          <div className="ml-6 space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={sendGoogleInvites}
                onChange={(e) => setSendGoogleInvites(e.target.checked)}
                className="size-3.5 accent-foreground"
              />
              <span>Send Google Calendar invites to member emails</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={openMeetAccess}
                onChange={(e) => setOpenMeetAccess(e.target.checked)}
                className="size-3.5 accent-foreground"
              />
              <span>
                Make Google Meet open for all (anyone with link can join without asking)
              </span>
            </label>
          </div>
        )}
      </div>

      {(options?.slackChannels.length ?? 0) > 0 && (
        <div className="space-y-2 rounded-lg border border-border p-3">
          <Label className="flex items-center gap-1.5 text-xs">
            <Hash className="size-3.5 text-muted-foreground" />
            Automated 24h & 1h Slack Reminder Channels (Optional)
          </Label>
          <div className="flex flex-wrap gap-2">
            {(options?.slackChannels ?? []).map((channel) => {
              const selected = reminderChannelIds.includes(channel.id)
              return (
                <button
                  key={channel.id}
                  type="button"
                  onClick={() => toggleReminderChannel(channel.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    selected
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{channel.workspaceName}</span>
                  <span>/ #{channel.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="meeting-agenda">Agenda (Optional)</Label>
        <textarea
          id="meeting-agenda"
          rows={3}
          value={agenda}
          onChange={(e) => setAgenda(e.target.value)}
          placeholder="1. Contest debrief&#10;2. Department action items"
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="meeting-desc">Context / Description (Optional)</Label>
        <textarea
          id="meeting-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Pre-read links or preparation notes..."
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
            : meeting
              ? "Save Changes"
              : "Schedule Meeting"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function MeetingEditorDialog({
  open,
  onOpenChange,
  meeting,
  options,
  googleStatus,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  meeting: MeetingRecord | null
  options: MeetingSchedulerOptions | null
  googleStatus: GoogleCalendarIntegrationStatus | null
  onSaved: (message: string, warning?: string | null) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Calendar className="size-4" />
            {meeting ? "Edit Meeting" : "Schedule Club Meeting"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Create an Algonauts meeting, optionally sync to Google Calendar with
            auto-generated Google Meet links, and attach Slack reminder channels.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <MeetingEditorForm
            key={meeting?.id ?? "new-meeting"}
            meeting={meeting}
            options={options}
            googleStatus={googleStatus}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function AnnounceMeetingForm({
  meeting,
  options,
  onSent,
  onClose,
}: {
  meeting: MeetingRecord
  options: MeetingSchedulerOptions | null
  onSent: (message: string) => void
  onClose: () => void
}) {
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>(
    meeting.reminderChannelIds,
  )
  const [customNote, setCustomNote] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleChannel = (id: string) => {
    setSelectedChannelIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (selectedChannelIds.length === 0) {
      setError("Select at least one Slack channel.")
      return
    }

    setSubmitting(true)
    try {
      const res = await announceMeetingOnSlack(meeting.id, {
        channelIds: selectedChannelIds,
        customNote: customNote.trim() || null,
      })
      if (res.failedCount > 0 && res.sentCount === 0) {
        setError(
          res.results[0]?.error ??
            "All Slack dispatches failed. Check workspace credentials.",
        )
        return
      }
      onSent(
        `Posted meeting notice to ${res.sentCount} Slack channel(s)` +
          (res.failedCount > 0 ? ` (${res.failedCount} failed)` : "") +
          ".",
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to announce meeting on Slack.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const channels = options?.slackChannels ?? []

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="meeting_announce"
        context={{
          title: meeting.title,
          meetUrl: meeting.meetUrl ?? "",
          agenda: meeting.agenda ?? "",
        }}
        getCurrentValues={() => ({ customNote })}
        onApply={(fields) => {
          if (typeof fields.customNote === "string") setCustomNote(fields.customNote)
        }}
        placeholder="Draft Slack note or paste key instructions (supports @channel)..."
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

      <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1">
        <p className="font-medium">{meeting.title}</p>
        {meeting.meetUrl && (
          <p className="truncate font-mono text-[11px] text-muted-foreground">
            Meet URL: {meeting.meetUrl}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label className="text-xs">Target Slack Channels</Label>
        {channels.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-3 font-mono text-xs text-muted-foreground">
            No active Slack channels configured yet. Add workspaces & channels in
            Slack Hub.
          </p>
        ) : (
          <div className="max-h-48 overflow-y-auto space-y-1 rounded-lg border border-border p-2">
            {channels.map((channel) => {
              const checked = selectedChannelIds.includes(channel.id)
              return (
                <label
                  key={channel.id}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-muted/60"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleChannel(channel.id)}
                      className="size-3.5 accent-foreground"
                    />
                    <span className="font-mono font-medium">
                      #{channel.name}
                    </span>
                  </span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {channel.workspaceName}
                  </Badge>
                </label>
              )
            })}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="announce-note" className="text-xs">
          Custom Note (Optional, defaults to meeting agenda)
        </Label>
        <textarea
          id="announce-note"
          rows={3}
          value={customNote}
          onChange={(e) => setCustomNote(e.target.value)}
          placeholder="Joining instructions or quick highlight..."
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button
          type="submit"
          disabled={submitting || channels.length === 0}
        >
          {submitting ? "Sending..." : "Send Slack Notice"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function MeetingAnnounceDialog({
  meeting,
  onOpenChange,
  options,
  onSent,
}: {
  meeting: MeetingRecord | null
  onOpenChange: (open: boolean) => void
  options: MeetingSchedulerOptions | null
  onSent: (message: string) => void
}) {
  return (
    <Dialog open={Boolean(meeting)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Hash className="size-4" />
            Announce Meeting on Slack
          </DialogTitle>
          <DialogDescription className="text-xs">
            Broadcast a formatted text & Meet-link notice across selected
            Algonauts or student Year Slack channels.
          </DialogDescription>
        </DialogHeader>

        {meeting && (
          <AnnounceMeetingForm
            key={meeting.id}
            meeting={meeting}
            options={options}
            onSent={onSent}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
