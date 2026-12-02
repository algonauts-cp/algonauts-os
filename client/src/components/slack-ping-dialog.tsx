import { useState, type FormEvent } from "react"
import { AlertCircle, CheckCircle2, Link2, Send } from "lucide-react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ApiError,
  type MemberSlackIdentitySummary,
  type SlackWorkspaceRecord,
  sendDirectSlackPing,
  upsertManualSlackIdentity,
} from "@/lib/api"

function SlackPingForm({
  targetUserId,
  targetName,
  identities,
  defaultMessage,
  defaultLinkUrl,
  onClose,
}: {
  targetUserId: string
  targetName: string
  identities?: MemberSlackIdentitySummary[]
  defaultMessage?: string | null
  defaultLinkUrl?: string | null
  onClose: () => void
}) {
  const dmIdentities = (identities ?? []).filter((i) => i.canDm)
  const [workspaceId, setWorkspaceId] = useState<string>("auto")
  const [message, setMessage] = useState(defaultMessage ?? "")
  const [linkUrl, setLinkUrl] = useState(defaultLinkUrl ?? "")
  const [isSending, setIsSending] = useState(false)
  const [sentResult, setSentResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSending(true)
    setError(null)
    setSentResult(null)
    try {
      const res = await sendDirectSlackPing({
        targetUserId,
        workspaceId: workspaceId === "auto" ? null : workspaceId,
        message: message.trim(),
        linkUrl: linkUrl.trim() || null,
      })
      setSentResult(`Sent DM to ${res.targetName} via ${res.workspaceName}.`)
      setMessage("")
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not send Slack ping.",
      )
    } finally {
      setIsSending(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="slack_ping"
        context={{ targetName }}
        getCurrentValues={() => ({ message, linkUrl })}
        onApply={(fields) => {
          if (typeof fields.message === "string") setMessage(fields.message)
          if (typeof fields.linkUrl === "string") setLinkUrl(fields.linkUrl)
        }}
        placeholder="Describe what to ping this member about..."
      />
      {identities && identities.length > 0 ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {identities.map((identity) => (
              <Badge
                key={identity.id}
                variant={identity.canDm ? "outline" : "secondary"}
                className="font-mono text-[11px]"
              >
                {identity.workspaceName} ·{" "}
                {identity.slackHandle
                  ? `@${identity.slackHandle}`
                  : identity.slackUserId}
                {!identity.canDm ? " (no bot token)" : ""}
              </Badge>
            ))}
          </div>

          {dmIdentities.length > 1 && (
            <div className="space-y-1">
              <Label className="text-xs">Target Slack Workspace</Label>
              <Select value={workspaceId} onValueChange={setWorkspaceId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">
                    Auto-select (Club workspace first)
                  </SelectItem>
                  {dmIdentities.map((idRow) => (
                    <SelectItem key={idRow.id} value={idRow.workspaceId}>
                      {idRow.workspaceName} (
                      {idRow.slackHandle
                        ? `@${idRow.slackHandle}`
                        : idRow.slackUserId}
                      )
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      ) : (
        identities && (
          <div className="rounded-lg border border-dashed border-border bg-muted/20 p-2.5 text-xs text-muted-foreground">
            No synced Slack workspace identity found for {targetName} yet. Ensure
            a Slack workspace with a Bot Token is added and identities are synced
            in <strong>Slack Hub</strong>.
          </div>
        )
      )}

      <div className="space-y-1.5">
        <Label htmlFor="slack-ping-msg">Message</Label>
        <textarea
          id="slack-ping-msg"
          required
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Hey, please upload the final proofread PDF before 5 PM."
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="slack-ping-link">Action URL (optional)</Label>
        <Input
          id="slack-ping-link"
          type="url"
          value={linkUrl}
          onChange={(e) => setLinkUrl(e.target.value)}
          placeholder="https://..."
          className="font-mono text-xs"
        />
      </div>

      {sentResult && (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{sentResult}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button type="submit" disabled={isSending || !message.trim()}>
          {isSending ? "Sending..." : "Send Slack DM"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function SlackPingDialog({
  open,
  onOpenChange,
  targetUserId,
  targetName,
  targetEmail,
  identities,
  defaultMessage,
  defaultLinkUrl,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  targetUserId: string
  targetName: string
  targetEmail: string
  identities?: MemberSlackIdentitySummary[]
  defaultMessage?: string | null
  defaultLinkUrl?: string | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="size-4 text-muted-foreground" />
            Ping on Slack
          </DialogTitle>
          <DialogDescription>
            Send a direct Slack reminder to {targetName} ({targetEmail}).
          </DialogDescription>
        </DialogHeader>

        {open && (
          <SlackPingForm
            key={`${targetUserId}-${defaultMessage ?? ""}-${defaultLinkUrl ?? ""}`}
            targetUserId={targetUserId}
            targetName={targetName}
            identities={identities}
            defaultMessage={defaultMessage}
            defaultLinkUrl={defaultLinkUrl}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

export function ManualSlackIdentityDialog({
  open,
  onOpenChange,
  userId,
  userName,
  workspaces,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  userName: string
  workspaces: SlackWorkspaceRecord[]
  onSaved: () => void
}) {
  const [workspaceId, setWorkspaceId] = useState(workspaces[0]?.id ?? "")
  const [slackUserId, setSlackUserId] = useState("")
  const [slackHandle, setSlackHandle] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!workspaceId) {
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await upsertManualSlackIdentity(userId, {
        workspaceId,
        slackUserId: slackUserId.trim(),
        slackHandle: slackHandle.trim() || null,
      })
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save Slack link.",
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="size-4 text-muted-foreground" />
            Link Slack Identity
          </DialogTitle>
          <DialogDescription>
            Manually bind {userName}'s Slack Member ID for a specific workspace.
          </DialogDescription>
        </DialogHeader>

        {workspaces.length === 0 ? (
          <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
            Connect at least one Slack workspace in the Slack tab first.
          </p>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="manual-slack-ws">Workspace</Label>
              <Select value={workspaceId} onValueChange={setWorkspaceId}>
                <SelectTrigger id="manual-slack-ws" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {workspaces.map((ws) => (
                    <SelectItem key={ws.id} value={ws.id}>
                      {ws.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-slack-id">Slack Member ID</Label>
              <Input
                id="manual-slack-id"
                required
                value={slackUserId}
                onChange={(e) => setSlackUserId(e.target.value)}
                placeholder="U012AB3CD"
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-slack-handle">
                Display Handle (optional)
              </Label>
              <Input
                id="manual-slack-handle"
                value={slackHandle}
                onChange={(e) => setSlackHandle(e.target.value)}
                placeholder="ujjwal"
                className="font-mono text-xs"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving || !slackUserId.trim()}>
                {isSaving ? "Saving..." : "Save Link"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
