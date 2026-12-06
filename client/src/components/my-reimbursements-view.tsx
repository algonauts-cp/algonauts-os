import { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  IndianRupee,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import {
  SubmitReimbursementDialog,
  type SubmitReimbursementInput,
} from "@/components/reimbursement-claim-dialog"
import {
  formatInr,
  getClaimStatusBadgeVariant,
} from "@/lib/finance-utils"
import { sanitizeHttpUrl } from "@/lib/safe-format"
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
  BentoStatCard,
  PageHeader,
  SegmentedTabs,
} from "@/components/ui/page-header"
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
  createMyReimbursementClaim,
  getMyReimbursementsPortal,
  type MemberReimbursementsPortalResponse,
  type ReimbursementClaimRecord,
  withdrawMyReimbursementClaim,
} from "@/lib/api"

type ClaimFilter = "all" | "pending" | "reimbursed" | "rejected"

export function MyReimbursementsView() {
  const [portal, setPortal] =
    useState<MemberReimbursementsPortalResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmWithdrawClaim, setConfirmWithdrawClaim] =
    useState<ReimbursementClaimRecord | null>(null)
  const [filter, setFilter] = useState<ClaimFilter>("all")
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getMyReimbursementsPortal(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setPortal(res)
          setLoading(false)
          setRefreshing(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setBanner({
            type: "error",
            message:
              err instanceof ApiError
                ? err.message
                : "Could not load your reimbursement claims.",
          })
          setLoading(false)
          setRefreshing(false)
        }
      })
    return () => controller.abort()
  }, [reloadSeq])

  const handleSubmitClaim = async (input: SubmitReimbursementInput) => {
    setSubmitting(true)
    setBanner(null)
    try {
      const next = await createMyReimbursementClaim({
        title: input.title,
        category: input.category,
        amountInr: input.amountInr,
        upiOrPaymentHint: input.upiOrPaymentHint,
        receiptUrl: input.receiptUrl,
        eventId: input.eventId,
        notes: input.notes,
      })
      setPortal(next)
      setDialogOpen(false)
      setBanner({
        type: "success",
        message: "Reimbursement claim submitted for finance review.",
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not submit reimbursement claim.",
      })
      throw err
    } finally {
      setSubmitting(false)
    }
  }

  const handleWithdrawClaim = async (claim: ReimbursementClaimRecord) => {
    setBusyId(claim.id)
    setBanner(null)
    try {
      const next = await withdrawMyReimbursementClaim(claim.id)
      setPortal(next)
      setConfirmWithdrawClaim(null)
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
      setBusyId(null)
    }
  }

  const allClaims = useMemo(() => portal?.claims ?? [], [portal?.claims])

  const filteredClaims = useMemo(() => {
    if (filter === "pending") {
      return allClaims.filter(
        (c) => c.status === "SUBMITTED" || c.status === "APPROVED",
      )
    }
    if (filter === "reimbursed") {
      return allClaims.filter((c) => c.status === "REIMBURSED")
    }
    if (filter === "rejected") {
      return allClaims.filter((c) => c.status === "REJECTED")
    }
    return allClaims
  }, [allClaims, filter])

  const summary = portal?.summary

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Member Expense Claims"
        liveDot={(summary?.submittedCount ?? 0) > 0}
        title="My Reimbursements"
        description="Submit event supply or travel bills with your UPI handle and receipt link, and follow approval to payout."
        actions={
          <>
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={() => setDialogOpen(true)}
            >
              <Plus className="size-3.5" />
              <span>Submit Claim</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={refreshing}
              onClick={() => {
                setRefreshing(true)
                setReloadSeq((s) => s + 1)
              }}
              title="Refresh my claims"
              aria-label="Refresh my claims"
            >
              <RefreshCw
                className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
            </Button>
          </>
        }
      />

      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs ${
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
          {banner.type === "error" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => {
                setRefreshing(true)
                setReloadSeq((s) => s + 1)
              }}
            >
              Retry
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BentoStatCard
          label="Pending Review"
          sublabel="Submitted claims"
          value={formatInr(summary?.submittedAmountInr ?? 0)}
          badge={`${summary?.submittedCount ?? 0} open`}
          badgeVariant={
            (summary?.submittedCount ?? 0) > 0 ? "amber" : "outline"
          }
          icon={<Clock className="size-4" />}
          footer="Can be withdrawn until reviewed"
        />
        <BentoStatCard
          label="Approved Awaiting Payout"
          sublabel="Cleared by finance"
          value={formatInr(summary?.approvedAmountInr ?? 0)}
          badge={`${summary?.approvedCount ?? 0} queued`}
          badgeVariant={
            (summary?.approvedCount ?? 0) > 0 ? "indigo" : "outline"
          }
          icon={<CheckCircle2 className="size-4" />}
          footer="Queued for UPI / bank transfer"
        />
        <BentoStatCard
          label="Reimbursed Total"
          sublabel="Paid to you"
          value={formatInr(summary?.reimbursedAmountInr ?? 0)}
          badge={`${summary?.reimbursedCount ?? 0} paid`}
          badgeVariant={
            (summary?.reimbursedCount ?? 0) > 0 ? "emerald" : "outline"
          }
          icon={<IndianRupee className="size-4" />}
          footer="Includes UTR / payment references"
        />
        <BentoStatCard
          label="All Filed Claims"
          sublabel="Personal history"
          value={summary?.totalCount ?? 0}
          badge={
            (summary?.rejectedCount ?? 0) > 0
              ? `${summary?.rejectedCount} rejected`
              : "Active"
          }
          badgeVariant="outline"
          icon={<Receipt className="size-4" />}
          footer="Visible only to you and Finance leads"
        />
      </div>

      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Receipt className="size-4 text-muted-foreground" />
                <span>Claim History &amp; Payout Status</span>
              </CardTitle>
              <CardDescription className="text-xs">
                AI Autofill is available inside the claim modal — paste any
                bill summary or UPI note to pre-fill fields.
              </CardDescription>
            </div>
            <SegmentedTabs<ClaimFilter>
              value={filter}
              onChange={setFilter}
              items={[
                { id: "all", label: "All", count: allClaims.length },
                {
                  id: "pending",
                  label: "Pending",
                  count:
                    (summary?.submittedCount ?? 0) +
                    (summary?.approvedCount ?? 0),
                },
                {
                  id: "reimbursed",
                  label: "Paid",
                  count: summary?.reimbursedCount ?? 0,
                },
                {
                  id: "rejected",
                  label: "Rejected",
                  count: summary?.rejectedCount ?? 0,
                },
              ]}
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-10 text-center font-mono text-xs text-muted-foreground">
              Loading your reimbursement claims...
            </div>
          ) : filteredClaims.length === 0 ? (
            <div className="p-10 text-center text-xs text-muted-foreground">
              {allClaims.length === 0
                ? "You haven’t submitted any reimbursement claims yet. Click “Submit Claim” to log a club purchase."
                : "No claims match the selected status filter."}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Claim &amp; Details</TableHead>
                  <TableHead className="text-xs">Date</TableHead>
                  <TableHead className="text-xs">Status &amp; Reference</TableHead>
                  <TableHead className="text-right text-xs">Amount</TableHead>
                  <TableHead className="text-right text-xs">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredClaims.map((claim) => (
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
                      {claim.notes && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {claim.notes}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {new Date(claim.incurredAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={getClaimStatusBadgeVariant(claim.status)}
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
                        {(() => {
                          const safeUrl = sanitizeHttpUrl(claim.receiptUrl)
                          return safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Open receipt"
                              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              <ExternalLink className="size-3.5" />
                            </a>
                          ) : null
                        })()}
                        {claim.status === "SUBMITTED" && (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            title="Withdraw claim"
                            aria-label="Withdraw claim"
                            disabled={busyId === claim.id}
                            onClick={() => setConfirmWithdrawClaim(claim)}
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

      <SubmitReimbursementDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        events={portal?.events ?? []}
        busy={submitting}
        onSubmit={handleSubmitClaim}
      />

      <ConfirmActionDialog
        open={Boolean(confirmWithdrawClaim)}
        onOpenChange={(open) => {
          if (!open) setConfirmWithdrawClaim(null)
        }}
        title="Withdraw Reimbursement Claim"
        description={
          confirmWithdrawClaim
            ? `Withdraw ${confirmWithdrawClaim.claimCode} (${confirmWithdrawClaim.title}) for ${formatInr(confirmWithdrawClaim.amountInr)}?`
            : ""
        }
        confirmLabel="Withdraw Claim"
        busy={Boolean(
          confirmWithdrawClaim && busyId === confirmWithdrawClaim.id,
        )}
        onConfirm={() => {
          if (confirmWithdrawClaim) {
            return handleWithdrawClaim(confirmWithdrawClaim)
          }
        }}
      />
    </div>
  )
}
