import { useState, type KeyboardEvent } from "react"
import { Loader2, RotateCcw, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  type AiFormKey,
  ApiError,
  autofillFormWithAi,
} from "@/lib/api"

interface AiAutofillBarProps {
  formKey: AiFormKey
  onApply: (fields: Record<string, unknown>) => void
  getCurrentValues?: () => Record<string, unknown>
  context?: Record<string, unknown>
  placeholder?: string
  buttonLabel?: string
  className?: string
}

export function AiAutofillBar({
  formKey,
  onApply,
  getCurrentValues,
  context,
  placeholder = "Paste rough notes or describe what to fill (optional)...",
  buttonLabel = "AI Autofill",
  className = "",
}: AiAutofillBarProps) {
  const [prompt, setPrompt] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusLabel, setStatusLabel] = useState<string | null>(null)
  const [undoSnapshot, setUndoSnapshot] = useState<Record<
    string,
    unknown
  > | null>(null)

  const handleRun = async () => {
    if (loading) return
    setLoading(true)
    setError(null)
    try {
      const currentValues = getCurrentValues ? getCurrentValues() : {}
      const res = await autofillFormWithAi({
        formKey,
        prompt: prompt.trim(),
        currentValues,
        context,
      })

      if (getCurrentValues) {
        const snapshot: Record<string, unknown> = {}
        for (const key of Object.keys(res.fields)) {
          snapshot[key] = currentValues[key] ?? ""
        }
        setUndoSnapshot(snapshot)
      }

      onApply(res.fields)
      setStatusLabel(
        res.engineMode === "GEMINI_ENHANCED"
          ? "Filled with Gemini"
          : "Filled with Smart Local AI",
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "AI Autofill could not complete.",
      )
    } finally {
      setLoading(false)
    }
  }

  const handleUndo = () => {
    if (!undoSnapshot) return
    onApply(undoSnapshot)
    setUndoSnapshot(null)
    setStatusLabel(null)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault()
      void handleRun()
    }
  }

  return (
    <div
      className={`rounded-lg border border-indigo-500/25 bg-indigo-500/[0.04] p-2.5 space-y-1.5 ${className}`}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1 min-w-0">
          <Sparkles className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-indigo-500" />
          <Input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={`AI Autofill prompt for ${formKey}`}
            className="h-8 pl-8 text-xs bg-background/80"
          />
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={loading}
            onClick={() => void handleRun()}
            className="h-8 gap-1.5 px-2.5 text-xs border border-indigo-500/30"
          >
            {loading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Sparkles className="size-3.5 text-indigo-500" />
            )}
            {loading ? "Filling..." : buttonLabel}
          </Button>
          {undoSnapshot && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleUndo}
              title="Revert AI-filled fields"
              className="h-8 gap-1 px-2 text-[11px] text-muted-foreground"
            >
              <RotateCcw className="size-3" />
              Undo
            </Button>
          )}
        </div>
      </div>
      {(error || statusLabel) && (
        <div className="flex items-center justify-between gap-2 px-0.5 text-[10px] font-mono">
          {error ? (
            <span className="text-destructive">{error}</span>
          ) : (
            <span className="text-indigo-600 dark:text-indigo-400">
              {statusLabel} — review fields below before saving.
            </span>
          )}
        </div>
      )}
    </div>
  )
}
