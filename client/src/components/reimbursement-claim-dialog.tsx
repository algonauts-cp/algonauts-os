import { useState, type FormEvent } from "react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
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
import { type FinanceCategory } from "@/lib/api"
import {
  EXPENSE_CLAIM_CATEGORY_OPTIONS,
  FINANCE_CATEGORY_OPTIONS,
} from "@/lib/finance-utils"

export interface SubmitReimbursementInput {
  title: string
  category: FinanceCategory
  amountInr: number
  upiOrPaymentHint: string | null
  receiptUrl: string | null
  eventId: string | null
  procurementId?: string | null
  notes: string | null
}

export function SubmitReimbursementDialog({
  open,
  onOpenChange,
  events,
  procurements = [],
  showProcurementField = false,
  busy = false,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  events: Array<{ id: string; title: string }>
  procurements?: Array<{ id: string; title: string; itemName: string }>
  showProcurementField?: boolean
  busy?: boolean
  onSubmit: (input: SubmitReimbursementInput) => Promise<void>
}) {
  const [title, setTitle] = useState("")
  const [category, setCategory] = useState<FinanceCategory>("EVENT_SUPPLIES")
  const [amount, setAmount] = useState("")
  const [upiId, setUpiId] = useState("")
  const [receiptUrl, setReceiptUrl] = useState("")
  const [eventId, setEventId] = useState("NONE")
  const [procId, setProcId] = useState("NONE")
  const [notes, setNotes] = useState("")

  const categoryChoices = showProcurementField
    ? FINANCE_CATEGORY_OPTIONS
    : EXPENSE_CLAIM_CATEGORY_OPTIONS

  const resetFields = () => {
    setTitle("")
    setCategory("EVENT_SUPPLIES")
    setAmount("")
    setUpiId("")
    setReceiptUrl("")
    setEventId("NONE")
    setProcId("NONE")
    setNotes("")
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await onSubmit({
        title: title.trim(),
        category,
        amountInr: Math.round(Number(amount)),
        upiOrPaymentHint: upiId.trim() || null,
        receiptUrl: receiptUrl.trim() || null,
        eventId: eventId === "NONE" ? null : eventId,
        ...(showProcurementField
          ? { procurementId: procId === "NONE" ? null : procId }
          : {}),
        notes: notes.trim() || null,
      })
      resetFields()
    } catch {
      // Caller surfaces banner error and keeps entered form fields intact.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Submit Reimbursement Claim</DialogTitle>
          <DialogDescription>
            Log out-of-pocket event expenses or vendor bills with your UPI
            handle and receipt link.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <AiAutofillBar
            formKey="finance_claim"
            getCurrentValues={() => ({
              title,
              category,
              amountInr: amount,
              upiId,
              receiptUrl,
              notes,
            })}
            onApply={(fields) => {
              if (typeof fields.title === "string") setTitle(fields.title)
              if (typeof fields.category === "string") {
                setCategory(fields.category as FinanceCategory)
              }
              if (typeof fields.amountInr === "string") {
                setAmount(fields.amountInr)
              }
              if (typeof fields.upiId === "string") setUpiId(fields.upiId)
              if (typeof fields.receiptUrl === "string") {
                setReceiptUrl(fields.receiptUrl)
              }
              if (typeof fields.notes === "string") setNotes(fields.notes)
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
                value={title}
                onChange={(e) => setTitle(e.target.value)}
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
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Category</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as FinanceCategory)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categoryChoices.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div
              className={
                showProcurementField ? "space-y-1" : "space-y-1 sm:col-span-2"
              }
            >
              <Label className="text-xs">Linked Event (Optional)</Label>
              <Select value={eventId} onValueChange={setEventId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Club General</SelectItem>
                  {events.map((ev) => (
                    <SelectItem key={ev.id} value={ev.id}>
                      {ev.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {showProcurementField && (
              <div className="space-y-1">
                <Label className="text-xs">Linked Procurement (Optional)</Label>
                <Select value={procId} onValueChange={setProcId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Not linked</SelectItem>
                    {procurements.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title} ({p.itemName})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="rc-upi" className="text-xs">
                UPI ID / Payout Hint
              </Label>
              <Input
                id="rc-upi"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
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
                value={receiptUrl}
                onChange={(e) => setReceiptUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="rc-notes" className="text-xs">
                Notes
              </Label>
              <Input
                id="rc-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional breakdown"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Submitting..." : "Submit Claim"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
