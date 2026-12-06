import { useEffect, useState } from "react"
import { Plus, Save, ShieldCheck, Trash2 } from "lucide-react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  ApiError,
  getSkipTestConfig,
  saveSkipTestConfig,
  type SkipTestEditorChallenge,
  type SkipTestEditorQuestion,
} from "@/lib/api"

interface SkillSkipAuthoringSectionProps {
  nodeId: string
  nodeTitle: string
  nodeSlug: string
  onConfigSaved: () => void
}

export function SkillSkipAuthoringSection({
  nodeId,
  nodeTitle,
  nodeSlug,
  onConfigSaved,
}: SkillSkipAuthoringSectionProps) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [questions, setQuestions] = useState<SkipTestEditorQuestion[]>([])
  const [challenges, setChallenges] = useState<SkipTestEditorChallenge[]>([])
  const [statusMsg, setStatusMsg] = useState<{
    type: "error" | "success"
    text: string
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getSkipTestConfig(nodeId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setQuestions(res.questions)
        setChallenges(res.challenges)
        setLoading(false)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setStatusMsg({
          type: "error",
          text:
            err instanceof ApiError
              ? err.message
              : "Could not load skip-test authoring configuration.",
        })
        setLoading(false)
      })
    return () => controller.abort()
  }, [nodeId])

  const handleApplyAi = (fields: Record<string, unknown>) => {
    if (Array.isArray(fields["questions"])) {
      const nextQ: SkipTestEditorQuestion[] = []
      for (const raw of fields["questions"]) {
        if (!raw || typeof raw !== "object") continue
        const rec = raw as Record<string, unknown>
        const prompt = String(rec["prompt"] ?? "").trim()
        const rawOpts = Array.isArray(rec["options"]) ? rec["options"] : []
        const options = rawOpts.map((o) => String(o ?? "").trim()).filter(Boolean)
        if (!prompt || options.length < 2) continue
        while (options.length < 4) {
          options.push(`Option ${options.length + 1}`)
        }
        const correctIdxRaw = Number(rec["correctIndex"] ?? 0)
        nextQ.push({
          prompt,
          options: options.slice(0, 4),
          correctIndex:
            Number.isInteger(correctIdxRaw) &&
            correctIdxRaw >= 0 &&
            correctIdxRaw < 4
              ? correctIdxRaw
              : 0,
          explanation: String(rec["explanation"] ?? ""),
        })
      }
      if (nextQ.length > 0) setQuestions(nextQ)
    }

    if (Array.isArray(fields["challenges"])) {
      const nextCh: SkipTestEditorChallenge[] = []
      for (const raw of fields["challenges"]) {
        if (!raw || typeof raw !== "object") continue
        const rec = raw as Record<string, unknown>
        const title = String(rec["title"] ?? "").trim()
        const externalId = String(rec["externalId"] ?? "").trim()
        if (!title || !externalId) continue
        nextCh.push({
          title,
          externalId,
          url: String(rec["url"] ?? ""),
          difficulty: String(rec["difficulty"] ?? ""),
        })
      }
      if (nextCh.length > 0) setChallenges(nextCh)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setStatusMsg(null)
    try {
      const cleanedQ = questions
        .filter((q) => q.prompt.trim())
        .map((q) => {
          const opts = q.options.map((o) => o.trim()).filter(Boolean)
          return {
            ...(q.id ? { id: q.id } : {}),
            prompt: q.prompt.trim(),
            options: opts,
            correctIndex: Math.min(
              Math.max(0, q.correctIndex),
              Math.max(0, opts.length - 1),
            ),
            explanation: q.explanation?.trim() || "",
          }
        })

      const cleanedCh = challenges
        .filter((c) => c.title.trim() && c.externalId.trim())
        .map((c) => ({
          ...(c.id ? { id: c.id } : {}),
          title: c.title.trim(),
          externalId: c.externalId.trim(),
          url: c.url?.trim() || "",
          difficulty: c.difficulty?.trim() || "",
        }))

      const saved = await saveSkipTestConfig(nodeId, {
        questions: cleanedQ,
        challenges: cleanedCh,
      })
      setQuestions(saved.questions)
      setChallenges(saved.challenges)
      setStatusMsg({
        type: "success",
        text: `Saved ${saved.questions.length} MCQ(s) and ${saved.challenges.length} CF challenge(s).`,
      })
      onConfigSaved()
    } catch (err) {
      setStatusMsg({
        type: "error",
        text:
          err instanceof ApiError
            ? err.message
            : "Could not save skip-test config.",
      })
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="p-6 text-center font-mono text-xs text-muted-foreground">
        Loading skip-test bank...
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 p-2.5 text-xs">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="size-4 text-amber-500" />
          <span>
            35-min timed bypass exam · Requires fresh post-start CF AC + MCQs
          </span>
        </div>
        <Badge variant="outline" className="font-mono text-[10px]">
          {questions.length} MCQs · {challenges.length} CF Challenges
        </Badge>
      </div>

      <AiAutofillBar
        formKey="skill_skip_test"
        buttonLabel="AI Draft MCQs & Challenge"
        placeholder={`Describe concepts or paste an alternate CF problem code for ${nodeTitle}...`}
        context={{ title: nodeTitle, slug: nodeSlug }}
        getCurrentValues={() => ({ questions, challenges })}
        onApply={handleApplyAi}
      />

      {statusMsg && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            statusMsg.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-500/40 bg-emerald-500/10 text-foreground"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Alternate Codeforces Challenges */}
      <div className="space-y-2 rounded-lg border border-border/80 bg-muted/15 p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Alternate CF Challenge Problems ({challenges.length})
            </p>
            <p className="text-[10px] text-muted-foreground">
              Must be solved on Codeforces AFTER the member starts the timer.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() =>
              setChallenges((prev) => [
                ...prev,
                { title: "", externalId: "", url: "", difficulty: "" },
              ])
            }
          >
            <Plus className="size-3" />
            <span>Add Challenge</span>
          </Button>
        </div>

        {challenges.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Add at least one alternate Codeforces problem to enable Skip Tests on
            this topic.
          </p>
        ) : (
          <div className="space-y-2">
            {challenges.map((ch, idx) => (
              <div
                key={ch.id ?? `ch-${idx}`}
                className="grid grid-cols-1 gap-1.5 rounded-md border border-border/70 bg-background p-2 sm:grid-cols-12"
              >
                <Input
                  value={ch.externalId}
                  onChange={(e) =>
                    setChallenges((prev) =>
                      prev.map((item, cIdx) =>
                        cIdx === idx
                          ? { ...item, externalId: e.target.value }
                          : item,
                      ),
                    )
                  }
                  placeholder="CF Code (433B)"
                  className="h-7 font-mono text-xs sm:col-span-3"
                />
                <Input
                  value={ch.title}
                  onChange={(e) =>
                    setChallenges((prev) =>
                      prev.map((item, cIdx) =>
                        cIdx === idx ? { ...item, title: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Problem title *"
                  className="h-7 text-xs sm:col-span-5"
                />
                <Input
                  value={ch.difficulty ?? ""}
                  onChange={(e) =>
                    setChallenges((prev) =>
                      prev.map((item, cIdx) =>
                        cIdx === idx
                          ? { ...item, difficulty: e.target.value }
                          : item,
                      ),
                    )
                  }
                  placeholder="Rating"
                  className="h-7 text-xs sm:col-span-3"
                />
                <div className="flex justify-end sm:col-span-1">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    onClick={() =>
                      setChallenges((prev) =>
                        prev.filter((_, cIdx) => cIdx !== idx),
                      )
                    }
                  >
                    <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>
                <Input
                  value={ch.url ?? ""}
                  onChange={(e) =>
                    setChallenges((prev) =>
                      prev.map((item, cIdx) =>
                        cIdx === idx ? { ...item, url: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Optional URL (auto-built from CF code if blank)"
                  className="h-7 text-xs sm:col-span-12"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MCQ Pool */}
      <div className="space-y-2 rounded-lg border border-border/80 bg-muted/15 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Conceptual / Output-Prediction MCQs ({questions.length})
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() =>
              setQuestions((prev) => [
                ...prev,
                {
                  prompt: "",
                  options: ["", "", "", ""],
                  correctIndex: 0,
                  explanation: "",
                },
              ])
            }
          >
            <Plus className="size-3" />
            <span>Add MCQ</span>
          </Button>
        </div>

        {questions.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            No MCQs configured yet. Add questions manually or click AI Draft
            above.
          </p>
        ) : (
          <div className="space-y-3">
            {questions.map((q, qIdx) => (
              <div
                key={q.id ?? `mcq-${qIdx}`}
                className="space-y-2 rounded-md border border-border/70 bg-background p-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <Label className="font-mono text-[10px] text-muted-foreground">
                    Question #{qIdx + 1} (select radio = correct option)
                  </Label>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    onClick={() =>
                      setQuestions((prev) =>
                        prev.filter((_, i) => i !== qIdx),
                      )
                    }
                  >
                    <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>

                <textarea
                  rows={2}
                  value={q.prompt}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item, i) =>
                        i === qIdx ? { ...item, prompt: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Conceptual question, complexity analysis, or code output trap..."
                  className="w-full rounded-lg border border-input bg-transparent px-3 py-1.5 text-xs outline-none focus-visible:border-ring"
                />

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {q.options.map((opt, optIdx) => (
                    <div key={optIdx} className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        name={`mcq-correct-${qIdx}`}
                        checked={q.correctIndex === optIdx}
                        onChange={() =>
                          setQuestions((prev) =>
                            prev.map((item, i) =>
                              i === qIdx
                                ? { ...item, correctIndex: optIdx }
                                : item,
                            ),
                          )
                        }
                        title="Mark as correct option"
                        className="size-3.5 accent-emerald-500"
                      />
                      <Input
                        value={opt}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item, i) =>
                              i === qIdx
                                ? {
                                    ...item,
                                    options: item.options.map((o, oIdx) =>
                                      oIdx === optIdx ? e.target.value : o,
                                    ),
                                  }
                                : item,
                            ),
                          )
                        }
                        placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                        className="h-7 text-xs"
                      />
                    </div>
                  ))}
                </div>

                <Input
                  value={q.explanation ?? ""}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item, i) =>
                        i === qIdx
                          ? { ...item, explanation: e.target.value }
                          : item,
                      ),
                    )
                  }
                  placeholder="Optional explanation shown after submission"
                  className="h-7 text-xs"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex justify-end border-t border-border/70 pt-3">
        <Button
          type="button"
          size="sm"
          disabled={saving}
          onClick={() => void handleSave()}
          className="h-8 gap-1.5 px-3 text-xs"
        >
          <Save className="size-3.5" />
          <span>{saving ? "Saving..." : "Save Skip Test Config"}</span>
        </Button>
      </div>
    </div>
  )
}
