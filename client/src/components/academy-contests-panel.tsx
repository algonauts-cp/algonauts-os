import {
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Hash,
  ListChecks,
  Pencil,
  RefreshCw,
  Trash2,
  Users,
  XCircle,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
  type AcademyOptionsResponse,
} from "@/lib/api"

export type ContestFilter = "all" | "upcoming" | "completed"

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

export function AcademyContestsPanel({
  contests,
  contestFilter,
  onContestFilterChange,
  onRefresh,
  expandedContestId,
  onToggleExpand,
  canManageContests,
  actorHasCfHandle,
  skillNodes = [],
  busyKey,
  confirmDeleteContestId,
  onSetConfirmDeleteContestId,
  onSyncContestCf,
  onVerifyUpsolve,
  onTagProblemTopic,
  onOpenParticipation,
  onOpenCerts,
  onOpenAnnounce,
  onEditContest,
  onUpdateContestStatus,
  onDeleteContest,
}: {
  contests: AcademyContestRecord[]
  contestFilter: ContestFilter
  onContestFilterChange: (filter: ContestFilter) => void
  onRefresh: () => void
  expandedContestId: string | null
  onToggleExpand: (contestId: string | null) => void
  canManageContests: boolean
  actorHasCfHandle: boolean
  skillNodes?: AcademyOptionsResponse["skillNodes"]
  busyKey: string | null
  confirmDeleteContestId: string | null
  onSetConfirmDeleteContestId: (contestId: string | null) => void
  onSyncContestCf: (contest: AcademyContestRecord) => Promise<void>
  onVerifyUpsolve: (contest: AcademyContestRecord) => Promise<void>
  onTagProblemTopic: (
    contestId: string,
    problemId: string,
    skillNodeId: string | null,
  ) => Promise<void>
  onOpenParticipation: (contest: AcademyContestRecord) => void
  onOpenCerts: (contest: AcademyContestRecord) => void
  onOpenAnnounce: (contest: AcademyContestRecord) => void
  onEditContest: (contest: AcademyContestRecord) => void
  onUpdateContestStatus: (
    contest: AcademyContestRecord,
    status: "COMPLETED" | "CANCELLED",
  ) => Promise<void>
  onDeleteContest: (contest: AcademyContestRecord) => Promise<void>
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(["all", "upcoming", "completed"] as ContestFilter[]).map((item) => (
            <Button
              key={item}
              type="button"
              size="sm"
              variant={contestFilter === item ? "default" : "outline"}
              onClick={() => onContestFilterChange(item)}
              className="capitalize text-xs"
            >
              {item}
            </Button>
          ))}
        </div>

        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          onClick={onRefresh}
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
              Schedule an internal or Codeforces round to track club standings
              and upsolving.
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
                        <Button asChild size="sm" className="gap-1 text-xs">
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
                                disabled={busyKey === `contest-cf:${contest.id}`}
                                onClick={() => void onSyncContestCf(contest)}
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
                            onClick={() => onOpenParticipation(contest)}
                          >
                            <Users className="size-3" />
                            Record Results
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() => onOpenCerts(contest)}
                          >
                            <Award className="size-3" />
                            Certificates
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() => onOpenAnnounce(contest)}
                          >
                            <Hash className="size-3" />
                            Slack Notice
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() => onEditContest(contest)}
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
                                  void onUpdateContestStatus(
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
                                void onUpdateContestStatus(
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
                                onClick={() => void onDeleteContest(contest)}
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
                                  onSetConfirmDeleteContestId(null)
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
                                onSetConfirmDeleteContestId(contest.id)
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
                          onToggleExpand(isExpanded ? null : contest.id)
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
                    <div className="space-y-4 border-t border-border pt-3">
                      {contest.description && (
                        <p className="whitespace-pre-wrap rounded-lg border border-border p-3 text-xs">
                          {contest.description}
                        </p>
                      )}

                      {(contest.problems?.length ?? 0) > 0 && (
                        <div className="space-y-2 rounded-lg border border-border bg-muted/15 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <ListChecks className="size-4 text-primary" />
                              <span className="text-xs font-semibold">
                                Upsolve Checklist ({contest.problems!.length}{" "}
                                problems)
                              </span>
                            </div>
                            {actorHasCfHandle && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2.5 text-xs"
                                disabled={
                                  busyKey === `contest-upsolve:${contest.id}`
                                }
                                onClick={() => void onVerifyUpsolve(contest)}
                              >
                                <CheckCircle2 className="size-3" />
                                {busyKey === `contest-upsolve:${contest.id}`
                                  ? "Checking CF..."
                                  : "Check My Upsolves"}
                              </Button>
                            )}
                          </div>

                          <div className="divide-y divide-border/70 rounded-md border border-border bg-card">
                            {contest.problems!.map((prob) => (
                              <div
                                key={prob.id}
                                className="flex flex-col gap-2 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge
                                      variant="outline"
                                      className="font-mono text-[10px]"
                                    >
                                      {prob.indexLabel}
                                    </Badge>
                                    {prob.problemUrl ? (
                                      <a
                                        href={prob.problemUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 font-medium hover:underline"
                                      >
                                        {prob.title}
                                        <ExternalLink className="size-3 text-muted-foreground" />
                                      </a>
                                    ) : (
                                      <span className="font-medium">
                                        {prob.title}
                                      </span>
                                    )}
                                    {prob.rating !== null && (
                                      <Badge
                                        variant="secondary"
                                        className="font-mono text-[10px]"
                                      >
                                        *{prob.rating}
                                      </Badge>
                                    )}
                                    {prob.skillNode && (
                                      <a
                                        href={`/academy?topic=${prob.skillNode.id}`}
                                        className="inline-flex items-center rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[10px] text-indigo-400 hover:bg-indigo-500/20"
                                      >
                                        {prob.skillNode.title}
                                      </a>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
                                    <span>
                                      Club: {prob.liveSolvedCount} live ·{" "}
                                      {prob.upsolvedCount} upsolved
                                    </span>
                                    {prob.tags.slice(0, 3).map((t) => (
                                      <span
                                        key={t}
                                        className="rounded bg-muted px-1.5 py-0.5"
                                      >
                                        {t}
                                      </span>
                                    ))}
                                  </div>
                                </div>

                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                  <Badge
                                    variant={
                                      prob.viewerState === "SOLVED_LIVE"
                                        ? "emerald"
                                        : prob.viewerState === "UPSOLVED"
                                          ? "indigo"
                                          : "amber"
                                    }
                                    className="font-mono text-[10px]"
                                  >
                                    {prob.viewerState === "SOLVED_LIVE"
                                      ? "Solved Live"
                                      : prob.viewerState === "UPSOLVED"
                                        ? "Upsolved"
                                        : "Needs Upsolve"}
                                  </Badge>

                                  {canManageContests &&
                                    skillNodes.length > 0 && (
                                      <Select
                                        value={prob.skillNode?.id ?? "NONE"}
                                        onValueChange={(val) =>
                                          void onTagProblemTopic(
                                            contest.id,
                                            prob.id,
                                            val === "NONE" ? null : val,
                                          )
                                        }
                                      >
                                        <SelectTrigger className="h-7 w-40 text-[11px]">
                                          <SelectValue placeholder="Tag Topic" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="NONE">
                                            No Topic Link
                                          </SelectItem>
                                          {skillNodes.map((sn) => (
                                            <SelectItem
                                              key={sn.id}
                                              value={sn.id}
                                            >
                                              T{sn.tier}: {sn.title}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="rounded-lg border border-border overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="text-xs">Member</TableHead>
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
  )
}
