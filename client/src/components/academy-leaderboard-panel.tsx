import { BarChart3, Download, ExternalLink, RefreshCw, Search } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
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
  type AcademyLeaderboardResponse,
  ApiError,
  downloadAcademyLeaderboardCsv,
} from "@/lib/api"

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

export function AcademyLeaderboardPanel({
  loading,
  leaderboardData,
  search,
  onSearchChange,
  selectedYear,
  onSelectedYearChange,
  sortBy,
  onSortByChange,
  unratedOnly,
  onUnratedOnlyChange,
  busyKey,
  setBusyKey,
  canManageContests,
  onSyncRatings,
  onSyncActivityBatch,
  onBanner,
}: {
  loading: boolean
  leaderboardData: AcademyLeaderboardResponse | null
  search: string
  onSearchChange: (val: string) => void
  selectedYear: string
  onSelectedYearChange: (val: string) => void
  sortBy: string
  onSortByChange: (val: string) => void
  unratedOnly: boolean
  onUnratedOnlyChange: (val: boolean) => void
  busyKey: string | null
  setBusyKey: (key: string | null) => void
  canManageContests: boolean
  onSyncRatings: () => Promise<void>
  onSyncActivityBatch: () => Promise<void>
  onBanner: (banner: { type: "success" | "error"; message: string }) => void
}) {
  const leaderboard = leaderboardData?.leaderboard ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search name or CF handle..."
              className="pl-8 text-xs"
            />
          </div>

          <Select value={selectedYear} onValueChange={onSelectedYearChange}>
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

          <Select value={sortBy} onValueChange={onSortByChange}>
            <SelectTrigger className="w-40 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rating">Sort: CF Rating</SelectItem>
              <SelectItem value="maxRating">Sort: Max Rating</SelectItem>
              <SelectItem value="solved7d">Sort: 7d Velocity</SelectItem>
              <SelectItem value="solved30d">Sort: 30d Solved</SelectItem>
              <SelectItem value="mastered">Sort: Mastered Topics</SelectItem>
              <SelectItem value="delta30d">Sort: 30d Delta</SelectItem>
              <SelectItem value="contests">Sort: Contests</SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            size="sm"
            variant={unratedOnly ? "default" : "outline"}
            onClick={() => onUnratedOnlyChange(!unratedOnly)}
            className="h-9 text-xs"
          >
            Unrated / Beginners
          </Button>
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
                unratedOnly,
              })
                .catch((err) => {
                  onBanner({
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
                onClick={() => void onSyncRatings()}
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
                onClick={() => void onSyncActivityBatch()}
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
                  <TableHead className="text-right text-xs">30d Delta</TableHead>
                  <TableHead className="text-right text-xs">
                    Solved (7d / 30d / Total)
                  </TableHead>
                  <TableHead className="text-right text-xs">
                    Skill Topics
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
                            <span className="font-semibold">{cf.rating}</span>{" "}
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
                        {entry.masteredTopicsCount ?? 0} mastered
                        {(entry.activeTopicsCount ?? 0) > 0
                          ? ` · ${entry.activeTopicsCount} active`
                          : ""}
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
  )
}
