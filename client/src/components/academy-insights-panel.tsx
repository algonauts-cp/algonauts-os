import { AlertTriangle, CalendarPlus, Hash, Trophy } from "lucide-react"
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  type AcademyLeaderboardResponse,
  type CoordinatorBottleneckRadarResponse,
} from "@/lib/api"

export function AcademyInsightsPanel({
  summary,
  yearBreakdown,
  canManageAcademy = false,
  bottleneckRadar = null,
  onRemindContestUpsolve,
}: {
  summary: AcademyLeaderboardResponse["summary"] | undefined
  yearBreakdown: AcademyLeaderboardResponse["yearBreakdown"]
  canManageAcademy?: boolean
  bottleneckRadar?: CoordinatorBottleneckRadarResponse | null
  onRemindContestUpsolve?: (contestId: string) => void
}) {
  return (
    <div className="space-y-6">
      {canManageAcademy && bottleneckRadar && (
        <Card>
          <CardHeader className="border-b border-border/70 pb-4">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <AlertTriangle className="size-4 text-amber-500" />
              Coordinator Bottleneck Radar
            </CardTitle>
            <CardDescription className="text-xs">
              Spot Skill Tree topics stalled over 14 days and completed contests
              with high upsolve lag.
            </CardDescription>
          </CardHeader>

          <CardContent className="grid grid-cols-1 gap-4 pt-4 lg:grid-cols-2">
            <div className="space-y-2.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Stalled Skill Topics (&gt; 14d)
              </p>
              {bottleneckRadar.stalledTopics.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-4 font-mono text-xs text-muted-foreground">
                  No stalled topics over 14 days right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {bottleneckRadar.stalledTopics.map((topic) => (
                    <div
                      key={topic.nodeId}
                      className="rounded-lg border border-border bg-muted/15 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold">{topic.title}</span>
                          <Badge
                            variant="outline"
                            className="font-mono text-[10px]"
                          >
                            T{topic.tier} · {topic.category}
                          </Badge>
                        </div>
                        <Badge variant="amber" className="font-mono text-[10px]">
                          {topic.stalledCount} stalled
                        </Badge>
                      </div>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {topic.sampleMembers
                          .map((m) => `${m.name} (${m.daysStuck}d)`)
                          .join(", ")}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Button
                          asChild
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                        >
                          <a href={`/academy?topic=${topic.nodeId}`}>
                            Open Topic
                          </a>
                        </Button>
                        <Button
                          asChild
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                        >
                          <a href="/?tab=meetings">
                            <CalendarPlus className="size-3" />
                            Schedule Revision
                          </a>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Contest Upsolve Lag
              </p>
              {bottleneckRadar.upsolveLagContests.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-4 font-mono text-xs text-muted-foreground">
                  No completed contests with tracked problem sets yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {bottleneckRadar.upsolveLagContests.map((contest) => (
                    <div
                      key={contest.contestId}
                      className="rounded-lg border border-border bg-muted/15 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{contest.title}</span>
                        <Badge
                          variant={
                            contest.avgSolveRatePct < 40 ? "amber" : "outline"
                          }
                          className="font-mono text-[10px]"
                        >
                          {contest.avgSolveRatePct}% avg solve rate
                        </Badge>
                      </div>
                      <div className="space-y-1 font-mono text-[11px] text-muted-foreground">
                        {contest.bottleneckProblems.map((prob) => (
                          <div
                            key={prob.problemId}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate">
                              {prob.indexLabel}. {prob.title}
                              {prob.skillNodeTitle
                                ? ` (${prob.skillNodeTitle})`
                                : ""}
                            </span>
                            <span className="shrink-0">
                              {prob.solveRatePct}%
                            </span>
                          </div>
                        ))}
                      </div>
                      {onRemindContestUpsolve && (
                        <div className="pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() =>
                              onRemindContestUpsolve(contest.contestId)
                            }
                          >
                            <Hash className="size-3" />
                            Send Slack Reminder
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <Trophy className="size-4 text-muted-foreground" />
            Batch & Graduation Year Growth
          </CardTitle>
          <CardDescription className="text-xs">
            Compare Codeforces adoption, average rating, peak rating, and 30-day
            solve throughput across graduating batches.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Batch / Year</TableHead>
                <TableHead className="text-right text-xs">Members</TableHead>
                <TableHead className="text-right text-xs">CF Linked</TableHead>
                <TableHead className="text-right text-xs">Avg Rating</TableHead>
                <TableHead className="text-right text-xs">
                  Peak Rating
                </TableHead>
                <TableHead className="text-right text-xs">30d Solves</TableHead>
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
            Background schedule telemetry for automatic club ratings and problem
            activity refreshes.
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
            <span className="text-muted-foreground">Last Ratings Sync</span>
            <span className="font-mono text-muted-foreground">
              {summary?.lastGlobalRatingsSyncAt
                ? new Date(summary.lastGlobalRatingsSyncAt).toLocaleString()
                : "Not synced yet"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Last Activity Sync</span>
            <span className="font-mono text-muted-foreground">
              {summary?.lastActivitySyncAt
                ? new Date(summary.lastActivitySyncAt).toLocaleString()
                : "Not synced yet"}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
