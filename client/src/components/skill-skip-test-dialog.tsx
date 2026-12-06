import { useEffect, useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Hourglass,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Zap,
} from "lucide-react"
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
import {
  type AcademySkillTreeResponse,
  ApiError,
  type CheckSkipTestCfResponse,
  checkSkipTestCodeforces,
  getMemberSkipTestState,
  type MemberSkipTestStateResponse,
  startMemberSkipTest,
  submitMemberSkipTest,
  type SubmitSkipTestResponse,
} from "@/lib/api"
import { sanitizeHttpUrl } from "@/lib/safe-format"

interface SkillSkipTestDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  nodeId: string
  nodeTitle: string
  onTreeUpdated: (nextTree: AcademySkillTreeResponse) => void
}

function formatDurationSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(clamped / 3600)
  const mins = Math.floor((clamped % 3600) / 60)
  const secs = clamped % 60
  const pad = (n: number) => String(n).padStart(2, "0")
  return hours > 0
    ? `${pad(hours)}:${pad(mins)}:${pad(secs)}`
    : `${pad(mins)}:${pad(secs)}`
}

function SkillSkipTestSessionBody({
  nodeId,
  nodeTitle,
  onClose,
  onTreeUpdated,
}: {
  nodeId: string
  nodeTitle: string
  onClose: () => void
  onTreeUpdated: (nextTree: AcademySkillTreeResponse) => void
}) {
  const [state, setState] = useState<MemberSkipTestStateResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [checkingCf, setCheckingCf] = useState(false)
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const [answersByQId, setAnswersByQId] = useState<Record<string, number>>({})
  const [cfProbe, setCfProbe] = useState<CheckSkipTestCfResponse | null>(null)
  const [result, setResult] = useState<SubmitSkipTestResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getMemberSkipTestState(nodeId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setState(res)
        setLoading(false)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err.message
            : "Could not load Skip Test details.",
        )
        setLoading(false)
      })
    return () => controller.abort()
  }, [nodeId])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  const handleStart = async () => {
    setBusy(true)
    setError(null)
    setCfProbe(null)
    try {
      const next = await startMemberSkipTest(nodeId)
      setState(next)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not start skip test.",
      )
    } finally {
      setBusy(false)
    }
  }

  const handleCheckCf = async () => {
    if (!state?.activeAttempt) return
    setCheckingCf(true)
    setError(null)
    try {
      const check = await checkSkipTestCodeforces(state.activeAttempt.id)
      setCfProbe(check)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not verify Codeforces submission.",
      )
    } finally {
      setCheckingCf(false)
    }
  }

  const handleSubmit = async () => {
    if (!state?.activeAttempt) return
    setBusy(true)
    setError(null)
    try {
      const payload = state.activeAttempt.questions
        .filter((q) => answersByQId[q.id] !== undefined)
        .map((q) => ({
          questionId: q.id,
          selectedIndex: answersByQId[q.id],
        }))

      const res = await submitMemberSkipTest(state.activeAttempt.id, payload)
      setResult(res)
      onTreeUpdated(res.tree)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not grade skip test submission.",
      )
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="p-10 text-center font-mono text-xs text-muted-foreground">
        Preparing timed mastery challenge for {nodeTitle}...
      </div>
    )
  }

  if (result) {
    return (
      <div className="space-y-4">
        <div
          className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-xs ${
            result.passed
              ? "border-emerald-500/40 bg-emerald-500/10"
              : "border-destructive/40 bg-destructive/10"
          }`}
        >
          {result.passed ? (
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-500" />
          ) : (
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
          )}
          <div className="space-y-1">
            <p className="text-sm font-semibold">
              {result.passed
                ? `Topic Bypassed — "${nodeTitle}" marked SKIPPED_BY_TEST`
                : "Skip Test Failed — 24h Retry Cooldown Active"}
            </p>
            <p className="text-muted-foreground">
              MCQ Score: <strong>{result.attempt.mcqScore}</strong> /{" "}
              {result.attempt.mcqTotal} (required{" "}
              {result.attempt.requiredMcqScore}) · Live Codeforces AC:{" "}
              <strong>
                {result.attempt.cfVerified ? "Verified ✓" : "Missing ✗"}
              </strong>
            </p>
            {result.attempt.failureReason && (
              <p className="text-destructive">{result.attempt.failureReason}</p>
            )}
          </div>
        </div>

        {result.review.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Question Review &amp; Explanations
            </h4>
            {result.review.map((item, idx) => (
              <div
                key={item.questionId}
                className={`space-y-1.5 rounded-lg border p-3 text-xs ${
                  item.isCorrect
                    ? "border-emerald-500/30 bg-emerald-500/[0.04]"
                    : "border-destructive/30 bg-destructive/[0.04]"
                }`}
              >
                <div className="flex items-start justify-between gap-2 font-medium">
                  <span>
                    {idx + 1}. {item.prompt}
                  </span>
                  <Badge
                    variant={item.isCorrect ? "emerald" : "outline"}
                    className="shrink-0 font-mono text-[9px]"
                  >
                    {item.isCorrect ? "CORRECT" : "MISSED"}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  Your answer:{" "}
                  <strong className="text-foreground">
                    {item.selectedIndex !== null
                      ? (item.options[item.selectedIndex] ?? "—")
                      : "No answer"}
                  </strong>{" "}
                  · Correct:{" "}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {item.options[item.correctIndex]}
                  </strong>
                </p>
                {item.explanation && (
                  <p className="text-[11px] text-muted-foreground">
                    {item.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Return to Skill Tree
          </Button>
        </DialogFooter>
      </div>
    )
  }

  if (!state) {
    return (
      <div className="space-y-3">
        <p className="text-xs text-destructive">
          {error ?? "Could not load skip test."}
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </div>
    )
  }

  const cooldownRemainingSec = state.cooldownUntil
    ? Math.max(0, Math.floor((new Date(state.cooldownUntil).getTime() - nowMs) / 1000))
    : 0

  if (state.activeAttempt) {
    const remainingSec = Math.max(
      0,
      Math.floor((new Date(state.activeAttempt.expiresAt).getTime() - nowMs) / 1000),
    )
    const expired = remainingSec === 0
    const answeredCount = Object.keys(answersByQId).length

    return (
      <div className="space-y-4">
        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-3">
          <div className="flex items-center gap-2 text-xs">
            <Clock
              className={`size-4 ${
                remainingSec < 300 ? "text-destructive" : "text-amber-500"
              }`}
            />
            <span>Time Remaining:</span>
            <span
              className={`font-mono text-sm font-bold tabular-nums ${
                remainingSec < 300 ? "text-destructive" : ""
              }`}
            >
              {expired ? "EXPIRED" : formatDurationSeconds(remainingSec)}
            </span>
          </div>
          <Badge variant="outline" className="font-mono text-[10px]">
            Handle: {state.cfHandle ?? "—"} · Answered {answeredCount}/
            {state.activeAttempt.questions.length}
          </Badge>
        </div>

        {/* Live Codeforces Challenge Problem */}
        <div className="space-y-2.5 rounded-lg border border-indigo-500/35 bg-indigo-500/[0.05] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-indigo-500">
                Live Coding Gate (Must Submit Fresh AC After Start)
              </p>
              {(() => {
                const safeChallengeUrl = sanitizeHttpUrl(
                  state.activeAttempt.challenge.url,
                )
                return safeChallengeUrl ? (
                  <a
                    href={safeChallengeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
                  >
                    <span>
                      CF {state.activeAttempt.challenge.externalId}:{" "}
                      {state.activeAttempt.challenge.title}
                    </span>
                    <ExternalLink className="size-3.5" />
                  </a>
                ) : (
                  <span className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold">
                    CF {state.activeAttempt.challenge.externalId}:{" "}
                    {state.activeAttempt.challenge.title}
                  </span>
                )
              })()}
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={checkingCf || expired}
              onClick={() => void handleCheckCf()}
              className="h-8 gap-1.5 px-2.5 text-xs"
            >
              <RefreshCw
                className={`size-3.5 ${checkingCf ? "animate-spin" : ""}`}
              />
              <span>{checkingCf ? "Checking..." : "Check CF AC"}</span>
            </Button>
          </div>

          {cfProbe && (
            <div
              className={`rounded-md border px-2.5 py-2 text-[11px] ${
                cfProbe.cfVerified
                  ? "border-emerald-500/40 bg-emerald-500/10 text-foreground"
                  : "border-amber-500/40 bg-amber-500/10 text-foreground"
              }`}
            >
              {cfProbe.message}
            </div>
          )}
        </div>

        {/* Randomized MCQ Questions */}
        {state.activeAttempt.questions.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold">
                Concept Check ({state.activeAttempt.questions.length} MCQs)
              </h4>
              <span className="font-mono text-[10px] text-muted-foreground">
                Pass threshold: {state.activeAttempt.requiredMcqScore}/
                {state.activeAttempt.questions.length}
              </span>
            </div>

            {state.activeAttempt.questions.map((q, idx) => (
              <div
                key={q.id}
                className="space-y-2 rounded-lg border border-border bg-card p-3 text-xs"
              >
                <p className="font-medium leading-relaxed">
                  {idx + 1}. {q.prompt}
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {q.options.map((opt, optIdx) => {
                    const checked = answersByQId[q.id] === optIdx
                    return (
                      <label
                        key={optIdx}
                        className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 transition-colors ${
                          checked
                            ? "border-indigo-500 bg-indigo-500/10"
                            : "border-border hover:bg-muted/40"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`skip-q-${q.id}`}
                          checked={checked}
                          onChange={() =>
                            setAnswersByQId((prev) => ({
                              ...prev,
                              [q.id]: optIdx,
                            }))
                          }
                          className="mt-0.5 size-3.5 accent-indigo-500"
                        />
                        <span>{opt}</span>
                      </label>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <p className="text-[11px] text-muted-foreground">
            Submitting finalizes the attempt; failing locks a 24h cooldown.
          </p>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void handleSubmit()}
            className="gap-1.5"
          >
            <Zap className="size-3.5" />
            <span>
              {busy ? "Grading & Checking CF..." : "Check CF AC & Submit Test"}
            </span>
          </Button>
        </DialogFooter>
      </div>
    )
  }

  // Cooldown / Pre-start Briefing
  return (
    <div className="space-y-4 text-xs">
      {error && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
          {error}
        </div>
      )}

      {!state.cfHandle && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
          <span>
            Link your Codeforces handle under <strong>My Profile</strong> before
            attempting a Skip-Topic Test so live submissions can be verified.
          </span>
        </div>
      )}

      {cooldownRemainingSec > 0 && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/45 bg-amber-500/10 p-3.5">
          <Hourglass className="mt-0.5 size-5 shrink-0 text-amber-500" />
          <div className="space-y-1">
            <p className="font-semibold">
              Retry Cooldown Active —{" "}
              <span className="font-mono tabular-nums">
                {formatDurationSeconds(cooldownRemainingSec)}
              </span>{" "}
              remaining
            </p>
            {state.lastAttempt?.failureReason && (
              <p className="text-muted-foreground">
                Last attempt: {state.lastAttempt.failureReason}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="space-y-2 rounded-lg border border-border bg-muted/15 p-3.5">
        <div className="flex items-center gap-1.5 font-semibold">
          <Sparkles className="size-4 text-amber-500" />
          <span>Hybrid Skip-Topic Exam Rules</span>
        </div>
        <ul className="list-disc space-y-1 pl-4 text-muted-foreground leading-relaxed">
          <li>
            Duration: <strong>{state.durationMinutes} minutes</strong> (single
            uninterrupted session).
          </li>
          <li>
            MCQs: up to <strong>{Math.min(5, state.questionPoolCount)}</strong>{" "}
            randomized conceptual &amp; complexity questions from this node
            ({state.questionPoolCount} in bank).
          </li>
          <li>
            Live Codeforces Gate: solve{" "}
            <strong>1 alternate Codeforces problem</strong> (outside the regular
            checklist) and submit an <strong>OK verdict AFTER starting</strong>{" "}
            the test. Pre-existing solves do not count.
          </li>
          <li>
            Anti-brute-force guard: failing or timing out locks this topic&apos;s
            skip test for <strong>24 hours</strong> (normal practice stays open!).
          </li>
        </ul>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={
            busy ||
            !state.cfHandle ||
            !state.available ||
            cooldownRemainingSec > 0
          }
          onClick={() => void handleStart()}
          className="gap-1.5"
        >
          <Zap className="size-3.5" />
          <span>{busy ? "Starting..." : "Start Timed Skip Test"}</span>
        </Button>
      </DialogFooter>
    </div>
  )
}

export function SkillSkipTestDialog({
  open,
  onOpenChange,
  nodeId,
  nodeTitle,
  onTreeUpdated,
}: SkillSkipTestDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="size-4 text-amber-500" />
            <span>Skip-Topic Test: {nodeTitle}</span>
          </DialogTitle>
          <DialogDescription>
            Prove mastery via timed MCQs and a fresh Codeforces Accepted verdict
            to bypass this prerequisite node cleanly.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <SkillSkipTestSessionBody
            key={nodeId}
            nodeId={nodeId}
            nodeTitle={nodeTitle}
            onClose={() => onOpenChange(false)}
            onTreeUpdated={onTreeUpdated}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
