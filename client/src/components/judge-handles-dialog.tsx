import { useState } from "react"
import { Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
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
import {
  ApiError,
  type AuthUser,
  type MemberRecord,
  updateSelfProfile,
} from "@/lib/api"

interface JudgeHandlesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: AuthUser
  onSaved: (member: MemberRecord, options?: { cascadeSync?: boolean }) => void
}

function JudgeHandlesForm({
  user,
  onOpenChange,
  onSaved,
}: {
  user: AuthUser
  onOpenChange: (open: boolean) => void
  onSaved: (member: MemberRecord, options?: { cascadeSync?: boolean }) => void
}) {
  const [cfHandle, setCfHandle] = useState(user.cfHandle ?? "")
  const [leetcodeHandle, setLeetcodeHandle] = useState(
    user.leetcodeHandle ?? "",
  )
  const [atcoderHandle, setAtcoderHandle] = useState(user.atcoderHandle ?? "")
  const [codechefHandle, setCodechefHandle] = useState(
    user.codechefHandle ?? "",
  )
  const [githubHandle, setGithubHandle] = useState(user.githubHandle ?? "")
  const [cascadeSync, setCascadeSync] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const cleanCf = cfHandle.trim() || null
      const updated = await updateSelfProfile({
        cfHandle: cleanCf,
        leetcodeHandle: leetcodeHandle.trim() || null,
        atcoderHandle: atcoderHandle.trim() || null,
        codechefHandle: codechefHandle.trim() || null,
        githubHandle: githubHandle.trim() || null,
        linkedinUrl: user.linkedinUrl ?? null,
      })
      onSaved(updated, { cascadeSync: Boolean(cleanCf && cascadeSync) })
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not save competitive handles.",
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="judge-cf" className="text-xs">
          Codeforces Handle
        </Label>
        <Input
          id="judge-cf"
          value={cfHandle}
          onChange={(e) => setCfHandle(e.target.value)}
          placeholder="e.g. tourist"
          className="h-8 font-mono text-xs"
        />
      </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="judge-lc" className="text-xs">
                LeetCode Username
              </Label>
              <Input
                id="judge-lc"
                value={leetcodeHandle}
                onChange={(e) => setLeetcodeHandle(e.target.value)}
                placeholder="e.g. neal_wu"
                className="h-8 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="judge-at" className="text-xs">
                AtCoder Handle
              </Label>
              <Input
                id="judge-at"
                value={atcoderHandle}
                onChange={(e) => setAtcoderHandle(e.target.value)}
                placeholder="e.g. tourist"
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="judge-cc" className="text-xs">
            CodeChef Handle
          </Label>
          <Input
            id="judge-cc"
            value={codechefHandle}
            onChange={(e) => setCodechefHandle(e.target.value)}
            placeholder="Optional"
            className="h-8 font-mono text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="judge-gh" className="text-xs">
            GitHub Username
          </Label>
          <Input
            id="judge-gh"
            value={githubHandle}
            onChange={(e) => setGithubHandle(e.target.value)}
            placeholder="Optional"
            className="h-8 font-mono text-xs"
          />
        </div>
      </div>

      <label className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-xs">
        <input
          type="checkbox"
          checked={cascadeSync}
          onChange={(e) => setCascadeSync(e.target.checked)}
          className="size-3.5 rounded border-border"
        />
        <span className="text-muted-foreground">
          Auto-import prior Codeforces solved problems across unlocked topics
        </span>
      </label>

      <DialogFooter className="pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={() => onOpenChange(false)}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving..." : "Save Handles"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function JudgeHandlesDialog({
  open,
  onOpenChange,
  user,
  onSaved,
}: JudgeHandlesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Link2 className="size-4 text-primary" />
            <span>Link Competitive Judge Handles</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Link your Codeforces and LeetCode usernames directly here to
            auto-verify Skill Tree problems, Skip Tests, and Contest standings.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <JudgeHandlesForm
            key={`${user.id}-${user.cfHandle ?? ""}-${user.leetcodeHandle ?? ""}-${user.atcoderHandle ?? ""}-${user.codechefHandle ?? ""}-${user.githubHandle ?? ""}`}
            user={user}
            onOpenChange={onOpenChange}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
