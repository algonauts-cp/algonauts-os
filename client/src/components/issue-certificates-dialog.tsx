import { useEffect, useState, type FormEvent } from "react"
import {
  AlertCircle,
  Award,
  Ban,
  CheckCircle2,
  ExternalLink,
  Plus,
  Printer,
  Trash2,
} from "lucide-react"
import { CertificatePreviewDialog } from "@/components/certificate-sheet"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SegmentedTabs } from "@/components/ui/page-header"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ApiError,
  type CertificateKind,
  type CertificateRecord,
  type ContestCertificatesWorkspaceResponse,
  type EventCertificatesWorkspaceResponse,
  getContestCertificatesWorkspace,
  getEventCertificatesWorkspace,
  issueContestCertificates,
  issueEventCertificates,
  revokeCertificate,
} from "@/lib/api"

type ModalTab = "issue" | "issued"

interface CustomRecipientDraft {
  id: string
  name: string
  email: string
  roleTitle: string
}

export function IssueCertificatesDialog({
  mode,
  targetId,
  targetTitle,
  open,
  onOpenChange,
}: {
  mode: "event" | "contest"
  targetId: string | null
  targetTitle: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [tab, setTab] = useState<ModalTab>("issue")
  const [reloadSeq, setReloadSeq] = useState(0)
  const [loadedTargetKey, setLoadedTargetKey] = useState<string | null>(null)
  const [eventData, setEventData] =
    useState<EventCertificatesWorkspaceResponse | null>(null)
  const [contestData, setContestData] =
    useState<ContestCertificatesWorkspaceResponse | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [citationTitle, setCitationTitle] = useState(targetTitle)
  const [defaultRole, setDefaultRole] = useState("Participant")
  const [kind, setKind] = useState<CertificateKind>("PARTICIPATION")
  const [signatoryName, setSignatoryName] = useState("")
  const [signatoryTitle, setSignatoryTitle] = useState("Algonauts Club Lead")
  const [sendEmail, setSendEmail] = useState(false)
  const [customDrafts, setCustomDrafts] = useState<CustomRecipientDraft[]>([])
  const [newName, setNewName] = useState("")
  const [newEmail, setNewEmail] = useState("")
  const [newRole, setNewRole] = useState("")

  const [submitting, setSubmitting] = useState(false)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<CertificateRecord | null>(
    null,
  )
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  const activeKey = open && targetId ? `${mode}:${targetId}:${reloadSeq}` : null
  const loading = Boolean(activeKey && loadedTargetKey !== activeKey)

  useEffect(() => {
    if (!open || !targetId || !activeKey) {
      return
    }
    const controller = new AbortController()
    const request =
      mode === "event"
        ? getEventCertificatesWorkspace(targetId, controller.signal).then(
            (res) => {
              if (controller.signal.aborted) return
              setEventData(res)
              setContestData(null)
              setCitationTitle(res.event.title)
              setSelectedIds(
                res.eligibleCheckins
                  .filter((c) => !c.alreadyIssued)
                  .map((c) => c.id),
              )
              setLoadedTargetKey(activeKey)
            },
          )
        : getContestCertificatesWorkspace(targetId, controller.signal).then(
            (res) => {
              if (controller.signal.aborted) return
              setContestData(res)
              setEventData(null)
              setCitationTitle(res.contest.title)
              setSelectedIds(
                res.eligibleParticipations
                  .filter((p) => !p.alreadyIssued)
                  .map((p) => p.userId),
              )
              setLoadedTargetKey(activeKey)
            },
          )

    request.catch((err) => {
      if (!controller.signal.aborted) {
        setBanner({
          type: "error",
          message:
            err instanceof ApiError
              ? err.message
              : "Could not load certificate workspace.",
        })
        setLoadedTargetKey(activeKey)
      }
    })

    return () => controller.abort()
  }, [open, mode, targetId, reloadSeq, activeKey])

  const issuedList: CertificateRecord[] =
    mode === "event"
      ? (eventData?.certificates ?? [])
      : (contestData?.certificates ?? [])

  const eligibleRows =
    mode === "event"
      ? (eventData?.eligibleCheckins ?? []).map((c) => ({
          id: c.id,
          name: c.participantName,
          email: c.participantEmail,
          meta: c.passCode,
          alreadyIssued: c.alreadyIssued,
        }))
      : (contestData?.eligibleParticipations ?? []).map((p) => ({
          id: p.userId,
          name: p.name,
          email: p.email,
          meta: p.rank ? `Rank #${p.rank}` : `${p.problemsSolved} solved`,
          alreadyIssued: p.alreadyIssued,
        }))

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const handleAddCustom = () => {
    if (!newName.trim() || !newEmail.trim()) return
    setCustomDrafts((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${prev.length}`,
        name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        roleTitle: newRole.trim() || defaultRole,
      },
    ])
    setNewName("")
    setNewEmail("")
    setNewRole("")
  }

  const handleIssue = async (e: FormEvent) => {
    e.preventDefault()
    if (!targetId) return
    if (selectedIds.length === 0 && customDrafts.length === 0) {
      setBanner({
        type: "error",
        message: "Select at least one attendee or add a custom recipient.",
      })
      return
    }

    setSubmitting(true)
    setBanner(null)
    try {
      const customRecipients = customDrafts.map((d) => ({
        name: d.name,
        email: d.email,
        roleTitle: d.roleTitle || defaultRole,
        kind,
      }))

      if (mode === "event") {
        const res = await issueEventCertificates(targetId, {
          title: citationTitle.trim() || undefined,
          roleTitle: defaultRole.trim() || "Participant",
          kind,
          signatoryName: signatoryName.trim() || null,
          signatoryTitle: signatoryTitle.trim() || null,
          checkinIds: selectedIds,
          includeAllCheckedIn: false,
          customRecipients,
          sendEmail,
        })
        setEventData(res)
        setSelectedIds(
          res.eligibleCheckins
            .filter((c) => !c.alreadyIssued)
            .map((c) => c.id),
        )
        setCustomDrafts([])
        setBanner({
          type: "success",
          message: `Issued ${res.issuedCount ?? 0} certificate(s)${
            res.skippedDuplicates
              ? ` (${res.skippedDuplicates} duplicate skipped)`
              : ""
          }.`,
        })
      } else {
        const res = await issueContestCertificates(targetId, {
          title: citationTitle.trim() || undefined,
          defaultRoleTitle: defaultRole.trim() || "Participant",
          kind,
          signatoryName: signatoryName.trim() || null,
          signatoryTitle: signatoryTitle.trim() || null,
          participantUserIds: selectedIds,
          customRecipients,
          sendEmail,
        })
        setContestData(res)
        setSelectedIds(
          res.eligibleParticipations
            .filter((p) => !p.alreadyIssued)
            .map((p) => p.userId),
        )
        setCustomDrafts([])
        setBanner({
          type: "success",
          message: `Issued ${res.issuedCount ?? 0} certificate(s)${
            res.skippedDuplicates
              ? ` (${res.skippedDuplicates} duplicate skipped)`
              : ""
          }.`,
        })
      }
      setTab("issued")
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not issue certificates.",
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleRevoke = async (cert: CertificateRecord, reason: string) => {
    const trimmed = reason.trim()
    if (trimmed.length < 2) return
    setRevokingId(cert.id)
    setBanner(null)
    try {
      await revokeCertificate(cert.id, trimmed)
      setReloadSeq((s) => s + 1)
      setRevokeTarget(null)
      setBanner({
        type: "success",
        message: `Revoked certificate ${cert.certCode}.`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Could not revoke certificate.",
      })
    } finally {
      setRevokingId(null)
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen) {
            setBanner(null)
            setReloadSeq((s) => s + 1)
          }
          onOpenChange(nextOpen)
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Award className="size-4 text-muted-foreground" />
              <span>Certificates · {targetTitle}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Issue verified certificates to checked-in attendees, contest
              winners, or coordinators, and manage public `/verify/` codes.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
            <SegmentedTabs<ModalTab>
              value={tab}
              onChange={setTab}
              items={[
                { id: "issue", label: "Issue Batch", count: eligibleRows.length },
                { id: "issued", label: "Issued Registry", count: issuedList.length },
              ]}
            />
          </div>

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
            <p className="py-10 text-center font-mono text-xs text-muted-foreground">
              Loading eligible attendees and issued certificates...
            </p>
          ) : tab === "issue" ? (
            <form onSubmit={(e) => void handleIssue(e)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="cert-title" className="text-xs">
                    Certificate Title
                  </Label>
                  <Input
                    id="cert-title"
                    value={citationTitle}
                    onChange={(e) => setCitationTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Credential Type</Label>
                  <Select
                    value={kind}
                    onValueChange={(v) => setKind(v as CertificateKind)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PARTICIPATION">
                        Participation
                      </SelectItem>
                      <SelectItem value="MERIT_WINNER">
                        Merit / Contest Rank
                      </SelectItem>
                      <SelectItem value="ORGANIZER_ROLE">
                        Organizer / Volunteer
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="cert-role" className="text-xs">
                    Default Role Citation
                  </Label>
                  <Input
                    id="cert-role"
                    value={defaultRole}
                    onChange={(e) => setDefaultRole(e.target.value)}
                    placeholder="Participant / Finalist / Coordinator"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="cert-signatory" className="text-xs">
                    Signatory Name (Optional)
                  </Label>
                  <Input
                    id="cert-signatory"
                    value={signatoryName}
                    onChange={(e) => setSignatoryName(e.target.value)}
                    placeholder="Defaults to your name"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="cert-signatory-title" className="text-xs">
                    Signatory Designation
                  </Label>
                  <Input
                    id="cert-signatory-title"
                    value={signatoryTitle}
                    onChange={(e) => setSignatoryTitle(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium">
                    {mode === "event"
                      ? `Checked-In Attendees (${eligibleRows.length})`
                      : `Contest Participants (${eligibleRows.length})`}
                  </p>
                  {eligibleRows.length > 0 && (
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() =>
                          setSelectedIds(eligibleRows.map((r) => r.id))
                        }
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() =>
                          setSelectedIds(
                            eligibleRows
                              .filter((r) => !r.alreadyIssued)
                              .map((r) => r.id),
                          )
                        }
                      >
                        Unissued Only
                      </button>
                      <button
                        type="button"
                        className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() => setSelectedIds([])}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {eligibleRows.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted-foreground">
                    {mode === "event"
                      ? "No CHECKED_IN participants yet. Add a custom recipient below or check participants in first."
                      : "No recorded contest participants yet. You can still issue custom recipient certificates below."}
                  </p>
                ) : (
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {eligibleRows.map((row) => (
                      <label
                        key={row.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border/60 px-2.5 py-1.5 text-xs hover:bg-muted/30"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(row.id)}
                            onChange={() => toggleId(row.id)}
                            className="size-3.5 accent-foreground"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{row.name}</p>
                            <p className="truncate font-mono text-[10px] text-muted-foreground">
                              {row.email} · {row.meta}
                            </p>
                          </div>
                        </div>
                        {row.alreadyIssued && (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            Issued
                          </Badge>
                        )}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-xs font-medium">
                  Add Custom Recipient (Optional — Speakers, Judges, Winners)
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Full Name"
                    className="h-8 text-xs"
                  />
                  <Input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="Email address"
                    className="h-8 text-xs"
                  />
                  <Input
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value)}
                    placeholder="Custom role (e.g. Judge)"
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1 text-xs"
                    onClick={handleAddCustom}
                  >
                    <Plus className="size-3.5" />
                    <span>Add Row</span>
                  </Button>
                </div>

                {customDrafts.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {customDrafts.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 rounded border border-border/60 px-2.5 py-1 text-xs"
                      >
                        <span className="truncate">
                          <strong>{d.name}</strong> ({d.email}) · {d.roleTitle}
                        </span>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          onClick={() =>
                            setCustomDrafts((prev) =>
                              prev.filter((item) => item.id !== d.id),
                            )
                          }
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={sendEmail}
                    onChange={(e) => setSendEmail(e.target.checked)}
                    className="size-4 accent-foreground"
                  />
                  <span>
                    Email public `/verify/` certificate links to issued
                    recipients
                  </span>
                </label>

                <Button type="submit" disabled={submitting} className="gap-1.5">
                  <Award className="size-3.5" />
                  <span>
                    {submitting
                      ? "Issuing..."
                      : `Issue ${selectedIds.length + customDrafts.length} Certificate(s)`}
                  </span>
                </Button>
              </div>
            </form>
          ) : issuedList.length === 0 ? (
            <p className="py-10 text-center font-mono text-xs text-muted-foreground">
              No certificates issued yet for this item.
            </p>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {issuedList.map((cert) => (
                <div
                  key={cert.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          cert.status === "VALID" ? "emerald" : "destructive"
                        }
                        className="font-mono text-[10px]"
                      >
                        {cert.certCode}
                      </Badge>
                      <span className="font-semibold">{cert.recipientName}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        · {cert.roleTitle}
                      </span>
                    </div>
                    {cert.recipientEmail && (
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {cert.recipientEmail}
                      </p>
                    )}
                    {cert.revokedReason && (
                      <p className="text-[11px] text-destructive">
                        Revoked: {cert.revokedReason}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <a
                      href={`/verify/${cert.certCode}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-[11px] hover:bg-muted"
                      title="Open verification page"
                    >
                      <ExternalLink className="size-3" />
                    </a>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={() => setPreviewCert(cert)}
                    >
                      <Printer className="size-3" />
                      <span>Preview</span>
                    </Button>
                    {cert.status === "VALID" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={revokingId === cert.id}
                        className="h-7 gap-1 px-2 text-[11px] text-destructive"
                        onClick={() => setRevokeTarget(cert)}
                      >
                        <Ban className="size-3" />
                        <span>Revoke</span>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <CertificatePreviewDialog
        certificate={previewCert}
        open={Boolean(previewCert)}
        onOpenChange={(next) => {
          if (!next) setPreviewCert(null)
        }}
      />

      <ConfirmActionDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(next) => {
          if (!next) setRevokeTarget(null)
        }}
        title="Revoke Issued Certificate"
        description={
          revokeTarget
            ? `Revoke ${revokeTarget.certCode} issued to ${revokeTarget.recipientName}? Public verification will immediately show this credential as REVOKED.`
            : ""
        }
        confirmLabel="Revoke Certificate"
        busy={Boolean(revokeTarget && revokingId === revokeTarget.id)}
        reasonLabel="Revocation Reason"
        reasonPlaceholder="e.g. Issued in error or duplicate award"
        initialReason="Issued in error"
        reasonMinLength={2}
        onConfirm={(reason) => {
          if (revokeTarget && reason) {
            return handleRevoke(revokeTarget, reason)
          }
        }}
      />
    </>
  )
}
