import { useCallback, useEffect, useState, type FormEvent } from "react"
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  IndianRupee,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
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
import {
  BentoStatCard,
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
  approveReimbursementClaim,
  type AuthUser,
  createFinanceTransaction,
  createReimbursementClaim,
  deleteFinanceTransaction,
  downloadFinanceCsv,
  type FinanceCategory,
  type FinanceEntryKind,
  type FinanceWorkspaceResponse,
  getFinanceWorkspace,
  type ReimbursementClaimRecord,
  reimburseClaimPayout,
  rejectReimbursementClaim,
  withdrawReimbursementClaim,
} from "@/lib/api"

type FinanceSubTab = "claims" | "ledger" | "events"

const CATEGORY_OPTIONS: Array<{ value: FinanceCategory; label: string }> = [
  { value: "SPONSORSHIP", label: "Sponsorship / Grant" },
  { value: "COLLEGE_ALLOCATION", label: "College Allocation" },
  { value: "REGISTRATION_FEE", label: "Registration Fee" },
  { value: "EVENT_SUPPLIES", label: "Event Supplies" },
  { value: "PRINTING", label: "Printing & Signage" },
  { value: "MERCHANDISE", label: "Merchandise / Swag" },
  { value: "PRIZES", label: "Contest Prizes" },
  { value: "SOFTWARE_INFRA", label: "Software / Cloud" },
  { value: "TRAVEL", label: "Travel & Logistics" },
  { value: "REFRESHMENTS", label: "Refreshments" },
  { value: "OTHER", label: "Other" },
]

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`
}

function ClaimPayoutDialog({
  claim,
  mode,
  onOpenChange,
  onCompleted,
}: {
  claim: ReimbursementClaimRecord | null
  mode: "reimburse" | "reject" | null
  onOpenChange: (open: boolean) => void
  onCompleted: (next: FinanceWorkspaceResponse, msg: string) => void
}) {
  const [paymentRef, setPaymentRef] = useState("")
  const [reviewNote, setReviewNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!claim || !mode) return null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const next =
        mode === "reimburse"
          ? await reimburseClaimPayout(claim.id, {
              paymentReference: paymentRef.trim() || null,
              reviewNote: reviewNote.trim() || null,
            })
          : await rejectReimbursementClaim(claim.id, {
              reviewNote: reviewNote.trim() || null,
            })
      onCompleted(
        next,
        mode === "reimburse"
          ? `Marked ${claim.claimCode} reimbursed (${formatInr(claim.amountInr)}) and recorded ledger expense.`
          : `Rejected reimbursement claim ${claim.claimCode}.`,
      )
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to update claim.",
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={Boolean(claim && mode)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "reimburse"
              ? `Record Payout · ${claim.claimCode}`
              : `Reject Claim · ${claim.claimCode}`}
          </DialogTitle>
          <DialogDescription>
            {claim.claimant.name} · {claim.title} ({formatInr(claim.amountInr)})
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <AiAutofillBar
            formKey="finance_review"
            context={{ claimCode: claim.claimCode, title: claim.title }}
            getCurrentValues={() => ({ paymentRef, reviewNote })}
            onApply={(fields) => {
              if (typeof fields.paymentRef === "string" && mode === "reimburse")
                setPaymentRef(fields.paymentRef)
              if (typeof fields.reviewNote === "string")
                setReviewNote(fields.reviewNote)
            }}
            placeholder="Paste UTR reference or short payout/rejection note..."
          />
          {error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
              {error}
            </div>
          )}

          {mode === "reimburse" && (
            <div className="space-y-1.5">
              <Label htmlFor="claim-utr" className="text-xs">
                UPI / UTR / Payment Reference (Optional)
              </Label>
              <Input
                id="claim-utr"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="UPI ref or bank transfer ID"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="claim-review-note" className="text-xs">
              {mode === "reimburse" ? "Payout Note (Optional)" : "Reason"}
            </Label>
            <Input
              id="claim-review-note"
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder={
                mode === "reject"
                  ? "Missing invoice receipt or duplicate claim"
                  : "Transferred via club UPI"
              }
              required={mode === "reject"}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={mode === "reject" ? "destructive" : "default"}
              disabled={busy}
            >
              {busy
                ? "Saving..."
                : mode === "reimburse"
                  ? "Confirm Payout"
                  : "Reject Claim"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function FinanceView({ actor }: { actor: AuthUser }) {
  const [subTab, setSubTab] = useState<FinanceSubTab>("claims")
  const [workspace, setWorkspace] = useState<FinanceWorkspaceResponse | null>(
    null,
  )
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const [claimDialogOpen, setClaimDialogOpen] = useState(false)
  const [claimTitle, setClaimTitle] = useState("")
  const [claimCategory, setClaimCategory] =
    useState<FinanceCategory>("EVENT_SUPPLIES")
  const [claimAmount, setClaimAmount] = useState("")
  const [claimUpi, setClaimUpi] = useState("")
  const [claimReceipt, setClaimReceipt] = useState("")
  const [claimEventId, setClaimEventId] = useState("NONE")
  const [claimProcId, setClaimProcId] = useState("NONE")
  const [claimNotes, setClaimNotes] = useState("")

  const [txDialogOpen, setTxDialogOpen] = useState(false)
  const [txKind, setTxKind] = useState<FinanceEntryKind>("INCOME")
  const [txCategory, setTxCategory] = useState<FinanceCategory>("SPONSORSHIP")
  const [txTitle, setTxTitle] = useState("")
  const [txAmount, setTxAmount] = useState("")
  const [txParty, setTxParty] = useState("")
  const [txRef, setTxRef] = useState("")
  const [txReceipt, setTxReceipt] = useState("")
  const [txEventId, setTxEventId] = useState("NONE")

  const [payoutModal, setPayoutModal] = useState<{
    claim: ReimbursementClaimRecord
    mode: "reimburse" | "reject"
  } | null>(null)

  const reload = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const res = await getFinanceWorkspace()
      setWorkspace(res)
      setBanner((prev) => (prev?.type === "error" ? null : prev))
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to refresh Finance workspace.",
      })
    } finally {
      setLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getFinanceWorkspace(controller.signal)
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
                : "Failed to load Finance workspace.",
          })
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const handleSubmitClaim = async (e: FormEvent) => {
    e.preventDefault()
    setBusyKey("claim-create")
    setBanner(null)
    try {
      const next = await createReimbursementClaim({
        title: claimTitle.trim(),
        category: claimCategory,
        amountInr: Math.round(Number(claimAmount)),
        upiOrPaymentHint: claimUpi.trim() || null,
        receiptUrl: claimReceipt.trim() || null,
        eventId: claimEventId === "NONE" ? null : claimEventId,
        procurementId: claimProcId === "NONE" ? null : claimProcId,
        notes: claimNotes.trim() || null,
      })
      setWorkspace(next)
      setClaimDialogOpen(false)
      setClaimTitle("")
      setClaimAmount("")
      setClaimUpi("")
      setClaimReceipt("")
      setClaimEventId("NONE")
      setClaimProcId("NONE")
      setClaimNotes("")
      setBanner({
        type: "success",
        message: "Submitted reimbursement claim for review.",
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Could not submit claim.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleSubmitTx = async (e: FormEvent) => {
    e.preventDefault()
    setBusyKey("tx-create")
    setBanner(null)
    try {
      const next = await createFinanceTransaction({
        kind: txKind,
        category: txCategory,
        title: txTitle.trim(),
        amountInr: Math.round(Number(txAmount)),
        sponsorOrCounterparty: txParty.trim() || null,
        referenceCode: txRef.trim() || null,
        receiptUrl: txReceipt.trim() || null,
        eventId: txEventId === "NONE" ? null : txEventId,
      })
      setWorkspace(next)
      setTxDialogOpen(false)
      setTxTitle("")
      setTxAmount("")
      setTxParty("")
      setTxRef("")
      setTxReceipt("")
      setTxEventId("NONE")
      setBanner({
        type: "success",
        message: "Recorded transaction in club ledger.",
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not record transaction.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleApproveClaim = async (claim: ReimbursementClaimRecord) => {
    setBusyKey(`approve:${claim.id}`)
    try {
      const next = await approveReimbursementClaim(claim.id)
      setWorkspace(next)
      setBanner({
        type: "success",
        message: `Approved ${claim.claimCode} (${formatInr(claim.amountInr)}).`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Could not approve claim.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleWithdrawClaim = async (claim: ReimbursementClaimRecord) => {
    setBusyKey(`withdraw:${claim.id}`)
    try {
      const next = await withdrawReimbursementClaim(claim.id)
      setWorkspace(next)
      setBanner({
        type: "success",
        message: `Withdrew claim ${claim.claimCode}.`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Could not withdraw claim.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleDeleteTx = async (txId: string) => {
    setBusyKey(`del-tx:${txId}`)
    try {
      const next = await deleteFinanceTransaction(txId)
      setWorkspace(next)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Could not delete entry.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const canManage = workspace?.canManage ?? (
    actor.isAdmin || actor.permissions.includes("finance:manage")
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Treasury & Payouts"
        title="Finance & Reimbursements"
        description="Track sponsorships, event allocations, receipts, and audited member reimbursement payouts."
        actions={
          <>
            <Button
              type="button"
              size="sm"
              onClick={() => setClaimDialogOpen(true)}
              className="gap-1.5 text-xs"
            >
              <Plus className="size-3.5" />
              <span>Submit Reimbursement</span>
            </Button>
            {canManage && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setTxDialogOpen(true)}
                className="gap-1.5 text-xs"
              >
                <IndianRupee className="size-3.5" />
                <span>Record Ledger Entry</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={isRefreshing}
              onClick={() => void reload()}
              title="Refresh finance workspace"
              aria-label="Refresh finance workspace"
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

      {loading || !workspace ? (
        <div className="p-10 text-center font-mono text-xs text-muted-foreground">
          Loading Finance Ledger...
        </div>
      ) : (
        <>
          {canManage ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <BentoStatCard
                label="Income & Grants"
                value={formatInr(workspace.summary.totalIncomeInr)}
                badge="Inflow"
                badgeVariant="emerald"
                icon={<IndianRupee className="size-4" />}
              />
              <BentoStatCard
                label="Recorded Spend"
                value={formatInr(workspace.summary.totalExpenseInr)}
                badge="Outflow"
                badgeVariant="outline"
                icon={<IndianRupee className="size-4" />}
              />
              <BentoStatCard
                label="Net Club Balance"
                value={formatInr(workspace.summary.netBalanceInr)}
                badge={
                  workspace.summary.netBalanceInr >= 0 ? "Healthy" : "Deficit"
                }
                badgeVariant={
                  workspace.summary.netBalanceInr >= 0
                    ? "emerald"
                    : "destructive"
                }
                icon={<CheckCircle2 className="size-4" />}
              />
              <BentoStatCard
                label="Pending Payouts"
                value={formatInr(
                  workspace.summary.submittedAmountInr +
                    workspace.summary.approvedUnpaidInr,
                )}
                badge="Queue"
                badgeVariant="amber"
                icon={<AlertCircle className="size-4" />}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <BentoStatCard
                label="My Pending Claims"
                value={formatInr(workspace.summary.myPendingInr)}
                badge="Submitted"
                badgeVariant="amber"
                icon={<AlertCircle className="size-4" />}
              />
              <BentoStatCard
                label="My Reimbursed Total"
                value={formatInr(workspace.summary.myReimbursedInr)}
                badge="Paid"
                badgeVariant="emerald"
                icon={<CheckCircle2 className="size-4" />}
              />
            </div>
          )}

          {canManage && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedTabs<"claims" | "ledger" | "events">
                value={subTab}
                onChange={setSubTab}
                items={[
                  {
                    id: "claims",
                    label: "Reimbursement Claims",
                    count: workspace.claims.length,
                  },
                  {
                    id: "ledger",
                    label: "Income & Expense Ledger",
                    count: workspace.transactions.length,
                  },
                  {
                    id: "events",
                    label: "Per-Event Budget",
                    count: workspace.eventBreakdown.length,
                  },
                ]}
              />

              {subTab !== "events" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  disabled={busyKey === "fin:export"}
                  onClick={() => {
                    setBusyKey("fin:export")
                    void downloadFinanceCsv(
                      subTab === "claims" ? "claims" : "transactions",
                    )
                      .catch((err) => {
                        setBanner({
                          type: "error",
                          message:
                            err instanceof ApiError
                              ? err.message
                              : "CSV export failed.",
                        })
                      })
                      .finally(() => setBusyKey(null))
                  }}
                >
                  <Download className="size-3.5" />
                  <span>
                    {busyKey === "fin:export" ? "Exporting..." : "Export CSV"}
                  </span>
                </Button>
              )}
            </div>
          )}

          {(!canManage || subTab === "claims") && (
            <Card>
              <CardHeader className="border-b border-border/70 pb-3">
                <CardTitle className="text-sm font-medium">
                  {canManage ? "Club Reimbursement Queue" : "My Reimbursement Claims"}
                </CardTitle>
                <CardDescription className="text-xs">
                  {canManage
                    ? "Approve submitted claims and mark payouts to record automatic ledger expenses."
                    : "Track review status and UTR/payment references for your submitted receipts."}
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {workspace.claims.length === 0 ? (
                  <div className="p-10 text-center font-mono text-xs text-muted-foreground">
                    No reimbursement claims recorded yet.
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Claim &amp; Item</TableHead>
                        <TableHead className="text-xs">Claimant</TableHead>
                        <TableHead className="text-xs">Status</TableHead>
                        <TableHead className="text-right text-xs">Amount</TableHead>
                        <TableHead className="text-right text-xs">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {workspace.claims.map((claim) => (
                        <TableRow key={claim.id}>
                          <TableCell className="py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                {claim.claimCode}
                              </Badge>
                              <span className="text-xs font-medium">
                                {claim.title}
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {claim.category.replaceAll("_", " ")}
                              {claim.event ? ` · ${claim.event.title}` : ""}
                              {claim.upiOrPaymentHint
                                ? ` · ${claim.upiOrPaymentHint}`
                                : ""}
                            </p>
                          </TableCell>
                          <TableCell className="text-xs">
                            <p className="font-medium">{claim.claimant.name}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {new Date(claim.incurredAt).toLocaleDateString()}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                claim.status === "REIMBURSED"
                                  ? "default"
                                  : claim.status === "REJECTED"
                                    ? "destructive"
                                    : "outline"
                              }
                              className="font-mono text-[10px]"
                            >
                              {claim.status}
                            </Badge>
                            {claim.paymentReference && (
                              <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                                Ref: {claim.paymentReference}
                              </p>
                            )}
                            {claim.reviewNote && (
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {claim.reviewNote}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold">
                            {formatInr(claim.amountInr)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              {claim.receiptUrl && (
                                <a
                                  href={claim.receiptUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Open receipt"
                                  className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <ExternalLink className="size-3.5" />
                                </a>
                              )}
                              {canManage && claim.status === "SUBMITTED" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  disabled={busyKey === `approve:${claim.id}`}
                                  onClick={() => void handleApproveClaim(claim)}
                                >
                                  <Check className="size-3" />
                                  Approve
                                </Button>
                              )}
                              {canManage &&
                                (claim.status === "SUBMITTED" ||
                                  claim.status === "APPROVED") && (
                                  <>
                                    <Button
                                      type="button"
                                      size="sm"
                                      className="h-7 px-2 text-[11px]"
                                      onClick={() =>
                                        setPayoutModal({
                                          claim,
                                          mode: "reimburse",
                                        })
                                      }
                                    >
                                      Mark Paid
                                    </Button>
                                    <Button
                                      type="button"
                                      size="icon-sm"
                                      variant="ghost"
                                      title="Reject claim"
                                      onClick={() =>
                                        setPayoutModal({
                                          claim,
                                          mode: "reject",
                                        })
                                      }
                                    >
                                      <XCircle className="size-3.5" />
                                    </Button>
                                  </>
                                )}
                              {claim.status === "SUBMITTED" &&
                                (claim.claimant.id === actor.id || canManage) && (
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="ghost"
                                    title="Withdraw claim"
                                    disabled={busyKey === `withdraw:${claim.id}`}
                                    onClick={() =>
                                      void handleWithdrawClaim(claim)
                                    }
                                  >
                                    <Trash2 className="size-3.5" />
                                  </Button>
                                )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}

          {canManage && subTab === "ledger" && (
            <Card>
              <CardHeader className="border-b border-border/70 pb-3">
                <CardTitle className="text-sm font-medium">
                  Club Income &amp; Expense Ledger
                </CardTitle>
                <CardDescription className="text-xs">
                  All sponsorships, college grants, direct vendor spends, and
                  settled reimbursements.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {workspace.transactions.length === 0 ? (
                  <div className="p-10 text-center font-mono text-xs text-muted-foreground">
                    No ledger transactions recorded yet.
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Date</TableHead>
                        <TableHead className="text-xs">Kind &amp; Title</TableHead>
                        <TableHead className="text-xs">Counterparty / Event</TableHead>
                        <TableHead className="text-right text-xs">Amount</TableHead>
                        <TableHead className="text-right text-xs">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {workspace.transactions.map((tx) => (
                        <TableRow key={tx.id}>
                          <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                            {new Date(tx.occurredAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant={
                                  tx.kind === "INCOME" ? "default" : "outline"
                                }
                                className="font-mono text-[10px]"
                              >
                                {tx.kind}
                              </Badge>
                              <span className="text-xs font-medium">
                                {tx.title}
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {tx.category.replaceAll("_", " ")}
                              {tx.referenceCode ? ` · Ref: ${tx.referenceCode}` : ""}
                            </p>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            <p>{tx.sponsorOrCounterparty || "—"}</p>
                            {tx.event && (
                              <p className="font-mono text-[11px]">
                                {tx.event.title}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold">
                            {tx.kind === "INCOME" ? "+" : "-"}
                            {formatInr(tx.amountInr)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1">
                              {tx.receiptUrl && (
                                <a
                                  href={tx.receiptUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Open document"
                                  className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                  <ExternalLink className="size-3.5" />
                                </a>
                              )}
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                disabled={busyKey === `del-tx:${tx.id}`}
                                onClick={() => void handleDeleteTx(tx.id)}
                                title="Delete ledger entry"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}

          {canManage && subTab === "events" && (
            <Card>
              <CardHeader className="border-b border-border/70 pb-3">
                <CardTitle className="text-sm font-medium">
                  Per-Event Financial Rollup
                </CardTitle>
                <CardDescription className="text-xs">
                  Event sponsorships/fees compared against recorded expenses and
                  pending claims.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {workspace.eventBreakdown.length === 0 ? (
                  <div className="p-10 text-center font-mono text-xs text-muted-foreground">
                    Tag ledger transactions or claims to an Event to inspect per-event P&amp;L.
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Event</TableHead>
                        <TableHead className="text-right text-xs">Income</TableHead>
                        <TableHead className="text-right text-xs">Expenses</TableHead>
                        <TableHead className="text-right text-xs">Pending Claims</TableHead>
                        <TableHead className="text-right text-xs">Net Balance</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {workspace.eventBreakdown.map((ev) => (
                        <TableRow key={ev.eventId}>
                          <TableCell className="text-xs font-medium">
                            {ev.eventTitle}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatInr(ev.incomeInr)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatInr(ev.expenseInr)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground">
                            {formatInr(ev.pendingClaimsInr)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold">
                            {formatInr(ev.netInr)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      <Dialog open={claimDialogOpen} onOpenChange={setClaimDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Submit Reimbursement Claim</DialogTitle>
            <DialogDescription>
              Log out-of-pocket event expenses or approved vendor bills with your
              UPI handle and receipt URL.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSubmitClaim(e)} className="space-y-3">
            <AiAutofillBar
              formKey="finance_claim"
              getCurrentValues={() => ({
                title: claimTitle,
                category: claimCategory,
                amountInr: claimAmount,
                upiId: claimUpi,
                receiptUrl: claimReceipt,
                notes: claimNotes,
              })}
              onApply={(fields) => {
                if (typeof fields.title === "string") setClaimTitle(fields.title)
                if (typeof fields.category === "string")
                  setClaimCategory(fields.category as FinanceCategory)
                if (typeof fields.amountInr === "string")
                  setClaimAmount(fields.amountInr)
                if (typeof fields.upiId === "string") setClaimUpi(fields.upiId)
                if (typeof fields.receiptUrl === "string")
                  setClaimReceipt(fields.receiptUrl)
                if (typeof fields.notes === "string") setClaimNotes(fields.notes)
              }}
              placeholder="Paste bill note (e.g. Printed 2 standees ₹1450 paid via ujjwal@okicici)..."
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="rc-title" className="text-xs">
                  Expense Title
                </Label>
                <Input
                  id="rc-title"
                  value={claimTitle}
                  onChange={(e) => setClaimTitle(e.target.value)}
                  placeholder="Printed standees for AlgoMania contest"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="rc-amount" className="text-xs">
                  Amount (INR)
                </Label>
                <Input
                  id="rc-amount"
                  type="number"
                  min={1}
                  value={claimAmount}
                  onChange={(e) => setClaimAmount(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Category</Label>
                <Select
                  value={claimCategory}
                  onValueChange={(v) => setClaimCategory(v as FinanceCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_OPTIONS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Linked Event (Optional)</Label>
                <Select value={claimEventId} onValueChange={setClaimEventId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Club General</SelectItem>
                    {(workspace?.options.events ?? []).map((ev) => (
                      <SelectItem key={ev.id} value={ev.id}>
                        {ev.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Linked Procurement (Optional)</Label>
                <Select value={claimProcId} onValueChange={setClaimProcId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Not linked</SelectItem>
                    {(workspace?.options.procurements ?? []).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title} ({p.itemName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="rc-upi" className="text-xs">
                  UPI ID / Payout Hint
                </Label>
                <Input
                  id="rc-upi"
                  value={claimUpi}
                  onChange={(e) => setClaimUpi(e.target.value)}
                  placeholder="name@okaxis"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="rc-receipt" className="text-xs">
                  Receipt Link (Drive / PDF URL)
                </Label>
                <Input
                  id="rc-receipt"
                  type="url"
                  value={claimReceipt}
                  onChange={(e) => setClaimReceipt(e.target.value)}
                  placeholder="https://drive.google.com/..."
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="rc-notes" className="text-xs">
                  Notes
                </Label>
                <Input
                  id="rc-notes"
                  value={claimNotes}
                  onChange={(e) => setClaimNotes(e.target.value)}
                  placeholder="Optional breakdown"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setClaimDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busyKey === "claim-create"}>
                {busyKey === "claim-create" ? "Submitting..." : "Submit Claim"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={txDialogOpen} onOpenChange={setTxDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Club Ledger Entry</DialogTitle>
            <DialogDescription>
              Log incoming sponsorship grants, college budgets, or direct
              club/event expenses.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSubmitTx(e)} className="space-y-3">
            <AiAutofillBar
              formKey="finance_transaction"
              getCurrentValues={() => ({
                kind: txKind,
                category: txCategory,
                title: txTitle,
                amountInr: txAmount,
                counterparty: txParty,
                reference: txRef,
              })}
              onApply={(fields) => {
                if (fields.kind === "INCOME" || fields.kind === "EXPENSE") {
                  setTxKind(fields.kind)
                }
                if (typeof fields.category === "string")
                  setTxCategory(fields.category as FinanceCategory)
                if (typeof fields.title === "string") setTxTitle(fields.title)
                if (typeof fields.amountInr === "string")
                  setTxAmount(fields.amountInr)
                if (typeof fields.counterparty === "string")
                  setTxParty(fields.counterparty)
                if (typeof fields.reference === "string")
                  setTxRef(fields.reference)
              }}
              placeholder="Paste sponsor email or payment line (e.g. ₹15000 sponsorship from CodeChef Ref UTR-9876)..."
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Entry Type</Label>
                <Select
                  value={txKind}
                  onValueChange={(v) => setTxKind(v as FinanceEntryKind)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INCOME">Income / Grant (+)</SelectItem>
                    <SelectItem value="EXPENSE">Direct Expense (-)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Category</Label>
                <Select
                  value={txCategory}
                  onValueChange={(v) => setTxCategory(v as FinanceCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_OPTIONS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="tx-title" className="text-xs">
                  Title
                </Label>
                <Input
                  id="tx-title"
                  value={txTitle}
                  onChange={(e) => setTxTitle(e.target.value)}
                  placeholder="Title Sponsor Grant — Winter Series"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="tx-amount" className="text-xs">
                  Amount (INR)
                </Label>
                <Input
                  id="tx-amount"
                  type="number"
                  min={1}
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Linked Event (Optional)</Label>
                <Select value={txEventId} onValueChange={setTxEventId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Club General</SelectItem>
                    {(workspace?.options.events ?? []).map((ev) => (
                      <SelectItem key={ev.id} value={ev.id}>
                        {ev.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="tx-party" className="text-xs">
                  Sponsor / Payee
                </Label>
                <Input
                  id="tx-party"
                  value={txParty}
                  onChange={(e) => setTxParty(e.target.value)}
                  placeholder="Sponsor name or vendor"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="tx-ref" className="text-xs">
                  Invoice / UTR Ref
                </Label>
                <Input
                  id="tx-ref"
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="INV-2026-04"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="tx-receipt" className="text-xs">
                  Document / Invoice URL
                </Label>
                <Input
                  id="tx-receipt"
                  type="url"
                  value={txReceipt}
                  onChange={(e) => setTxReceipt(e.target.value)}
                  placeholder="https://drive.google.com/..."
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTxDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busyKey === "tx-create"}>
                {busyKey === "tx-create" ? "Saving..." : "Record Entry"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ClaimPayoutDialog
        key={`${payoutModal?.claim.id ?? "none"}-${payoutModal?.mode ?? ""}`}
        claim={payoutModal?.claim ?? null}
        mode={payoutModal?.mode ?? null}
        onOpenChange={(open) => {
          if (!open) setPayoutModal(null)
        }}
        onCompleted={(next, msg) => {
          setWorkspace(next)
          setPayoutModal(null)
          setBanner({ type: "success", message: msg })
        }}
      />
    </div>
  )
}
