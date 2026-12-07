import { Suspense, lazy, useCallback, useEffect, useState } from "react"
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Hash,
  Plus,
  RefreshCw,
  Trophy,
  Users,
} from "lucide-react"
import {
  ContestAnnounceDialog,
  ContestEditorDialog,
  ContestParticipationDialog,
} from "@/components/academy-dialogs"
import {
  AcademyContestsPanel,
  type ContestFilter,
} from "@/components/academy-contests-panel"
import { AcademyInsightsPanel } from "@/components/academy-insights-panel"
import { AcademyLeaderboardPanel } from "@/components/academy-leaderboard-panel"
const AcademySkillTreeView = lazy(() =>
  import("@/components/academy-skill-tree").then((m) => ({
    default: m.AcademySkillTreeView,
  })),
)
import { IssueCertificatesDialog } from "@/components/issue-certificates-dialog"
import { Button } from "@/components/ui/button"
import { BentoStatCard, PageHeader, SegmentedTabs } from "@/components/ui/page-header"
import {
  type AcademyContestRecord,
  type AcademyLeaderboardResponse,
  type AcademyOptionsResponse,
  ApiError,
  type AuthUser,
  type CoordinatorBottleneckRadarResponse,
  deleteAcademyContest,
  getAcademyLeaderboard,
  getAcademyOptions,
  getCoordinatorBottleneckRadar,
  listAcademyContests,
  syncCodeforcesActivityBatch,
  syncCodeforcesRatings,
  syncContestCodeforcesStandings,
  syncSelfCodeforces,
  tagContestProblemSkillNode,
  updateAcademyContest,
  verifyMyContestUpsolves,
} from "@/lib/api"

type AcademySubTab = "leaderboard" | "skill-tree" | "contests" | "insights"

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
  const canManageCurriculum =
    actor.isAdmin || actor.permissions.includes("academy:manage_curriculum")
  const canViewBottleneckRadar = canManageContests || canManageCurriculum

  const [subTab, setSubTab] = useState<AcademySubTab>("leaderboard")
  const activeSubTab = controlledSubTab ?? subTab
  const [selectedYear, setSelectedYear] = useState<string>("all")
  const [sortBy, setSortBy] = useState<string>("rating")
  const [unratedOnly, setUnratedOnly] = useState(false)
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
  const [bottleneckRadar, setBottleneckRadar] =
    useState<CoordinatorBottleneckRadarResponse | null>(null)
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
      const [lb, contestsRes, optsRes, radarRes] = await Promise.all([
        getAcademyLeaderboard(
          {
            graduationYear:
              parsedYear !== null && Number.isInteger(parsedYear)
                ? parsedYear
                : null,
            sort: sortBy,
            search: debouncedSearch,
            unratedOnly,
          },
          signal,
        ),
        listAcademyContests(contestFilter, signal),
        canManageContests ? getAcademyOptions(signal) : Promise.resolve(null),
        canViewBottleneckRadar
          ? getCoordinatorBottleneckRadar(signal).catch(() => null)
          : Promise.resolve(null),
      ])
      return {
        leaderboardData: lb,
        contests: contestsRes.contests,
        options: optsRes,
        bottleneckRadar: radarRes,
      }
    },
    [
      canManageContests,
      canViewBottleneckRadar,
      contestFilter,
      debouncedSearch,
      selectedYear,
      sortBy,
      unratedOnly,
    ],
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
      if (data.bottleneckRadar) {
        setBottleneckRadar(data.bottleneckRadar)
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
        if (data.bottleneckRadar) {
          setBottleneckRadar(data.bottleneckRadar)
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

  const handleVerifyUpsolve = async (contest: AcademyContestRecord) => {
    setBusyKey(`contest-upsolve:${contest.id}`)
    try {
      const res = await verifyMyContestUpsolves(contest.id)
      setContests((prev) =>
        prev.map((item) => (item.id === contest.id ? res.contest : item)),
      )
      setBanner({
        type: "success",
        message:
          res.newlyUpsolvedCount > 0 || res.creditedSkillProblems > 0
            ? `Verified ${res.newlyUpsolvedCount} new upsolve(s) and credited ${res.creditedSkillProblems} Skill Tree problem(s).`
            : "Upsolve checklist is already up to date with Codeforces.",
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not verify contest upsolves.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleTagProblemTopic = async (
    contestId: string,
    problemId: string,
    skillNodeId: string | null,
  ) => {
    setBusyKey(`contest-tag:${problemId}`)
    try {
      const res = await tagContestProblemSkillNode(contestId, problemId, {
        skillNodeId,
      })
      setContests((prev) =>
        prev.map((item) => (item.id === contestId ? res.contest : item)),
      )
      setBanner({
        type: "success",
        message: skillNodeId
          ? "Linked contest problem to Skill Tree topic."
          : "Removed Skill Tree topic link from contest problem.",
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not update problem topic tag.",
      })
    } finally {
      setBusyKey(null)
    }
  }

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
        <AcademyLeaderboardPanel
          loading={loading}
          leaderboardData={leaderboardData}
          search={search}
          onSearchChange={setSearch}
          selectedYear={selectedYear}
          onSelectedYearChange={setSelectedYear}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          unratedOnly={unratedOnly}
          onUnratedOnlyChange={setUnratedOnly}
          busyKey={busyKey}
          setBusyKey={setBusyKey}
          canManageContests={canManageContests}
          onSyncRatings={handleSyncRatings}
          onSyncActivityBatch={handleSyncActivityBatch}
          onBanner={setBanner}
        />
      )}

      {activeSubTab === "contests" && (
        <AcademyContestsPanel
          contests={contests}
          contestFilter={contestFilter}
          onContestFilterChange={(item) => {
            setLoading(true)
            setContestFilter(item)
          }}
          onRefresh={() => void reloadAcademyData()}
          expandedContestId={expandedContestId}
          onToggleExpand={setExpandedContestId}
          canManageContests={canManageContests}
          actorHasCfHandle={Boolean(actor.cfHandle?.trim())}
          skillNodes={options?.skillNodes ?? []}
          busyKey={busyKey}
          confirmDeleteContestId={confirmDeleteContestId}
          onSetConfirmDeleteContestId={setConfirmDeleteContestId}
          onSyncContestCf={handleSyncContestCf}
          onVerifyUpsolve={handleVerifyUpsolve}
          onTagProblemTopic={handleTagProblemTopic}
          onOpenParticipation={setParticipationTarget}
          onOpenCerts={setCertContestTarget}
          onOpenAnnounce={setAnnounceTarget}
          onEditContest={(contest) => {
            setEditingContest(contest)
            setEditorOpen(true)
          }}
          onUpdateContestStatus={handleUpdateContestStatus}
          onDeleteContest={handleDeleteContest}
        />
      )}

      {activeSubTab === "insights" && (
        <AcademyInsightsPanel
          summary={summary}
          yearBreakdown={yearBreakdown}
          canManageAcademy={canViewBottleneckRadar}
          bottleneckRadar={bottleneckRadar}
          onRemindContestUpsolve={(contestId) => {
            const target = contests.find((c) => c.id === contestId)
            if (target) {
              setAnnounceTarget(target)
            }
          }}
        />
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
