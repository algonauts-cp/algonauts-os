import { useState } from "react"
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  Link2,
  Lock,
  RefreshCw,
  Unlock,
  Users,
  Zap,
} from "lucide-react"
import { formatRelativeSyncTime } from "@/lib/skill-tree-routing"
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
import { MarkdownContent } from "@/components/ui/markdown-content"
import type { SkillTreeNodeRecord, SkillTreeProblemRecord } from "@/lib/api"
import { sanitizeHttpUrl } from "@/lib/safe-format"

interface SkillTopicStudyViewProps {
  node: SkillTreeNodeRecord
  nodeMap: Map<string, SkillTreeNodeRecord>
  verifyingNodeId: string | null
  togglingProblemId: string | null
  unlockingNodeId: string | null
  hasLinkedJudge?: boolean
  cfLastSyncedAt?: string | null
  onOpenJudgeSetup?: () => void
  onBackToMap: () => void
  onSelectTopic: (nodeId: string) => void
  onUnlockNode: (nodeId: string) => Promise<void>
  onVerifyNode: (nodeId: string) => Promise<void>
  onToggleProblem: (
    problem: SkillTreeProblemRecord,
    completed: boolean,
    proofUrl?: string | null,
  ) => Promise<void>
  onOpenSkipTest: (node: SkillTreeNodeRecord) => void
}

export function SkillTopicStudyView({
  node,
  nodeMap,
  verifyingNodeId,
  togglingProblemId,
  unlockingNodeId,
  hasLinkedJudge = true,
  cfLastSyncedAt = null,
  onOpenJudgeSetup,
  onBackToMap,
  onSelectTopic,
  onUnlockNode,
  onVerifyNode,
  onToggleProblem,
  onOpenSkipTest,
}: SkillTopicStudyViewProps) {
  const [proofUrlByProblemId, setProofUrlByProblemId] = useState<
    Record<string, string>
  >({})
  const [expandedProofProblemId, setExpandedProofProblemId] = useState<
    string | null
  >(null)
  const [expandedHintProblemId, setExpandedHintProblemId] = useState<
    string | null
  >(null)

  const isMastered =
    node.status === "COMPLETED" || node.status === "SKIPPED_BY_TEST"
  const isLocked = node.status === "LOCKED"
  const canTakeSkip =
    (node.status === "UNLOCKED" || node.status === "IN_PROGRESS") &&
    Boolean(node.skipTest?.available)

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onBackToMap}
          className="h-8 gap-1.5 px-3 text-xs"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to Skill Tree Map</span>
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {node.status === "UNLOCKED" && (
            <Button
              type="button"
              size="sm"
              disabled={unlockingNodeId === node.id}
              onClick={() => void onUnlockNode(node.id)}
              className="h-8 gap-1.5 px-3 text-xs"
            >
              <Unlock className="size-3.5" />
              <span>
                {unlockingNodeId === node.id
                  ? "Pinning..."
                  : "Pin to Active Learning"}
              </span>
            </Button>
          )}
          {canTakeSkip && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onOpenSkipTest(node)}
              className="h-8 gap-1.5 px-3 text-xs"
            >
              <Zap className="size-3.5 text-amber-500" />
              <span>
                {node.skipTest?.activeAttempt
                  ? "Resume Skip Test"
                  : node.skipTest?.cooldownUntil
                    ? "Cooldown Active"
                    : "Test Out (Skip Topic)"}
              </span>
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="space-y-3 border-b border-border/70 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant={
                  node.status === "COMPLETED"
                    ? "emerald"
                    : node.status === "SKIPPED_BY_TEST"
                      ? "amber"
                      : node.status === "IN_PROGRESS" ||
                          node.status === "UNLOCKED"
                        ? "indigo"
                        : "outline"
                }
                className="font-mono text-[10px]"
              >
                {node.status === "IN_PROGRESS"
                  ? "ACTIVE LEARNING"
                  : node.status.replaceAll("_", " ")}
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px]">
                Tier {node.tier} · {node.category}
              </Badge>
              {node.peerStats && (
                <Badge
                  variant="outline"
                  className="gap-1 font-mono text-[10px] text-muted-foreground"
                >
                  <Users className="size-3" />
                  <span>
                    {node.peerStats.masteredCount} mastered ·{" "}
                    {node.peerStats.activeCount} active
                  </span>
                </Badge>
              )}
            </div>
            <span className="font-mono text-xs text-muted-foreground">
              {node.solvedCount}/
              {node.requiredTarget || node.problems.length} mastered
            </span>
          </div>

          <div>
            <CardTitle className="text-xl">{node.title}</CardTitle>
            {node.summary && (
              <CardDescription className="mt-1 text-xs leading-relaxed">
                {node.summary}
              </CardDescription>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-5 pt-5">
          {isLocked && (
            <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/25 p-3 text-xs text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" />
              <span>
                Master prerequisite topic(s) below first to unlock practice for{" "}
                <strong className="text-foreground">{node.title}</strong>.
              </span>
            </div>
          )}

          {/* Upstream Prerequisites & Downstream Unlocks */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/15 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Prerequisites ({node.prerequisiteIds.length})
              </p>
              {node.prerequisiteIds.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Entry foundation — no prerequisites required.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {node.prerequisiteIds.map((pid) => {
                    const parent = nodeMap.get(pid)
                    if (!parent) return null
                    const met =
                      parent.status === "COMPLETED" ||
                      parent.status === "SKIPPED_BY_TEST"
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => onSelectTopic(pid)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                          met
                            ? "border-emerald-500/40 bg-emerald-500/10 text-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {met ? (
                          <Check className="size-3 text-emerald-500" />
                        ) : (
                          <Lock className="size-3" />
                        )}
                        <span>{parent.title}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/15 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Unlocks Downstream ({node.unlocksNodeIds.length})
              </p>
              {node.unlocksNodeIds.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Capstone mastery branch.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {node.unlocksNodeIds.map((cid) => {
                    const child = nodeMap.get(cid)
                    if (!child) return null
                    return (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => onSelectTopic(cid)}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        <span>{child.title}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Study Notes & References */}
          {(node.guideMarkdown || node.resources.length > 0) && (
            <div className="space-y-2.5 rounded-lg border border-border/80 p-4">
              <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                <BookOpen className="size-3.5" />
                <span>Concept Guide &amp; References</span>
              </div>
              {node.guideMarkdown && (
                <MarkdownContent content={node.guideMarkdown} />
              )}
              {node.resources.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {node.resources.map((res) => {
                    const safeResUrl = sanitizeHttpUrl(res.url)
                    return safeResUrl ? (
                      <a
                        key={res.url}
                        href={safeResUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/30 px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                      >
                        <span>{res.title}</span>
                        <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <span
                        key={res.url}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/20 px-2.5 py-1 text-[11px] text-muted-foreground"
                      >
                        {res.title}
                      </span>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Practice Checklist */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">
                  Practice Problems ({node.solvedCount}/
                  {node.requiredTarget || node.problems.length} target)
                </h3>
                <p className="font-mono text-[10px] text-muted-foreground">
                  CF &amp; AtCoder verify automatically · LC checks recent 25 ACs ·
                  CSES uses honor check · {formatRelativeSyncTime(cfLastSyncedAt)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!hasLinkedJudge && onOpenJudgeSetup && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onOpenJudgeSetup}
                    className="h-8 gap-1.5 px-3 text-xs"
                  >
                    <Link2 className="size-3.5" />
                    <span>Link Judge Handle</span>
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={isLocked || verifyingNodeId === node.id}
                  onClick={() => void onVerifyNode(node.id)}
                  className="h-8 gap-1.5 px-3 text-xs"
                >
                  <RefreshCw
                    className={`size-3.5 ${
                      verifyingNodeId === node.id ? "animate-spin" : ""
                    }`}
                  />
                  <span>
                    {verifyingNodeId === node.id
                      ? "Verifying..."
                      : "Verify CF & LC ACs"}
                  </span>
                </Button>
              </div>
            </div>

            {isMastered && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs">
                <CheckCircle2 className="size-4 text-emerald-500" />
                <span>
                  Topic mastered — downstream Skill Tree connections are now
                  unlocked!
                </span>
              </div>
            )}

            <div className="space-y-2">
              {node.problems.map((problem) => {
                const isAutoVerifyOnly =
                  problem.platform === "CODEFORCES" ||
                  problem.platform === "ATCODER"
                const canToggle = !isLocked && !isAutoVerifyOnly
                const busy = togglingProblemId === problem.id

                return (
                  <div
                    key={problem.id}
                    className={`space-y-2 rounded-lg border p-3 text-xs ${
                      problem.solved
                        ? "border-emerald-500/35 bg-emerald-500/[0.04]"
                        : "border-border bg-card"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {isAutoVerifyOnly ? (
                          <span
                            title={
                              problem.solved
                                ? `Auto-verified via ${problem.platform} API`
                                : `Solve on ${problem.platform}, then click Verify CF & LC ACs`
                            }
                            className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded border font-mono text-[10px] ${
                              problem.solved
                                ? "border-emerald-500 bg-emerald-500 text-white"
                                : "border-border text-muted-foreground"
                            }`}
                          >
                            {problem.solved ? (
                              <Check className="size-3" />
                            ) : problem.platform === "ATCODER" ? (
                              "AT"
                            ) : (
                              "CF"
                            )}
                          </span>
                        ) : (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={problem.solved}
                            aria-label={
                              problem.solved
                                ? `Mark "${problem.title}" unsolved`
                                : `Mark "${problem.title}" solved`
                            }
                            disabled={!canToggle || busy}
                            onClick={() =>
                              void onToggleProblem(
                                problem,
                                !problem.solved,
                                proofUrlByProblemId[problem.id],
                              )
                            }
                            className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded border transition-colors ${
                              problem.solved
                                ? "border-emerald-500 bg-emerald-500 text-white"
                                : "border-border hover:border-foreground disabled:opacity-40"
                            }`}
                          >
                            {problem.solved && <Check className="size-3" />}
                          </button>
                        )}

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className="font-mono text-[9px]"
                            >
                              {problem.platform} {problem.externalId}
                            </Badge>
                            {problem.difficulty && (
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {problem.difficulty}
                              </span>
                            )}
                            {problem.difficultyTag && (
                              <Badge
                                variant={
                                  problem.difficultyTag === "STRETCH"
                                    ? "amber"
                                    : problem.difficultyTag === "CORE"
                                      ? "indigo"
                                      : "emerald"
                                }
                                className="font-mono text-[9px] uppercase"
                              >
                                {problem.difficultyTag}
                              </Badge>
                            )}
                          </div>
                          {(() => {
                            const safeProblemUrl = sanitizeHttpUrl(problem.url)
                            return safeProblemUrl ? (
                              <a
                                href={safeProblemUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
                              >
                                <span>{problem.title}</span>
                                <ExternalLink className="size-3 text-muted-foreground" />
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-sm font-medium">
                                {problem.title}
                              </span>
                            )
                          })()}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {problem.hintMarkdown && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            title="Toggle mentor hint"
                            onClick={() =>
                              setExpandedHintProblemId((prev) =>
                                prev === problem.id ? null : problem.id,
                              )
                            }
                            className="h-7 gap-1 px-2 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                          >
                            <Lightbulb className="size-3 text-amber-400" />
                            <span>
                              {expandedHintProblemId === problem.id
                                ? "Hide Hint"
                                : "Hint"}
                            </span>
                          </Button>
                        )}
                        {!isAutoVerifyOnly && !isLocked && (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            title="Attach submission proof link"
                            onClick={() =>
                              setExpandedProofProblemId((prev) =>
                                prev === problem.id ? null : problem.id,
                              )
                            }
                          >
                            <Link2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {problem.hintMarkdown &&
                      expandedHintProblemId === problem.id && (
                        <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2">
                          <MarkdownContent content={problem.hintMarkdown} />
                        </div>
                      )}

                    {expandedProofProblemId === problem.id && (
                      <div className="flex items-center gap-2 pt-1">
                        <Input
                          type="url"
                          value={
                            proofUrlByProblemId[problem.id] ??
                            problem.submissionUrl ??
                            ""
                          }
                          onChange={(e) =>
                            setProofUrlByProblemId((prev) => ({
                              ...prev,
                              [problem.id]: e.target.value,
                            }))
                          }
                          placeholder="https://cses.fi/problemset/result/..."
                          className="h-7 text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          className="h-7 px-2.5 text-xs"
                          onClick={() => {
                            void onToggleProblem(
                              problem,
                              true,
                              proofUrlByProblemId[problem.id],
                            )
                            setExpandedProofProblemId(null)
                          }}
                        >
                          Save
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
