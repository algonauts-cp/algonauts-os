import { Suspense, lazy, useCallback, useEffect, useState } from "react"
import {
  AlertCircle,
  Award,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Hash,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
  Users,
  XCircle,
} from "lucide-react"
import {
  ContestAnnounceDialog,
  ContestEditorDialog,
  ContestParticipationDialog,
} from "@/components/academy-dialogs"
const AcademySkillTreeView = lazy(() =>
  import("@/components/academy-skill-tree").then((m) => ({
    default: m.AcademySkillTreeView,
  })),
)
import { IssueCertificatesDialog } from "@/components/issue-certificates-dialog"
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
  BentoStatCard,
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
  type AcademyContestRecord,
  type AcademyLeaderboardResponse,
  type AcademyOptionsResponse,
  ApiError,
  type AuthUser,
  deleteAcademyContest,
  downloadAcademyLeaderboardCsv,
  getAcademyLeaderboard,
  getAcademyOptions,
  listAcademyContests,
  syncCodeforcesActivityBatch,
  syncCodeforcesRatings,
  syncContestCodeforcesStandings,
  syncSelfCodeforces,
  updateAcademyContest,
} from "@/lib/api"

type AcademySubTab = "leaderboard" | "skill-tree" | "contests" | "insights"
type ContestFilter = "all" | "upcoming" | "completed"

function formatContestRange(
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

function getCfRankBadgeVariant(
  rankTitle: string | null | undefined,
): "emerald" | "indigo" | "amber" | "destructive" | "outline" {
  const lower = rankTitle?.toLowerCase() ?? ""
  if (lower.includes("grandmaster") || lower.includes("international master")) {
    return "destructive"
  }
  if (lower.includes("candidate master") || lower.includes("master")) {
    return "amber"
  }
  if (lower.includes("expert") || lower.includes("specialist")) {
    return "indigo"
  }
  if (lower.includes("pupil")) {
    return "emerald"
  }
  return "outline"
}

export function AcademyView({
  actor,
  controlledSubTab,
  portalMode = false,
}: {
  actor: AuthUser
  controlledSubTab?: AcademySubTab
  portalMode?: boolean
}) {
  const canManageContests =
    actor.isAdmin || actor.permissions.includes("academy:manage_contests")

  const [subTab, setSubTab] = useState<AcademySubTab>("leaderboard")
  const activeSubTab = controlledSubTab ?? subTab
  const [selectedYear, setSelectedYear] = useState<string>("all")
  const [sortBy, setSortBy] = useState<string>("rating")
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [contestFilter, setContestFilter] = useState<ContestFilter>("all")

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(id)
  }, [search])

  const [leaderboardData, setLeaderboardData] =
    useState<AcademyLeaderboardResponse | null>(null)
  const [contests, setContests] = useState<AcademyContestRecord[]>([])
  const [options, setOptions] = useState<AcademyOptionsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{
    type: "success" | "warning" | "error"
    message: string
  } | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingContest, setEditingContest] =
    useState<AcademyContestRecord | null>(null)
  const [participationTarget, setParticipationTarget] =
    useState<AcademyContestRecord | null>(null)
  const [announceTarget, setAnnounceTarget] =
    useState<AcademyContestRecord | null>(null)
  const [certContestTarget, setCertContestTarget] =
    useState<AcademyContestRecord | null>(null)
  const [expandedContestId, setExpandedContestId] = useState<string | null>(
    null,
  )
  const [confirmDeleteContestId, setConfirmDeleteContestId] = useState<
    string | null
  >(null)

  const fetchAcademyData = useCallback(
    async (signal?: AbortSignal) => {
      const parsedYear =
        selectedYear !== "all" ? Number(selectedYear) : null
      const [lb, contestsRes, optsRes] = await Promise.all([
        getAcademyLeaderboard(
          {
            graduationYear:
              parsedYear !== null && Number.isInteger(parsedYear)
                ? parsedYear
                : null,
            sort: sortBy,
            search: debouncedSearch,
          },
          signal,
        ),
        listAcademyContests(contestFilter, signal),
        canManageContests ? getAcademyOptions(signal) : Promise.resolve(null),
      ])
      return {
        leaderboardData: lb,
        contests: contestsRes.contests,
        options: optsRes,
      }
    },
    [canManageContests, contestFilter, debouncedSearch, selectedYear, sortBy],
  )

  const reloadAcademyData = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchAcademyData()
      setLeaderboardData(data.leaderboardData)
      setContests(data.contests)
      if (data.options) {
        setOptions(data.options)
      }
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to load Academy data.",
      })
    } finally {
      setLoading(false)
    }
  }, [fetchAcademyData])

  useEffect(() => {
    const controller = new AbortController()
    fetchAcademyData(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) {
          return
        }
        setLeaderboardData(data.leaderboardData)
        setContests(data.contests)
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
            err instanceof ApiError
              ? err.message
              : "Failed to load Academy data.",
        })
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [fetchAcademyData])

  const handleSyncSelf = async () => {
    setBusyKey("cf:self")
    try {
      const res = await syncSelfCodeforces()
      setBanner({
        type: "success",
        message: `Synced Codeforces stats for ${res.profile.handle} (rating ${res.profile.rating ?? "Unrated"}, ${res.profile.problemsSolved30d} solved in 30d).`,
      })
      void reloadAcademyData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to sync your Codeforces profile.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleSyncRatings = async () => {
    setBusyKey("cf:ratings")
    try {
      const res = await syncCodeforcesRatings()
      setBanner({
        type: res.errorCount > 0 ? "warning" : "success",
        message: `Synced ratings for ${res.syncedCount}/${res.totalHandles} handle(s)${
          res.errorCount > 0
            ? ` (${res.errorCount} issue(s): ${res.errors[0]?.handle} - ${res.errors[0]?.error})`
            : "."
        }`,
      })
      void reloadAcademyData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Codeforces rating sync failed.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleSyncActivityBatch = async () => {
    setBusyKey("cf:activity")
    const parsedYear = selectedYear !== "all" ? Number(selectedYear) : null
    try {
      const res = await syncCodeforcesActivityBatch({
        ...(parsedYear !== null && Number.isInteger(parsedYear)
          ? { graduationYear: parsedYear }
          : {}),
        limit: 15,
      })
      setBanner({
        type: res.errorCount > 0 ? "warning" : "success",
        message: `Synced 7d/30d solve activity for ${res.syncedCount}/${res.attemptedCount} member(s).`,
      })
      void reloadAcademyData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Codeforces solve activity sync failed.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleSyncContestCf = async (contest: AcademyContestRecord) => {
    setBusyKey(`contest-cf:${contest.id}`)
    try {
      const res = await syncContestCodeforcesStandings(contest.id)
      setContests((prev) =>
        prev.map((item) => (item.id === contest.id ? res.contest : item)),
      )
      setBanner({
        type: res.handleErrors.length > 0 ? "warning" : "success",
        message: `Synced Codeforces standings for "${contest.title}" (${res.matchedMembersCount} member record(s) matched).`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to sync contest standings.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleUpdateContestStatus = async (
    contest: AcademyContestRecord,
    nextStatus: "COMPLETED" | "CANCELLED",
  ) => {
    setBusyKey(`contest-status:${contest.id}`)
    try {
      const res = await updateAcademyContest(contest.id, { status: nextStatus })
      setBanner({
        type: "success",
        message: `Updated "${res.contest.title}" status to ${nextStatus}.`,
      })
      void reloadAcademyData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to update contest status.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleDeleteContest = async (contest: AcademyContestRecord) => {
    setBusyKey(`contest-delete:${contest.id}`)
    try {
      const res = await deleteAcademyContest(contest.id)
      setConfirmDeleteContestId(null)
      setContests((prev) => prev.filter((item) => item.id !== contest.id))
      if (expandedContestId === contest.id) {
        setExpandedContestId(null)
      }
      setBanner({
        type: "success",
        message: `Deleted contest "${res.title}".`,
      })
      void reloadAcademyData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to delete contest.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const summary = leaderboardData?.summary
  const leaderboard = leaderboardData?.leaderboard ?? []
  const yearBreakdown = leaderboardData?.yearBreakdown ?? []

  return (
    <div className="space-y-5">
      {!portalMode ? (
        <PageHeader
          eyebrow="Competitive Programming · CF & Contest Telemetry"
          liveDot
          title="Algonauts Academy"
          description="Track member ratings, 7d/30d solve velocity, batch growth insights, and internal or Codeforces club contests."
          actions={
            <>
              {actor.cfHandle && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  disabled={busyKey === "cf:self"}
                  onClick={() => void handleSyncSelf()}
                >
                  <RefreshCw
                    className={`size-3.5 ${busyKey === "cf:self" ? "animate-spin" : ""}`}
                  />
                  {busyKey === "cf:self"
                    ? "Syncing CF..."
                    : `Refresh CF (${actor.cfHandle})`}
                </Button>
              )}
              {canManageContests && (
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setEditingContest(null)
                    setEditorOpen(true)
                  }}
                >
                  <Plus className="size-3.5" />
                  Schedule Contest
                </Button>
              )}
            </>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5">
          <div>
            <h2 className="text-sm font-semibold">
              {activeSubTab === "contests"
                ? "Club Contests & Standings"
                : activeSubTab === "insights"
                  ? "Batch Growth Insights"
                  : "Codeforces Club Leaderboard"}
            </h2>
            <p className="text-[11px] text-muted-foreground">
              {activeSubTab === "contests"
                ? `${contests.length} contest(s) tracked`
                : `Club Avg CF ${summary?.avgRating ?? "—"} · ${summary?.linkedHandlesCount ?? 0}/${summary?.totalActiveMembers ?? 0} linked`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {actor.cfHandle && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={busyKey === "cf:self"}
                onClick={() => void handleSyncSelf()}
              >
                <RefreshCw
                  className={`size-3.5 ${busyKey === "cf:self" ? "animate-spin" : ""}`}
                />
                {busyKey === "cf:self"
                  ? "Syncing CF..."
                  : `Refresh CF (${actor.cfHandle})`}
              </Button>
            )}
            {canManageContests && (
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => {
                  setEditingContest(null)
                  setEditorOpen(true)
                }}
              >
                <Plus className="size-3.5" />
                Schedule Contest
              </Button>
            )}
          </div>
        </div>
      )}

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

      {!portalMode && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <BentoStatCard
              label="Club Avg CF"
              sublabel="Cohort rating median/mean"
              value={summary?.avgRating ?? "—"}
              badge={`Peak ${summary?.highestRating ?? "—"}`}
              badgeVariant="indigo"
              icon={<Trophy className="size-4" />}
              footer="Codeforces verified pool"
            />
            <BentoStatCard
              label="Synced Handles"
              sublabel="Linked competitive accounts"
              value={`${summary?.linkedHandlesCount ?? 0} / ${summary?.totalActiveMembers ?? 0}`}
              badge="Active"
              badgeVariant="emerald"
              icon={<Users className="size-4" />}
              footer="Automated rating sync"
            />
            <BentoStatCard
              label="Club Solves (30d)"
              sublabel="Cumulative problem velocity"
              value={summary?.totalSolved30d ?? 0}
              badge={`${summary?.totalSolved7d ?? 0} in 7d`}
              badgeVariant="emerald"
              icon={<BarChart3 className="size-4" />}
              footer="Rolling 30-day window"
            />
            <BentoStatCard
              label="Academy Contests"
              sublabel="Internal & CF gyms"
              value={contests.length}
              badge="Scheduled"
              badgeVariant="outline"
              icon={<Hash className="size-4" />}
              footer="Standings synced"
            />
          </div>

          <SegmentedTabs<AcademySubTab>
            value={activeSubTab}
            onChange={setSubTab}
            items={[
              {
                id: "leaderboard",
                label: "Codeforces Leaderboard",
                count: leaderboard.length,
              },
              { id: "skill-tree", label: "Skill Tree" },
              {
                id: "contests",
                label: "Contests & Results",
                count: contests.length,
              },
              { id: "insights", label: "Batch Growth Insights" },
            ]}
          />
        </>
      )}

      {activeSubTab === "skill-tree" && (
        <Suspense
          fallback={
            <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border/60 bg-card/40 font-mono text-xs text-muted-foreground">
              Loading Skill Tree...
            </div>
          }
        >
          <AcademySkillTreeView />
        </Suspense>
      )}

      {activeSubTab === "leaderboard" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or CF handle..."
                  className="pl-8 text-xs"
                />
              </div>

              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Batches</SelectItem>
                  {(leaderboardData?.availableYears ?? []).map((yr) => (
                    <SelectItem key={yr} value={String(yr)}>
                      Batch {yr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={sortBy} onValueChange={setSortBy}>
                <SelectTrigger className="w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="rating">Sort: CF Rating</SelectItem>
                  <SelectItem value="maxRating">Sort: Max Rating</SelectItem>
                  <SelectItem value="solved30d">Sort: 30d Solved</SelectItem>
                  <SelectItem value="delta30d">Sort: 30d Delta</SelectItem>
                  <SelectItem value="contests">Sort: Contests</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyKey === "cf:export"}
                onClick={() => {
                  const parsedYear =
                    selectedYear !== "all" ? Number(selectedYear) : null
                  setBusyKey("cf:export")
                  void downloadAcademyLeaderboardCsv({
                    ...(parsedYear !== null && Number.isInteger(parsedYear)
                      ? { graduationYear: parsedYear }
                      : {}),
                    sort: sortBy,
                    search,
                  })
                    .catch((err) => {
                      setBanner({
                        type: "error",
                        message:
                          err instanceof ApiError
                            ? err.message
                            : "Leaderboard CSV export failed.",
                      })
                    })
                    .finally(() => setBusyKey(null))
                }}
                className="gap-1.5 text-xs"
              >
                <Download className="size-3.5" />
                {busyKey === "cf:export" ? "Exporting..." : "Export CSV"}
              </Button>

              {canManageContests && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyKey === "cf:ratings"}
                    onClick={() => void handleSyncRatings()}
                    className="gap-1.5 text-xs"
                  >
                    <RefreshCw
                      className={`size-3.5 ${busyKey === "cf:ratings" ? "animate-spin" : ""}`}
                    />
                    {busyKey === "cf:ratings"
                      ? "Syncing ratings..."
                      : "Sync All CF Ratings"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyKey === "cf:activity"}
                    onClick={() => void handleSyncActivityBatch()}
                    className="gap-1.5 text-xs"
                  >
                    <BarChart3 className="size-3.5" />
                    {busyKey === "cf:activity"
                      ? "Syncing solves..."
                      : "Sync Batch Activity (15)"}
                  </Button>
                </>
              )}
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              {loading && !leaderboardData ? (
                <div className="p-8 text-center font-mono text-xs text-muted-foreground">
                  Loading leaderboard...
                </div>
              ) : leaderboard.length === 0 ? (
                <div className="p-10 text-center font-mono text-xs text-muted-foreground">
                  No members matched the selected filters.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12 text-xs">#</TableHead>
                      <TableHead className="text-xs">Member</TableHead>
                      <TableHead className="text-xs">Codeforces</TableHead>
                      <TableHead className="text-right text-xs">
                        Rating (Max)
                      </TableHead>
                      <TableHead className="text-right text-xs">
                        30d Delta
                      </TableHead>
                      <TableHead className="text-right text-xs">
                        Solved (7d / 30d / Total)
                      </TableHead>
                      <TableHead className="text-right text-xs">
                        Club Rounds
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {leaderboard.map((entry, idx) => {
                      const cf = entry.cfProfile
                      return (
                        <TableRow key={entry.userId}>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="py-2.5">
                            <p className="text-xs font-medium">{entry.name}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {entry.graduationYear
                                ? `Batch ${entry.graduationYear}`
                                : "No year"}
                              {entry.batch ? ` · ${entry.batch}` : ""}
                            </p>
                          </TableCell>
                          <TableCell>
                            {entry.cfHandle ? (
                              <div className="space-y-1">
                                <a
                                  href={`https://codeforces.com/profile/${encodeURIComponent(entry.cfHandle)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-xs font-medium hover:underline"
                                >
                                  {entry.cfHandle}
                                  <ExternalLink className="size-3 text-muted-foreground" />
                                </a>
                                {cf?.rankTitle && (
                                  <div>
                                    <Badge
                                      variant={getCfRankBadgeVariant(cf.rankTitle)}
                                      className="font-mono text-[10px] capitalize"
                                    >
                                      {cf.rankTitle}
                                    </Badge>
                                  </div>
                                )}
                                {cf?.syncError && (
                                  <p className="font-mono text-[10px] text-destructive">
                                    {cf.syncError}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="font-mono text-xs text-muted-foreground">
                                Not linked
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {cf?.rating !== null && cf?.rating !== undefined ? (
                              <span>
                                <span className="font-semibold">
                                  {cf.rating}
                                </span>{" "}
                                <span className="text-muted-foreground">
                                  ({cf.maxRating ?? "—"})
                                </span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {cf ? (
                              <span
                                className={
                                  cf.ratingDelta30d > 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : cf.ratingDelta30d < 0
                                      ? "text-red-500"
                                      : "text-muted-foreground"
                                }
                              >
                                {cf.ratingDelta30d > 0
                                  ? `+${cf.ratingDelta30d}`
                                  : cf.ratingDelta30d}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {cf ? (
                              <span>
                                {cf.problemsSolved7d} /{" "}
                                <span className="font-medium">
                                  {cf.problemsSolved30d}
                                </span>{" "}
                                / {cf.problemsSolvedTotal}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {entry.clubContestsParticipated}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeSubTab === "contests" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(["all", "upcoming", "completed"] as ContestFilter[]).map(
                (item) => (
                  <Button
                    key={item}
                    type="button"
                    size="sm"
                    variant={contestFilter === item ? "default" : "outline"}
                    onClick={() => {
                      setLoading(true)
                      setContestFilter(item)
                    }}
                    className="capitalize text-xs"
                  >
                    {item}
                  </Button>
                ),
              )}
            </div>

            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              onClick={() => void reloadAcademyData()}
              title="Refresh contests"
            >
              <RefreshCw className="size-3.5" />
            </Button>
          </div>

          {contests.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center space-y-2">
                <p className="text-sm font-medium">No contests recorded yet</p>
                <p className="font-mono text-xs text-muted-foreground">
                  Schedule an internal or Codeforces round to track club
                  standings and upsolving.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {contests.map((contest) => {
                const isExpanded = expandedContestId === contest.id
                return (
                  <Card key={contest.id}>
                    <CardHeader className="pb-3 space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CardTitle className="text-base">
                              {contest.title}
                            </CardTitle>
                            <Badge
                              variant={
                                contest.status === "LIVE" ||
                                contest.status === "UPCOMING"
                                  ? "default"
                                  : "outline"
                              }
                              className="font-mono text-[10px]"
                            >
                              {contest.status}
                            </Badge>
                            <Badge
                              variant="secondary"
                              className="font-mono text-[10px]"
                            >
                              {contest.platform}
                              {contest.externalContestId
                                ? ` #${contest.externalContestId}`
                                : ""}
                            </Badge>
                            {contest.divisionOrTrack && (
                              <Badge
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                {contest.divisionOrTrack}
                              </Badge>
                            )}
                            {contest.targetYears.length > 0 && (
                              <Badge
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                Batches: {contest.targetYears.join(", ")}
                              </Badge>
                            )}
                          </div>

                          <p className="font-mono text-[11px] text-muted-foreground">
                            {formatContestRange(
                              contest.startsAt,
                              contest.endsAt,
                              contest.timezone,
                            )}{" "}
                            · {contest.counts.participatedCount} participated ·{" "}
                            {contest.counts.totalProblemsSolved} solved ·{" "}
                            {contest.counts.totalUpsolved} upsolved
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {contest.contestUrl && (
                            <Button
                              asChild
                              size="sm"
                              className="gap-1 text-xs"
                            >
                              <a
                                href={contest.contestUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Open Contest
                                <ExternalLink className="size-3" />
                              </a>
                            </Button>
                          )}
                          {contest.editorialUrl && (
                            <Button
                              asChild
                              size="sm"
                              variant="outline"
                              className="gap-1 text-xs"
                            >
                              <a
                                href={contest.editorialUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Editorial
                                <ExternalLink className="size-3" />
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="pt-0 space-y-3">
                      {contest.lastCfSyncError && (
                        <p className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 font-mono text-[11px] text-destructive">
                          Last CF Sync Error: {contest.lastCfSyncError}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {contest.myParticipation ? (
                            <span>
                              Your result:{" "}
                              <span className="font-medium text-foreground">
                                {contest.myParticipation.problemsSolved} solved
                              </span>
                              {contest.myParticipation.upsolvedCount > 0
                                ? ` + ${contest.myParticipation.upsolvedCount} upsolved`
                                : ""}
                              {contest.myParticipation.rank
                                ? ` (Rank #${contest.myParticipation.rank})`
                                : ""}
                            </span>
                          ) : (
                            <span>
                              {contest.problemCount
                                ? `${contest.problemCount} problems`
                                : "No personal entry yet"}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {canManageContests && (
                            <>
                              {contest.platform === "CODEFORCES" &&
                                contest.externalContestId && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1 px-2 text-xs"
                                    disabled={
                                      busyKey === `contest-cf:${contest.id}`
                                    }
                                    onClick={() =>
                                      void handleSyncContestCf(contest)
                                    }
                                  >
                                    <RefreshCw className="size-3" />
                                    Sync CF Standings
                                  </Button>
                                )}

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2 text-xs"
                                onClick={() => setParticipationTarget(contest)}
                              >
                                <Users className="size-3" />
                                Record Results
                              </Button>

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2 text-xs"
                                onClick={() => setCertContestTarget(contest)}
                              >
                                <Award className="size-3" />
                                Certificates
                              </Button>

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2 text-xs"
                                onClick={() => setAnnounceTarget(contest)}
                              >
                                <Hash className="size-3" />
                                Slack Notice
                              </Button>

                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2 text-xs"
                                onClick={() => {
                                  setEditingContest(contest)
                                  setEditorOpen(true)
                                }}
                              >
                                <Pencil className="size-3" />
                                Edit
                              </Button>

                              {contest.status !== "COMPLETED" &&
                                contest.status !== "CANCELLED" && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1 px-2 text-xs"
                                    disabled={
                                      busyKey === `contest-status:${contest.id}`
                                    }
                                    onClick={() =>
                                      void handleUpdateContestStatus(
                                        contest,
                                        "COMPLETED",
                                      )
                                    }
                                  >
                                    <Check className="size-3" />
                                    Complete
                                  </Button>
                                )}

                              {contest.status !== "CANCELLED" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-xs text-destructive"
                                  disabled={
                                    busyKey === `contest-status:${contest.id}`
                                  }
                                  onClick={() =>
                                    void handleUpdateContestStatus(
                                      contest,
                                      "CANCELLED",
                                    )
                                  }
                                >
                                  <XCircle className="size-3" />
                                  Cancel
                                </Button>
                              )}

                              {confirmDeleteContestId === contest.id ? (
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="destructive"
                                    className="h-7 gap-1 px-2 text-xs"
                                    disabled={
                                      busyKey === `contest-delete:${contest.id}`
                                    }
                                    onClick={() =>
                                      void handleDeleteContest(contest)
                                    }
                                  >
                                    <Trash2 className="size-3" />
                                    {busyKey === `contest-delete:${contest.id}`
                                      ? "Deleting..."
                                      : "Confirm Delete"}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-xs"
                                    disabled={
                                      busyKey === `contest-delete:${contest.id}`
                                    }
                                    onClick={() =>
                                      setConfirmDeleteContestId(null)
                                    }
                                  >
                                    Keep
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  onClick={() =>
                                    setConfirmDeleteContestId(contest.id)
                                  }
                                >
                                  <Trash2 className="size-3" />
                                  Delete
                                </Button>
                              )}
                            </>
                          )}

                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() =>
                              setExpandedContestId(
                                isExpanded ? null : contest.id,
                              )
                            }
                          >
                            {isExpanded ? (
                              <>
                                Hide Standings
                                <ChevronUp className="size-3.5" />
                              </>
                            ) : (
                              <>
                                Standings ({contest.participations.length})
                                <ChevronDown className="size-3.5" />
                              </>
                            )}
                          </Button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="space-y-3 border-t border-border pt-3">
                          {contest.description && (
                            <p className="whitespace-pre-wrap rounded-lg border border-border p-3 text-xs">
                              {contest.description}
                            </p>
                          )}

                          <div className="rounded-lg border border-border overflow-hidden">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="text-xs">
                                    Member
                                  </TableHead>
                                  <TableHead className="text-xs">
                                    CF Handle
                                  </TableHead>
                                  <TableHead className="text-right text-xs">
                                    Solved
                                  </TableHead>
                                  <TableHead className="text-right text-xs">
                                    Upsolved
                                  </TableHead>
                                  <TableHead className="text-right text-xs">
                                    Rank
                                  </TableHead>
                                  <TableHead className="text-right text-xs">
                                    Source
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {contest.participations.length === 0 ? (
                                  <TableRow>
                                    <TableCell
                                      colSpan={6}
                                      className="py-6 text-center font-mono text-xs text-muted-foreground"
                                    >
                                      No participation records yet.
                                    </TableCell>
                                  </TableRow>
                                ) : (
                                  contest.participations.map((row) => (
                                    <TableRow key={row.userId}>
                                      <TableCell className="py-2">
                                        <p className="text-xs font-medium">
                                          {row.name}
                                        </p>
                                        <p className="font-mono text-[11px] text-muted-foreground">
                                          {row.graduationYear
                                            ? `Batch ${row.graduationYear}`
                                            : row.email}
                                        </p>
                                      </TableCell>
                                      <TableCell className="font-mono text-xs text-muted-foreground">
                                        {row.cfHandle ?? "—"}
                                      </TableCell>
                                      <TableCell className="text-right font-mono text-xs font-medium">
                                        {row.problemsSolved}
                                      </TableCell>
                                      <TableCell className="text-right font-mono text-xs">
                                        {row.upsolvedCount}
                                      </TableCell>
                                      <TableCell className="text-right font-mono text-xs">
                                        {row.rank ? `#${row.rank}` : "—"}
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <Badge
                                          variant="outline"
                                          className="font-mono text-[10px]"
                                        >
                                          {row.source === "CODEFORCES_SYNC"
                                            ? "Codeforces"
                                            : "Manual"}
                                        </Badge>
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

      {activeSubTab === "insights" && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Trophy className="size-4 text-muted-foreground" />
                Batch & Graduation Year Growth
              </CardTitle>
              <CardDescription className="text-xs">
                Compare Codeforces adoption, average rating, peak rating, and
                30-day solve throughput across graduating batches.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Batch / Year</TableHead>
                    <TableHead className="text-right text-xs">
                      Members
                    </TableHead>
                    <TableHead className="text-right text-xs">
                      CF Linked
                    </TableHead>
                    <TableHead className="text-right text-xs">
                      Avg Rating
                    </TableHead>
                    <TableHead className="text-right text-xs">
                      Peak Rating
                    </TableHead>
                    <TableHead className="text-right text-xs">
                      30d Solves
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {yearBreakdown.map((row) => (
                    <TableRow key={row.graduationYear ?? "unspecified"}>
                      <TableCell className="font-mono text-xs font-medium">
                        {row.graduationYear
                          ? `Batch ${row.graduationYear}`
                          : "Unspecified"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {row.memberCount}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {row.linkedCount} / {row.memberCount}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-semibold">
                        {row.avgRating ?? "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {row.maxRating ?? "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {row.totalSolved30d}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-sm font-medium">
                Scheduled Codeforces Sync Status
              </CardTitle>
              <CardDescription className="text-xs">
                Background schedule telemetry for automatic club ratings and
                problem activity refreshes.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-2 pt-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Sync Authorization</span>
                <Badge
                  variant={summary?.cronConfigured ? "default" : "outline"}
                  className="font-mono text-[10px]"
                >
                  {summary?.cronConfigured ? "Configured" : "Not configured"}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  Last Ratings Sync
                </span>
                <span className="font-mono text-muted-foreground">
                  {summary?.lastGlobalRatingsSyncAt
                    ? new Date(summary.lastGlobalRatingsSyncAt).toLocaleString()
                    : "Not synced yet"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  Last Activity Sync
                </span>
                <span className="font-mono text-muted-foreground">
                  {summary?.lastActivitySyncAt
                    ? new Date(summary.lastActivitySyncAt).toLocaleString()
                    : "Not synced yet"}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <ContestEditorDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        contest={editingContest}
        options={options}
        onSaved={(message) => {
          setEditorOpen(false)
          setEditingContest(null)
          setBanner({ type: "success", message })
          void reloadAcademyData()
        }}
      />

      <ContestParticipationDialog
        contest={participationTarget}
        onOpenChange={(open) => {
          if (!open) {
            setParticipationTarget(null)
          }
        }}
        options={options}
        onSaved={(message) => {
          setParticipationTarget(null)
          setBanner({ type: "success", message })
          void reloadAcademyData()
        }}
      />

      <ContestAnnounceDialog
        contest={announceTarget}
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

      {certContestTarget && (
        <IssueCertificatesDialog
          mode="contest"
          targetId={certContestTarget.id}
          targetTitle={certContestTarget.title}
          open={Boolean(certContestTarget)}
          onOpenChange={(open) => {
            if (!open) {
              setCertContestTarget(null)
            }
          }}
        />
      )}
    </div>
  )
}
