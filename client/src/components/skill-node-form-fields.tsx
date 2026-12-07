import { Plus, Trash2 } from "lucide-react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { SkillProblemPlatform } from "@/lib/api"
import {
  applyAiFieldsToSkillNodeDraft,
  nextLocalKey,
  SKILL_CATEGORIES,
  SKILL_PLATFORMS,
  type SkillNodeDraft,
} from "@/lib/skill-tree-editor"

interface SkillNodeFormFieldsProps {
  idPrefix: string
  draft: SkillNodeDraft
  onChange: (updater: (prev: SkillNodeDraft) => SkillNodeDraft) => void
  aiPlaceholder?: string
}

export function SkillNodeFormFields({
  idPrefix,
  draft,
  onChange,
  aiPlaceholder = "Describe the CP topic or paste CF/LC problem codes & URLs...",
}: SkillNodeFormFieldsProps) {
  return (
    <div className="space-y-4">
      <AiAutofillBar
        formKey="skill_node"
        placeholder={aiPlaceholder}
        buttonLabel="AI Draft Topic"
        getCurrentValues={() => ({
          title: draft.title,
          slug: draft.slug,
          category: draft.category,
          summary: draft.summary,
          guideMarkdown: draft.guideMarkdown,
          tier: draft.tier,
          minRequiredCount: draft.minRequiredCount,
          resources: draft.resources,
          problems: draft.problems,
        })}
        onApply={(fields) =>
          onChange((prev) => applyAiFieldsToSkillNodeDraft(prev, fields))
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={`${idPrefix}-title`} className="text-xs">
            Topic Title *
          </Label>
          <Input
            id={`${idPrefix}-title`}
            required
            value={draft.title}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, title: e.target.value }))
            }
            placeholder="e.g. Monotonic Stack & Sliding Window"
            className="h-8 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-category`} className="text-xs">
            Category
          </Label>
          <Select
            value={draft.category}
            onValueChange={(value) =>
              onChange((prev) => ({ ...prev, category: value }))
            }
          >
            <SelectTrigger id={`${idPrefix}-category`} className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SKILL_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat} className="text-xs">
                  {cat}
                </SelectItem>
              ))}
              {!SKILL_CATEGORIES.includes(
                draft.category as (typeof SKILL_CATEGORIES)[number],
              ) &&
                draft.category && (
                  <SelectItem value={draft.category} className="text-xs">
                    {draft.category}
                  </SelectItem>
                )}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-slug`} className="text-xs">
            Slug (auto if blank)
          </Label>
          <Input
            id={`${idPrefix}-slug`}
            value={draft.slug}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, slug: e.target.value }))
            }
            placeholder="monotonic-stack"
            className="h-8 font-mono text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-tier`} className="text-xs">
            Graph Tier (Depth)
          </Label>
          <Input
            id={`${idPrefix}-tier`}
            type="number"
            min={0}
            max={20}
            value={draft.tier}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, tier: e.target.value }))
            }
            className="h-8 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-min-req`} className="text-xs">
            Required Solves (blank = all required)
          </Label>
          <Input
            id={`${idPrefix}-min-req`}
            type="number"
            min={1}
            max={50}
            value={draft.minRequiredCount}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, minRequiredCount: e.target.value }))
            }
            placeholder="All required"
            className="h-8 text-xs"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-summary`} className="text-xs">
          Summary
        </Label>
        <textarea
          id={`${idPrefix}-summary`}
          rows={2}
          value={draft.summary}
          onChange={(e) =>
            onChange((prev) => ({ ...prev, summary: e.target.value }))
          }
          placeholder="Concise description of concepts covered in this topic..."
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-guide`} className="text-xs">
          Study Notes / Key Invariants
        </Label>
        <textarea
          id={`${idPrefix}-guide`}
          rows={3}
          value={draft.guideMarkdown}
          onChange={(e) =>
            onChange((prev) => ({ ...prev, guideMarkdown: e.target.value }))
          }
          placeholder="Complexity rules, pitfall reminders, and pattern hints..."
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={draft.isPublished}
          onChange={(e) =>
            onChange((prev) => ({ ...prev, isPublished: e.target.checked }))
          }
          className="size-3.5 rounded border-border"
        />
        <span>Published (visible to all club members)</span>
      </label>

      {/* Study Resources */}
      <div className="space-y-2 rounded-lg border border-border/80 bg-muted/15 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Study Resources ({draft.resources.length})
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                resources: [
                  ...prev.resources,
                  { title: "", url: "", kind: "article" },
                ],
              }))
            }
          >
            <Plus className="size-3" />
            <span>Add Resource</span>
          </Button>
        </div>

        {draft.resources.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            No study links attached yet.
          </p>
        ) : (
          <div className="space-y-2">
            {draft.resources.map((res, idx) => (
              <div
                key={`res-${idx}`}
                className="grid grid-cols-1 gap-1.5 rounded-md border border-border/70 bg-background p-2 sm:grid-cols-12"
              >
                <Input
                  value={res.title}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      resources: prev.resources.map((r, rIdx) =>
                        rIdx === idx ? { ...r, title: e.target.value } : r,
                      ),
                    }))
                  }
                  placeholder="Resource title (e.g. CP-Algorithms)"
                  className="h-7 text-xs sm:col-span-4"
                />
                <Input
                  type="url"
                  value={res.url}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      resources: prev.resources.map((r, rIdx) =>
                        rIdx === idx ? { ...r, url: e.target.value } : r,
                      ),
                    }))
                  }
                  placeholder="https://cp-algorithms.com/..."
                  className="h-7 text-xs sm:col-span-5"
                />
                <div className="flex items-center gap-1 sm:col-span-3">
                  <Select
                    value={res.kind}
                    onValueChange={(val) =>
                      onChange((prev) => ({
                        ...prev,
                        resources: prev.resources.map((r, rIdx) =>
                          rIdx === idx
                            ? {
                                ...r,
                                kind: val as "article" | "video" | "reference",
                              }
                            : r,
                        ),
                      }))
                    }
                  >
                    <SelectTrigger className="h-7 text-[11px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="article" className="text-xs">
                        Article
                      </SelectItem>
                      <SelectItem value="video" className="text-xs">
                        Video
                      </SelectItem>
                      <SelectItem value="reference" className="text-xs">
                        Ref
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    title="Remove resource"
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        resources: prev.resources.filter(
                          (_, rIdx) => rIdx !== idx,
                        ),
                      }))
                    }
                  >
                    <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Practice Problems */}
      <div className="space-y-2 rounded-lg border border-border/80 bg-muted/15 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Practice Problems ({draft.problems.length})
            </span>
            <p className="text-[10px] text-muted-foreground">
              CF verifies automatically (`1915A`), LC verifies recent ACs
              (`two-sum`), URL auto-builds if blank.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() =>
              onChange((prev) => ({
                ...prev,
                problems: [
                  ...prev.problems,
                  {
                    localKey: nextLocalKey("prob"),
                    title: "",
                    platform: "CODEFORCES",
                    externalId: "",
                    url: "",
                    difficulty: "",
                    difficultyTag: "",
                    hintMarkdown: "",
                    required: true,
                  },
                ],
              }))
            }
          >
            <Plus className="size-3" />
            <span>Add Problem</span>
          </Button>
        </div>

        {draft.problems.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Add at least one problem so members can complete this topic.
          </p>
        ) : (
          <div className="space-y-2">
            {draft.problems.map((prob, idx) => (
              <div
                key={prob.localKey}
                className="space-y-1.5 rounded-md border border-border/70 bg-background p-2"
              >
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                  <Select
                    value={prob.platform}
                    onValueChange={(val) =>
                      onChange((prev) => ({
                        ...prev,
                        problems: prev.problems.map((p, pIdx) =>
                          pIdx === idx
                            ? { ...p, platform: val as SkillProblemPlatform }
                            : p,
                        ),
                      }))
                    }
                  >
                    <SelectTrigger className="h-7 text-[11px] sm:col-span-3">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SKILL_PLATFORMS.map((pl) => (
                        <SelectItem key={pl} value={pl} className="text-xs">
                          {pl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Input
                    value={prob.externalId}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        problems: prev.problems.map((p, pIdx) =>
                          pIdx === idx
                            ? { ...p, externalId: e.target.value }
                            : p,
                        ),
                      }))
                    }
                    placeholder={
                      prob.platform === "CODEFORCES"
                        ? "Code (1352A)"
                        : prob.platform === "LEETCODE"
                          ? "Slug (two-sum)"
                          : "Task ID"
                    }
                    className="h-7 font-mono text-xs sm:col-span-4"
                  />

                  <Input
                    value={prob.difficulty}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        problems: prev.problems.map((p, pIdx) =>
                          pIdx === idx
                            ? { ...p, difficulty: e.target.value }
                            : p,
                        ),
                      }))
                    }
                    placeholder="Rating / Diff"
                    className="h-7 text-xs sm:col-span-4"
                  />

                  <div className="flex items-center justify-end sm:col-span-1">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      title="Remove problem"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          problems: prev.problems.filter(
                            (_, pIdx) => pIdx !== idx,
                          ),
                        }))
                      }
                    >
                      <Trash2 className="size-3.5 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                  <Input
                    value={prob.title}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        problems: prev.problems.map((p, pIdx) =>
                          pIdx === idx ? { ...p, title: e.target.value } : p,
                        ),
                      }))
                    }
                    placeholder="Problem title *"
                    className="h-7 text-xs sm:col-span-6"
                  />
                  <Input
                    value={prob.url}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        problems: prev.problems.map((p, pIdx) =>
                          pIdx === idx ? { ...p, url: e.target.value } : p,
                        ),
                      }))
                    }
                    placeholder="Optional custom URL (auto-filled for CF/LC/CSES/AtCoder)"
                    className="h-7 text-xs sm:col-span-6"
                  />
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                  <Select
                    value={prob.difficultyTag || "NONE"}
                    onValueChange={(val) =>
                      onChange((prev) => ({
                        ...prev,
                        problems: prev.problems.map((p, pIdx) =>
                          pIdx === idx
                            ? {
                                ...p,
                                difficultyTag:
                                  val === "NONE"
                                    ? ""
                                    : (val as "WARMUP" | "CORE" | "STRETCH"),
                              }
                            : p,
                        ),
                      }))
                    }
                  >
                    <SelectTrigger className="h-7 font-mono text-[10px] sm:col-span-4">
                      <SelectValue placeholder="Tier tag" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE" className="text-xs">
                        No tier tag
                      </SelectItem>
                      <SelectItem value="WARMUP" className="text-xs">
                        WARMUP
                      </SelectItem>
                      <SelectItem value="CORE" className="text-xs">
                        CORE
                      </SelectItem>
                      <SelectItem value="STRETCH" className="text-xs">
                        STRETCH
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    value={prob.hintMarkdown}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        problems: prev.problems.map((p, pIdx) =>
                          pIdx === idx
                            ? { ...p, hintMarkdown: e.target.value }
                            : p,
                        ),
                      }))
                    }
                    placeholder="Optional collapsed mentor hint (supports markdown)"
                    className="h-7 text-xs sm:col-span-8"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
