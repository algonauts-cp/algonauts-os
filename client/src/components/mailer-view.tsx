import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  LivePulseDot,
  PageHeader,
  SegmentedTabs,
} from "@/components/ui/page-header"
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
  createMailTemplate,
  deleteMailTemplate,
  disconnectGmailOAuth,
  getMailWorkspace,
  type MailAudienceFilterInput,
  type MailAudiencePreviewResponse,
  type MailAudienceScope,
  type MailProviderType,
  type MailTemplateRecord,
  type MailWorkspaceResponse,
  previewMailAudience,
  sendMailBlast,
  sendTestMail,
  startGmailOAuth,
  updateMailSettings,
} from "@/lib/api"

type MailSubTab = "compose" | "templates" | "logs-settings"

function MailTransportSettingsForm({
  settings,
  onSaved,
  onBanner,
}: {
  settings: MailWorkspaceResponse["settings"]
  onSaved: (next: MailWorkspaceResponse) => void
  onBanner: (banner: { type: "success" | "error"; message: string }) => void
}) {
  const [provider, setProvider] = useState<MailProviderType>(settings.provider)
  const [senderName, setSenderName] = useState(settings.senderName)
  const [senderEmail, setSenderEmail] = useState(settings.senderEmail)
  const [replyToEmail, setReplyToEmail] = useState(settings.replyToEmail ?? "")
  const [apiKey, setApiKey] = useState("")
  const [autoSendFormPasses, setAutoSendFormPasses] = useState(
    settings.autoSendFormPasses,
  )
  const [saving, setSaving] = useState(false)
  const [connectingGmail, setConnectingGmail] = useState(false)

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const next = await updateMailSettings({
        provider,
        senderName: senderName.trim(),
        senderEmail: senderEmail.trim(),
        replyToEmail: replyToEmail.trim() || null,
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        autoSendFormPasses,
      })
      setApiKey("")
      onSaved(next)
      onBanner({
        type: "success",
        message: `Updated Club Mailer transport (${next.settings.provider}).`,
      })
    } catch (err) {
      onBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not update mailer settings.",
      })
    } finally {
      setSaving(false)
    }
  }

  const handleConnectGmail = async () => {
    setConnectingGmail(true)
    try {
      const res = await startGmailOAuth()
      window.location.href = res.authUrl
    } catch (err) {
      onBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Could not launch Gmail OAuth.",
      })
      setConnectingGmail(false)
    }
  }

  const handleDisconnectGmail = async () => {
    setSaving(true)
    try {
      const next = await disconnectGmailOAuth()
      onSaved(next)
      onBanner({
        type: "success",
        message: "Disconnected Gmail account and reverted to Dry Run.",
      })
    } catch (err) {
      onBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to disconnect Gmail.",
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader className="border-b border-border/70 pb-4">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Settings className="size-4 text-muted-foreground" />
          Email Transport &amp; Automation Settings
        </CardTitle>
        <CardDescription className="text-xs">
          Send via Gmail API OAuth (`{settings.clubEmailHint}`), Brevo/Resend
          HTTPS APIs, or zero-key Dry-Run simulation.
        </CardDescription>
      </CardHeader>

      <form onSubmit={(e) => void handleSave(e)}>
        <CardContent className="space-y-4 pt-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Delivery Provider</Label>
              <Select
                value={provider}
                onValueChange={(v) => setProvider(v as MailProviderType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="DRY_RUN">
                    Dry Run (Zero Keys · Logs Only)
                  </SelectItem>
                  <SelectItem value="GMAIL_OAUTH">
                    Gmail REST OAuth ({settings.clubEmailHint})
                  </SelectItem>
                  <SelectItem value="BREVO">Brevo HTTPS API</SelectItem>
                  <SelectItem value="RESEND">Resend HTTPS API</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mail-sender-name" className="text-xs">
                Sender Display Name
              </Label>
              <Input
                id="mail-sender-name"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mail-sender-email" className="text-xs">
                From Email Address
              </Label>
              <Input
                id="mail-sender-email"
                type="email"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mail-reply-to" className="text-xs">
                Reply-To Email (Optional)
              </Label>
              <Input
                id="mail-reply-to"
                type="email"
                value={replyToEmail}
                onChange={(e) => setReplyToEmail(e.target.value)}
                placeholder="algonautscp@gmail.com"
              />
            </div>
          </div>

          {(provider === "BREVO" || provider === "RESEND") && (
            <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="mail-api-key" className="text-xs">
                  {provider === "BREVO" ? "Brevo API v3 Key" : "Resend API Key"}
                </Label>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {settings.hasApiKey ? "Key Stored (Encrypted)" : "No Key Stored"}
                </Badge>
              </div>
              <Input
                id="mail-api-key"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  settings.hasApiKey
                    ? "Leave blank to keep existing encrypted key"
                    : "Paste provider API key..."
                }
              />
            </div>
          )}

          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5 ${
              settings.gmailConnected
                ? "border-emerald-500/30 bg-emerald-500/[0.05]"
                : "border-border bg-muted/20"
            }`}
          >
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                {settings.gmailConnected && <LivePulseDot />}
                <p className="text-xs font-medium">
                  Gmail OAuth (`gmail.send` HTTPS)
                </p>
                {settings.gmailConnected && (
                  <Badge variant="emerald" className="font-mono text-[10px]">
                    CONNECTED
                  </Badge>
                )}
              </div>
              <p className="font-mono text-[11px] text-muted-foreground">
                {settings.gmailConnected
                  ? `Authenticated as ${settings.gmailAccountEmail}`
                  : settings.oauthConfigured
                    ? `Not connected · Callback: ${settings.gmailRedirectUri}`
                    : "Set GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET to enable Gmail OAuth"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {settings.gmailConnected ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void handleDisconnectGmail()}
                >
                  Disconnect Gmail
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!settings.oauthConfigured || connectingGmail}
                  onClick={() => void handleConnectGmail()}
                >
                  {connectingGmail ? "Redirecting..." : "Connect Gmail Account"}
                </Button>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={autoSendFormPasses}
              onChange={(e) => setAutoSendFormPasses(e.target.checked)}
              className="size-4 accent-foreground"
            />
            <span>
              Automatically send confirmation &amp; `ALG-XXX` Event Pass emails
              when students register via Forms or Registration Desk
            </span>
          </label>
        </CardContent>

        <CardFooter className="justify-end border-t border-border/70 pt-4">
          <Button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save Mail Settings"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}

export function MailerView({
  actor,
  initialBanner = null,
}: {
  actor: AuthUser
  initialBanner?: { type: "success" | "error"; message: string } | null
}) {
  const canSendMail = actor.isAdmin || actor.permissions.includes("mail:send")
  const [subTab, setSubTab] = useState<MailSubTab>("compose")
  const [workspace, setWorkspace] = useState<MailWorkspaceResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(initialBanner)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const [scope, setScope] = useState<MailAudienceScope>("ALL_ACTIVE_MEMBERS")
  const [graduationYear, setGraduationYear] = useState("ALL")
  const [batch, setBatch] = useState("ALL")
  const [departmentId, setDepartmentId] = useState("")
  const [eventId, setEventId] = useState("")
  const [checkinStatus, setCheckinStatus] = useState<
    "ALL" | "REGISTERED" | "CHECKED_IN"
  >("ALL")
  const [formId, setFormId] = useState("")
  const [customEmailsText, setCustomEmailsText] = useState("")
  const [memberEmailSearch, setMemberEmailSearch] = useState("")

  const [preview, setPreview] = useState<MailAudiencePreviewResponse | null>(
    null,
  )
  const [previewing, setPreviewing] = useState(false)

  const [subject, setSubject] = useState("")
  const [bodyMarkdown, setBodyMarkdown] = useState("")
  const [linkUrl, setLinkUrl] = useState("")
  const [testEmail, setTestEmail] = useState(actor.email)
  const [sendingBlast, setSendingBlast] = useState(false)
  const [sendingTest, setSendingTest] = useState(false)

  const [tplName, setTplName] = useState("")
  const [tplSubject, setTplSubject] = useState("")
  const [tplBody, setTplBody] = useState("")
  const [creatingTpl, setCreatingTpl] = useState(false)
  const [confirmBlastOpen, setConfirmBlastOpen] = useState(false)
  const [confirmDeleteTpl, setConfirmDeleteTpl] =
    useState<MailTemplateRecord | null>(null)
  const [deletingTplId, setDeletingTplId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const res = await getMailWorkspace()
      setWorkspace(res)
      setBanner((prev) => (prev?.type === "error" ? null : prev))
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to refresh Club Mailer workspace.",
      })
    } finally {
      setLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getMailWorkspace(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setWorkspace(res)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setBanner({
            type: "error",
            message:
              err instanceof ApiError
                ? err.message
                : "Failed to load Club Mailer workspace.",
          })
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const parsedCustomEmails = useMemo(() => {
    const hits =
      customEmailsText.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []
    return Array.from(new Set(hits.map((e) => e.toLowerCase())))
  }, [customEmailsText])

  const memberNameByEmail = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of workspace?.options.members ?? []) {
      map.set(m.email.toLowerCase(), m.name)
    }
    return map
  }, [workspace?.options.members])

  const filteredQuickMembers = useMemo(() => {
    const all = workspace?.options.members ?? []
    const q = memberEmailSearch.trim().toLowerCase()
    if (!q) return all
    return all.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.batch ?? "").toLowerCase().includes(q) ||
        (m.graduationYear ? String(m.graduationYear).includes(q) : false),
    )
  }, [memberEmailSearch, workspace?.options.members])

  const addEmailsToCustomList = (emails: string[]) => {
    const next = new Set(parsedCustomEmails)
    for (const raw of emails) {
      const clean = raw.trim().toLowerCase()
      if (clean) next.add(clean)
    }
    setCustomEmailsText(Array.from(next).join("\n"))
    setPreview(null)
  }

  const removeEmailFromCustomList = (emailToRemove: string) => {
    const lower = emailToRemove.toLowerCase()
    const next = parsedCustomEmails.filter((e) => e !== lower)
    setCustomEmailsText(next.join("\n"))
    setPreview(null)
  }

  const buildAudiencePayload = (): MailAudienceFilterInput => ({
    scope,
    ...(scope === "ALL_ACTIVE_MEMBERS"
      ? {
          graduationYear:
            graduationYear !== "ALL" ? Number(graduationYear) : null,
          batch: batch !== "ALL" ? batch : null,
        }
      : {}),
    ...(scope === "DEPARTMENT" ? { departmentId: departmentId || null } : {}),
    ...(scope === "EVENT_CHECKINS"
      ? { eventId: eventId || null, checkinStatus }
      : {}),
    ...(scope === "FORM_SUBMITTERS" ? { formId: formId || null } : {}),
    ...(scope === "CUSTOM_EMAILS"
      ? { customEmailsText: customEmailsText.trim() || null }
      : {}),
  })

  const handlePreviewAudience = async () => {
    setPreviewing(true)
    setBanner(null)
    try {
      const res = await previewMailAudience(buildAudiencePayload())
      setPreview(res)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Could not resolve audience.",
      })
    } finally {
      setPreviewing(false)
    }
  }

  const handleApplyTemplate = (tpl: MailTemplateRecord) => {
    setSubject(tpl.subject)
    setBodyMarkdown(tpl.bodyMarkdown)
    setSubTab("compose")
    setBanner({
      type: "success",
      message: `Loaded template "${tpl.name}" into the composer.`,
    })
  }

  const handleSendTest = async () => {
    if (!subject.trim() || !bodyMarkdown.trim() || !testEmail.trim()) {
      return
    }
    setSendingTest(true)
    setBanner(null)
    try {
      const res = await sendTestMail({
        toEmail: testEmail.trim(),
        subject: subject.trim(),
        bodyMarkdown: bodyMarkdown.trim(),
        linkUrl: linkUrl.trim() || null,
      })
      reload()
      setBanner({
        type: res.failedCount > 0 ? "error" : "success",
        message:
          res.status === "DRY_RUN"
            ? `Dry-Run test email simulated for ${testEmail.trim()} (passCode sample ALG-001).`
            : res.failedCount > 0
              ? `Test send failed: ${res.errorMessage ?? "Unknown error"}`
              : `Sent test email to ${testEmail.trim()} via ${res.provider}.`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Could not send test email.",
      })
    } finally {
      setSendingTest(false)
    }
  }

  const executeSendBlast = async () => {
    setSendingBlast(true)
    setBanner(null)
    try {
      const res = await sendMailBlast({
        audience: buildAudiencePayload(),
        subject: subject.trim(),
        bodyMarkdown: bodyMarkdown.trim(),
        linkUrl: linkUrl.trim() || null,
      })
      setConfirmBlastOpen(false)
      reload()
      setBanner({
        type:
          res.status === "FAILED" || res.failedCount === res.recipientCount
            ? "error"
            : "success",
        message:
          res.status === "DRY_RUN"
            ? `Dry-Run simulated ${res.sentCount} email(s). Switch Mail Provider in Settings & Logs to send live mail.`
            : `Dispatched ${res.sentCount}/${res.recipientCount} email(s) via ${res.provider}${res.failedCount > 0 ? ` (${res.failedCount} failed: ${res.errorMessage ?? ""})` : ""}.`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Email blast dispatch failed.",
      })
    } finally {
      setSendingBlast(false)
    }
  }

  const handleSendBlast = (e: FormEvent) => {
    e.preventDefault()
    if (!canSendMail || !subject.trim() || !bodyMarkdown.trim()) {
      return
    }
    setConfirmBlastOpen(true)
  }

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault()
    setCreatingTpl(true)
    try {
      const next = await createMailTemplate({
        name: tplName.trim(),
        subject: tplSubject.trim(),
        bodyMarkdown: tplBody.trim(),
      })
      setWorkspace(next)
      setTplName("")
      setTplSubject("")
      setTplBody("")
      setBanner({
        type: "success",
        message: "Saved custom mail template.",
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to save template.",
      })
    } finally {
      setCreatingTpl(false)
    }
  }

  const handleDeleteTemplate = async (templateId: string) => {
    setDeletingTplId(templateId)
    try {
      const next = await deleteMailTemplate(templateId)
      setWorkspace(next)
      setConfirmDeleteTpl(null)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to delete template.",
      })
    } finally {
      setDeletingTplId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communications & Passes"
        liveDot={Boolean(workspace && workspace.settings.provider !== "DRY_RUN")}
        title="Club Mailer"
        description="Target members, event pass holders, or form respondents over HTTPS email APIs and inspect automatic registration pass confirmations."
        badge={
          workspace && (
            <Badge
              variant={
                workspace.settings.provider === "DRY_RUN" ? "outline" : "emerald"
              }
              className="font-mono text-[11px]"
            >
              Provider: {workspace.settings.provider}
            </Badge>
          )
        }
        actions={
          <>
            <SegmentedTabs<MailSubTab>
              value={subTab}
              onChange={setSubTab}
              items={[
                {
                  id: "compose",
                  label: "Compose",
                  icon: <Mail className="size-3.5" />,
                },
                {
                  id: "templates",
                  label: "Templates",
                  icon: <FileText className="size-3.5" />,
                  count: workspace?.templates.length,
                },
                {
                  id: "logs-settings",
                  label: "Settings & Logs",
                  icon: <Settings className="size-3.5" />,
                },
              ]}
            />

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={isRefreshing}
              onClick={() => void reload()}
              title="Refresh mailer workspace"
              aria-label="Refresh mailer workspace"
            >
              <RefreshCw
                className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
            </Button>
          </>
        }
      />

      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-muted/40 text-foreground"
          }`}
        >
          {banner.type === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center font-mono text-xs text-muted-foreground">
          Loading Club Mailer...
        </div>
      ) : !workspace ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
          <span>Could not load the Club Mailer workspace.</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void reload()}
          >
            Retry
          </Button>
        </div>
      ) : subTab === "compose" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Users className="size-4 text-muted-foreground" />
                Target Audience Filter
              </CardTitle>
              <CardDescription className="text-xs">
                Filter recipients dynamically and preview who receives the blast.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Audience Scope</Label>
                <Select
                  value={scope}
                  onValueChange={(v) => {
                    setScope(v as MailAudienceScope)
                    setPreview(null)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL_ACTIVE_MEMBERS">
                      All Active Club Members
                    </SelectItem>
                    <SelectItem value="DEPARTMENT">
                      Specific Department Members
                    </SelectItem>
                    <SelectItem value="EVENT_CHECKINS">
                      Event Registrants &amp; Check-In Passes
                    </SelectItem>
                    <SelectItem value="FORM_SUBMITTERS">
                      Form Respondents
                    </SelectItem>
                    <SelectItem value="CUSTOM_EMAILS">
                      Custom Email List
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {scope === "ALL_ACTIVE_MEMBERS" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Graduation Year</Label>
                    <Select
                      value={graduationYear}
                      onValueChange={(v) => {
                        setGraduationYear(v)
                        setPreview(null)
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Years</SelectItem>
                        {workspace.options.graduationYears.map((y) => (
                          <SelectItem key={y} value={String(y)}>
                            Class of {y}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Batch</Label>
                    <Select
                      value={batch}
                      onValueChange={(v) => {
                        setBatch(v)
                        setPreview(null)
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">All Batches</SelectItem>
                        {workspace.options.batches.map((b) => (
                          <SelectItem key={b} value={b}>
                            {b}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {scope === "DEPARTMENT" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Department</Label>
                  <Select
                    value={departmentId}
                    onValueChange={(v) => {
                      setDepartmentId(v)
                      setPreview(null)
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose department" />
                    </SelectTrigger>
                    <SelectContent>
                      {workspace.options.departments.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {scope === "EVENT_CHECKINS" && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Event</Label>
                    <Select
                      value={eventId}
                      onValueChange={(v) => {
                        setEventId(v)
                        setPreview(null)
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Choose event" />
                      </SelectTrigger>
                      <SelectContent>
                        {workspace.options.events.map((ev) => (
                          <SelectItem key={ev.id} value={ev.id}>
                            {ev.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Check-In Filter</Label>
                    <Select
                      value={checkinStatus}
                      onValueChange={(v) => {
                        setCheckinStatus(
                          v as "ALL" | "REGISTERED" | "CHECKED_IN",
                        )
                        setPreview(null)
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">
                          Registered + Checked In
                        </SelectItem>
                        <SelectItem value="REGISTERED">
                          Registered (Pending Arrival)
                        </SelectItem>
                        <SelectItem value="CHECKED_IN">
                          Checked-In Attendees Only
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {scope === "FORM_SUBMITTERS" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Form</Label>
                  <Select
                    value={formId}
                    onValueChange={(v) => {
                      setFormId(v)
                      setPreview(null)
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose form" />
                    </SelectTrigger>
                    <SelectContent>
                      {workspace.options.forms.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.title} ({f.submissionCount})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {scope === "CUSTOM_EMAILS" && (
                <div className="space-y-3 rounded-lg border border-border/80 bg-muted/15 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="mail-custom-emails" className="text-xs font-medium">
                      Custom User / Email Picker ({parsedCustomEmails.length} selected)
                    </Label>
                    {parsedCustomEmails.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomEmailsText("")
                          setPreview(null)
                        }}
                        className="font-mono text-[10px] text-muted-foreground hover:text-destructive"
                      >
                        Clear all
                      </button>
                    )}
                  </div>

                  <AiAutofillBar
                    formKey="mail_custom_emails"
                    context={{
                      members: (workspace.options.members ?? []).map((m) => ({
                        name: m.name,
                        email: m.email,
                        batch: m.batch,
                      })),
                    }}
                    getCurrentValues={() => ({ customEmailsText })}
                    onApply={(fields) => {
                      if (typeof fields.customEmailsText === "string") {
                        setCustomEmailsText(fields.customEmailsText)
                        setPreview(null)
                      }
                    }}
                    placeholder="Type names or paste messy text (e.g. Ujjwal Jain, Alice, guest@gmail.com)..."
                    buttonLabel="AI Fill Emails"
                  />

                  <div className="space-y-1.5 rounded-md border border-border bg-background/80 p-2">
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1 min-w-0">
                        <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
                        <Input
                          value={memberEmailSearch}
                          onChange={(e) => setMemberEmailSearch(e.target.value)}
                          placeholder="Search club users by name, email, batch..."
                          className="h-7 pl-7 text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={filteredQuickMembers.length === 0}
                        onClick={() =>
                          addEmailsToCustomList(
                            filteredQuickMembers.map((m) => m.email),
                          )
                        }
                        className="h-7 gap-1 px-2 text-[11px] shrink-0"
                      >
                        <UserPlus className="size-3" />
                        Add All ({filteredQuickMembers.length})
                      </Button>
                    </div>

                    <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                      {filteredQuickMembers.length === 0 ? (
                        <p className="py-2 text-center font-mono text-[11px] text-muted-foreground">
                          No matching active club members.
                        </p>
                      ) : (
                        filteredQuickMembers.slice(0, 60).map((member) => {
                          const lowerEmail = member.email.toLowerCase()
                          const selected =
                            parsedCustomEmails.includes(lowerEmail)
                          return (
                            <div
                              key={member.id}
                              className="flex items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-muted/50"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-medium truncate block">
                                  {member.name}
                                  {member.batch ? (
                                    <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">
                                      ({member.batch})
                                    </span>
                                  ) : null}
                                </span>
                                <span className="font-mono text-[10px] text-muted-foreground truncate block">
                                  {member.email}
                                </span>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant={selected ? "secondary" : "outline"}
                                onClick={() =>
                                  selected
                                    ? removeEmailFromCustomList(member.email)
                                    : addEmailsToCustomList([member.email])
                                }
                                className="h-6 px-2 text-[10px] shrink-0"
                              >
                                {selected ? "Added" : "+ Add"}
                              </Button>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </div>

                  {parsedCustomEmails.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {parsedCustomEmails.map((email) => {
                        const matchedName = memberNameByEmail.get(email)
                        return (
                          <Badge
                            key={email}
                            variant="secondary"
                            className="gap-1 pr-1 font-mono text-[10px]"
                          >
                            <span>
                              {matchedName ? `${matchedName} · ` : ""}
                              {email}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${email}`}
                              onClick={() => removeEmailFromCustomList(email)}
                              className="rounded-full p-0.5 hover:bg-background/80"
                            >
                              <X className="size-2.5" />
                            </button>
                          </Badge>
                        )
                      })}
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label
                      htmlFor="mail-custom-emails"
                      className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
                    >
                      Email IDs (comma, space, newline, or Name &lt;email&gt;)
                    </Label>
                    <textarea
                      id="mail-custom-emails"
                      rows={3}
                      value={customEmailsText}
                      onChange={(e) => {
                        setCustomEmailsText(e.target.value)
                        setPreview(null)
                      }}
                      placeholder="alice@adypu.edu.in, Ujjwal <bob@gmail.com>"
                      className="w-full rounded-md border border-input bg-background/80 px-3 py-2 font-mono text-xs shadow-xs outline-none focus-visible:border-ring"
                    />
                  </div>
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={previewing}
                onClick={() => void handlePreviewAudience()}
                className="w-full"
              >
                {previewing ? "Resolving Audience..." : "Preview Matched Audience"}
              </Button>

              {preview && (
                <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      {preview.audienceSummary}
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {preview.totalCount} recipient(s)
                    </Badge>
                  </div>
                  {preview.sample.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {preview.sample.map((r) => (
                        <Badge
                          key={r.email}
                          variant="secondary"
                          className="font-mono text-[10px]"
                        >
                          {r.email}
                          {r.passCode ? ` (${r.passCode})` : ""}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader className="border-b border-border/70 pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-medium">
                    Email Composer
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Supports variables:{" "}
                    <code className="font-mono">{"{{name}}"}</code>,{" "}
                    <code className="font-mono">{"{{event}}"}</code>,{" "}
                    <code className="font-mono">{"{{passCode}}"}</code>, and{" "}
                    <code className="font-mono">**bold**</code>.
                  </CardDescription>
                </div>

                <Select
                  onValueChange={(tplId) => {
                    const tpl = workspace.templates.find((t) => t.id === tplId)
                    if (tpl) handleApplyTemplate(tpl)
                  }}
                >
                  <SelectTrigger className="w-48 text-xs">
                    <SelectValue placeholder="Load template..." />
                  </SelectTrigger>
                  <SelectContent>
                    {workspace.templates.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <form onSubmit={handleSendBlast}>
              <CardContent className="space-y-4 pt-4">
                {!canSendMail && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                    Read-only mailer view (`view:mail`). Dispatching emails or
                    editing templates requires the `mail:send` permission.
                  </div>
                )}
                <AiAutofillBar
                  formKey="mail_compose"
                  getCurrentValues={() => ({
                    subject,
                    bodyMarkdown,
                    linkUrl,
                  })}
                  onApply={(fields) => {
                    if (typeof fields.subject === "string")
                      setSubject(fields.subject)
                    if (typeof fields.bodyMarkdown === "string")
                      setBodyMarkdown(fields.bodyMarkdown)
                    if (typeof fields.linkUrl === "string")
                      setLinkUrl(fields.linkUrl)
                  }}
                  placeholder="Describe the email blast (supports {{name}}, {{event}}, {{passCode}})..."
                />
                <div className="space-y-1.5">
                  <Label htmlFor="mail-subject" className="text-xs">
                    Subject Line
                  </Label>
                  <Input
                    id="mail-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Algonauts Winter CP Workshop — Registration Confirmed"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="mail-body" className="text-xs">
                    Message Body
                  </Label>
                  <textarea
                    id="mail-body"
                    rows={8}
                    value={bodyMarkdown}
                    onChange={(e) => setBodyMarkdown(e.target.value)}
                    placeholder={
                      "Hi {{name}},\n\nHere are the room and reporting details for **{{event}}**..."
                    }
                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="mail-link-url" className="text-xs">
                    Call-to-Action Link URL (Optional)
                  </Label>
                  <Input
                    id="mail-link-url"
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://algonauts.club/f/winter-workshop"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/20 p-3">
                  <Input
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="Test recipient email"
                    className="h-8 max-w-xs text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      !canSendMail ||
                      sendingTest ||
                      !subject.trim() ||
                      !bodyMarkdown.trim()
                    }
                    onClick={() => void handleSendTest()}
                  >
                    {sendingTest ? "Sending Test..." : "Send Test Email"}
                  </Button>
                </div>
              </CardContent>

              <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
                <span className="font-mono text-[11px] text-muted-foreground">
                  {workspace.settings.provider === "DRY_RUN"
                    ? "Dry-Run mode active (no external emails dispatched)"
                    : `Sending via ${workspace.settings.provider} <${workspace.settings.senderEmail}>`}
                </span>
                <Button
                  type="submit"
                  disabled={
                    !canSendMail ||
                    sendingBlast ||
                    !subject.trim() ||
                    !bodyMarkdown.trim()
                  }
                  className="gap-1.5"
                >
                  <Send className="size-3.5" />
                  <span>
                    {sendingBlast
                      ? "Dispatching..."
                      : preview
                        ? `Send to ${preview.totalCount} Recipient(s)`
                        : "Send Email Blast"}
                  </span>
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      ) : subTab === "templates" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-sm font-medium">
                Reusable Email Templates
              </CardTitle>
              <CardDescription className="text-xs">
                Built-in club presets and custom templates saved by officers.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border/70 pt-2">
              {workspace.templates.map((tpl) => (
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
                      Subject: {tpl.subject}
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
                    {!tpl.isBuiltIn && canSendMail && (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={deletingTplId === tpl.id}
                        onClick={() => setConfirmDeleteTpl(tpl)}
                        title="Delete template"
                        aria-label={`Delete ${tpl.name}`}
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
                Save New Template
              </CardTitle>
              <CardDescription className="text-xs">
                Create a reusable template with variable tokens.
              </CardDescription>
            </CardHeader>
            <form onSubmit={(e) => void handleCreateTemplate(e)}>
              <CardContent className="space-y-3 pt-4">
                <AiAutofillBar
                  formKey="mail_template"
                  getCurrentValues={() => ({
                    name: tplName,
                    subject: tplSubject,
                    bodyMarkdown: tplBody,
                  })}
                  onApply={(fields) => {
                    if (typeof fields.name === "string") setTplName(fields.name)
                    if (typeof fields.subject === "string")
                      setTplSubject(fields.subject)
                    if (typeof fields.bodyMarkdown === "string")
                      setTplBody(fields.bodyMarkdown)
                  }}
                  placeholder="Describe reusable email template to generate name, subject & body..."
                />
                <div className="space-y-1">
                  <Label htmlFor="tpl-name" className="text-xs">
                    Template Name
                  </Label>
                  <Input
                    id="tpl-name"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Hackathon Team Shortlist"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="tpl-subject" className="text-xs">
                    Subject
                  </Label>
                  <Input
                    id="tpl-subject"
                    value={tplSubject}
                    onChange={(e) => setTplSubject(e.target.value)}
                    placeholder="Congratulations! {{event}} Team Update"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="tpl-body" className="text-xs">
                    Body
                  </Label>
                  <textarea
                    id="tpl-body"
                    rows={6}
                    value={tplBody}
                    onChange={(e) => setTplBody(e.target.value)}
                    placeholder="Hi {{name}}, ..."
                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring"
                    required
                  />
                </div>
              </CardContent>
              <CardFooter className="justify-end border-t border-border/70 pt-4">
                <Button
                  type="submit"
                  disabled={!canSendMail || creatingTpl}
                  className="gap-1.5"
                >
                  <Plus className="size-3.5" />
                  <span>{creatingTpl ? "Saving..." : "Save Template"}</span>
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      ) : (
        <div className="space-y-6">
          {actor.isAdmin && (
            <MailTransportSettingsForm
              key={workspace.settings.updatedAt}
              settings={workspace.settings}
              onSaved={setWorkspace}
              onBanner={setBanner}
            />
          )}

          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="text-sm font-medium">
                Email Dispatch Log
              </CardTitle>
              <CardDescription className="text-xs">
                Recent blasts, test emails, and automated registration pass
                confirmations.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {workspace.logs.length === 0 ? (
                <div className="p-10 text-center font-mono text-xs text-muted-foreground">
                  No emails dispatched yet.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">When</TableHead>
                      <TableHead className="text-xs">Kind &amp; Status</TableHead>
                      <TableHead className="text-xs">Subject &amp; Audience</TableHead>
                      <TableHead className="text-right text-xs">Sent</TableHead>
                      <TableHead className="text-xs">Actor</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {workspace.logs.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                          {new Date(row.createdAt).toLocaleString([], {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge
                              variant="outline"
                              className="font-mono text-[10px]"
                            >
                              {row.kind}
                            </Badge>
                            <Badge
                              variant={
                                row.status === "FAILED"
                                  ? "destructive"
                                  : row.status === "SENT"
                                    ? "emerald"
                                    : "outline"
                              }
                              className="font-mono text-[10px]"
                            >
                              {row.status} ({row.provider})
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="text-xs font-medium">{row.subject}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {row.audienceSummary}
                            {row.errorMessage ? ` · ${row.errorMessage}` : ""}
                          </p>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          {row.sentCount} / {row.recipientCount}
                        </TableCell>
                        <TableCell className="font-mono text-[11px] text-muted-foreground">
                          {row.actor?.name ?? "System Automation"}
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

      <ConfirmActionDialog
        open={confirmBlastOpen}
        onOpenChange={setConfirmBlastOpen}
        title={
          workspace?.settings.provider === "DRY_RUN"
            ? "Simulate Email Blast (Dry-Run)"
            : "Send Club Email Blast"
        }
        destructive={workspace?.settings.provider !== "DRY_RUN"}
        description={
          workspace?.settings.provider === "DRY_RUN"
            ? `Simulate dispatching "${subject.trim()}" to ${preview ? `${preview.totalCount} previewed recipient(s)` : "the selected audience"} in Dry-Run mode?`
            : `Send "${subject.trim()}" via ${workspace?.settings.provider ?? "live mail"} to ${preview ? `${preview.totalCount} previewed recipient(s)` : "all matching recipients"}?`
        }
        confirmLabel={
          workspace?.settings.provider === "DRY_RUN"
            ? "Run Simulation"
            : "Send Blast Now"
        }
        busy={sendingBlast}
        onConfirm={executeSendBlast}
      />

      <ConfirmActionDialog
        open={Boolean(confirmDeleteTpl)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteTpl(null)
        }}
        title="Delete Email Template"
        description={
          confirmDeleteTpl
            ? `Delete saved template "${confirmDeleteTpl.name}"?`
            : ""
        }
        confirmLabel="Delete Template"
        busy={Boolean(confirmDeleteTpl && deletingTplId === confirmDeleteTpl.id)}
        onConfirm={() => {
          if (confirmDeleteTpl) {
            return handleDeleteTemplate(confirmDeleteTpl.id)
          }
        }}
      />
    </div>
  )
}
