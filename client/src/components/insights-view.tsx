import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Cpu,
  KeyRound,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/ui/page-header"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  type AiInsightReportRecord,
  type AiInsightsWorkspace,
  type AiProviderConfig,
  ApiError,
  type CustomInsightContextKey,
  deleteInsightReport,
  generateInsightReport,
  getInsightsWorkspace,
  type InsightMemberSelection,
  type InsightScope,
  type MemberCrossPlatformTelemetry,
  updateAiProviderSettings,
} from "@/lib/api"

const SCOPE_LABELS: Record<InsightScope, string> = {
  CLUB_PULSE: "Club Operational Pulse",
  EVENT_RETROSPECTIVE: "Event Brief & Retrospective",
  ACADEMY_COACHING: "Academy CP Coaching & Activity",
  STORE_FORECAST: "Store Inventory & Procurement",
  MEMBER_COACHING: "Member Deep-Dive (CF + LC + CC + GH)",
  CUSTOM: "Custom Scope & Question",
}

const CUSTOM_CONTEXT_OPTIONS: Array<{
  key: CustomInsightContextKey
  label: string
  hint: string
}> = [
  { key: "CLUB", label: "Club & Ops", hint: "Depts, tasks, meetings" },
  { key: "EVENTS", label: "Events", hint: "Rooms, roster, logistics" },
  { key: "ACADEMY", label: "Academy & CF", hint: "Cohort activity & sheets" },
  {
    key: "STORE_FINANCE",
    label: "Store & Finance",
    hint: "Stock, custody, INR flow",
  },
  {
    key: "MEMBER_CP",
    label: "Live Member CP",
    hint: "Fetch CF/LC/CC/GH handles",
  },
]

function getMemberHandleChips(member: InsightMemberSelection): string {
  const tags: string[] = []
  if (member.cfHandle) tags.push("CF")
  if (member.leetcodeHandle) tags.push("LC")
  if (member.codechefHandle) tags.push("CC")
  if (member.githubHandle) tags.push("GH")
  return tags.length > 0 ? tags.join("/") : "No handles"
}

function asPlatformTelemetry(
  snapshot: Record<string, unknown>,
): MemberCrossPlatformTelemetry | null {
  const raw = snapshot["platforms"]
  if (!raw || typeof raw !== "object" || !("codeforces" in raw)) {
    return null
  }
  return raw as MemberCrossPlatformTelemetry
}

function flattenScalarMetrics(
  snapshot: Record<string, unknown>,
): Array<[string, string]> {
  const rows: Array<[string, string]> = []
  for (const [key, val] of Object.entries(snapshot)) {
    if (key === "platforms") continue
    if (
      typeof val === "string" ||
      typeof val === "number" ||
      typeof val === "boolean"
    ) {
      rows.push([key, String(val)])
    } else if (val && typeof val === "object" && !Array.isArray(val)) {
      for (const [subKey, subVal] of Object.entries(
        val as Record<string, unknown>,
      )) {
        if (
          typeof subVal === "string" ||
          typeof subVal === "number" ||
          typeof subVal === "boolean"
        ) {
          rows.push([`${key}.${subKey}`, String(subVal)])
        }
      }
    }
  }
  return rows
}

function formatReportAsMarkdown(report: AiInsightReportRecord): string {
  const scopeDesc = report.customScopeLabel
    ? `${SCOPE_LABELS[report.scope]} (${report.customScopeLabel})`
    : SCOPE_LABELS[report.scope]
  const lines = [
    `# ${report.title}`,
    `Scope: ${scopeDesc}${report.targetUser ? ` | Member: ${report.targetUser.name}` : ""} | Engine: ${report.engineMode} (${report.modelUsed ?? "local"})`,
    "",
    report.summary,
    "",
    "## Key Highlights",
    ...report.highlights.map((h) => `- ${h}`),
  ]
  if (report.risks.length > 0) {
    lines.push("", "## Operational Risks")
    for (const r of report.risks) {
      lines.push(`- [${r.severity}] (${r.area}) ${r.message}`)
    }
  }
  if (report.recommendations.length > 0) {
    lines.push("", "## Recommended Actions")
    for (const rec of report.recommendations) {
      lines.push(`- **${rec.ownerHint}:** ${rec.action} _(${rec.impact})_`)
    }
  }
  return lines.join("\n")
}

function ProviderSettingsForm({
  config,
  onSaved,
  onClose,
}: {
  config: AiProviderConfig
  onSaved: (next: AiInsightsWorkspace, message: string) => void
  onClose: () => void
}) {
  const [enabled, setEnabled] = useState(config.enabled)
  const [modelName, setModelName] = useState(config.modelName)
  const [apiKey, setApiKey] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const next = await updateAiProviderSettings({
        enabled,
        modelName: modelName.trim() || "gemini-2.5-flash",
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      })
      onSaved(next, "Updated optional Gemini AI configuration.")
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to save AI configuration.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleClearKey = async () => {
    setError(null)
    setSubmitting(true)
    try {
      const next = await updateAiProviderSettings({ clearStoredKey: true })
      onSaved(
        next,
        "Cleared stored override key; server fallback / local synthesis remains active.",
      )
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to clear stored key.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="size-3.5 accent-foreground"
        />
        <span>Enable Gemini enhancement when an API key is configured</span>
      </label>

      <div className="space-y-1.5">
        <Label htmlFor="ai-model">Gemini Model ID</Label>
        <Input
          id="ai-model"
          value={modelName}
          onChange={(e) => setModelName(e.target.value)}
          placeholder="gemini-2.5-flash"
          className="font-mono text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="ai-key">
          Optional Gemini API Key Override (AES-256 Encrypted)
        </Label>
        <Input
          id="ai-key"
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={
            config.hasStoredKey
              ? "Stored key active — paste new key to replace"
              : "AIza... (leave empty to use server .env fallback key)"
          }
          className="font-mono text-xs"
        />
        <p className="text-[11px] text-muted-foreground">
          Server fallback key:{" "}
          {config.hasEnvKey
            ? "GEMINI_API_KEY configured in server environment"
            : "Not set in server .env (falls back to local synthesis if no override key is saved)"}
          .
        </p>
      </div>

      <DialogFooter className="flex-wrap justify-between gap-2">
        {config.hasStoredKey && (
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => void handleClearKey()}
            className="text-xs text-destructive"
          >
            Clear Stored Key
          </Button>
        )}
        <div className="flex items-center gap-2 ml-auto">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving..." : "Save AI Settings"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}

export function InsightsView() {
  const [workspace, setWorkspace] = useState<AiInsightsWorkspace | null>(null)
  const [loading, setLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  const [scope, setScope] = useState<InsightScope>("CLUB_PULSE")
  const [selectedEventId, setSelectedEventId] = useState<string>("none")
  const [selectedMemberId, setSelectedMemberId] = useState<string>("none")
  const [customScopeLabel, setCustomScopeLabel] = useState("")
  const [customContexts, setCustomContexts] = useState<
    CustomInsightContextKey[]
  >(["CLUB", "ACADEMY"])
  const [focusQuestion, setFocusQuestion] = useState("")
  const [preferLocalOnly, setPreferLocalOnly] = useState(false)
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const reload = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const data = await getInsightsWorkspace()
      setWorkspace(data)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to load insights workspace.",
      })
    } finally {
      setLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getInsightsWorkspace(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setWorkspace(data)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setBanner({
            type: "error",
            message:
              err instanceof ApiError
                ? err.message
                : "Failed to load insights workspace.",
          })
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const activeReport = useMemo(() => {
    if (!workspace || workspace.reports.length === 0) return null
    return (
      workspace.reports.find((r) => r.id === selectedReportId) ??
      workspace.reports[0]
    )
  }, [selectedReportId, workspace])

  const allowedScopes = useMemo(
    () =>
      workspace?.providerConfig.allowedScopes ?? [
        "ACADEMY_COACHING" as InsightScope,
      ],
    [workspace],
  )

  const effectiveScope: InsightScope = allowedScopes.includes(scope)
    ? scope
    : (allowedScopes[0] ?? "ACADEMY_COACHING")

  const effectiveEventId = useMemo(() => {
    if (selectedEventId !== "none") return selectedEventId
    if (effectiveScope === "EVENT_RETROSPECTIVE") {
      return workspace?.eventsForSelection[0]?.id ?? "none"
    }
    return "none"
  }, [effectiveScope, selectedEventId, workspace])

  const effectiveMemberId = useMemo(() => {
    if (selectedMemberId !== "none") return selectedMemberId
    if (effectiveScope === "MEMBER_COACHING") {
      return workspace?.membersForSelection[0]?.id ?? "none"
    }
    return "none"
  }, [effectiveScope, selectedMemberId, workspace])

  const permittedCustomContexts = useMemo(
    () =>
      CUSTOM_CONTEXT_OPTIONS.filter((opt) => {
        if (opt.key === "CLUB") return allowedScopes.includes("CLUB_PULSE")
        if (opt.key === "EVENTS")
          return allowedScopes.includes("EVENT_RETROSPECTIVE")
        if (opt.key === "STORE_FINANCE")
          return allowedScopes.includes("STORE_FORECAST")
        if (opt.key === "MEMBER_CP")
          return allowedScopes.includes("MEMBER_COACHING")
        return true
      }),
    [allowedScopes],
  )

  const activeCustomContexts = useMemo(
    () =>
      customContexts.filter((k) =>
        permittedCustomContexts.some((p) => p.key === k),
      ),
    [customContexts, permittedCustomContexts],
  )

  const toggleCustomContext = (key: CustomInsightContextKey) => {
    setCustomContexts((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    )
  }

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault()
    setBanner(null)
    setGenerating(true)
    try {
      const contextsForSubmit =
        effectiveScope === "CUSTOM"
          ? activeCustomContexts.length > 0
            ? activeCustomContexts
            : [permittedCustomContexts[0]?.key ?? "ACADEMY"]
          : undefined
      const next = await generateInsightReport({
        scope: effectiveScope,
        eventId:
          (effectiveScope === "EVENT_RETROSPECTIVE" ||
            (effectiveScope === "CUSTOM" &&
              contextsForSubmit?.includes("EVENTS"))) &&
          effectiveEventId !== "none"
            ? effectiveEventId
            : null,
        targetUserId:
          effectiveScope === "MEMBER_COACHING" || effectiveScope === "CUSTOM"
            ? effectiveMemberId !== "none"
              ? effectiveMemberId
              : null
            : null,
        customScopeLabel:
          effectiveScope === "CUSTOM"
            ? customScopeLabel.trim() || null
            : null,
        customContexts: contextsForSubmit,
        focusQuestion: focusQuestion.trim() || null,
        preferLocalOnly,
      })
      setWorkspace(next)
      if (next.reports[0]) {
        setSelectedReportId(next.reports[0].id)
      }
      setBanner({
        type: "success",
        message: `Generated ${SCOPE_LABELS[effectiveScope]} report (${next.reports[0]?.engineMode === "GEMINI_ENHANCED" ? "Gemini enhanced" : "local synthesis"}).`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to generate insight briefing.",
      })
    } finally {
      setGenerating(false)
    }
  }

  const handleDeleteReport = async (report: AiInsightReportRecord) => {
    setDeletingId(report.id)
    setBanner(null)
    try {
      const next = await deleteInsightReport(report.id)
      setWorkspace(next)
      if (selectedReportId === report.id) {
        setSelectedReportId(null)
      }
      setBanner({
        type: "success",
        message: `Deleted report "${report.title}".`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to delete report.",
      })
    } finally {
      setDeletingId(null)
    }
  }

  const handleCopyMarkdown = async (report: AiInsightReportRecord) => {
    try {
      await navigator.clipboard.writeText(formatReportAsMarkdown(report))
      setBanner({
        type: "success",
        message: "Copied formatted insight briefing as Markdown.",
      })
    } catch {
      setBanner({
        type: "error",
        message: "Unable to copy to clipboard in this browser.",
      })
    }
  }

  if (loading || !workspace) {
    return (
      <Card>
        <CardContent className="p-8 text-center font-mono text-xs text-muted-foreground">
          Loading AI Insights & Retrospective workspace...
        </CardContent>
      </Card>
    )
  }

  const cfg = workspace.providerConfig
  const geminiReady = cfg.enabled && cfg.activeSource !== "none"

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Club Telemetry"
        liveDot={geminiReady}
        title="AI Insights & Briefings"
        description="Synthesize club operational pulse, event retrospectives, CP progress, and procurement alerts."
        badge={
          <Badge
            variant={geminiReady ? "indigo" : "outline"}
            className="gap-1 font-mono text-[11px]"
          >
            {geminiReady ? (
              <Sparkles className="size-3" />
            ) : (
              <Cpu className="size-3" />
            )}
            {geminiReady
              ? `Gemini Active (${cfg.modelName})`
              : "Standard Briefings Mode"}
          </Badge>
        }
        actions={
          <>
            {cfg.canConfigure && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSettingsOpen(true)}
                className="gap-1.5 text-xs"
              >
                <Settings2 className="size-3.5" />
                Optional AI Key
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isRefreshing}
              onClick={() => void reload()}
              className="gap-1.5 font-mono text-xs"
            >
              <RefreshCw
                className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              {isRefreshing ? "Refreshing" : "Refresh"}
            </Button>
          </>
        }
      />

      {banner && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2 rounded-lg border p-3 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-muted/40 text-foreground"
          }`}
        >
          <div className="flex items-start gap-2">
            {banner.type === "error" ? (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-mono text-[10px] text-muted-foreground hover:text-foreground"
          >
            Dismiss
          </button>
        </div>
      )}

      {cfg.canGenerate && (
        <Card>
          <CardHeader className="border-b border-border/70 pb-3">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <Sparkles className="size-4 text-muted-foreground" />
              Generate Operational Briefing
            </CardTitle>
            <CardDescription className="text-xs">
              Synthesizes live club metrics using{" "}
              {geminiReady
                ? "Google Gemini with automatic local fallback"
                : "the built-in deterministic heuristic engine"}
              .
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-4">
            <form
              onSubmit={(e) => void handleGenerate(e)}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Insight Scope</Label>
                  <Select
                    value={effectiveScope}
                    onValueChange={(v) => setScope(v as InsightScope)}
                  >
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {allowedScopes.map((itemScope) => (
                        <SelectItem key={itemScope} value={itemScope}>
                          {SCOPE_LABELS[itemScope]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {(effectiveScope === "EVENT_RETROSPECTIVE" ||
                  (effectiveScope === "CUSTOM" &&
                    activeCustomContexts.includes("EVENTS"))) && (
                  <div className="space-y-1.5">
                    <Label>
                      Target Event Workspace
                      {effectiveScope === "CUSTOM" ? " (Optional)" : ""}
                    </Label>
                    <Select
                      value={effectiveEventId}
                      onValueChange={setSelectedEventId}
                    >
                      <SelectTrigger className="text-xs">
                        <SelectValue placeholder="Choose event" />
                      </SelectTrigger>
                      <SelectContent>
                        {effectiveScope === "CUSTOM" && (
                          <SelectItem value="none">
                            All recent events / auto
                          </SelectItem>
                        )}
                        {workspace.eventsForSelection.length === 0 ? (
                          effectiveScope !== "CUSTOM" && (
                            <SelectItem value="none">
                              No events created yet
                            </SelectItem>
                          )
                        ) : (
                          workspace.eventsForSelection.map((ev) => (
                            <SelectItem key={ev.id} value={ev.id}>
                              {ev.title} ({ev.status})
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {(effectiveScope === "MEMBER_COACHING" ||
                  (effectiveScope === "CUSTOM" &&
                    allowedScopes.includes("MEMBER_COACHING"))) && (
                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5">
                      <Users className="size-3.5 text-muted-foreground" />
                      Target Member
                      {effectiveScope === "CUSTOM"
                        ? " (Optional / Auto-detect)"
                        : ""}
                    </Label>
                    <Select
                      value={effectiveMemberId}
                      onValueChange={(v) => {
                        setSelectedMemberId(v)
                        if (v !== "none" && !customContexts.includes("MEMBER_CP")) {
                          setCustomContexts((prev) => [...prev, "MEMBER_CP"])
                        }
                      }}
                    >
                      <SelectTrigger className="text-xs">
                        <SelectValue placeholder="Select member" />
                      </SelectTrigger>
                      <SelectContent>
                        {effectiveScope === "CUSTOM" && (
                          <SelectItem value="none">
                            Auto-detect member from prompt
                          </SelectItem>
                        )}
                        {workspace.membersForSelection.length === 0 ? (
                          effectiveScope !== "CUSTOM" && (
                            <SelectItem value="none">
                              No active members found
                            </SelectItem>
                          )
                        ) : (
                          workspace.membersForSelection.map((member) => (
                            <SelectItem key={member.id} value={member.id}>
                              {member.name} ({getMemberHandleChips(member)})
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {effectiveScope === "CUSTOM" && (
                  <div className="space-y-3 md:col-span-3">
                    <AiAutofillBar
                      formKey="insight_custom"
                      getCurrentValues={() => ({
                        customScopeLabel,
                        focusQuestion,
                        customContexts,
                      })}
                      onApply={(fields) => {
                        if (typeof fields.customScopeLabel === "string")
                          setCustomScopeLabel(fields.customScopeLabel)
                        if (typeof fields.focusQuestion === "string")
                          setFocusQuestion(fields.focusQuestion)
                        if (Array.isArray(fields.customContexts)) {
                          const allowedSet = new Set(
                            permittedCustomContexts.map((p) => p.key),
                          )
                          const valid = fields.customContexts.filter(
                            (k): k is CustomInsightContextKey =>
                              typeof k === "string" &&
                              allowedSet.has(k as CustomInsightContextKey),
                          )
                          if (valid.length > 0) setCustomContexts(valid)
                        }
                      }}
                      placeholder="Describe what you want AI Insights to investigate (or paste a member question)..."
                    />
                    <div className="space-y-1.5">
                      <Label htmlFor="custom-scope-label">
                        Custom Scope Name (Optional)
                      </Label>
                      <Input
                        id="custom-scope-label"
                        value={customScopeLabel}
                        onChange={(e) => setCustomScopeLabel(e.target.value)}
                        placeholder="e.g. Pre-ICPC Roster Check or Freshers CP Audit"
                        maxLength={80}
                        className="text-xs"
                      />
                    </div>
                  </div>
                )}

                <div
                  className={`space-y-1.5 ${
                    effectiveScope === "EVENT_RETROSPECTIVE" ||
                    effectiveScope === "MEMBER_COACHING"
                      ? ""
                      : effectiveScope === "CUSTOM"
                        ? "md:col-span-3"
                        : "md:col-span-2"
                  }`}
                >
                  <Label htmlFor="insight-focus">
                    {effectiveScope === "CUSTOM"
                      ? "Custom Question / Focus Prompt"
                      : "Focus Prompt (Optional)"}
                  </Label>
                  <Input
                    id="insight-focus"
                    value={focusQuestion}
                    onChange={(e) => setFocusQuestion(e.target.value)}
                    placeholder={
                      effectiveScope === "MEMBER_COACHING" ||
                      effectiveScope === "CUSTOM"
                        ? "e.g. Analyze Ujjwal's CF, CodeChef, LeetCode & GitHub for weak topics and rating blockers"
                        : "e.g. Highlight contest prep focus areas or concrete blockers"
                    }
                    className="text-xs"
                  />
                </div>
              </div>

              {effectiveScope === "CUSTOM" && (
                <div className="rounded-lg border border-border/70 bg-muted/20 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <SlidersHorizontal className="size-3" />
                    Included Telemetry Slices
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {permittedCustomContexts.map((opt) => {
                      const active = activeCustomContexts.includes(opt.key)
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => toggleCustomContext(opt.key)}
                          className={`rounded-md border px-2.5 py-1 text-left transition-colors ${
                            active
                              ? "border-indigo-500/60 bg-indigo-500/10 text-foreground"
                              : "border-border bg-background text-muted-foreground hover:bg-muted/40"
                          }`}
                        >
                          <div className="text-[11px] font-medium">
                            {opt.label}
                          </div>
                          <div className="font-mono text-[9px] text-muted-foreground">
                            {opt.hint}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={preferLocalOnly}
                    onChange={(e) => setPreferLocalOnly(e.target.checked)}
                    className="size-3.5 accent-foreground"
                  />
                  <span>
                    Force offline deterministic local synthesis
                  </span>
                </label>

                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    generating ||
                    (effectiveScope === "EVENT_RETROSPECTIVE" &&
                      effectiveEventId === "none") ||
                    (effectiveScope === "MEMBER_COACHING" &&
                      effectiveMemberId === "none")
                  }
                  className="gap-1.5 text-xs"
                >
                  <Sparkles className="size-3.5" />
                  {generating ? "Synthesizing..." : "Generate Briefing"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {workspace.reports.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2">
            <p className="text-sm font-medium">
              No insight briefings generated yet
            </p>
            <p className="text-xs text-muted-foreground">
              Click <strong>Generate Briefing</strong> above to create a structured
              snapshot of club operations, event retrospectives, CP progress, or
              store alerts.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[290px_minmax(0,1fr)]">
          <div className="space-y-2">
            <div className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground px-1">
              Saved Briefings ({workspace.reports.length})
            </div>
            {workspace.reports.map((report) => {
              const selected = activeReport?.id === report.id
              return (
                <button
                  key={report.id}
                  type="button"
                  onClick={() => setSelectedReportId(report.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? "border-indigo-500/55 bg-indigo-500/[0.06] dark:bg-indigo-500/[0.09]"
                      : "border-border bg-card hover:bg-muted/25"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant={
                        report.engineMode === "GEMINI_ENHANCED"
                          ? "indigo"
                          : "outline"
                      }
                      className="font-mono text-[9px]"
                    >
                      {report.engineMode === "GEMINI_ENHANCED"
                        ? "GEMINI"
                        : "LOCAL"}
                    </Badge>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {new Date(report.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="mt-1.5 truncate text-xs font-semibold">
                    {report.title}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                    {report.customScopeLabel
                      ? `Custom: ${report.customScopeLabel}`
                      : SCOPE_LABELS[report.scope]}
                    {report.targetUser ? ` · ${report.targetUser.name}` : ""}
                  </div>
                </button>
              )
            })}
          </div>

          {activeReport && (
            <Card>
              <CardHeader className="border-b border-border/70 pb-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          activeReport.engineMode === "GEMINI_ENHANCED"
                            ? "indigo"
                            : "outline"
                        }
                        className="font-mono text-[10px]"
                      >
                        {activeReport.engineMode.replaceAll("_", " ")}
                      </Badge>
                      {activeReport.modelUsed && (
                        <Badge
                          variant="secondary"
                          className="font-mono text-[10px]"
                        >
                          {activeReport.modelUsed}
                        </Badge>
                      )}
                      {activeReport.customScopeLabel && (
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          Scope: {activeReport.customScopeLabel}
                        </Badge>
                      )}
                      {activeReport.targetUser && (
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          Member: {activeReport.targetUser.name}
                        </Badge>
                      )}
                      {activeReport.event && (
                        <Badge variant="outline" className="font-mono text-[10px]">
                          Event: {activeReport.event.title}
                        </Badge>
                      )}
                    </div>
                    <CardTitle className="text-lg">
                      {activeReport.title}
                    </CardTitle>
                    <CardDescription className="font-mono text-[11px]">
                      Generated by {activeReport.createdBy?.name ?? "Officer"} on{" "}
                      {new Date(activeReport.createdAt).toLocaleString()}
                    </CardDescription>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleCopyMarkdown(activeReport)}
                      className="h-8 gap-1 text-xs"
                    >
                      <Copy className="size-3.5" />
                      Copy Markdown
                    </Button>
                    {cfg.canDeleteReports && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={deletingId === activeReport.id}
                        onClick={() => void handleDeleteReport(activeReport)}
                        className="h-8 gap-1 border-destructive/40 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-5 space-y-5">
                {activeReport.fallbackReason && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3 font-mono text-[11px] text-muted-foreground">
                    Note: {activeReport.fallbackReason}
                  </div>
                )}

                <p className="text-sm leading-relaxed">{activeReport.summary}</p>

                <div className="space-y-2">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Key Findings
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {activeReport.highlights.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 rounded-lg border border-border/70 bg-muted/15 px-3 py-2"
                      >
                        <span className="font-mono text-muted-foreground">
                          0{idx + 1}.
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {activeReport.risks.length > 0 && (
                  <div className="space-y-2">
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Detected Operational Risks
                    </div>
                    <div className="space-y-2">
                      {activeReport.risks.map((risk, idx) => (
                        <div
                          key={idx}
                          className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="font-mono text-[10px] uppercase text-muted-foreground">
                              {risk.area}
                            </div>
                            <p>{risk.message}</p>
                          </div>
                          <Badge
                            variant={
                              risk.severity === "HIGH"
                                ? "destructive"
                                : risk.severity === "MEDIUM"
                                  ? "secondary"
                                  : "outline"
                            }
                            className="shrink-0 font-mono text-[10px]"
                          >
                            {risk.severity}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeReport.recommendations.length > 0 && (
                  <div className="space-y-2">
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Recommended Next Actions
                    </div>
                    <div className="space-y-2">
                      {activeReport.recommendations.map((rec, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-semibold uppercase">
                              Owner: {rec.ownerHint}
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {rec.impact}
                            </span>
                          </div>
                          <p>{rec.action}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(() => {
                  const platforms = asPlatformTelemetry(
                    activeReport.metricsSnapshot,
                  )
                  const scalarMetrics = flattenScalarMetrics(
                    activeReport.metricsSnapshot,
                  )
                  return (
                    <>
                      {platforms && (
                        <div className="border-t border-border/70 pt-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Live Multi-Platform Telemetry
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              Fetched{" "}
                              {new Date(platforms.fetchedAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">
                                  Codeforces{" "}
                                  {platforms.codeforces.handle
                                    ? `(@${platforms.codeforces.handle})`
                                    : ""}
                                </span>
                                <Badge
                                  variant={
                                    platforms.codeforces.status === "ok"
                                      ? "indigo"
                                      : "outline"
                                  }
                                  className="font-mono text-[9px]"
                                >
                                  {platforms.codeforces.status.toUpperCase()}
                                </Badge>
                              </div>
                              {platforms.codeforces.status === "ok" ? (
                                <div className="space-y-1 text-[11px] text-muted-foreground">
                                  <div>
                                    Rating:{" "}
                                    <span className="font-mono text-foreground">
                                      {platforms.codeforces.rating ?? "unrated"}
                                    </span>{" "}
                                    (peak {platforms.codeforces.maxRating ?? "—"}
                                    {platforms.codeforces.rankTitle
                                      ? `, ${platforms.codeforces.rankTitle}`
                                      : ""}
                                    )
                                  </div>
                                  <div>
                                    Solved: {platforms.codeforces.problemsSolvedTotal}{" "}
                                    total · {platforms.codeforces.problemsSolved30d}{" "}
                                    in 30d · {platforms.codeforces.problemsSolved7d}{" "}
                                    in 7d
                                  </div>
                                  <div>
                                    Buckets: ≤1100 (
                                    {platforms.codeforces.ratingBuckets.upTo1100}
                                    ) · 1200–1400 (
                                    {
                                      platforms.codeforces.ratingBuckets
                                        .r1200to1400
                                    }
                                    ) · 1500–1700 (
                                    {
                                      platforms.codeforces.ratingBuckets
                                        .r1500to1700
                                    }
                                    ) · 1800+ (
                                    {
                                      platforms.codeforces.ratingBuckets
                                        .r1800Plus
                                    }
                                    )
                                  </div>
                                  <div>
                                    Verdicts: OK {platforms.codeforces.verdictBreakdown.ok}{" "}
                                    · WA {platforms.codeforces.verdictBreakdown.wrongAnswer}{" "}
                                    · TLE {platforms.codeforces.verdictBreakdown.timeLimit}
                                  </div>
                                  {platforms.codeforces.weakCoreTags.length >
                                    0 && (
                                    <div>
                                      Weak core tags:{" "}
                                      {platforms.codeforces.weakCoreTags
                                        .slice(0, 4)
                                        .join(", ")}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <p className="text-[11px] text-muted-foreground">
                                  {platforms.codeforces.status === "not_linked"
                                    ? "No Codeforces handle linked."
                                    : (platforms.codeforces.error ??
                                      "Codeforces lookup failed.")}
                                </p>
                              )}
                            </div>

                            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">
                                  LeetCode{" "}
                                  {platforms.leetcode.handle
                                    ? `(@${platforms.leetcode.handle})`
                                    : ""}
                                </span>
                                <Badge
                                  variant={
                                    platforms.leetcode.status === "ok"
                                      ? "indigo"
                                      : "outline"
                                  }
                                  className="font-mono text-[9px]"
                                >
                                  {platforms.leetcode.status.toUpperCase()}
                                </Badge>
                              </div>
                              {platforms.leetcode.status === "ok" ? (
                                <div className="space-y-1 text-[11px] text-muted-foreground">
                                  <div>
                                    Solved:{" "}
                                    <span className="font-mono text-foreground">
                                      {platforms.leetcode.totalSolved}
                                    </span>{" "}
                                    (E {platforms.leetcode.easySolved} / M{" "}
                                    {platforms.leetcode.mediumSolved} / H{" "}
                                    {platforms.leetcode.hardSolved})
                                  </div>
                                  <div>
                                    Contest rating:{" "}
                                    {platforms.leetcode.contestRating ?? "N/A"}{" "}
                                    · Contests:{" "}
                                    {platforms.leetcode.contestsAttended} · AC%{" "}
                                    {platforms.leetcode.acceptanceRatePct ??
                                      "—"}
                                  </div>
                                  {platforms.leetcode.topTags.length > 0 && (
                                    <div>
                                      Top tags:{" "}
                                      {platforms.leetcode.topTags
                                        .slice(0, 4)
                                        .map((t) => `${t.tag} (${t.solved})`)
                                        .join(", ")}
                                    </div>
                                  )}
                                  {platforms.leetcode.weakAdvancedTags.length >
                                    0 && (
                                    <div>
                                      Gaps:{" "}
                                      {platforms.leetcode.weakAdvancedTags
                                        .slice(0, 4)
                                        .join(", ")}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <p className="text-[11px] text-muted-foreground">
                                  {platforms.leetcode.status === "not_linked"
                                    ? "No LeetCode handle linked."
                                    : (platforms.leetcode.error ??
                                      "LeetCode lookup failed.")}
                                </p>
                              )}
                            </div>

                            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">
                                  CodeChef{" "}
                                  {platforms.codechef.handle
                                    ? `(@${platforms.codechef.handle})`
                                    : ""}
                                </span>
                                <Badge
                                  variant={
                                    platforms.codechef.status === "ok"
                                      ? "indigo"
                                      : "outline"
                                  }
                                  className="font-mono text-[9px]"
                                >
                                  {platforms.codechef.status.toUpperCase()}
                                </Badge>
                              </div>
                              {platforms.codechef.status === "ok" ? (
                                <div className="space-y-1 text-[11px] text-muted-foreground">
                                  <div>
                                    Rating:{" "}
                                    <span className="font-mono text-foreground">
                                      {platforms.codechef.rating ?? "unrated"}
                                    </span>{" "}
                                    {platforms.codechef.stars
                                      ? `(${platforms.codechef.stars}★)`
                                      : ""}{" "}
                                    · Peak:{" "}
                                    {platforms.codechef.maxRating ?? "—"}
                                  </div>
                                  <div>
                                    {platforms.codechef.division ?? "Division —"}{" "}
                                    · Global rank:{" "}
                                    {platforms.codechef.globalRank ?? "—"} ·
                                    Solved:{" "}
                                    {platforms.codechef.totalSolved ?? "—"}
                                  </div>
                                </div>
                              ) : (
                                <p className="text-[11px] text-muted-foreground">
                                  {platforms.codechef.status === "not_linked"
                                    ? "No CodeChef handle linked."
                                    : (platforms.codechef.error ??
                                      "CodeChef lookup failed.")}
                                </p>
                              )}
                            </div>

                            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold">
                                  GitHub{" "}
                                  {platforms.github.handle
                                    ? `(@${platforms.github.handle})`
                                    : ""}
                                </span>
                                <Badge
                                  variant={
                                    platforms.github.status === "ok"
                                      ? "indigo"
                                      : "outline"
                                  }
                                  className="font-mono text-[9px]"
                                >
                                  {platforms.github.status.toUpperCase()}
                                </Badge>
                              </div>
                              {platforms.github.status === "ok" ? (
                                <div className="space-y-1 text-[11px] text-muted-foreground">
                                  <div>
                                    Repos:{" "}
                                    <span className="font-mono text-foreground">
                                      {platforms.github.publicRepos}
                                    </span>{" "}
                                    · Followers: {platforms.github.followers}
                                  </div>
                                  {platforms.github.topLanguages.length > 0 && (
                                    <div>
                                      Languages:{" "}
                                      {platforms.github.topLanguages.join(", ")}
                                    </div>
                                  )}
                                  {platforms.github.recentRepos.length > 0 && (
                                    <div>
                                      Recent:{" "}
                                      {platforms.github.recentRepos
                                        .slice(0, 3)
                                        .map((r) => r.name)
                                        .join(", ")}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <p className="text-[11px] text-muted-foreground">
                                  {platforms.github.status === "not_linked"
                                    ? "No GitHub handle linked."
                                    : (platforms.github.error ??
                                      "GitHub lookup failed.")}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {scalarMetrics.length > 0 && (
                        <div className="border-t border-border/70 pt-4">
                          <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                            Captured Telemetry Snapshot
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {scalarMetrics.map(([key, val]) => (
                              <Badge
                                key={key}
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                {key}: {val}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )
                })()}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4" />
              Optional Gemini AI Configuration
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure an encrypted Gemini API key override or keep blank to use
              the configured server fallback key.
            </DialogDescription>
          </DialogHeader>
          {settingsOpen && (
            <ProviderSettingsForm
              config={cfg}
              onSaved={(next, msg) => {
                setWorkspace(next)
                setSettingsOpen(false)
                setBanner({ type: "success", message: msg })
              }}
              onClose={() => setSettingsOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
