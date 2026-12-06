import { useMemo, useState } from "react"
import { GitBranch, Link2, Save, Trash2, X, Zap } from "lucide-react"
import { SkillNodeFormFields } from "@/components/skill-node-form-fields"
import { SkillSkipAuthoringSection } from "@/components/skill-skip-authoring-section"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  SkillTreeEdgeRecord,
  SkillTreeNodeRecord,
  UpdateSkillNodeInput,
} from "@/lib/api"
import {
  draftFromSkillNode,
  serializeDraftProblems,
  serializeDraftResources,
  type SkillNodeDraft,
} from "@/lib/skill-tree-editor"

interface SkillNodeEditorPanelProps {
  node: SkillTreeNodeRecord
  allNodes: SkillTreeNodeRecord[]
  edges: SkillTreeEdgeRecord[]
  busy: boolean
  onSaveNode: (nodeId: string, input: UpdateSkillNodeInput) => Promise<void>
  onDeleteNode: (nodeId: string) => Promise<void>
  onCreateEdge: (fromNodeId: string, toNodeId: string) => Promise<void>
  onDeleteEdge: (edgeId: string) => Promise<void>
  onStartWireFrom: (fromNodeId: string) => void
  onRefreshTree: () => void
}

export function SkillNodeEditorPanel({
  node,
  allNodes,
  edges,
  busy,
  onSaveNode,
  onDeleteNode,
  onCreateEdge,
  onDeleteEdge,
  onStartWireFrom,
  onRefreshTree,
}: SkillNodeEditorPanelProps) {
  const [editorTab, setEditorTab] = useState<"details" | "skip-test">("details")
  const [draft, setDraft] = useState<SkillNodeDraft>(() =>
    draftFromSkillNode(node),
  )
  const [selectedPrereqId, setSelectedPrereqId] = useState<string>("")
  const [confirmDelete, setConfirmDelete] = useState(false)

  const nodeMap = useMemo(
    () => new Map(allNodes.map((n) => [n.id, n])),
    [allNodes],
  )

  const incomingEdges = useMemo(
    () => edges.filter((e) => e.toNodeId === node.id),
    [edges, node.id],
  )

  const candidatePrereqs = useMemo(() => {
    const existingFrom = new Set(incomingEdges.map((e) => e.fromNodeId))
    return allNodes.filter((n) => n.id !== node.id && !existingFrom.has(n.id))
  }, [allNodes, incomingEdges, node.id])

  const handleSave = () => {
    const parsedTier = Number.parseInt(draft.tier, 10)
    const parsedMinReq = Number.parseInt(draft.minRequiredCount, 10)
    void onSaveNode(node.id, {
      title: draft.title.trim(),
      ...(draft.slug.trim() ? { slug: draft.slug.trim() } : {}),
      category: draft.category.trim() || "Core Techniques",
      summary: draft.summary.trim() || null,
      guideMarkdown: draft.guideMarkdown.trim() || null,
      tier: Number.isFinite(parsedTier) ? Math.max(0, parsedTier) : node.tier,
      minRequiredCount:
        draft.minRequiredCount.trim() && Number.isFinite(parsedMinReq)
          ? Math.max(1, parsedMinReq)
          : null,
      isPublished: draft.isPublished,
      resources: serializeDraftResources(draft.resources),
      problems: serializeDraftProblems(draft.problems),
    })
  }

  return (
    <Card className="border-indigo-500/35">
      <CardHeader className="border-b border-border/70 pb-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Badge variant="indigo" className="font-mono text-[10px]">
              EDITING NODE
            </Badge>
            {!node.isPublished && (
              <Badge variant="amber" className="font-mono text-[10px]">
                DRAFT (HIDDEN)
              </Badge>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-[11px]"
            onClick={() => onStartWireFrom(node.id)}
          >
            <Link2 className="size-3" />
            <span>Wire Downstream -&gt;</span>
          </Button>
        </div>

        <div>
          <CardTitle className="text-base">{node.title}</CardTitle>
          <CardDescription className="font-mono text-[10px]">
            Canvas coords ({node.posX}, {node.posY}) · Drag node on canvas to
            reposition
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/20 p-1">
          <button
            type="button"
            onClick={() => setEditorTab("details")}
            className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              editorTab === "details"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Topic Metadata &amp; Problems
          </button>
          <button
            type="button"
            onClick={() => setEditorTab("skip-test")}
            className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
              editorTab === "skip-test"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Zap className="size-3 text-amber-500" />
            <span>
              Skip Test ({node.skipTest?.questionCount ?? 0}Q ·{" "}
              {node.skipTest?.challengeCount ?? 0} CF)
            </span>
          </button>
        </div>

        {editorTab === "skip-test" ? (
          <SkillSkipAuthoringSection
            key={node.id}
            nodeId={node.id}
            nodeTitle={node.title}
            nodeSlug={node.slug}
            onConfigSaved={onRefreshTree}
          />
        ) : (
          <>
            {/* Direct DAG Edge Editor */}
            <div className="space-y-2.5 rounded-lg border border-border/80 bg-muted/20 p-3">
              <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                <GitBranch className="size-3.5" />
                <span>Prerequisites ({incomingEdges.length})</span>
              </div>

              {incomingEdges.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  No incoming prerequisites (entry-level unlocked node).
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {incomingEdges.map((edge) => {
                    const parent = nodeMap.get(edge.fromNodeId)
                    return (
                      <span
                        key={edge.id}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px]"
                      >
                        <span>{parent?.title ?? edge.fromNodeId}</span>
                        <button
                          type="button"
                          disabled={busy}
                          title="Remove prerequisite edge"
                          onClick={() => void onDeleteEdge(edge.id)}
                          className="rounded p-0.5 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    )
                  })}
                </div>
              )}

              {candidatePrereqs.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  <Select
                    value={selectedPrereqId}
                    onValueChange={setSelectedPrereqId}
                  >
                    <SelectTrigger className="h-7 flex-1 text-xs">
                      <SelectValue placeholder="Add prerequisite topic..." />
                    </SelectTrigger>
                    <SelectContent>
                      {candidatePrereqs.map((cand) => (
                        <SelectItem
                          key={cand.id}
                          value={cand.id}
                          className="text-xs"
                        >
                          T{cand.tier} · {cand.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy || !selectedPrereqId}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => {
                      if (!selectedPrereqId) return
                      const target = selectedPrereqId
                      setSelectedPrereqId("")
                      void onCreateEdge(target, node.id)
                    }}
                  >
                    Connect
                  </Button>
                </div>
              )}
            </div>

            <SkillNodeFormFields
              idPrefix={`edit-${node.id}`}
              draft={draft}
              onChange={setDraft}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
              {confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void onDeleteNode(node.id)}
                    className="h-8 px-2.5 text-xs"
                  >
                    Confirm Delete
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                    className="h-8 px-2 text-xs"
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                  className="h-8 gap-1 px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                  <span>Delete Topic</span>
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                disabled={busy || !draft.title.trim()}
                onClick={handleSave}
                className="h-8 gap-1.5 px-3 text-xs"
              >
                <Save className="size-3.5" />
                <span>{busy ? "Saving..." : "Save Changes"}</span>
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
