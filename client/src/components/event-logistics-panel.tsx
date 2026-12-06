import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  Boxes,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  MapPin,
  Minus,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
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
import { BentoStatCard } from "@/components/ui/page-header"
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
  commitEventLogisticsCsv,
  createEventLogisticsItem,
  deleteEventLogisticsItem,
  downloadEventLogisticsCsv,
  type EventCandidateMember,
  type EventLogisticsCsvPreviewResult,
  type EventLogisticsItemRecord,
  type EventLogisticsStatus,
  type EventLogisticsWorkspace,
  type EventRecord,
  getEventLogisticsWorkspace,
  previewEventLogisticsCsv,
  updateEventLogisticsItem,
} from "@/lib/api"

const LOGISTICS_STATUS_OPTIONS: Array<{
  value: EventLogisticsStatus
  label: string
}> = [
  { value: "NEEDED", label: "Needed" },
  { value: "ORDERED", label: "Ordered" },
  { value: "READY", label: "Ready" },
  { value: "PACKED", label: "Packed" },
  { value: "DEPLOYED", label: "Deployed" },
]

const CATEGORY_PRESETS = [
  "General",
  "AV & Sound",
  "Print & Signage",
  "Cables & Power",
  "Stationery",
  "Swag & Prizes",
  "Refreshments",
  "Stage & Decor",
]

const SAMPLE_LOGISTICS_CSV = [
  "itemName,category,requiredQty,securedQty,unitLabel,status,estimatedUnitCostInr,roomCode,notes",
  "Wireless Handheld Mics,AV & Sound,4,2,pcs,ORDERED,1200,,Pair with fresh AA batteries",
  "Extension Boards (6-Socket),Cables & Power,12,12,pcs,READY,450,,One per two rows in hall",
  "Standee Banners (6x3 ft),Print & Signage,4,0,pcs,NEEDED,1400,,Lobby + Registration Desk",
  "Participant ID Lanyards,Stationery,150,150,pcs,PACKED,35,,Boxed at registration table",
].join("\n")

function statusBadgeVariant(
  status: EventLogisticsStatus,
): "emerald" | "indigo" | "amber" | "outline" {
  switch (status) {
    case "READY":
    case "DEPLOYED":
      return "emerald"
    case "PACKED":
      return "indigo"
    case "ORDERED":
      return "amber"
    case "NEEDED":
    default:
      return "outline"
  }
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount)
}

export function EventLogisticsPanel({
  actor,
  event,
  candidates = [],
  onLogisticsCountChange,
}: {
  actor: AuthUser
  event: EventRecord
  candidates?: EventCandidateMember[]
  onLogisticsCountChange?: (eventId: string, logisticsCount: number) => void
}) {
  const [workspace, setWorkspace] = useState<EventLogisticsWorkspace | null>(
    null,
  )
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("ALL")
  const [statusFilter, setStatusFilter] = useState<"ALL" | EventLogisticsStatus>(
    "ALL",
  )

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingItem, setEditingItem] =
    useState<EventLogisticsItemRecord | null>(null)
  const [deletingItem, setDeletingItem] =
    useState<EventLogisticsItemRecord | null>(null)
  const [csvModalOpen, setCsvModalOpen] = useState(false)

  const handleRefresh = async () => {
    setRefreshing(true)
    setBanner(null)
    try {
      const res = await getEventLogisticsWorkspace(event.id)
      setWorkspace(res)
      onLogisticsCountChange?.(event.id, res.summary.totalItems)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to refresh event logistics.",
      })
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    getEventLogisticsWorkspace(event.id, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setWorkspace(res)
        onLogisticsCountChange?.(event.id, res.summary.totalItems)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setBanner({
          type: "error",
          message:
            err instanceof ApiError
              ? err.message
              : "Failed to load event logistics.",
        })
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [event.id, onLogisticsCountChange])

  const canManage =
    workspace?.canManage ??
    (event.capabilities.canManageLogistics ||
      actor.isAdmin ||
      actor.permissions.includes("logistics:manage"))

  const items = useMemo(() => workspace?.items ?? [], [workspace?.items])

  const categoryOptions = useMemo(() => {
    const set = new Set<string>()
    for (const item of items) {
      if (item.category) set.add(item.category)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [items])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((item) => {
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) {
        return false
      }
      if (statusFilter !== "ALL" && item.status !== statusFilter) {
        return false
      }
      if (!q) return true
      const haystack = [
        item.itemName,
        item.category,
        item.unitLabel,
        item.assignedRoom?.roomCode ?? "",
        item.assignedRoom?.name ?? "",
        item.assignee?.name ?? "",
        item.notes ?? "",
      ]
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [categoryFilter, items, search, statusFilter])

  const crewOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; email: string }>()
    for (const member of event.roster) {
      map.set(member.userId, {
        id: member.userId,
        name: member.name,
        email: member.email,
      })
    }
    for (const candidate of candidates) {
      if (!map.has(candidate.id)) {
        map.set(candidate.id, {
          id: candidate.id,
          name: candidate.name,
          email: candidate.email,
        })
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    )
  }, [candidates, event.roster])

  const applyUpdatedWorkspace = (
    next: EventLogisticsWorkspace,
    message?: string,
  ) => {
    setWorkspace(next)
    onLogisticsCountChange?.(event.id, next.summary.totalItems)
    if (message) {
      setBanner({ type: "success", message })
    }
  }

  const handleQuickQtyChange = async (
    item: EventLogisticsItemRecord,
    nextSecured: number,
  ) => {
    const clamped = Math.max(0, nextSecured)
    if (clamped === item.securedQty) return
    const nextStatus: EventLogisticsStatus =
      clamped >= item.requiredQty &&
      (item.status === "NEEDED" || item.status === "ORDERED")
        ? "READY"
        : item.status

    setBusyKey(`qty:${item.id}`)
    setBanner(null)
    try {
      const res = await updateEventLogisticsItem(event.id, item.id, {
        securedQty: clamped,
        status: nextStatus,
      })
      applyUpdatedWorkspace(res)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to update item quantity.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleQuickStatusChange = async (
    item: EventLogisticsItemRecord,
    nextStatus: EventLogisticsStatus,
  ) => {
    if (nextStatus === item.status) return
    setBusyKey(`status:${item.id}`)
    setBanner(null)
    try {
      const res = await updateEventLogisticsItem(event.id, item.id, {
        status: nextStatus,
      })
      applyUpdatedWorkspace(res)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to update item status.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleExportCsv = async () => {
    setBusyKey("export")
    setBanner(null)
    try {
      await downloadEventLogisticsCsv(event.id, event.title)
      setBanner({
        type: "success",
        message: `Exported logistics sheet for "${event.title}".`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Failed to export event logistics CSV.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const summary = workspace?.summary ?? {
    totalItems: event.stats.logisticsCount,
    totalRequiredQty: 0,
    totalSecuredQty: 0,
    readyOrDeployedCount: 0,
    deficitCount: 0,
    totalEstimatedCostInr: 0,
  }

  const readinessPct =
    summary.totalRequiredQty > 0
      ? Math.min(
          100,
          Math.round(
            (summary.totalSecuredQty / summary.totalRequiredQty) * 100,
          ),
        )
      : 0

  return (
    <div className="space-y-4">
      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === "error" ? (
              <AlertCircle className="size-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="size-3.5 shrink-0" />
            )}
            <span>{banner.message}</span>
          </span>
          <button
            type="button"
            className="font-mono text-[10px] underline underline-offset-2"
            onClick={() => setBanner(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <BentoStatCard
          label="Requirement Lines"
          sublabel="Event-specific gear & supplies"
          value={summary.totalItems}
          badge={summary.deficitCount > 0 ? `${summary.deficitCount} deficit` : "Covered"}
          badgeVariant={summary.deficitCount > 0 ? "amber" : "emerald"}
          footer={`${summary.readyOrDeployedCount} ready / packed / deployed`}
          icon={<Boxes className="size-3.5" />}
        />
        <BentoStatCard
          label="Units Secured"
          sublabel="Secured vs required quantities"
          value={`${summary.totalSecuredQty} / ${summary.totalRequiredQty}`}
          badge={`${readinessPct}%`}
          badgeVariant={readinessPct >= 100 ? "emerald" : "indigo"}
          footer={
            summary.totalRequiredQty === 0
              ? "Add your first requirement item"
              : `${Math.max(0, summary.totalRequiredQty - summary.totalSecuredQty)} units still needed`
          }
          icon={<PackageCheck className="size-3.5" />}
        />
        <BentoStatCard
          label="Ready & Staged"
          sublabel="Cleared for floor rollout"
          value={summary.readyOrDeployedCount}
          badge={
            summary.totalItems > 0
              ? `${Math.round((summary.readyOrDeployedCount / summary.totalItems) * 100)}% lines`
              : "0%"
          }
          badgeVariant="emerald"
          footer="Ready, Packed, or Deployed status"
          icon={<CheckCircle2 className="size-3.5" />}
        />
        <BentoStatCard
          label="Est. Requirement Cost"
          sublabel="Based on required quantities"
          value={formatInr(summary.totalEstimatedCostInr)}
          badge="INR"
          badgeVariant="outline"
          footer="Unit cost × required qty"
          icon={<FileSpreadsheet className="size-3.5" />}
        />
      </div>

      <Card>
        <CardHeader className="border-b border-border/60 pb-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="text-base">
                Event Logistics Manifest · {event.title}
              </CardTitle>
              <CardDescription className="text-xs">
                Track custom items, exact quantities, assigned rooms, and rollout
                status scoped strictly to this event. Upload or export via CSV.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={refreshing}
                onClick={() => void handleRefresh()}
                className="gap-1.5 font-mono text-xs"
              >
                <RefreshCw
                  className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
                <span>Refresh</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyKey === "export" || items.length === 0}
                onClick={() => void handleExportCsv()}
                className="gap-1.5 font-mono text-xs"
              >
                <Download className="size-3.5" />
                <span>Export CSV</span>
              </Button>

              {canManage && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setCsvModalOpen(true)}
                    className="gap-1.5 font-mono text-xs"
                  >
                    <Upload className="size-3.5" />
                    <span>Upload CSV</span>
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setEditingItem(null)
                      setEditorOpen(true)
                    }}
                    className="gap-1.5 font-mono text-xs"
                  >
                    <Plus className="size-3.5" />
                    <span>Add Item</span>
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, category, room code, assignee, or notes..."
                className="h-8 pl-8 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={categoryFilter}
                onValueChange={(value) => setCategoryFilter(value)}
              >
                <SelectTrigger className="h-8 w-[160px] font-mono text-xs">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Categories</SelectItem>
                  {categoryOptions.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(value) =>
                  setStatusFilter(value as "ALL" | EventLogisticsStatus)
                }
              >
                <SelectTrigger className="h-8 w-[145px] font-mono text-xs">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  {LOGISTICS_STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center font-mono text-xs text-muted-foreground">
              Loading event logistics manifest...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-muted/40 text-muted-foreground">
                <Boxes className="size-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  {items.length === 0
                    ? "No logistics requirements added for this event yet"
                    : "No logistics items match the current filters"}
                </p>
                <p className="max-w-md text-xs text-muted-foreground">
                  {items.length === 0
                    ? "Add custom equipment, quantities, room drops, or upload a CSV checklist tailored to this event."
                    : "Try clearing the search query or switching the category/status filter."}
                </p>
              </div>
              {canManage && items.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setCsvModalOpen(true)}
                    className="gap-1.5 font-mono text-xs"
                  >
                    <Upload className="size-3.5" />
                    <span>Upload CSV</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setEditingItem(null)
                      setEditorOpen(true)
                    }}
                    className="gap-1.5 font-mono text-xs"
                  >
                    <Plus className="size-3.5" />
                    <span>Add First Item</span>
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Item & Notes</TableHead>
                  <TableHead className="text-xs">Category</TableHead>
                  <TableHead className="text-xs">Qty (Secured / Req)</TableHead>
                  <TableHead className="text-xs">Status</TableHead>
                  <TableHead className="text-xs">Est. Cost</TableHead>
                  <TableHead className="text-xs">Room / Owner</TableHead>
                  {canManage && (
                    <TableHead className="text-right text-xs">Actions</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map((item) => {
                  const pct =
                    item.requiredQty > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (item.securedQty / item.requiredQty) * 100,
                          ),
                        )
                      : 0
                  const hasDeficit = item.securedQty < item.requiredQty
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="max-w-[260px] py-2.5 align-top">
                        <p className="text-xs font-medium text-foreground">
                          {item.itemName}
                        </p>
                        {item.notes && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                            {item.notes}
                          </p>
                        )}
                      </TableCell>

                      <TableCell className="align-top">
                        <Badge
                          variant="secondary"
                          className="font-mono text-[10px]"
                        >
                          {item.category}
                        </Badge>
                      </TableCell>

                      <TableCell className="min-w-[165px] align-top">
                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span
                            className={
                              hasDeficit
                                ? "font-semibold text-amber-700 dark:text-amber-300 tabular-nums"
                                : "font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums"
                            }
                          >
                            {item.securedQty}
                          </span>
                          <span className="text-muted-foreground">
                            / {item.requiredQty} {item.unitLabel}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full transition-all ${
                              hasDeficit ? "bg-amber-400" : "bg-emerald-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {canManage && (
                          <div className="mt-1.5 flex items-center gap-1">
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              title="Decrease secured qty"
                              className="size-6"
                              disabled={
                                item.securedQty <= 0 ||
                                busyKey === `qty:${item.id}`
                              }
                              onClick={() =>
                                void handleQuickQtyChange(
                                  item,
                                  item.securedQty - 1,
                                )
                              }
                            >
                              <Minus className="size-3" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              title="Increase secured qty"
                              className="size-6"
                              disabled={busyKey === `qty:${item.id}`}
                              onClick={() =>
                                void handleQuickQtyChange(
                                  item,
                                  item.securedQty + 1,
                                )
                              }
                            >
                              <Plus className="size-3" />
                            </Button>
                            {hasDeficit && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-6 px-1.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-300"
                                disabled={busyKey === `qty:${item.id}`}
                                onClick={() =>
                                  void handleQuickQtyChange(
                                    item,
                                    item.requiredQty,
                                  )
                                }
                              >
                                Fill
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="align-top">
                        {canManage ? (
                          <Select
                            value={item.status}
                            disabled={busyKey === `status:${item.id}`}
                            onValueChange={(value) =>
                              void handleQuickStatusChange(
                                item,
                                value as EventLogisticsStatus,
                              )
                            }
                          >
                            <SelectTrigger className="h-7 w-[118px] font-mono text-[10px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {LOGISTICS_STATUS_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Badge
                            variant={statusBadgeVariant(item.status)}
                            className="font-mono text-[10px]"
                          >
                            {item.status}
                          </Badge>
                        )}
                      </TableCell>

                      <TableCell className="align-top font-mono text-xs tabular-nums">
                        {item.totalEstimatedCostInr !== null ? (
                          <div>
                            <p className="text-foreground">
                              {formatInr(item.totalEstimatedCostInr)}
                            </p>
                            {item.estimatedUnitCostInr !== null && (
                              <p className="text-[10px] text-muted-foreground">
                                {formatInr(item.estimatedUnitCostInr)}/{item.unitLabel}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>

                      <TableCell className="align-top text-xs">
                        {item.assignedRoom ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                            <MapPin className="size-3 text-muted-foreground" />
                            {item.assignedRoom.roomCode}
                          </span>
                        ) : (
                          <span className="font-mono text-[11px] text-muted-foreground">
                            Event-wide
                          </span>
                        )}
                        {item.assignee && (
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {item.assignee.name}
                          </p>
                        )}
                      </TableCell>

                      {canManage && (
                        <TableCell className="text-right align-top">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              title="Edit item"
                              onClick={() => {
                                setEditingItem(item)
                                setEditorOpen(true)
                              }}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              title="Remove item"
                              onClick={() => setDeletingItem(item)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {editorOpen && (
        <EventLogisticsItemDialog
          key={editingItem?.id ?? "new"}
          open={editorOpen}
          onOpenChange={(open) => {
            setEditorOpen(open)
            if (!open) setEditingItem(null)
          }}
          event={event}
          item={editingItem}
          crewOptions={crewOptions}
          onSaved={(next, message) => {
            setEditorOpen(false)
            setEditingItem(null)
            applyUpdatedWorkspace(next, message)
          }}
        />
      )}

      <EventLogisticsDeleteDialog
        eventId={event.id}
        item={deletingItem}
        onOpenChange={(open) => {
          if (!open) setDeletingItem(null)
        }}
        onDeleted={(next, deletedName) => {
          setDeletingItem(null)
          applyUpdatedWorkspace(
            next,
            `Removed "${deletedName}" from event logistics.`,
          )
        }}
      />

      {csvModalOpen && (
        <EventLogisticsCsvDialog
          key={event.id}
          open={csvModalOpen}
          onOpenChange={setCsvModalOpen}
          event={event}
          onImported={(next, createdCount, skippedCount) => {
            setCsvModalOpen(false)
            applyUpdatedWorkspace(
              next,
              skippedCount > 0
                ? `Imported ${createdCount} logistics item(s) (${skippedCount} invalid row(s) skipped).`
                : `Imported ${createdCount} logistics item(s) from CSV.`,
            )
          }}
        />
      )}
    </div>
  )
}

function EventLogisticsItemDialog({
  open,
  onOpenChange,
  event,
  item,
  crewOptions,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  event: EventRecord
  item: EventLogisticsItemRecord | null
  crewOptions: Array<{ id: string; name: string; email: string }>
  onSaved: (workspace: EventLogisticsWorkspace, message: string) => void
}) {
  const [itemName, setItemName] = useState(item?.itemName ?? "")
  const [category, setCategory] = useState(item?.category ?? "General")
  const [requiredQty, setRequiredQty] = useState(String(item?.requiredQty ?? 1))
  const [securedQty, setSecuredQty] = useState(String(item?.securedQty ?? 0))
  const [unitLabel, setUnitLabel] = useState(item?.unitLabel ?? "pcs")
  const [status, setStatus] = useState<EventLogisticsStatus>(
    item?.status ?? "NEEDED",
  )
  const [estimatedUnitCostInr, setEstimatedUnitCostInr] = useState(
    item?.estimatedUnitCostInr !== null &&
      item?.estimatedUnitCostInr !== undefined
      ? String(item.estimatedUnitCostInr)
      : "",
  )
  const [assignedRoomId, setAssignedRoomId] = useState(
    item?.assignedRoom?.id ?? "NONE",
  )
  const [assigneeUserId, setAssigneeUserId] = useState(
    item?.assignee?.id ?? "NONE",
  )
  const [notes, setNotes] = useState(item?.notes ?? "")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const parsedReq = Number(requiredQty)
    const parsedSec = Number(securedQty || "0")
    if (!Number.isInteger(parsedReq) || parsedReq < 1) {
      setError("Required quantity must be an integer >= 1.")
      return
    }
    if (!Number.isInteger(parsedSec) || parsedSec < 0) {
      setError("Secured quantity must be an integer >= 0.")
      return
    }

    let parsedCost: number | null = null
    if (estimatedUnitCostInr.trim() !== "") {
      const n = Number(estimatedUnitCostInr)
      if (!Number.isInteger(n) || n < 0) {
        setError("Estimated unit cost must be a whole non-negative INR amount.")
        return
      }
      parsedCost = n
    }

    setSubmitting(true)
    setError(null)
    try {
      const payload = {
        itemName: itemName.trim(),
        category: category.trim() || "General",
        requiredQty: parsedReq,
        securedQty: parsedSec,
        unitLabel: unitLabel.trim() || "pcs",
        status,
        estimatedUnitCostInr: parsedCost,
        assignedRoomId: assignedRoomId === "NONE" ? null : assignedRoomId,
        assigneeUserId: assigneeUserId === "NONE" ? null : assigneeUserId,
        notes: notes.trim() || null,
      }
      const next = item
        ? await updateEventLogisticsItem(event.id, item.id, payload)
        : await createEventLogisticsItem(event.id, payload)
      onSaved(
        next,
        item
          ? `Updated "${payload.itemName}" in event logistics.`
          : `Added "${payload.itemName}" to event logistics.`,
      )
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not save event logistics item.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {item ? "Edit Event Logistics Item" : "Add Event Logistics Item"}
          </DialogTitle>
          <DialogDescription>
            Specify any equipment, stationery, signage, or custom supply item
            required for {event.title}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <AiAutofillBar
            formKey="event_logistics"
            getCurrentValues={() => ({
              itemName,
              category,
              requiredQty,
              unitLabel,
              estimatedUnitCostInr,
              notes,
            })}
            onApply={(fields) => {
              if (typeof fields.itemName === "string") setItemName(fields.itemName)
              if (typeof fields.category === "string") setCategory(fields.category)
              if (typeof fields.requiredQty === "string")
                setRequiredQty(fields.requiredQty)
              if (typeof fields.unitLabel === "string")
                setUnitLabel(fields.unitLabel)
              if (typeof fields.estimatedUnitCostInr === "string")
                setEstimatedUnitCostInr(fields.estimatedUnitCostInr)
              if (typeof fields.notes === "string") setNotes(fields.notes)
            }}
            placeholder="e.g. 6 extension boards at ₹450 each for Lab 301 podium"
          />
          <div className="space-y-1.5">
            <Label htmlFor="log-item-name">Item Name</Label>
            <Input
              id="log-item-name"
              required
              maxLength={120}
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. HDMI Splitter 1-to-4, Registration Standee, Water Bottles"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-category">Category</Label>
            <Input
              id="log-category"
              maxLength={60}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="General, AV & Sound, Print & Signage..."
            />
            <div className="flex flex-wrap gap-1 pt-0.5">
              {CATEGORY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCategory(preset)}
                  className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                    category === preset
                      ? "border-primary/40 bg-primary/10 text-foreground"
                      : "border-border/70 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="log-req">Required Qty</Label>
              <Input
                id="log-req"
                type="number"
                min={1}
                max={100000}
                required
                value={requiredQty}
                onChange={(e) => setRequiredQty(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="log-sec">Secured Qty</Label>
              <Input
                id="log-sec"
                type="number"
                min={0}
                max={100000}
                value={securedQty}
                onChange={(e) => setSecuredQty(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="log-unit">Unit</Label>
              <Input
                id="log-unit"
                maxLength={24}
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="pcs / boxes / sets"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="log-status">Status</Label>
              <Select
                value={status}
                onValueChange={(value) =>
                  setStatus(value as EventLogisticsStatus)
                }
              >
                <SelectTrigger id="log-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LOGISTICS_STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="log-cost">Est. Unit Cost (INR, optional)</Label>
              <Input
                id="log-cost"
                type="number"
                min={0}
                max={10000000}
                value={estimatedUnitCostInr}
                onChange={(e) => setEstimatedUnitCostInr(e.target.value)}
                placeholder="0"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="log-room">Drop Room (optional)</Label>
              <Select
                value={assignedRoomId}
                onValueChange={setAssignedRoomId}
              >
                <SelectTrigger id="log-room" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Event-wide / No specific room</SelectItem>
                  {event.rooms.map((room) => (
                    <SelectItem key={room.id} value={room.id}>
                      {room.roomCode} · {room.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="log-owner">Owner (optional)</Label>
              <Select
                value={assigneeUserId}
                onValueChange={setAssigneeUserId}
              >
                <SelectTrigger id="log-owner" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">Unassigned</SelectItem>
                  {crewOptions.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-notes">Notes / Specs (optional)</Label>
            <textarea
              id="log-notes"
              rows={2}
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Vendor hint, power rating, pickup timing, etc."
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30"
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
            <Button type="submit" disabled={submitting}>
              {submitting
                ? "Saving..."
                : item
                  ? "Save Changes"
                  : "Add Item"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EventLogisticsDeleteDialog({
  eventId,
  item,
  onOpenChange,
  onDeleted,
}: {
  eventId: string
  item: EventLogisticsItemRecord | null
  onOpenChange: (open: boolean) => void
  onDeleted: (workspace: EventLogisticsWorkspace, deletedName: string) => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    if (!item) return
    setSubmitting(true)
    setError(null)
    try {
      const next = await deleteEventLogisticsItem(eventId, item.id)
      onDeleted(next, item.itemName)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to remove logistics item.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={Boolean(item)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Remove Logistics Item</DialogTitle>
          <DialogDescription>
            Remove{" "}
            <span className="font-semibold text-foreground">
              {item?.itemName}
            </span>{" "}
            from this event&apos;s logistics manifest?
          </DialogDescription>
        </DialogHeader>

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
          <Button
            type="button"
            variant="destructive"
            disabled={submitting}
            onClick={() => void handleConfirm()}
          >
            {submitting ? "Removing..." : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EventLogisticsCsvDialog({
  open,
  onOpenChange,
  event,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  event: EventRecord
  onImported: (
    workspace: EventLogisticsWorkspace,
    createdCount: number,
    skippedCount: number,
  ) => void
}) {
  const [csvText, setCsvText] = useState("")
  const [preview, setPreview] =
    useState<EventLogisticsCsvPreviewResult | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_LOGISTICS_CSV], {
      type: "text/csv;charset=utf-8",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "event-logistics-template.csv"
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const content = await file.text()
      setCsvText(content)
      setPreview(null)
      setError(null)
    } catch {
      setError("Could not read selected CSV file.")
    } finally {
      e.target.value = ""
    }
  }

  const handlePreview = async () => {
    if (!csvText.trim()) {
      setError("Paste CSV rows or select a .csv file first.")
      return
    }
    setLoadingPreview(true)
    setError(null)
    try {
      const res = await previewEventLogisticsCsv(event.id, csvText)
      setPreview(res)
    } catch (err) {
      setPreview(null)
      setError(
        err instanceof ApiError ? err.message : "Could not parse CSV.",
      )
    } finally {
      setLoadingPreview(false)
    }
  }

  const handleCommit = async () => {
    if (!csvText.trim()) return
    setCommitting(true)
    setError(null)
    try {
      const res = await commitEventLogisticsCsv(event.id, csvText)
      setCsvText("")
      setPreview(null)
      onImported(res.workspace, res.createdCount, res.skippedCount)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to import CSV rows.",
      )
    } finally {
      setCommitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Upload Event Logistics CSV</DialogTitle>
          <DialogDescription>
            Bulk-add requirements for{" "}
            <span className="font-semibold text-foreground">{event.title}</span>.
            Supported columns: <span className="font-mono">itemName</span>{" "}
            (required), <span className="font-mono">category</span>,{" "}
            <span className="font-mono">requiredQty</span>,{" "}
            <span className="font-mono">securedQty</span>,{" "}
            <span className="font-mono">unitLabel</span>,{" "}
            <span className="font-mono">status</span>,{" "}
            <span className="font-mono">estimatedUnitCostInr</span>,{" "}
            <span className="font-mono">roomCode</span>,{" "}
            <span className="font-mono">notes</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <AiAutofillBar
            formKey="csv_import"
            context={{ csvMode: "logistics" }}
            getCurrentValues={() => ({ csvText })}
            onApply={(fields) => {
              if (typeof fields.csvText === "string") {
                setCsvText(fields.csvText)
                setPreview(null)
              }
            }}
            placeholder="Paste messy gear list (e.g. 6 extension boards ₹450 Lab 301) to convert into CSV..."
            buttonLabel="Convert to CSV"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 font-mono text-xs hover:bg-muted">
              <Upload className="size-3.5" />
              <span>Choose .csv file</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => void handleFileChange(e)}
              />
            </label>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCsvText(SAMPLE_LOGISTICS_CSV)
                  setPreview(null)
                  setError(null)
                }}
                className="font-mono text-xs"
              >
                Load Example
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleDownloadTemplate}
                className="gap-1.5 font-mono text-xs"
              >
                <Download className="size-3.5" />
                <span>Sample CSV</span>
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="log-csv-input">CSV Content</Label>
            <textarea
              id="log-csv-input"
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value)
                setPreview(null)
              }}
              placeholder={SAMPLE_LOGISTICS_CSV}
              className="w-full rounded-lg border border-input bg-transparent p-2.5 font-mono text-[11px] text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30"
            />
          </div>

          {preview && (
            <div className="space-y-2 rounded-xl border border-border/80 bg-muted/25 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono font-medium">
                  Preview ({preview.summary.totalRows} rows)
                </span>
                <div className="flex items-center gap-1.5">
                  <Badge variant="emerald" className="font-mono text-[10px]">
                    {preview.summary.validCount} valid
                  </Badge>
                  {preview.summary.invalidCount > 0 && (
                    <Badge
                      variant="destructive"
                      className="font-mono text-[10px]"
                    >
                      {preview.summary.invalidCount} skipped
                    </Badge>
                  )}
                </div>
              </div>

              <div className="max-h-48 overflow-auto rounded-lg border border-border/60">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-[11px]">#</TableHead>
                      <TableHead className="text-[11px]">Item</TableHead>
                      <TableHead className="text-[11px]">Qty</TableHead>
                      <TableHead className="text-[11px]">Status</TableHead>
                      <TableHead className="text-[11px]">Validation</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.rows.map((row) => (
                      <TableRow key={row.rowNumber}>
                        <TableCell className="font-mono text-[11px]">
                          {row.rowNumber}
                        </TableCell>
                        <TableCell className="text-[11px]">
                          <p className="font-medium">{row.itemName || "—"}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {row.category}
                            {row.roomCode ? ` · ${row.roomCode}` : ""}
                          </p>
                        </TableCell>
                        <TableCell className="font-mono text-[11px]">
                          {row.securedQty}/{row.requiredQty} {row.unitLabel}
                        </TableCell>
                        <TableCell className="font-mono text-[10px]">
                          {row.status}
                        </TableCell>
                        <TableCell className="text-[11px]">
                          {row.valid ? (
                            <Badge
                              variant="emerald"
                              className="font-mono text-[10px]"
                            >
                              Ready
                            </Badge>
                          ) : (
                            <span className="text-red-300">
                              {row.reason ?? "Invalid row"}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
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
            type="button"
            variant="outline"
            disabled={loadingPreview || !csvText.trim()}
            onClick={() => void handlePreview()}
          >
            {loadingPreview ? "Validating..." : "Validate CSV"}
          </Button>
          <Button
            type="button"
            disabled={
              committing ||
              !csvText.trim() ||
              (preview !== null && preview.summary.validCount === 0)
            }
            onClick={() => void handleCommit()}
          >
            {committing
              ? "Importing..."
              : preview
                ? `Import ${preview.summary.validCount} Item(s)`
                : "Upload & Import CSV"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
