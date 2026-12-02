import { useMemo, useState, type FormEvent } from "react"
import {
  AlertCircle,
  ArrowLeftRight,
  Package,
  Search,
  ShoppingCart,
  Store,
} from "lucide-react"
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
import {
  ApiError,
  type AssetCondition,
  createInventoryCheckout,
  createInventoryItem,
  createProcurementRequest,
  createVendor,
  fulfillProcurementRequest,
  type InventoryCategory,
  type InventoryItemKind,
  type InventoryItemRecord,
  type LogisticsOptionsResponse,
  type ProcurementRecord,
  updateInventoryItem,
  updateProcurementRequest,
  updateVendor,
  type VendorCategory,
  type VendorRecord,
} from "@/lib/api"

const INVENTORY_CATEGORIES: InventoryCategory[] = [
  "AUDIO_VIDEO",
  "CABLES_ADAPTERS",
  "PRINT_SIGNAGE",
  "STATIONERY",
  "SWAG_PRIZES",
  "HARDWARE_MISC",
]

const ASSET_CONDITIONS: AssetCondition[] = [
  "NEW",
  "GOOD",
  "FAIR",
  "DAMAGED",
  "RETIRED",
]

const VENDOR_CATEGORIES: VendorCategory[] = [
  "PRINTING",
  "MERCHANDISE",
  "HARDWARE",
  "STATIONERY",
  "REFRESHMENTS",
  "AV_RENTAL",
  "OTHER",
]

function InventoryItemForm({
  item,
  onSaved,
  onClose,
}: {
  item: InventoryItemRecord | null
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const [name, setName] = useState(item?.name ?? "")
  const [sku, setSku] = useState(item?.sku ?? "")
  const [category, setCategory] = useState<InventoryCategory>(
    item?.category ?? "HARDWARE_MISC",
  )
  const [kind, setKind] = useState<InventoryItemKind>(
    item?.kind ?? "REUSABLE_ASSET",
  )
  const [totalQty, setTotalQty] = useState(String(item?.totalQty ?? 1))
  const [minThreshold, setMinThreshold] = useState(
    String(item?.minThreshold ?? 0),
  )
  const [condition, setCondition] = useState<AssetCondition>(
    item?.condition ?? "GOOD",
  )
  const [unitLabel, setUnitLabel] = useState(item?.unitLabel ?? "pcs")
  const [storageLocation, setStorageLocation] = useState(
    item?.storageLocation ?? "",
  )
  const [notes, setNotes] = useState(item?.notes ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsedTotal = Number(totalQty)
    const parsedThreshold = Number(minThreshold)
    if (!Number.isInteger(parsedTotal) || parsedTotal < 0) {
      setError("Total quantity must be a non-negative integer.")
      return
    }
    if (!Number.isInteger(parsedThreshold) || parsedThreshold < 0) {
      setError("Low-stock threshold must be a non-negative integer.")
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        sku: sku.trim() || null,
        name: name.trim(),
        category,
        kind,
        totalQty: parsedTotal,
        minThreshold: parsedThreshold,
        condition,
        unitLabel: unitLabel.trim() || "pcs",
        storageLocation: storageLocation.trim() || null,
        notes: notes.trim() || null,
      }
      if (item) {
        await updateInventoryItem(item.id, payload)
        onSaved(`Updated "${payload.name}".`)
      } else {
        await createInventoryItem(payload)
        onSaved(`Added "${payload.name}" to Store Room.`)
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save store item.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="inventory_item"
        getCurrentValues={() => ({
          name,
          sku,
          category,
          totalQty,
          minThreshold,
          unitLabel,
          condition,
          storageLocation,
          notes,
        })}
        onApply={(fields) => {
          if (typeof fields.name === "string") setName(fields.name)
          if (typeof fields.sku === "string") setSku(fields.sku)
          if (
            fields.category === "AUDIO_VIDEO" ||
            fields.category === "CABLES_ADAPTERS" ||
            fields.category === "PRINT_SIGNAGE" ||
            fields.category === "STATIONERY" ||
            fields.category === "SWAG_PRIZES" ||
            fields.category === "HARDWARE_MISC"
          ) {
            setCategory(fields.category)
          }
          if (typeof fields.totalQty === "string") setTotalQty(fields.totalQty)
          if (typeof fields.minThreshold === "string")
            setMinThreshold(fields.minThreshold)
          if (typeof fields.unitLabel === "string")
            setUnitLabel(fields.unitLabel)
          if (
            fields.condition === "NEW" ||
            fields.condition === "GOOD" ||
            fields.condition === "FAIR" ||
            fields.condition === "DAMAGED" ||
            fields.condition === "RETIRED"
          ) {
            setCondition(fields.condition)
          }
          if (typeof fields.storageLocation === "string")
            setStorageLocation(fields.storageLocation)
          if (typeof fields.notes === "string") setNotes(fields.notes)
        }}
        placeholder="e.g. 12 HDMI 5m cables stored in Cupboard B..."
      />
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2 space-y-1.5">
          <Label htmlFor="inv-name">Item Name</Label>
          <Input
            id="inv-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. HDMI 2.1 Cable (5m)"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inv-sku">SKU / Tag (Optional)</Label>
          <Input
            id="inv-sku"
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="STORE-AV-01"
            className="font-mono text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select
            value={category}
            onValueChange={(v) => setCategory(v as InventoryCategory)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {INVENTORY_CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Kind</Label>
          <Select
            value={kind}
            onValueChange={(v) => setKind(v as InventoryItemKind)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="REUSABLE_ASSET">Reusable Asset</SelectItem>
              <SelectItem value="CONSUMABLE">Consumable</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Condition</Label>
          <Select
            value={condition}
            onValueChange={(v) => setCondition(v as AssetCondition)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ASSET_CONDITIONS.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="inv-qty">Total Quantity</Label>
          <Input
            id="inv-qty"
            type="number"
            min={0}
            required
            value={totalQty}
            onChange={(e) => setTotalQty(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inv-threshold">Low-Stock Alert At</Label>
          <Input
            id="inv-threshold"
            type="number"
            min={0}
            required
            value={minThreshold}
            onChange={(e) => setMinThreshold(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inv-unit">Unit Label</Label>
          <Input
            id="inv-unit"
            required
            value={unitLabel}
            onChange={(e) => setUnitLabel(e.target.value)}
            placeholder="pcs / packs / rolls"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="inv-loc">Store Room Location (Optional)</Label>
        <Input
          id="inv-loc"
          value={storageLocation}
          onChange={(e) => setStorageLocation(e.target.value)}
          placeholder="e.g. SAC Cupboard B · Top Shelf"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="inv-notes">Notes (Optional)</Label>
        <textarea
          id="inv-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : item ? "Save Changes" : "Add Item"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function InventoryItemDialog({
  open,
  onOpenChange,
  item,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: InventoryItemRecord | null
  onSaved: (message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Package className="size-4" />
            {item ? "Edit Store Item" : "Add Store Room Item"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Track reusable hardware or consumables stored by Algonauts.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <InventoryItemForm
            key={item?.id ?? "new-item"}
            item={item}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function CheckoutItemForm({
  preselectedItem,
  options,
  onSaved,
  onClose,
}: {
  preselectedItem: InventoryItemRecord | null
  options: LogisticsOptionsResponse
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const availableItems = options.inventoryItems.filter(
    (item) => item.availableQty > 0,
  )
  const [itemId, setItemId] = useState(
    preselectedItem?.id ?? availableItems[0]?.id ?? "",
  )
  const [custodianUserId, setCustodianUserId] = useState("")
  const [memberSearch, setMemberSearch] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [dueAt, setDueAt] = useState("")
  const [purpose, setPurpose] = useState("")
  const [markConsumed, setMarkConsumed] = useState(
    preselectedItem?.kind === "CONSUMABLE",
  )
  const [notes, setNotes] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedItem = options.inventoryItems.find((i) => i.id === itemId)

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    if (!q) return options.members
    return options.members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
    )
  }, [memberSearch, options.members])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!itemId) {
      setError("Select an item to issue.")
      return
    }
    if (!custodianUserId) {
      setError("Select the member taking custody.")
      return
    }
    const parsedQty = Number(quantity)
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setError("Quantity must be at least 1.")
      return
    }

    setSubmitting(true)
    try {
      const res = await createInventoryCheckout({
        itemId,
        custodianUserId,
        quantity: parsedQty,
        purpose: purpose.trim() || null,
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
        markConsumed:
          selectedItem?.kind === "CONSUMABLE" ? markConsumed : false,
        notes: notes.trim() || null,
      })
      onSaved(
        `Issued ${res.checkout.quantity} ${res.checkout.item.unitLabel} of "${res.checkout.item.name}" to ${res.checkout.custodian.name}.`,
      )
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to issue store item.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="inventory_checkout"
        getCurrentValues={() => ({ quantity, dueAt, purpose, notes })}
        onApply={(fields) => {
          if (typeof fields.quantity === "string") setQuantity(fields.quantity)
          if (typeof fields.dueAt === "string") setDueAt(fields.dueAt)
          if (typeof fields.purpose === "string") setPurpose(fields.purpose)
          if (typeof fields.notes === "string") setNotes(fields.notes)
        }}
        placeholder="e.g. Issuing 3 extension boards for Hackathon room 301 until Sunday..."
      />
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Store Item</Label>
        <Select value={itemId} onValueChange={setItemId}>
          <SelectTrigger>
            <SelectValue placeholder="Choose available item" />
          </SelectTrigger>
          <SelectContent>
            {availableItems.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name} ({item.availableQty} {item.unitLabel} free)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label>Custodian Member</Label>
          <div className="relative w-48">
            <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
            <Input
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Filter members..."
              className="h-7 pl-7 text-xs"
            />
          </div>
        </div>
        <Select value={custodianUserId} onValueChange={setCustodianUserId}>
          <SelectTrigger>
            <SelectValue placeholder="Choose custodian" />
          </SelectTrigger>
          <SelectContent>
            {filteredMembers.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name} ({m.email})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="chk-qty">
            Quantity{" "}
            {selectedItem
              ? `(max ${selectedItem.availableQty} ${selectedItem.unitLabel})`
              : ""}
          </Label>
          <Input
            id="chk-qty"
            type="number"
            min={1}
            max={selectedItem?.availableQty ?? 10000}
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="chk-due">Expected Return (Optional)</Label>
          <Input
            id="chk-due"
            type="datetime-local"
            disabled={selectedItem?.kind === "CONSUMABLE" && markConsumed}
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
          />
        </div>
      </div>

      {selectedItem?.kind === "CONSUMABLE" && (
        <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
          <input
            type="checkbox"
            checked={markConsumed}
            onChange={(e) => setMarkConsumed(e.target.checked)}
            className="size-3.5 accent-foreground"
          />
          <span>
            Issue permanently as consumed (no return expected; deducts total
            store stock)
          </span>
        </label>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="chk-purpose">Event / Purpose (Optional)</Label>
        <Input
          id="chk-purpose"
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          placeholder="e.g. Auditorium AV Setup for CodeRush"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="chk-notes">Notes (Optional)</Label>
        <Input
          id="chk-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Condition or serial number notes..."
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={submitting || availableItems.length === 0}
        >
          {submitting ? "Issuing..." : "Confirm Checkout"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function CheckoutItemDialog({
  open,
  onOpenChange,
  preselectedItem,
  options,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  preselectedItem: InventoryItemRecord | null
  options: LogisticsOptionsResponse | null
  onSaved: (message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ArrowLeftRight className="size-4" />
            Issue Store Item / Assign Custody
          </DialogTitle>
          <DialogDescription className="text-xs">
            Record exactly who took club equipment or consumables and when it is
            expected back.
          </DialogDescription>
        </DialogHeader>
        {open && options && (
          <CheckoutItemForm
            key={preselectedItem?.id ?? "checkout"}
            preselectedItem={preselectedItem}
            options={options}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function VendorForm({
  vendor,
  onSaved,
  onClose,
}: {
  vendor: VendorRecord | null
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const [name, setName] = useState(vendor?.name ?? "")
  const [category, setCategory] = useState<VendorCategory>(
    vendor?.category ?? "PRINTING",
  )
  const [contactPerson, setContactPerson] = useState(
    vendor?.contactPerson ?? "",
  )
  const [contactChannel, setContactChannel] = useState(
    vendor?.contactChannel ?? "",
  )
  const [email, setEmail] = useState(vendor?.email ?? "")
  const [address, setAddress] = useState(vendor?.address ?? "")
  const [paymentTerms, setPaymentTerms] = useState(vendor?.paymentTerms ?? "")
  const [leadTimeDays, setLeadTimeDays] = useState(
    vendor?.leadTimeDays !== null && vendor?.leadTimeDays !== undefined
      ? String(vendor.leadTimeDays)
      : "",
  )
  const [isPreferred, setIsPreferred] = useState(vendor?.isPreferred ?? true)
  const [notes, setNotes] = useState(vendor?.notes ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsedLead = leadTimeDays.trim() ? Number(leadTimeDays.trim()) : null
    if (parsedLead !== null && (!Number.isInteger(parsedLead) || parsedLead < 0)) {
      setError("Lead time must be a non-negative integer.")
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        name: name.trim(),
        category,
        contactPerson: contactPerson.trim() || null,
        contactChannel: contactChannel.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        paymentTerms: paymentTerms.trim() || null,
        leadTimeDays: parsedLead,
        isPreferred,
        notes: notes.trim() || null,
      }
      if (vendor) {
        await updateVendor(vendor.id, payload)
        onSaved(`Updated vendor "${payload.name}".`)
      } else {
        await createVendor(payload)
        onSaved(`Added vendor "${payload.name}".`)
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save vendor.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="vendor"
        getCurrentValues={() => ({
          name,
          category,
          contactPerson,
          contactChannel,
          email,
          address,
          paymentTerms,
          leadTimeDays,
          notes,
        })}
        onApply={(fields) => {
          if (typeof fields.name === "string") setName(fields.name)
          if (
            fields.category === "PRINTING" ||
            fields.category === "MERCHANDISE" ||
            fields.category === "HARDWARE" ||
            fields.category === "STATIONERY" ||
            fields.category === "REFRESHMENTS" ||
            fields.category === "AV_RENTAL" ||
            fields.category === "OTHER"
          ) {
            setCategory(fields.category)
          }
          if (typeof fields.contactPerson === "string")
            setContactPerson(fields.contactPerson)
          if (typeof fields.contactChannel === "string")
            setContactChannel(fields.contactChannel)
          if (typeof fields.email === "string") setEmail(fields.email)
          if (typeof fields.address === "string") setAddress(fields.address)
          if (typeof fields.paymentTerms === "string")
            setPaymentTerms(fields.paymentTerms)
          if (typeof fields.leadTimeDays === "string")
            setLeadTimeDays(fields.leadTimeDays)
          if (typeof fields.notes === "string") setNotes(fields.notes)
        }}
        placeholder="Paste vendor card, WhatsApp contact, or shop details..."
      />
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ven-name">Vendor / Shop Name</Label>
          <Input
            id="ven-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Lohegaon Digital Prints"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Category</Label>
          <Select
            value={category}
            onValueChange={(v) => setCategory(v as VendorCategory)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VENDOR_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c.replaceAll("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ven-person">Contact Person (Optional)</Label>
          <Input
            id="ven-person"
            value={contactPerson}
            onChange={(e) => setContactPerson(e.target.value)}
            placeholder="e.g. Rajesh (Desk Counter)"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ven-channel">Shop Contact / Phone / Link</Label>
          <Input
            id="ven-channel"
            value={contactChannel}
            onChange={(e) => setContactChannel(e.target.value)}
            placeholder="Business contact or portal URL"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2 space-y-1.5">
          <Label htmlFor="ven-email">Billing Email (Optional)</Label>
          <Input
            id="ven-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="billing@vendor.com"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ven-lead">Lead Time (Days)</Label>
          <Input
            id="ven-lead"
            type="number"
            min={0}
            max={90}
            value={leadTimeDays}
            onChange={(e) => setLeadTimeDays(e.target.value)}
            placeholder="e.g. 2"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ven-address">Address / Campus Distance</Label>
          <Input
            id="ven-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="e.g. Main Gate Market, Charholi"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ven-terms">Payment Terms</Label>
          <Input
            id="ven-terms"
            value={paymentTerms}
            onChange={(e) => setPaymentTerms(e.target.value)}
            placeholder="e.g. UPI + GST bill on delivery"
          />
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={isPreferred}
          onChange={(e) => setIsPreferred(e.target.checked)}
          className="size-3.5 accent-foreground"
        />
        <span>Mark as preferred / designated club vendor</span>
      </label>

      <div className="space-y-1.5">
        <Label htmlFor="ven-notes">Notes (Optional)</Label>
        <textarea
          id="ven-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : vendor ? "Save Vendor" : "Add Vendor"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function VendorEditorDialog({
  open,
  onOpenChange,
  vendor,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  vendor: VendorRecord | null
  onSaved: (message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Store className="size-4" />
            {vendor ? "Edit Vendor" : "Add Designated Club Vendor"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Maintain approved print shops, merch suppliers, and hardware
            vendors with payment terms.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <VendorForm
            key={vendor?.id ?? "new-vendor"}
            vendor={vendor}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function ProcurementForm({
  procurement,
  options,
  onSaved,
  onClose,
}: {
  procurement: ProcurementRecord | null
  options: LogisticsOptionsResponse
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(procurement?.title ?? "")
  const [eventLabel, setEventLabel] = useState(procurement?.eventLabel ?? "")
  const [plannedItemName, setPlannedItemName] = useState(
    procurement?.plannedItemName ?? "",
  )
  const [plannedQty, setPlannedQty] = useState(
    String(procurement?.plannedQty ?? 1),
  )
  const [unitLabel, setUnitLabel] = useState(procurement?.unitLabel ?? "pcs")
  const [estimatedCostInr, setEstimatedCostInr] = useState(
    procurement?.estimatedCostInr !== null &&
      procurement?.estimatedCostInr !== undefined
      ? String(procurement.estimatedCostInr)
      : "",
  )
  const [plannedVendorId, setPlannedVendorId] = useState(
    procurement?.plannedVendor?.id ?? "none",
  )
  const [inventoryItemId, setInventoryItemId] = useState(
    procurement?.inventoryItem?.id ?? "none",
  )
  const [neededBy, setNeededBy] = useState(
    procurement?.neededBy
      ? new Date(procurement.neededBy).toISOString().slice(0, 10)
      : "",
  )
  const [receiptUrl, setReceiptUrl] = useState(procurement?.receiptUrl ?? "")
  const [notes, setNotes] = useState(procurement?.notes ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsedQty = Number(plannedQty)
    const parsedCost = estimatedCostInr.trim()
      ? Number(estimatedCostInr.trim())
      : null
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setError("Planned quantity must be at least 1.")
      return
    }
    if (parsedCost !== null && (!Number.isInteger(parsedCost) || parsedCost < 0)) {
      setError("Estimated cost must be a non-negative integer (INR).")
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        title: title.trim(),
        eventLabel: eventLabel.trim() || null,
        plannedItemName: plannedItemName.trim(),
        plannedQty: parsedQty,
        unitLabel: unitLabel.trim() || "pcs",
        estimatedCostInr: parsedCost,
        plannedVendorId: plannedVendorId === "none" ? null : plannedVendorId,
        inventoryItemId: inventoryItemId === "none" ? null : inventoryItemId,
        neededBy: neededBy ? new Date(neededBy).toISOString() : null,
        notes: notes.trim() || null,
      }
      if (procurement) {
        const res = await updateProcurementRequest(procurement.id, {
          ...payload,
          receiptUrl: receiptUrl.trim() || null,
        })
        onSaved(`Updated procurement "${res.procurement.title}".`)
      } else {
        const res = await createProcurementRequest(payload)
        onSaved(`Created procurement plan "${res.procurement.title}".`)
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to save procurement plan.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="procurement"
        getCurrentValues={() => ({
          title,
          eventLabel,
          plannedItemName,
          plannedQty,
          unitLabel,
          estimatedCostInr,
          neededBy,
          notes,
        })}
        onApply={(fields) => {
          if (typeof fields.title === "string") setTitle(fields.title)
          if (typeof fields.eventLabel === "string")
            setEventLabel(fields.eventLabel)
          if (typeof fields.plannedItemName === "string")
            setPlannedItemName(fields.plannedItemName)
          if (typeof fields.plannedQty === "string")
            setPlannedQty(fields.plannedQty)
          if (typeof fields.unitLabel === "string")
            setUnitLabel(fields.unitLabel)
          if (typeof fields.estimatedCostInr === "string")
            setEstimatedCostInr(fields.estimatedCostInr)
          if (typeof fields.neededBy === "string") setNeededBy(fields.neededBy)
          if (typeof fields.notes === "string") setNotes(fields.notes)
        }}
        placeholder="e.g. 200 printed contest certificates at ₹25 each needed by Friday..."
      />
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="proc-title">Request Title</Label>
          <Input
            id="proc-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Round 12 Certificates & Markers"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="proc-event">Event / Cohort Tag (Optional)</Label>
          <Input
            id="proc-event"
            value={eventLabel}
            onChange={(e) => setEventLabel(e.target.value)}
            placeholder="e.g. CodeRush Finals"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="proc-item">Planned Item Specification</Label>
        <Input
          id="proc-item"
          required
          value={plannedItemName}
          onChange={(e) => setPlannedItemName(e.target.value)}
          placeholder="e.g. 200 Glossy A3 300GSM Certificates"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="proc-qty">Planned Qty</Label>
          <Input
            id="proc-qty"
            type="number"
            min={1}
            required
            value={plannedQty}
            onChange={(e) => setPlannedQty(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="proc-unit">Unit</Label>
          <Input
            id="proc-unit"
            required
            value={unitLabel}
            onChange={(e) => setUnitLabel(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="proc-cost">Est. Cost (INR)</Label>
          <Input
            id="proc-cost"
            type="number"
            min={0}
            value={estimatedCostInr}
            onChange={(e) => setEstimatedCostInr(e.target.value)}
            placeholder="1800"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="proc-date">Needed By</Label>
          <Input
            id="proc-date"
            type="date"
            value={neededBy}
            onChange={(e) => setNeededBy(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Planned Vendor</Label>
          <Select value={plannedVendorId} onValueChange={setPlannedVendorId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Unspecified / Any shop</SelectItem>
              {options.vendors.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.name} ({v.category})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Link Store Item to Restock (Optional)</Label>
          <Select value={inventoryItemId} onValueChange={setInventoryItemId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None (One-off / event expense)</SelectItem>
              {options.inventoryItems.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name} ({item.unitLabel})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {procurement && (
        <div className="space-y-1.5">
          <Label htmlFor="proc-receipt">Receipt URL (Optional)</Label>
          <Input
            id="proc-receipt"
            value={receiptUrl}
            onChange={(e) => setReceiptUrl(e.target.value)}
            placeholder="https://drive.google.com/..."
          />
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="proc-notes">Notes (Optional)</Label>
        <textarea
          id="proc-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-lg border border-input bg-transparent px-3 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting
            ? "Saving..."
            : procurement
              ? "Save Changes"
              : "Plan Procurement"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ProcurementEditorDialog({
  open,
  onOpenChange,
  procurement,
  options,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  procurement: ProcurementRecord | null
  options: LogisticsOptionsResponse | null
  onSaved: (message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ShoppingCart className="size-4" />
            {procurement ? "Edit Procurement Plan" : "Plan Store Procurement"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Record planned item specs, quantities, estimated cost, and target
            vendor before purchase day.
          </DialogDescription>
        </DialogHeader>
        {open && options && (
          <ProcurementForm
            key={procurement?.id ?? "new-proc"}
            procurement={procurement}
            options={options}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function FulfillProcurementForm({
  procurement,
  options,
  onSaved,
  onClose,
}: {
  procurement: ProcurementRecord
  options: LogisticsOptionsResponse
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const [isSubstituted, setIsSubstituted] = useState(false)
  const [actualItemName, setActualItemName] = useState(
    procurement.plannedItemName,
  )
  const [actualQty, setActualQty] = useState(String(procurement.plannedQty))
  const [actualCostInr, setActualCostInr] = useState(
    procurement.estimatedCostInr !== null
      ? String(procurement.estimatedCostInr)
      : "",
  )
  const [actualVendorId, setActualVendorId] = useState(
    procurement.plannedVendor?.id ?? "none",
  )
  const [substitutionReason, setSubstitutionReason] = useState("")
  const [inventoryItemId, setInventoryItemId] = useState(
    procurement.inventoryItem?.id ?? "none",
  )
  const [restockInventory, setRestockInventory] = useState(
    Boolean(procurement.inventoryItem?.id),
  )
  const [receiptUrl, setReceiptUrl] = useState(procurement.receiptUrl ?? "")
  const [notes, setNotes] = useState(procurement.notes ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsedQty = Number(actualQty)
    const parsedCost = actualCostInr.trim() ? Number(actualCostInr.trim()) : null
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setError("Actual quantity must be at least 1.")
      return
    }
    if (parsedCost !== null && (!Number.isInteger(parsedCost) || parsedCost < 0)) {
      setError("Actual cost must be a non-negative integer.")
      return
    }

    const itemChanged =
      actualItemName.trim().toLowerCase() !==
      procurement.plannedItemName.toLowerCase()
    const vendorChanged =
      Boolean(procurement.plannedVendor?.id) &&
      actualVendorId !== "none" &&
      actualVendorId !== procurement.plannedVendor?.id

    if (
      (isSubstituted || itemChanged || vendorChanged) &&
      !substitutionReason.trim()
    ) {
      setError(
        "Explain why the item or vendor was substituted for club reimbursement auditability.",
      )
      return
    }

    setSubmitting(true)
    try {
      const res = await fulfillProcurementRequest(procurement.id, {
        isSubstituted: isSubstituted || itemChanged || vendorChanged,
        actualItemName: actualItemName.trim() || procurement.plannedItemName,
        actualQty: parsedQty,
        actualCostInr: parsedCost,
        actualVendorId: actualVendorId === "none" ? null : actualVendorId,
        substitutionReason: substitutionReason.trim() || null,
        inventoryItemId: inventoryItemId === "none" ? null : inventoryItemId,
        restockInventory:
          restockInventory && inventoryItemId !== "none",
        receiptUrl: receiptUrl.trim() || null,
        notes: notes.trim() || null,
      })
      onSaved(
        res.procurement.status === "SUBSTITUTED"
          ? `Recorded substituted purchase for "${res.procurement.title}".`
          : `Marked "${res.procurement.title}" purchased as planned.`,
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to record purchase.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <AiAutofillBar
        formKey="procurement_fulfill"
        getCurrentValues={() => ({
          actualItemName,
          actualQty,
          actualCostInr,
          isSubstituted,
          substitutionReason,
          receiptUrl,
          notes,
        })}
        onApply={(fields) => {
          if (typeof fields.actualItemName === "string")
            setActualItemName(fields.actualItemName)
          if (typeof fields.actualQty === "string") setActualQty(fields.actualQty)
          if (typeof fields.actualCostInr === "string")
            setActualCostInr(fields.actualCostInr)
          if (typeof fields.isSubstituted === "boolean")
            setIsSubstituted(fields.isSubstituted)
          if (typeof fields.substitutionReason === "string")
            setSubstitutionReason(fields.substitutionReason)
          if (typeof fields.receiptUrl === "string")
            setReceiptUrl(fields.receiptUrl)
          if (typeof fields.notes === "string") setNotes(fields.notes)
        }}
        placeholder="Paste final vendor bill note (qty, INR paid, substitution reason)..."
      />
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs space-y-1">
        <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          Original Plan
        </p>
        <p className="font-medium">
          {procurement.plannedQty} {procurement.unitLabel} ·{" "}
          {procurement.plannedItemName}
        </p>
        <p className="font-mono text-[11px] text-muted-foreground">
          Vendor: {procurement.plannedVendor?.name ?? "Unspecified"} · Est:{" "}
          {procurement.estimatedCostInr !== null
            ? `₹${procurement.estimatedCostInr}`
            : "—"}
        </p>
      </div>

      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border p-3 text-xs">
        <input
          type="checkbox"
          checked={isSubstituted}
          onChange={(e) => setIsSubstituted(e.target.checked)}
          className="size-3.5 accent-foreground"
        />
        <span className="font-medium">
          Item or vendor was substituted at purchase time
        </span>
      </label>

      <div className="space-y-1.5">
        <Label htmlFor="fulfill-item">Actual Item Purchased</Label>
        <Input
          id="fulfill-item"
          required
          value={actualItemName}
          onChange={(e) => setActualItemName(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="fulfill-qty">Actual Qty ({procurement.unitLabel})</Label>
          <Input
            id="fulfill-qty"
            type="number"
            min={1}
            required
            value={actualQty}
            onChange={(e) => setActualQty(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fulfill-cost">Actual Cost (INR)</Label>
          <Input
            id="fulfill-cost"
            type="number"
            min={0}
            value={actualCostInr}
            onChange={(e) => setActualCostInr(e.target.value)}
            placeholder="0"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Actual Vendor</Label>
          <Select value={actualVendorId} onValueChange={setActualVendorId}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Unspecified</SelectItem>
              {options.vendors.map((v) => (
                <SelectItem key={v.id} value={v.id}>
                  {v.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {(isSubstituted ||
        actualItemName.trim().toLowerCase() !==
          procurement.plannedItemName.toLowerCase() ||
        (Boolean(procurement.plannedVendor?.id) &&
          actualVendorId !== "none" &&
          actualVendorId !== procurement.plannedVendor?.id)) && (
        <div className="space-y-1.5">
          <Label htmlFor="fulfill-reason">
            Substitution Reason (Required for Audit)
          </Label>
          <Input
            id="fulfill-reason"
            required
            value={substitutionReason}
            onChange={(e) => setSubstitutionReason(e.target.value)}
            placeholder="e.g. Planned print shop closed; switched to alternate 300GSM matte stock"
          />
        </div>
      )}

      <div className="space-y-2 rounded-lg border border-border p-3">
        <Label className="text-xs">Auto-Restock Store Room Inventory</Label>
        <Select value={inventoryItemId} onValueChange={setInventoryItemId}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Do not link store inventory</SelectItem>
            {options.inventoryItems.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name} (Currently {item.availableQty} {item.unitLabel})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {inventoryItemId !== "none" && (
          <label className="flex cursor-pointer items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={restockInventory}
              onChange={(e) => setRestockInventory(e.target.checked)}
              className="size-3.5 accent-foreground"
            />
            <span>Add {actualQty || 0} unit(s) into store stock automatically</span>
          </label>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="fulfill-receipt">Receipt / Bill URL (Optional)</Label>
        <Input
          id="fulfill-receipt"
          value={receiptUrl}
          onChange={(e) => setReceiptUrl(e.target.value)}
          placeholder="https://drive.google.com/..."
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="fulfill-notes">Purchase Notes (Optional)</Label>
        <Input
          id="fulfill-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Recording..." : "Complete Purchase"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ProcurementFulfillDialog({
  procurement,
  onOpenChange,
  options,
  onSaved,
}: {
  procurement: ProcurementRecord | null
  onOpenChange: (open: boolean) => void
  options: LogisticsOptionsResponse | null
  onSaved: (message: string) => void
}) {
  return (
    <Dialog open={Boolean(procurement)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <ShoppingCart className="size-4" />
            Record Purchase / Substitution
          </DialogTitle>
          <DialogDescription className="text-xs">
            Log what was actually bought, document any vendor or item
            substitutions, and optionally restock store room counts.
          </DialogDescription>
        </DialogHeader>
        {procurement && options && (
          <FulfillProcurementForm
            key={procurement.id}
            procurement={procurement}
            options={options}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
