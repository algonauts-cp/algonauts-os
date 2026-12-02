import { useMemo, useState, type FormEvent } from "react"
import { AlertCircle, Hash, Search, Trophy, Users } from "lucide-react"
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
  type AcademyContestRecord,
  type AcademyOptionsResponse,
  announceContestOnSlack,
  ApiError,
  type ContestPlatform,
  type ContestStatus,
  createAcademyContest,
  updateAcademyContest,
  upsertContestParticipations,
} from "@/lib/api"

const PLATFORM_OPTIONS: ContestPlatform[] = [
  "CODEFORCES",
  "VJUDGE",
  "LEETCODE",
  "ATCODER",
  "CODECHEF",
  "OTHER",
]

const STATUS_OPTIONS: ContestStatus[] = [
  "UPCOMING",
  "LIVE",
  "COMPLETED",
  "CANCELLED",
]

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function getDefaultContestWindow() {
  const start = new Date()
  start.setMinutes(0, 0, 0)
  start.setHours(start.getHours() + 24)
  const end = new Date(start.getTime() + 2 * 3600_000)
  return {
    startsAt: toLocalDateTimeInput(start),
    endsAt: toLocalDateTimeInput(end),
  }
}

function ContestEditorForm({
  contest,
  options,
  onSaved,
  onClose,
}: {
  contest: AcademyContestRecord | null
  options: AcademyOptionsResponse | null
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const defaults = getDefaultContestWindow()
  const [title, setTitle] = useState(contest?.title ?? "")
  const [platform, setPlatform] = useState<ContestPlatform>(
    contest?.platform ?? "CODEFORCES",
  )
  const [externalContestId, setExternalContestId] = useState(
    contest?.externalContestId ?? "",
  )
  const [divisionOrTrack, setDivisionOrTrack] = useState(
    contest?.divisionOrTrack ?? "",
  )
  const [contestUrl, setContestUrl] = useState(contest?.contestUrl ?? "")
  const [editorialUrl, setEditorialUrl] = useState(contest?.editorialUrl ?? "")
  const [startsAt, setStartsAt] = useState(
    contest
      ? toLocalDateTimeInput(new Date(contest.startsAt))
      : defaults.startsAt,
  )
  const [endsAt, setEndsAt] = useState(
    contest ? toLocalDateTimeInput(new Date(contest.endsAt)) : defaults.endsAt,
  )
  const [status, setStatus] = useState<ContestStatus>(
    contest?.status ?? "UPCOMING",
  )
  const [problemCount, setProblemCount] = useState(
    contest?.problemCount ? String(contest.problemCount) : "",
  )
  const [targetYears, setTargetYears] = useState<number[]>(
    contest?.targetYears ?? [],
  )
  const [description, setDescription] = useState(contest?.description ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleYear = (year: number) => {
    setTargetYears((prev) =>
      prev.includes(year) ? prev.filter((y) => y !== year) : [...prev, year],
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const startDate = new Date(startsAt)
    const endDate = new Date(endsAt)
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setError("Enter valid contest start and end times.")
      return
    }
    if (endDate <= startDate) {
      setError("Contest end time must be after start time.")
      return
    }

    const parsedProblemCount = problemCount.trim()
      ? Number(problemCount.trim())
      : null
    if (
      parsedProblemCount !== null &&
      (!Number.isInteger(parsedProblemCount) || parsedProblemCount < 1)
    ) {
      setError("Problem count must be a positive integer.")
      return
    }

    setSubmitting(true)
    try {
      const basePayload = {
        title: title.trim(),
        platform,
        externalContestId: externalContestId.trim() || null,
        divisionOrTrack: divisionOrTrack.trim() || null,
        contestUrl: contestUrl.trim() || null,
        editorialUrl: editorialUrl.trim() || null,
        startsAt: startDate.toISOString(),
        endsAt: endDate.toISOString(),
        timezone: "Asia/Kolkata",
        targetYears,
        problemCount: parsedProblemCount,
        description: description.trim() || null,
      }

      if (contest) {
        const res = await updateAcademyContest(contest.id, {
          ...basePayload,
          status,
        })
        onSaved(`Updated contest "${res.contest.title}".`)
      } else {
        const res = await createAcademyContest({
          ...basePayload,
          status:
            status === "CANCELLED"
              ? "UPCOMING"
              : (status as "UPCOMING" | "LIVE" | "COMPLETED"),
        })
        onSaved(`Created contest "${res.contest.title}".`)
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save contest.")
    } finally {
      setSubmitting(false)
    }
  }

  const selectableYears = useMemo(() => {
    const set = new Set<number>(options?.availableYears ?? [])
    for (const y of targetYears) {
      set.add(y)
    }
    return Array.from(set).sort((a, b) => b - a)
  }, [options?.availableYears, targetYears])

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="academy_contest"
        getCurrentValues={() => ({
          title,
          platform,
          externalContestId,
          divisionOrTrack,
          contestUrl,
          editorialUrl,
          startsAt,
          endsAt,
          problemCount,
          description,
        })}
        onApply={(fields) => {
          if (typeof fields.title === "string") setTitle(fields.title)
          if (
            fields.platform === "CODEFORCES" ||
            fields.platform === "VJUDGE" ||
            fields.platform === "LEETCODE" ||
            fields.platform === "ATCODER" ||
            fields.platform === "CODECHEF" ||
            fields.platform === "OTHER"
          ) {
            setPlatform(fields.platform)
          }
          if (typeof fields.externalContestId === "string")
            setExternalContestId(fields.externalContestId)
          if (typeof fields.divisionOrTrack === "string")
            setDivisionOrTrack(fields.divisionOrTrack)
          if (typeof fields.contestUrl === "string")
            setContestUrl(fields.contestUrl)
          if (typeof fields.editorialUrl === "string")
            setEditorialUrl(fields.editorialUrl)
          if (typeof fields.startsAt === "string") setStartsAt(fields.startsAt)
          if (typeof fields.endsAt === "string") setEndsAt(fields.endsAt)
          if (typeof fields.problemCount === "string")
            setProblemCount(fields.problemCount)
          if (typeof fields.description === "string")
            setDescription(fields.description)
        }}
        placeholder="e.g. Codeforces Div 3 mashup contest #2034 covering binary search and greedy..."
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
        <Label htmlFor="contest-title">Contest Title</Label>
        <Input
          id="contest-title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Algonauts Practice Round #12 (Div. 3 + Div. 4)"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>Platform</Label>
          <Select
            value={platform}
            onValueChange={(val) => setPlatform(val as ContestPlatform)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PLATFORM_OPTIONS.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contest-ext-id">
            {platform === "CODEFORCES"
              ? "CF Contest ID (for auto-sync)"
              : "External ID (Optional)"}
          </Label>
          <Input
            id="contest-ext-id"
            value={externalContestId}
            onChange={(e) => setExternalContestId(e.target.value)}
            placeholder={platform === "CODEFORCES" ? "e.g. 2050" : "Optional"}
            className="font-mono text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label>Status</Label>
          <Select
            value={status}
            onValueChange={(val) => setStatus(val as ContestStatus)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(contest
                ? STATUS_OPTIONS
                : STATUS_OPTIONS.filter((s) => s !== "CANCELLED")
              ).map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contest-track">Track / Division (Optional)</Label>
          <Input
            id="contest-track"
            value={divisionOrTrack}
            onChange={(e) => setDivisionOrTrack(e.target.value)}
            placeholder="e.g. Beginner / Div. 3 / ICPC Prep"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contest-problems">Problem Count (Optional)</Label>
          <Input
            id="contest-problems"
            type="number"
            min={1}
            max={50}
            value={problemCount}
            onChange={(e) => setProblemCount(e.target.value)}
            placeholder="e.g. 7"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contest-start">Starts At</Label>
          <Input
            id="contest-start"
            type="datetime-local"
            required
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contest-end">Ends At</Label>
          <Input
            id="contest-end"
            type="datetime-local"
            required
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="contest-url">Contest URL (Optional)</Label>
          <Input
            id="contest-url"
            value={contestUrl}
            onChange={(e) => setContestUrl(e.target.value)}
            placeholder="https://codeforces.com/contest/2050"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="editorial-url">Editorial URL (Optional)</Label>
          <Input
            id="editorial-url"
            value={editorialUrl}
            onChange={(e) => setEditorialUrl(e.target.value)}
            placeholder="https://codeforces.com/blog/..."
          />
        </div>
      </div>

      {selectableYears.length > 0 && (
        <div className="space-y-1.5">
          <Label className="text-xs">
            Target Graduation Years (Leave empty for All Years)
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {selectableYears.map((yr) => {
              const active = targetYears.includes(yr)
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => toggleYear(yr)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-colors ${
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Batch {yr}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="contest-desc">Syllabus / Notes (Optional)</Label>
        <textarea
          id="contest-desc"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Topics covered, rules, or upsolving instructions..."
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
            : contest
              ? "Save Changes"
              : "Create Contest"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ContestEditorDialog({
  open,
  onOpenChange,
  contest,
  options,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  contest: AcademyContestRecord | null
  options: AcademyOptionsResponse | null
  onSaved: (message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Trophy className="size-4" />
            {contest ? "Edit Academy Contest" : "Create Academy Contest"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Schedule club practice rounds, link a Codeforces Contest ID for
            auto-synced standings, or track VJudge/LeetCode/AtCoder contests.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <ContestEditorForm
            key={contest?.id ?? "new-contest"}
            contest={contest}
            options={options}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

interface EditableRow {
  userId: string
  name: string
  email: string
  cfHandle: string | null
  participated: boolean
  problemsSolved: number
  upsolvedCount: number
  rank: string
}

function ParticipationEditorForm({
  contest,
  options,
  onSaved,
  onClose,
}: {
  contest: AcademyContestRecord
  options: AcademyOptionsResponse
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const [search, setSearch] = useState("")
  const [rows, setRows] = useState<EditableRow[]>(() => {
    const existingMap = new Map(
      contest.participations.map((p) => [p.userId, p]),
    )
    return options.members.map((member) => {
      const existing = existingMap.get(member.id)
      return {
        userId: member.id,
        name: member.name,
        email: member.email,
        cfHandle: member.cfHandle,
        participated: existing?.participated ?? false,
        problemsSolved: existing?.problemsSolved ?? 0,
        upsolvedCount: existing?.upsolvedCount ?? 0,
        rank: existing?.rank !== null && existing?.rank !== undefined
          ? String(existing.rank)
          : "",
      }
    })
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) {
      return rows
    }
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        (r.cfHandle ?? "").toLowerCase().includes(q),
    )
  }, [rows, search])

  const updateRow = (userId: string, patch: Partial<EditableRow>) => {
    setRows((prev) =>
      prev.map((row) => (row.userId === userId ? { ...row, ...patch } : row)),
    )
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const dirtyOrRecorded = rows.filter(
      (r) =>
        r.participated ||
        r.problemsSolved > 0 ||
        r.upsolvedCount > 0 ||
        contest.participations.some((p) => p.userId === r.userId),
    )

    if (dirtyOrRecorded.length === 0) {
      setError("Mark at least one member's participation or solves.")
      return
    }

    setSubmitting(true)
    try {
      const updates = dirtyOrRecorded.map((row) => ({
        userId: row.userId,
        participated: row.participated,
        problemsSolved: Math.max(0, Math.min(100, row.problemsSolved)),
        upsolvedCount: Math.max(0, Math.min(100, row.upsolvedCount)),
        rank: row.rank.trim() ? Number(row.rank.trim()) : null,
      }))
      const res = await upsertContestParticipations(contest.id, updates)
      onSaved(
        `Saved participation for "${res.contest.title}" (${res.contest.counts.participatedCount} participated).`,
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to save participation.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search member by name, email, or CF handle..."
          className="pl-8 text-xs"
        />
      </div>

      <div className="max-h-80 overflow-y-auto rounded-lg border border-border divide-y divide-border/70">
        {filteredRows.map((row) => (
          <div
            key={row.userId}
            className="grid grid-cols-1 gap-2 p-2.5 sm:grid-cols-12 sm:items-center text-xs"
          >
            <div className="sm:col-span-5 min-w-0">
              <p className="truncate font-medium">{row.name}</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {row.cfHandle ? `CF: ${row.cfHandle}` : row.email}
              </p>
            </div>

            <label className="sm:col-span-2 flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={row.participated}
                onChange={(e) =>
                  updateRow(row.userId, { participated: e.target.checked })
                }
                className="size-3.5 accent-foreground"
              />
              <span>Live</span>
            </label>

            <div className="sm:col-span-5 grid grid-cols-3 gap-1.5">
              <div>
                <span className="block font-mono text-[10px] text-muted-foreground">
                  Solved
                </span>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={row.problemsSolved}
                  onChange={(e) =>
                    updateRow(row.userId, {
                      problemsSolved: Number(e.target.value || 0),
                    })
                  }
                  className="h-7 px-2 text-xs"
                />
              </div>
              <div>
                <span className="block font-mono text-[10px] text-muted-foreground">
                  Upsolve
                </span>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={row.upsolvedCount}
                  onChange={(e) =>
                    updateRow(row.userId, {
                      upsolvedCount: Number(e.target.value || 0),
                    })
                  }
                  className="h-7 px-2 text-xs"
                />
              </div>
              <div>
                <span className="block font-mono text-[10px] text-muted-foreground">
                  Rank
                </span>
                <Input
                  type="number"
                  min={1}
                  placeholder="—"
                  value={row.rank}
                  onChange={(e) =>
                    updateRow(row.userId, { rank: e.target.value })
                  }
                  className="h-7 px-2 text-xs"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : "Save Results"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ContestParticipationDialog({
  contest,
  onOpenChange,
  options,
  onSaved,
}: {
  contest: AcademyContestRecord | null
  onOpenChange: (open: boolean) => void
  options: AcademyOptionsResponse | null
  onSaved: (message: string) => void
}) {
  return (
    <Dialog open={Boolean(contest)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Users className="size-4" />
            Record Contest Results
          </DialogTitle>
          <DialogDescription className="text-xs">
            Enter or adjust live participation, solved counts, upsolves, and
            ranks for <span className="font-medium">{contest?.title}</span>.
          </DialogDescription>
        </DialogHeader>

        {contest && options && (
          <ParticipationEditorForm
            key={contest.id}
            contest={contest}
            options={options}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function AnnounceContestForm({
  contest,
  options,
  onSent,
  onClose,
}: {
  contest: AcademyContestRecord
  options: AcademyOptionsResponse | null
  onSent: (message: string) => void
  onClose: () => void
}) {
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([])
  const [includeTopPerformers, setIncludeTopPerformers] = useState(
    contest.status === "COMPLETED",
  )
  const [customNote, setCustomNote] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleChannel = (id: string) => {
    setSelectedChannelIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (selectedChannelIds.length === 0) {
      setError("Select at least one Slack channel.")
      return
    }
    setSubmitting(true)
    try {
      const res = await announceContestOnSlack(contest.id, {
        channelIds: selectedChannelIds,
        includeTopPerformers,
        customNote: customNote.trim() || null,
      })
      if (res.failedCount > 0 && res.sentCount === 0) {
        setError(
          res.results[0]?.error ?? "Slack broadcast failed for all channels.",
        )
        return
      }
      onSent(
        `Posted contest notice to ${res.sentCount} Slack channel(s)` +
          (res.failedCount > 0 ? ` (${res.failedCount} failed)` : "") +
          ".",
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to announce contest on Slack.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const channels = options?.slackChannels ?? []

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="academy_announce"
        context={{ title: contest.title, platform: contest.platform }}
        getCurrentValues={() => ({ customNote })}
        onApply={(fields) => {
          if (typeof fields.customNote === "string")
            setCustomNote(fields.customNote)
        }}
        placeholder="Draft Slack announcement note for this contest..."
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

      <div className="space-y-2">
        <Label className="text-xs">Target Slack Channels</Label>
        {channels.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-3 font-mono text-xs text-muted-foreground">
            No active Slack channels configured yet.
          </p>
        ) : (
          <div className="max-h-44 overflow-y-auto space-y-1 rounded-lg border border-border p-2">
            {channels.map((channel) => (
              <label
                key={channel.id}
                className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-muted/60"
              >
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedChannelIds.includes(channel.id)}
                    onChange={() => toggleChannel(channel.id)}
                    className="size-3.5 accent-foreground"
                  />
                  <span className="font-mono font-medium">#{channel.name}</span>
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {channel.workspaceName}
                </Badge>
              </label>
            ))}
          </div>
        )}
      </div>

      {contest.status === "COMPLETED" && contest.participations.length > 0 && (
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={includeTopPerformers}
            onChange={(e) => setIncludeTopPerformers(e.target.checked)}
            className="size-3.5 accent-foreground"
          />
          <span>Include top 5 club performers in Slack message</span>
        </label>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="contest-slack-note" className="text-xs">
          Custom Note (Optional)
        </Label>
        <textarea
          id="contest-slack-note"
          rows={3}
          value={customNote}
          onChange={(e) => setCustomNote(e.target.value)}
          placeholder="Registration instructions, editorial discussion timing..."
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button type="submit" disabled={submitting || channels.length === 0}>
          {submitting ? "Sending..." : "Send Slack Notice"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ContestAnnounceDialog({
  contest,
  onOpenChange,
  options,
  onSent,
}: {
  contest: AcademyContestRecord | null
  onOpenChange: (open: boolean) => void
  options: AcademyOptionsResponse | null
  onSent: (message: string) => void
}) {
  return (
    <Dialog open={Boolean(contest)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Hash className="size-4" />
            Announce Contest on Slack
          </DialogTitle>
          <DialogDescription className="text-xs">
            Send a contest or standings summary across Algonauts and student
            Year Slack workspaces.
          </DialogDescription>
        </DialogHeader>

        {contest && (
          <AnnounceContestForm
            key={contest.id}
            contest={contest}
            options={options}
            onSent={onSent}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
