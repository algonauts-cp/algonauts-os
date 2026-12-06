import { useState, type FormEvent } from "react"
import { Check } from "lucide-react"
import { SkillNodeFormFields } from "@/components/skill-node-form-fields"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { CreateSkillNodeInput, SkillTreeNodeRecord } from "@/lib/api"
import {
  createEmptySkillNodeDraft,
  serializeDraftProblems,
  serializeDraftResources,
  type SkillNodeDraft,
} from "@/lib/skill-tree-editor"

interface SkillNodeCreateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  existingNodes: SkillTreeNodeRecord[]
  busy: boolean
  onCreateNode: (input: CreateSkillNodeInput) => Promise<void>
}

export function SkillNodeCreateDialog({
  open,
  onOpenChange,
  existingNodes,
  busy,
  onCreateNode,
}: SkillNodeCreateDialogProps) {
  const [draft, setDraft] = useState<SkillNodeDraft>(createEmptySkillNodeDraft)
  const [prerequisiteIds, setPrerequisiteIds] = useState<string[]>([])

  const togglePrereq = (id: string) => {
    setPrerequisiteIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft.title.trim()) return

    const parsedTier = Number.parseInt(draft.tier, 10)
    const parsedMinReq = Number.parseInt(draft.minRequiredCount, 10)
    const selectedParents = existingNodes.filter((n) =>
      prerequisiteIds.includes(n.id),
    )

    const angle = existingNodes.length * 2.39996
    const defaultX =
      selectedParents.length > 0
        ? Math.round(
            selectedParents.reduce((sum, p) => sum + p.posX, 0) /
              selectedParents.length +
              Math.cos(angle) * 185,
          )
        : Math.round(620 + Math.cos(angle) * 220)
    const defaultY =
      selectedParents.length > 0
        ? Math.round(
            selectedParents.reduce((sum, p) => sum + p.posY, 0) /
              selectedParents.length +
              Math.sin(angle) * 165,
          )
        : Math.round(440 + Math.sin(angle) * 190)

    await onCreateNode({
      title: draft.title.trim(),
      ...(draft.slug.trim() ? { slug: draft.slug.trim() } : {}),
      category: draft.category.trim() || "Core Techniques",
      summary: draft.summary.trim() || null,
      guideMarkdown: draft.guideMarkdown.trim() || null,
      tier: Number.isFinite(parsedTier) ? Math.max(0, parsedTier) : 2,
      posX: Math.max(40, defaultX),
      posY: Math.max(40, defaultY),
      minRequiredCount:
        draft.minRequiredCount.trim() && Number.isFinite(parsedMinReq)
          ? Math.max(1, parsedMinReq)
          : null,
      isPublished: draft.isPublished,
      resources: serializeDraftResources(draft.resources),
      prerequisiteIds,
      problems: serializeDraftProblems(draft.problems),
    })

    setDraft(createEmptySkillNodeDraft())
    setPrerequisiteIds([])
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add Skill Tree Topic Node</DialogTitle>
          <DialogDescription>
            Author a new CP/DSA curriculum topic, connect prerequisites, or use
            AI Draft Topic to generate study notes and practice problems.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {existingNodes.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/15 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Prerequisites ({prerequisiteIds.length} selected)
              </p>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pt-1">
                {existingNodes.map((n) => {
                  const active = prerequisiteIds.includes(n.id)
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => togglePrereq(n.id)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                        active
                          ? "border-indigo-500 bg-indigo-500/15 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {active && <Check className="size-3 text-indigo-500" />}
                      <span>
                        T{n.tier} · {n.title}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <SkillNodeFormFields
            idPrefix="create-skill-node"
            draft={draft}
            onChange={setDraft}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !draft.title.trim()}>
              {busy ? "Creating..." : "Create Topic Node"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
