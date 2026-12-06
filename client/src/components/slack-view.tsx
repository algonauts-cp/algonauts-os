import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Hash,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  Users,
  Webhook,
} from "lucide-react"
import { SearchableMemberPicker } from "@/components/searchable-member-picker"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import { SlackPingDialog } from "@/components/slack-ping-dialog"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { PageHeader, SegmentedTabs } from "@/components/ui/page-header"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  ApiError,
  type AuthUser,
  broadcastToSlackChannels,
  createSlackTemplate,
  createSlackWorkspace,
  deleteSlackChannel,
  deleteSlackTemplate,
  deleteSlackWorkspace,
  discoverRemoteSlackChannels,
  listSlackDispatchLogs,
  listSlackPingTargets,
  listSlackTemplates,
  listSlackWorkspaces,
  type RemoteSlackChannel,
  type SlackBroadcastResult,
  type SlackDispatchLogRecord,
  type SlackPingTargetMember,
  type SlackSyncSummary,
  type SlackTemplateRecord,
  type SlackWorkspaceKind,
  type SlackWorkspaceRecord,
  syncSlackIdentities,
  updateSlackWorkspace,
  upsertSlackChannel,
} from "@/lib/api"
import { canSendSlackPing } from "@/lib/roles"

type SlackSubTab =
  | "broadcast"
  | "templates"
  | "direct-ping"
  | "workspaces"
  | "sync"

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return date.toLocaleString([], {
    dateStyle: "short",
    timeStyle: "short",
  })
}

function WorkspaceFormDialog({
  open,
  onOpenChange,
  editingWorkspace,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingWorkspace: SlackWorkspaceRecord | null
  onSaved: () => void
}) {
  const [name, setName] = useState(editingWorkspace?.name ?? "")
  const [kind, setKind] = useState<SlackWorkspaceKind>(
    editingWorkspace?.kind ?? "YEAR_BATCH",
  )
  const [botToken, setBotToken] = useState("")
  const [clearToken, setClearToken] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setError(null)
    try {
      if (editingWorkspace) {
        await updateSlackWorkspace(editingWorkspace.id, {
          name: name.trim(),
          kind,
          ...(clearToken
            ? { botToken: null }
            : botToken.trim()
              ? { botToken: botToken.trim() }
              : {}),
        })
      } else {
        await createSlackWorkspace({
          name: name.trim(),
          kind,
          botToken: botToken.trim() || null,
        })
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save workspace.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editingWorkspace
              ? "Configure Slack Workspace"
              : "Connect Slack Workspace"}
          </DialogTitle>
          <DialogDescription>
            Connect Algonauts or a student Year workspace. Bot Tokens are
            encrypted at rest; leave token empty for Webhook-only workspaces.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ws-name">Workspace Name</Label>
            <Input
              id="ws-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Algonauts / Year 1 / Year 2"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ws-kind">Workspace Type</Label>
            <Select
              value={kind}
              onValueChange={(value) => setKind(value as SlackWorkspaceKind)}
            >
              <SelectTrigger id="ws-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="CLUB">Club Workspace (Algonauts)</SelectItem>
                <SelectItem value="YEAR_BATCH">
                  Student Year Workspace
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ws-token">
              Bot User OAuth Token (optional, verified on save)
            </Label>
            <Input
              id="ws-token"
              type="password"
              disabled={clearToken}
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder={
                editingWorkspace?.hasBotToken
                  ? "Leave blank to keep existing token"
                  : "xoxb-..."
              }
              className="font-mono text-xs"
            />
          </div>

          {editingWorkspace?.hasBotToken && (
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={clearToken}
                onChange={(e) => setClearToken(e.target.checked)}
                className="size-3.5 accent-foreground"
              />
              <span>Remove stored Bot Token</span>
            </label>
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
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Verifying..." : "Save Workspace"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ChannelFormDialog({
  open,
  onOpenChange,
  workspace,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspace: SlackWorkspaceRecord
  onSaved: () => void
}) {
  const [name, setName] = useState("")
  const [slackChannelId, setSlackChannelId] = useState("")
  const [webhookUrl, setWebhookUrl] = useState("")
  const [purpose, setPurpose] = useState("")
  const [isAuditChannel, setIsAuditChannel] = useState(false)
  const [remoteChannels, setRemoteChannels] = useState<RemoteSlackChannel[]>([])
  const [isFetchingRemote, setIsFetchingRemote] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFetchChannels = async () => {
    setIsFetchingRemote(true)
    setError(null)
    try {
      const res = await discoverRemoteSlackChannels(workspace.id)
      setRemoteChannels(res.channels)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not fetch channels.",
      )
    } finally {
      setIsFetchingRemote(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setError(null)
    try {
      await upsertSlackChannel(workspace.id, {
        name: name.trim(),
        slackChannelId: slackChannelId.trim() || null,
        webhookUrl: webhookUrl.trim() || null,
        purpose: purpose.trim() || null,
        isAuditChannel,
      })
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save channel.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Channel to {workspace.name}</DialogTitle>
          <DialogDescription>
            Provide a Slack Channel ID (requires Bot Token) or an Incoming
            Webhook URL.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <AiAutofillBar
            formKey="slack_channel"
            getCurrentValues={() => ({
              name,
              slackChannelId,
              webhookUrl,
              purpose,
            })}
            onApply={(fields) => {
              if (typeof fields.name === "string") setName(fields.name)
              if (typeof fields.slackChannelId === "string")
                setSlackChannelId(fields.slackChannelId)
              if (typeof fields.webhookUrl === "string")
                setWebhookUrl(fields.webhookUrl)
              if (typeof fields.purpose === "string") setPurpose(fields.purpose)
            }}
            placeholder="Paste channel name, Slack Channel ID (C0...), or webhook URL..."
          />
          {workspace.hasBotToken && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  Discover channels from Slack
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isFetchingRemote}
                  onClick={() => void handleFetchChannels()}
                  className="h-7 gap-1.5 font-mono text-xs"
                >
                  <RefreshCw
                    className={`size-3 ${isFetchingRemote ? "animate-spin" : ""}`}
                  />
                  <span>Fetch Channels</span>
                </Button>
              </div>

              {remoteChannels.length > 0 && (
                <Select
                  onValueChange={(channelId) => {
                    const found = remoteChannels.find(
                      (c) => c.id === channelId,
                    )
                    if (found) {
                      setName(found.name)
                      setSlackChannelId(found.id)
                    }
                  }}
                >
                  <SelectTrigger className="w-full text-xs">
                    <SelectValue placeholder="Pick a Slack channel..." />
                  </SelectTrigger>
                  <SelectContent>
                    {remoteChannels.map((ch) => (
                      <SelectItem key={ch.id} value={ch.id}>
                        #{ch.name} ({ch.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ch-name">Channel Name</Label>
              <Input
                id="ch-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="announcements"
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ch-id">Slack Channel ID</Label>
              <Input
                id="ch-id"
                value={slackChannelId}
                onChange={(e) => setSlackChannelId(e.target.value)}
                placeholder="C01234567"
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ch-webhook">
              Incoming Webhook URL (optional fallback)
            </Label>
            <Input
              id="ch-webhook"
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ch-purpose">Purpose (optional)</Label>
            <Input
              id="ch-purpose"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Contest announcements / Admin audit"
            />
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs">
            <input
              type="checkbox"
              checked={isAuditChannel}
              onChange={(e) => setIsAuditChannel(e.target.checked)}
              className="size-3.5 accent-foreground"
            />
            <span>
              Send Admin audit alerts here (e.g. delegated team changes)
            </span>
          </label>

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
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : "Save Channel"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function SlackView({ actor }: { actor: AuthUser }) {
  const canBroadcast =
    actor.isAdmin || actor.permissions.includes("slack:broadcast")
  const canDirectPing = canSendSlackPing(actor)
  const canViewWorkspaces =
    actor.isAdmin || actor.permissions.includes("view:slack") || canBroadcast

  const [subTab, setSubTab] = useState<SlackSubTab>(() =>
    canBroadcast ? "broadcast" : canDirectPing ? "direct-ping" : "workspaces",
  )
  const [workspaces, setWorkspaces] = useState<SlackWorkspaceRecord[]>([])
  const [templates, setTemplates] = useState<SlackTemplateRecord[]>([])
  const [logs, setLogs] = useState<SlackDispatchLogRecord[]>([])
  const [pingTargets, setPingTargets] = useState<SlackPingTargetMember[]>([])
  const [selectedTargetId, setSelectedTargetId] = useState("")
  const [pingDialogOpen, setPingDialogOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([])
  const [title, setTitle] = useState("")
  const [message, setMessage] = useState("")
  const [linkUrl, setLinkUrl] = useState("")
  const [isBroadcasting, setIsBroadcasting] = useState(false)
  const [broadcastResult, setBroadcastResult] =
    useState<SlackBroadcastResult | null>(null)
  const broadcastTextareaRef = useRef<HTMLTextAreaElement | null>(null)

  const [tplName, setTplName] = useState("")
  const [tplTitle, setTplTitle] = useState("")
  const [tplMessage, setTplMessage] = useState("")
  const [tplLinkUrl, setTplLinkUrl] = useState("")
  const [creatingTpl, setCreatingTpl] = useState(false)

  const [wsDialogOpen, setWsDialogOpen] = useState(false)
  const [editingWs, setEditingWs] = useState<SlackWorkspaceRecord | null>(null)
  const [channelDialogWs, setChannelDialogWs] =
    useState<SlackWorkspaceRecord | null>(null)

  const [isSyncing, setIsSyncing] = useState(false)
  const [syncResult, setSyncResult] = useState<SlackSyncSummary | null>(null)
  const [confirmBroadcastOpen, setConfirmBroadcastOpen] = useState(false)
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(
    null,
  )
  const [confirmDeleteWs, setConfirmDeleteWs] =
    useState<SlackWorkspaceRecord | null>(null)
  const [confirmDeleteChannel, setConfirmDeleteChannel] = useState<{
    id: string
    name: string
  } | null>(null)
  const [busyDeleteKey, setBusyDeleteKey] = useState<string | null>(null)

  const reload = useCallback(() => {
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      canViewWorkspaces
        ? listSlackWorkspaces(controller.signal)
        : Promise.resolve({ workspaces: [] }),
      canViewWorkspaces || canBroadcast
        ? listSlackTemplates(controller.signal)
        : Promise.resolve({ templates: [] }),
      actor.isAdmin
        ? listSlackDispatchLogs(60, controller.signal)
        : Promise.resolve({ logs: [] }),
      canDirectPing
        ? listSlackPingTargets(controller.signal)
        : Promise.resolve({ targets: [] }),
    ])
      .then(([wsRes, tplRes, logsRes, targetsRes]) => {
        if (!controller.signal.aborted) {
          setWorkspaces(wsRes.workspaces)
          setTemplates(tplRes.templates)
          setLogs(logsRes.logs)
          setPingTargets(targetsRes.targets)
          setError(null)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Failed to load Slack configuration.",
          )
          setLoading(false)
        }
      })

    return () => {
      controller.abort()
    }
  }, [actor.isAdmin, canBroadcast, canDirectPing, canViewWorkspaces, refreshTick])

  const selectedPingTarget =
    pingTargets.find((target) => target.id === selectedTargetId) ?? null
  const dmReadyTargets = pingTargets.filter((target) =>
    target.slackIdentities.some((identity) => identity.canDm),
  )

  const activeWorkspaces = workspaces.filter((ws) => ws.isActive)
  const allActiveChannelIds = activeWorkspaces.flatMap((ws) =>
    ws.channels.filter((ch) => ch.isActive).map((ch) => ch.id),
  )
  const yearBatchChannelIds = activeWorkspaces
    .filter((ws) => ws.kind === "YEAR_BATCH")
    .flatMap((ws) => ws.channels.filter((ch) => ch.isActive).map((ch) => ch.id))

  const toggleChannelSelection = (channelId: string) => {
    setSelectedChannelIds((prev) =>
      prev.includes(channelId)
        ? prev.filter((id) => id !== channelId)
        : [...prev, channelId],
    )
  }

  const executeBroadcast = async () => {
    if (selectedChannelIds.length === 0) {
      return
    }
    setIsBroadcasting(true)
    setError(null)
    setBroadcastResult(null)
    try {
      const res = await broadcastToSlackChannels({
        channelIds: selectedChannelIds,
        title: title.trim(),
        message: message.trim(),
        linkUrl: linkUrl.trim() || null,
      })
      setBroadcastResult(res)
      setConfirmBroadcastOpen(false)
      if (res.sentCount > 0) {
        setTitle("")
        setMessage("")
        setLinkUrl("")
      }
      reload()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Broadcast failed.")
    } finally {
      setIsBroadcasting(false)
    }
  }

  const handleBroadcast = (e: FormEvent) => {
    e.preventDefault()
    if (selectedChannelIds.length === 0 || !title.trim() || !message.trim()) {
      return
    }
    setConfirmBroadcastOpen(true)
  }

  const handleApplyTemplate = (tpl: SlackTemplateRecord) => {
    setTitle(tpl.title)
    setMessage(tpl.message)
    setLinkUrl(tpl.linkUrl ?? "")
    setBroadcastResult(null)
    setSubTab("broadcast")
  }

  const insertIntoText = (
    current: string,
    token: string,
    setter: (next: string) => void,
    textarea?: HTMLTextAreaElement | null,
  ) => {
    if (textarea) {
      const start = textarea.selectionStart ?? current.length
      const end = textarea.selectionEnd ?? current.length
      const before = current.slice(0, start)
      const after = current.slice(end)
      const needsLeadingSpace =
        before.length > 0 && !/\s$/.test(before) ? " " : ""
      const needsTrailingSpace =
        after.length > 0 && !/^\s/.test(after) ? " " : after.length === 0 ? " " : ""
      const inserted = `${needsLeadingSpace}${token}${needsTrailingSpace}`
      const next = `${before}${inserted}${after}`
      setter(next)
      const nextCursor = start + inserted.length
      requestAnimationFrame(() => {
        textarea.focus()
        textarea.setSelectionRange(nextCursor, nextCursor)
      })
      return
    }
    const prefix =
      current.length > 0 && !/\s$/.test(current) ? `${current} ` : current
    setter(`${prefix}${token} `)
  }

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault()
    setCreatingTpl(true)
    setError(null)
    try {
      const res = await createSlackTemplate({
        name: tplName.trim(),
        title: tplTitle.trim(),
        message: tplMessage.trim(),
        linkUrl: tplLinkUrl.trim() || null,
      })
      setTemplates(res.templates)
      setTplName("")
      setTplTitle("")
      setTplMessage("")
      setTplLinkUrl("")
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save Slack template.",
      )
    } finally {
      setCreatingTpl(false)
    }
  }

  const handleDeleteTemplate = async (templateId: string) => {
    setBusyDeleteKey(`tpl:${templateId}`)
    setError(null)
    try {
      const res = await deleteSlackTemplate(templateId)
      setTemplates(res.templates)
      setConfirmDeleteTplId(null)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not delete Slack template.",
      )
    } finally {
      setBusyDeleteKey(null)
    }
  }

  const handleSyncAll = async () => {
    setIsSyncing(true)
    setError(null)
    setSyncResult(null)
    try {
      const res = await syncSlackIdentities()
      setSyncResult(res)
      reload()
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not sync member Slack identities.",
      )
    } finally {
      setIsSyncing(false)
    }
  }

  const handleDeleteWorkspace = async (ws: SlackWorkspaceRecord) => {
    setBusyDeleteKey(`ws:${ws.id}`)
    setError(null)
    try {
      await deleteSlackWorkspace(ws.id)
      setConfirmDeleteWs(null)
      reload()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not delete workspace.",
      )
    } finally {
      setBusyDeleteKey(null)
    }
  }

  const handleDeleteChannel = async (channelId: string) => {
    setBusyDeleteKey(`ch:${channelId}`)
    setError(null)
    try {
      await deleteSlackChannel(channelId)
      setConfirmDeleteChannel(null)
      reload()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not delete channel.",
      )
    } finally {
      setBusyDeleteKey(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Multi-Workspace Automation"
        liveDot={workspaces.length > 0}
        title="Slack Hub"
        description="Connect Algonauts and all 4 Year Slack workspaces for broadcasts, direct member pings, and delegated audit alerts."
        actions={
          <SegmentedTabs<SlackSubTab>
            value={subTab}
            onChange={setSubTab}
            items={[
              ...(canBroadcast
                ? [
                    {
                      id: "broadcast" as const,
                      label: "Broadcast",
                      icon: <Megaphone className="size-3.5" />,
                    },
                    {
                      id: "templates" as const,
                      label: "Templates",
                      icon: <FileText className="size-3.5" />,
                      count: templates.length,
                    },
                  ]
                : []),
              ...(canDirectPing
                ? [
                    {
                      id: "direct-ping" as const,
                      label: "Direct Ping",
                      icon: <Send className="size-3.5" />,
                    },
                  ]
                : []),
              ...(canViewWorkspaces
                ? [
                    {
                      id: "workspaces" as const,
                      label: "Workspaces",
                      icon: <Webhook className="size-3.5" />,
                      count: workspaces.length,
                    },
                  ]
                : []),
              ...(actor.isAdmin
                ? [
                    {
                      id: "sync" as const,
                      label: "Sync & Logs",
                      icon: <Users className="size-3.5" />,
                    },
                  ]
                : []),
            ]}
          />
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={reload}
          >
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center font-mono text-xs text-muted-foreground">
          Loading Slack workspaces...
        </div>
      ) : subTab === "broadcast" && canBroadcast ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-2">
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-sm font-medium">
                Target Channels
              </CardTitle>
              <CardDescription className="text-xs">
                Select one or more channels across connected workspaces.
              </CardDescription>
              <div className="flex flex-wrap gap-1.5 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={allActiveChannelIds.length === 0}
                  onClick={() => setSelectedChannelIds(allActiveChannelIds)}
                >
                  Select All
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={yearBatchChannelIds.length === 0}
                  onClick={() => setSelectedChannelIds(yearBatchChannelIds)}
                >
                  All Year Workspaces
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={selectedChannelIds.length === 0}
                  onClick={() => setSelectedChannelIds([])}
                >
                  Clear
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-4">
              {allActiveChannelIds.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No Slack channels configured yet.{" "}
                  {actor.isAdmin
                    ? "Switch to Workspaces to connect your workspaces and channels."
                    : "Ask a Super Admin to connect channels."}
                </p>
              ) : (
                activeWorkspaces
                  .filter((ws) => ws.channels.some((c) => c.isActive))
                  .map((ws) => (
                    <div key={ws.id} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">{ws.name}</span>
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          {ws.kind === "CLUB" ? "Club" : "Year"}
                        </Badge>
                      </div>
                      <div className="space-y-1.5">
                        {ws.channels
                          .filter((c) => c.isActive)
                          .map((ch) => {
                            const checked = selectedChannelIds.includes(ch.id)
                            return (
                              <label
                                key={ch.id}
                                className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors ${
                                  checked
                                    ? "border-foreground bg-muted/40"
                                    : "border-border hover:bg-muted/20"
                                }`}
                              >
                                <span className="flex items-center gap-2 font-mono">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      toggleChannelSelection(ch.id)
                                    }
                                    className="size-3.5 accent-foreground"
                                  />
                                  <span>#{ch.name}</span>
                                </span>
                                {ch.purpose && (
                                  <span className="truncate pl-2 text-[11px] text-muted-foreground">
                                    {ch.purpose}
                                  </span>
                                )}
                              </label>
                            )
                          })}
                      </div>
                    </div>
                  ))
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-3">
            <CardHeader className="border-b border-border/70 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-medium">
                    Compose Announcement
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Sends formatted text and optional link directly to selected
                    Slack channels.
                  </CardDescription>
                </div>

                {templates.length > 0 && (
                  <Select
                    onValueChange={(tplId) => {
                      const tpl = templates.find((t) => t.id === tplId)
                      if (tpl) handleApplyTemplate(tpl)
                    }}
                  >
                    <SelectTrigger className="w-52 text-xs">
                      <SelectValue placeholder="Load Slack template..." />
                    </SelectTrigger>
                    <SelectContent>
                      {templates.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </CardHeader>

            <form onSubmit={(e) => void handleBroadcast(e)}>
              <CardContent className="space-y-4 py-5">
                <AiAutofillBar
                  formKey="slack_broadcast"
                  getCurrentValues={() => ({ title, message, linkUrl })}
                  onApply={(fields) => {
                    if (typeof fields.title === "string") setTitle(fields.title)
                    if (typeof fields.message === "string")
                      setMessage(fields.message)
                    if (typeof fields.linkUrl === "string")
                      setLinkUrl(fields.linkUrl)
                  }}
                  placeholder="Describe the Slack announcement (supports @channel, @here, @[Member])..."
                />
                <div className="space-y-1.5">
                  <Label htmlFor="bc-title">Title</Label>
                  <Input
                    id="bc-title"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Codeforces Contest Reminder · Tonight 8:00 PM"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="bc-message">Message</Label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["@channel", "@here", "@everyone"] as const).map(
                        (token) => (
                          <button
                            key={token}
                            type="button"
                            onClick={() =>
                              insertIntoText(
                                message,
                                token,
                                setMessage,
                                broadcastTextareaRef.current,
                              )
                            }
                            className="rounded-md border border-border/80 bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-foreground transition-colors hover:border-foreground/30 hover:bg-muted"
                          >
                            {token}
                          </button>
                        ),
                      )}
                      {pingTargets.length > 0 && (
                        <Select
                          value=""
                          onValueChange={(targetId) => {
                            const member = pingTargets.find(
                              (m) => m.id === targetId,
                            )
                            if (member) {
                              insertIntoText(
                                message,
                                `@[${member.name}]`,
                                setMessage,
                                broadcastTextareaRef.current,
                              )
                            }
                          }}
                        >
                          <SelectTrigger className="h-6 w-40 px-2 font-mono text-[11px]">
                            <SelectValue placeholder="@mention member..." />
                          </SelectTrigger>
                          <SelectContent>
                            {pingTargets.map((member) => (
                              <SelectItem key={member.id} value={member.id}>
                                {member.name}
                                {member.slackIdentities.length > 0
                                  ? ` · @${member.slackIdentities[0].workspaceName}`
                                  : " (unsynced)"}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>
                  <textarea
                    ref={broadcastTextareaRef}
                    id="bc-message"
                    required
                    rows={5}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Hey @channel — Div. 2 Round starts at 8:05 PM sharp. Ping @[Ujjwal Jain] if you need help."
                    className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                  <p className="font-mono text-[10px] text-muted-foreground">
                    Supports real Slack mentions: <code className="text-foreground">@channel</code>,{" "}
                    <code className="text-foreground">@here</code>,{" "}
                    <code className="text-foreground">@everyone</code>, and synced{" "}
                    <code className="text-foreground">@[Member Name]</code> /{" "}
                    <code className="text-foreground">@handle</code>.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="bc-link">Action URL (optional)</Label>
                  <Input
                    id="bc-link"
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://codeforces.com/contests"
                    className="font-mono text-xs"
                  />
                </div>

                {broadcastResult && (
                  <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
                    <div className="flex items-center gap-2 font-medium">
                      <CheckCircle2 className="size-4 shrink-0" />
                      <span>
                        Delivered to {broadcastResult.sentCount} channel(s)
                        {broadcastResult.failedCount > 0
                          ? ` · ${broadcastResult.failedCount} failed`
                          : ""}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {broadcastResult.results.map((r) => (
                        <div
                          key={r.channelId}
                          className="flex items-center justify-between font-mono text-[11px]"
                        >
                          <span>
                            {r.workspaceName} / #{r.channelName}
                          </span>
                          <Badge
                            variant={
                              r.status === "sent" ? "outline" : "destructive"
                            }
                            className="font-mono text-[10px]"
                          >
                            {r.status === "sent"
                              ? "Sent"
                              : (r.error ?? "Failed")}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>

              <CardFooter className="justify-between border-t border-border/70 py-3">
                <span className="font-mono text-xs text-muted-foreground">
                  {selectedChannelIds.length} channel(s) selected
                </span>
                <Button
                  type="submit"
                  disabled={
                    isBroadcasting ||
                    selectedChannelIds.length === 0 ||
                    !title.trim() ||
                    !message.trim()
                  }
                >
                  {isBroadcasting ? "Sending..." : "Broadcast to Slack"}
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      ) : subTab === "templates" && canBroadcast ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-sm font-medium">
                Reusable Slack Templates
              </CardTitle>
              <CardDescription className="text-xs">
                Built-in club presets and custom Slack announcements saved by
                officers.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border/70 pt-2">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-wrap items-start justify-between gap-3 py-3.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-medium">{tpl.name}</p>
                      <Badge
                        variant={tpl.isBuiltIn ? "secondary" : "outline"}
                        className="font-mono text-[10px]"
                      >
                        {tpl.isBuiltIn ? "Starter" : "Custom"}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      Title: {tpl.title}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleApplyTemplate(tpl)}
                    >
                      Use Template
                    </Button>
                    {!tpl.isBuiltIn && (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={busyDeleteKey === `tpl:${tpl.id}`}
                        onClick={() => setConfirmDeleteTplId(tpl.id)}
                        title="Delete Slack template"
                        aria-label={`Delete Slack template ${tpl.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-sm font-medium">
                Save New Slack Template
              </CardTitle>
              <CardDescription className="text-xs">
                Save reusable Slack `mrkdwn` announcements for repeated drives.
              </CardDescription>
            </CardHeader>
            <form onSubmit={(e) => void handleCreateTemplate(e)}>
              <CardContent className="space-y-3 pt-4">
                <AiAutofillBar
                  formKey="slack_template"
                  getCurrentValues={() => ({
                    name: tplName,
                    title: tplTitle,
                    message: tplMessage,
                    linkUrl: tplLinkUrl,
                  })}
                  onApply={(fields) => {
                    if (typeof fields.name === "string") setTplName(fields.name)
                    if (typeof fields.title === "string") setTplTitle(fields.title)
                    if (typeof fields.message === "string")
                      setTplMessage(fields.message)
                    if (typeof fields.linkUrl === "string")
                      setTplLinkUrl(fields.linkUrl)
                  }}
                  placeholder="Describe reusable Slack template (supports @channel & @[Member])..."
                />
                <div className="space-y-1">
                  <Label htmlFor="slack-tpl-name" className="text-xs">
                    Template Name
                  </Label>
                  <Input
                    id="slack-tpl-name"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Hackathon Night Briefing"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="slack-tpl-title" className="text-xs">
                    Announcement Title
                  </Label>
                  <Input
                    id="slack-tpl-title"
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                    placeholder="🚀 Hackathon Kickoff — Room 301"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Label htmlFor="slack-tpl-message" className="text-xs">
                      Slack Message (`mrkdwn`)
                    </Label>
                    <div className="flex items-center gap-1">
                      {(["@channel", "@here", "@everyone"] as const).map(
                        (token) => (
                          <button
                            key={token}
                            type="button"
                            onClick={() =>
                              insertIntoText(tplMessage, token, setTplMessage)
                            }
                            className="rounded border border-border/80 bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:bg-muted"
                          >
                            {token}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                  <textarea
                    id="slack-tpl-message"
                    rows={6}
                    value={tplMessage}
                    onChange={(e) => setTplMessage(e.target.value)}
                    placeholder="Hey team! Reporting starts at 5:00 PM..."
                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="slack-tpl-link" className="text-xs">
                    Default Action URL (optional)
                  </Label>
                  <Input
                    id="slack-tpl-link"
                    type="url"
                    value={tplLinkUrl}
                    onChange={(e) => setTplLinkUrl(e.target.value)}
                    placeholder="https://algonauts-os.onrender.com"
                    className="font-mono text-xs"
                  />
                </div>
              </CardContent>
              <CardFooter className="justify-end border-t border-border/70 pt-4">
                <Button type="submit" disabled={creatingTpl} className="gap-1.5">
                  <Plus className="size-3.5" />
                  <span>{creatingTpl ? "Saving..." : "Save Template"}</span>
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      ) : subTab === "direct-ping" && canDirectPing ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-sm font-medium">
                Direct Member Slack Ping
              </CardTitle>
              <CardDescription className="text-xs">
                Find any club member and send an audited Slack DM via their
                linked workspace bot.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <SearchableMemberPicker
                label="Target Club Member"
                members={pingTargets}
                value={selectedTargetId}
                onChange={setSelectedTargetId}
                placeholder="Search member by name, email, batch, or year..."
              />

              {selectedPingTarget ? (
                <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">
                        {selectedPingTarget.name}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {selectedPingTarget.email}
                        {selectedPingTarget.graduationYear
                          ? ` · Class of ${selectedPingTarget.graduationYear}`
                          : ""}
                        {selectedPingTarget.batch
                          ? ` (${selectedPingTarget.batch})`
                          : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => setPingDialogOpen(true)}
                    >
                      <Send className="size-3.5" />
                      <span>Compose Slack DM</span>
                    </Button>
                  </div>

                  {selectedPingTarget.slackIdentities.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedPingTarget.slackIdentities.map((identity) => (
                        <Badge
                          key={identity.id}
                          variant={identity.canDm ? "outline" : "secondary"}
                          className="font-mono text-[11px]"
                        >
                          {identity.workspaceName} ·{" "}
                          {identity.slackHandle
                            ? `@${identity.slackHandle}`
                            : identity.slackUserId}
                          {identity.canDm ? " (DM Ready)" : " (Webhook Only)"}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                      No Slack identity linked yet for this member. Sync
                      directory under Sync &amp; Logs or open the composer to
                      link a Slack Member ID manually.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Select a member above to inspect their linked Slack workspaces
                  and compose a direct message.
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="border-b border-border/70 pb-4">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-medium">
                  DM-Ready Directory
                </CardTitle>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {dmReadyTargets.length} / {pingTargets.length}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Members with an active Bot Token identity for direct DMs.
              </CardDescription>
            </CardHeader>
            <CardContent className="max-h-96 overflow-y-auto pt-4">
              {dmReadyTargets.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No members currently have a DM-ready Slack identity. Add a Bot
                  Token to a workspace and sync member identities to unlock
                  1-click DMs.
                </p>
              ) : (
                <div className="divide-y divide-border/70">
                  {dmReadyTargets.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => {
                        setSelectedTargetId(member.id)
                        setPingDialogOpen(true)
                      }}
                      className="flex w-full items-center justify-between gap-2 py-2.5 text-left transition-colors hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">
                          {member.name}
                        </p>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {member.slackIdentities
                            .filter((i) => i.canDm)
                            .map((i) => i.workspaceName)
                            .join(", ")}
                        </p>
                      </div>
                      <Send className="size-3.5 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : subTab === "workspaces" && canViewWorkspaces ? (
        <div className="space-y-4">
          {actor.isAdmin && (
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => {
                  setEditingWs(null)
                  setWsDialogOpen(true)
                }}
                className="gap-1.5"
              >
                <Plus className="size-4" />
                <span>Connect Workspace</span>
              </Button>
            </div>
          )}

          {workspaces.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center space-y-1.5">
                <p className="text-sm font-medium">No Slack workspaces yet</p>
                <p className="text-xs text-muted-foreground">
                  Connect Algonauts and your 4 Year workspaces with Bot Tokens
                  or Incoming Webhooks.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {workspaces.map((ws) => (
                <Card key={ws.id}>
                  <CardHeader className="border-b border-border/70 pb-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-base">{ws.name}</CardTitle>
                          <Badge variant="outline" className="font-mono">
                            {ws.kind === "CLUB" ? "Club" : "Year Batch"}
                          </Badge>
                          <Badge
                            variant={ws.hasBotToken ? "default" : "secondary"}
                            className="font-mono text-[11px]"
                          >
                            {ws.hasBotToken ? "Bot Connected" : "Webhook Only"}
                          </Badge>
                        </div>
                        <CardDescription className="font-mono text-[11px]">
                          {ws.slackTeamId
                            ? `team: ${ws.slackTeamId} · `
                            : ""}
                          {ws.identityCount} linked member(s)
                        </CardDescription>
                      </div>

                      {actor.isAdmin && (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setChannelDialogWs(ws)}
                            className="h-7 gap-1 px-2 text-xs"
                          >
                            <Plus className="size-3" />
                            <span>Channel</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingWs(ws)
                              setWsDialogOpen(true)
                            }}
                            className="h-7 px-2 text-xs"
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            title="Delete workspace"
                            aria-label={`Delete workspace ${ws.name}`}
                            disabled={busyDeleteKey === `ws:${ws.id}`}
                            onClick={() => setConfirmDeleteWs(ws)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent className="pt-4">
                    {ws.channels.length === 0 ? (
                      <p className="font-mono text-xs text-muted-foreground">
                        No channels added yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-border/70 rounded-lg border border-border">
                        {ws.channels.map((ch) => (
                          <div
                            key={ch.id}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <Hash className="size-3 text-muted-foreground" />
                                <span className="font-mono font-medium">
                                  {ch.name}
                                </span>
                                {ch.isAuditChannel && (
                                  <Badge
                                    variant="default"
                                    className="gap-1 font-mono text-[10px]"
                                  >
                                    <ShieldAlert className="size-2.5" />
                                    Audit Alerts
                                  </Badge>
                                )}
                              </div>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {ch.slackChannelId
                                  ? `ID: ${ch.slackChannelId}`
                                  : "Webhook"}
                                {ch.purpose ? ` · ${ch.purpose}` : ""}
                              </p>
                            </div>
                            {actor.isAdmin && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title="Delete channel"
                                aria-label={`Delete channel ${ch.name}`}
                                disabled={busyDeleteKey === `ch:${ch.id}`}
                                onClick={() =>
                                  setConfirmDeleteChannel({
                                    id: ch.id,
                                    name: ch.name,
                                  })
                                }
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-sm font-medium">
                    Sync Member Slack IDs
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Scans all connected bot workspaces using members&apos;{" "}
                    <code className="font-mono">@adypu.edu.in</code> emails to
                    link workspace-specific Slack User IDs.
                  </CardDescription>
                </div>

                <Button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void handleSyncAll()}
                  className="gap-1.5"
                >
                  <RefreshCw
                    className={`size-4 ${isSyncing ? "animate-spin" : ""}`}
                  />
                  <span>
                    {isSyncing ? "Syncing..." : "Sync All Members"}
                  </span>
                </Button>
              </div>
            </CardHeader>

            {syncResult && (
              <CardContent className="pt-4 space-y-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="font-mono">
                    {syncResult.usersScanned} member(s) scanned
                  </Badge>
                  <Badge variant="outline" className="font-mono">
                    {syncResult.workspacesScanned} workspace(s)
                  </Badge>
                  <Badge variant="default" className="font-mono">
                    {syncResult.linkedCount} linked/updated
                  </Badge>
                </div>
                {syncResult.errors.length > 0 && (
                  <p className="font-mono text-[11px] text-destructive">
                    {syncResult.errors.length} lookup error(s) — first:{" "}
                    {syncResult.errors[0].workspace}:{" "}
                    {syncResult.errors[0].error}
                  </p>
                )}
              </CardContent>
            )}
          </Card>

          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-sm font-medium">
                Recent Slack Dispatches
              </CardTitle>
              <CardDescription className="text-xs">
                Delivery history for broadcasts, direct pings, and audit alerts.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-0">
              {logs.length === 0 ? (
                <div className="p-8 text-center font-mono text-xs text-muted-foreground">
                  No Slack messages dispatched yet.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="px-4">When</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Target</TableHead>
                      <TableHead className="px-4">Message</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="px-4 font-mono text-xs text-muted-foreground whitespace-nowrap">
                          {formatTime(log.createdAt)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {log.kind}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              log.status === "SENT" ? "default" : "destructive"
                            }
                            className="font-mono text-[11px]"
                          >
                            {log.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {log.workspace?.name ?? "—"}
                          {log.channel ? ` / #${log.channel.name}` : ""}
                          {log.target ? ` → ${log.target.name}` : ""}
                        </TableCell>
                        <TableCell className="px-4 text-xs max-w-xs truncate">
                          {log.errorMessage ? (
                            <span className="text-destructive font-mono">
                              {log.errorMessage}
                            </span>
                          ) : (
                            log.messagePreview
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {wsDialogOpen && (
        <WorkspaceFormDialog
          key={editingWs?.id ?? "new-ws"}
          open={wsDialogOpen}
          onOpenChange={setWsDialogOpen}
          editingWorkspace={editingWs}
          onSaved={reload}
        />
      )}

      {channelDialogWs && (
        <ChannelFormDialog
          key={channelDialogWs.id}
          open={Boolean(channelDialogWs)}
          onOpenChange={(open) => {
            if (!open) {
              setChannelDialogWs(null)
            }
          }}
          workspace={channelDialogWs}
          onSaved={reload}
        />
      )}

      {selectedPingTarget && (
        <SlackPingDialog
          open={pingDialogOpen}
          onOpenChange={(open) => {
            setPingDialogOpen(open)
            if (!open) {
              reload()
            }
          }}
          targetUserId={selectedPingTarget.id}
          targetName={selectedPingTarget.name}
          targetEmail={selectedPingTarget.email}
          identities={selectedPingTarget.slackIdentities}
          defaultLinkUrl={
            typeof window !== "undefined" ? window.location.origin : null
          }
        />
      )}

      <ConfirmActionDialog
        open={confirmBroadcastOpen}
        onOpenChange={setConfirmBroadcastOpen}
        title="Confirm Slack Broadcast"
        destructive={false}
        description={`Post "${title.trim()}" across ${selectedChannelIds.length} selected Slack channel(s)? Mentions (@channel / @here) will notify channel subscribers.`}
        confirmLabel="Broadcast Now"
        busy={isBroadcasting}
        onConfirm={executeBroadcast}
      />

      <ConfirmActionDialog
        open={Boolean(confirmDeleteTplId)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteTplId(null)
        }}
        title="Delete Slack Template"
        description="Delete this saved Slack announcement template?"
        confirmLabel="Delete Template"
        busy={Boolean(
          confirmDeleteTplId && busyDeleteKey === `tpl:${confirmDeleteTplId}`,
        )}
        onConfirm={() => {
          if (confirmDeleteTplId) {
            return handleDeleteTemplate(confirmDeleteTplId)
          }
        }}
      />

      <ConfirmActionDialog
        open={Boolean(confirmDeleteWs)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteWs(null)
        }}
        title="Delete Slack Workspace"
        description={
          confirmDeleteWs
            ? `Disconnect "${confirmDeleteWs.name}" and delete its configured channels and synced member mappings?`
            : ""
        }
        confirmLabel="Delete Workspace"
        busy={Boolean(
          confirmDeleteWs && busyDeleteKey === `ws:${confirmDeleteWs.id}`,
        )}
        onConfirm={() => {
          if (confirmDeleteWs) {
            return handleDeleteWorkspace(confirmDeleteWs)
          }
        }}
      />

      <ConfirmActionDialog
        open={Boolean(confirmDeleteChannel)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteChannel(null)
        }}
        title="Delete Slack Channel"
        description={
          confirmDeleteChannel
            ? `Remove #${confirmDeleteChannel.name} from Slack Hub broadcast targets?`
            : ""
        }
        confirmLabel="Delete Channel"
        busy={Boolean(
          confirmDeleteChannel &&
            busyDeleteKey === `ch:${confirmDeleteChannel.id}`,
        )}
        onConfirm={() => {
          if (confirmDeleteChannel) {
            return handleDeleteChannel(confirmDeleteChannel.id)
          }
        }}
      />
    </div>
  )
}
