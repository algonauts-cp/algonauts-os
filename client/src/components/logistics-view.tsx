import { useCallback, useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Store,
  XCircle,
} from "lucide-react"
import {
  CheckoutItemDialog,
  InventoryItemDialog,
  ProcurementEditorDialog,
  ProcurementFulfillDialog,
  VendorEditorDialog,
} from "@/components/logistics-dialogs"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import { SlackPingDialog } from "@/components/slack-ping-dialog"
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
import { Input } from "@/components/ui/input"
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
  approveProcurementRequest,
  type AuthUser,
  cancelProcurementRequest,
  downloadLogisticsCsv,
  getLogisticsOptions,
  type InventoryCheckoutRecord,
  type InventoryItemRecord,
  listInventoryCheckouts,
  listInventoryItems,
  listProcurements,
  listVendors,
  type LogisticsOptionsResponse,
  type ProcurementListResponse,
  type ProcurementRecord,
  resolveInventoryCheckout,
  sendDirectSlackPing,
  updateInventoryItem,
  updateVendor,
  type VendorRecord,
} from "@/lib/api"
import { canSendSlackPing } from "@/lib/roles"

type LogisticsSubTab = "inventory" | "checkouts" | "vendors" | "procurements"

export function LogisticsView({ actor }: { actor: AuthUser }) {
  const canManage =
    actor.isAdmin || actor.permissions.includes("logistics:manage")
  const allowSlackPing = canSendSlackPing(actor)

  const [subTab, setSubTab] = useState<LogisticsSubTab>("inventory")
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [itemCategory, setItemCategory] = useState("ALL")

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(id)
  }, [search])
  const [lowStockOnly, setLowStockOnly] = useState(false)
  const [checkoutStatus, setCheckoutStatus] = useState("CHECKED_OUT")
  const [mineOnly, setMineOnly] = useState(false)
  const [procurementStatus, setProcurementStatus] = useState("ALL")

  const [items, setItems] = useState<InventoryItemRecord[]>([])
  const [checkouts, setCheckouts] = useState<InventoryCheckoutRecord[]>([])
  const [vendors, setVendors] = useState<VendorRecord[]>([])
  const [procData, setProcData] = useState<ProcurementListResponse | null>(null)
  const [options, setOptions] = useState<LogisticsOptionsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  const [itemDialogOpen, setItemDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<InventoryItemRecord | null>(
    null,
  )
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [checkoutPreselect, setCheckoutPreselect] =
    useState<InventoryItemRecord | null>(null)
  const [vendorDialogOpen, setVendorDialogOpen] = useState(false)
  const [editingVendor, setEditingVendor] = useState<VendorRecord | null>(null)
  const [procDialogOpen, setProcDialogOpen] = useState(false)
  const [editingProc, setEditingProc] = useState<ProcurementRecord | null>(null)
  const [fulfillTarget, setFulfillTarget] = useState<ProcurementRecord | null>(
    null,
  )
  const [pingTarget, setPingTarget] = useState<{
    id: string
    name: string
    email: string
    itemName?: string
  } | null>(null)
  const [isPingingOverdue, setIsPingingOverdue] = useState(false)
  const [confirmArchiveItem, setConfirmArchiveItem] =
    useState<InventoryItemRecord | null>(null)
  const [confirmDamagedRow, setConfirmDamagedRow] =
    useState<InventoryCheckoutRecord | null>(null)

  const fetchLogisticsData = useCallback(
    async (signal?: AbortSignal) => {
      const [invRes, chkRes, venRes, prcRes, optRes] = await Promise.all([
        listInventoryItems(
          {
            search: debouncedSearch,
            category: itemCategory,
            lowStockOnly,
          },
          signal,
        ),
        listInventoryCheckouts(
          {
            status: checkoutStatus,
            mine: mineOnly,
          },
          signal,
        ),
        canManage
          ? listVendors({ search: debouncedSearch }, signal)
          : Promise.resolve(null),
        canManage
          ? listProcurements(
              { status: procurementStatus, search: debouncedSearch },
              signal,
            )
          : Promise.resolve(null),
        canManage ? getLogisticsOptions(signal) : Promise.resolve(null),
      ])
      return {
        items: invRes.items,
        checkouts: chkRes.checkouts,
        vendors: venRes?.vendors ?? [],
        procData: prcRes,
        options: optRes,
      }
    },
    [
      canManage,
      checkoutStatus,
      debouncedSearch,
      itemCategory,
      lowStockOnly,
      mineOnly,
      procurementStatus,
    ],
  )

  const reloadData = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchLogisticsData()
      setItems(data.items)
      setCheckouts(data.checkouts)
      setVendors(data.vendors)
      setProcData(data.procData)
      setOptions(data.options)
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to load logistics.",
      })
    } finally {
      setLoading(false)
    }
  }, [fetchLogisticsData])

  useEffect(() => {
    const controller = new AbortController()
    fetchLogisticsData(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) {
          return
        }
        setItems(data.items)
        setCheckouts(data.checkouts)
        setVendors(data.vendors)
        setProcData(data.procData)
        setOptions(data.options)
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          return
        }
        setBanner({
          type: "error",
          message:
            err instanceof ApiError ? err.message : "Failed to load logistics.",
        })
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [fetchLogisticsData])

  const stats = useMemo(() => {
    const lowStockCount = items.filter((i) => i.isLowStock).length
    const activeCheckouts = checkouts.filter((c) => c.status === "CHECKED_OUT")
    const overdueCount = activeCheckouts.filter((c) => c.isOverdue).length
    return { lowStockCount, overdueCount }
  }, [checkouts, items])

  const overdueCustodians = useMemo(() => {
    const byCustodian = new Map<
      string,
      { id: string; name: string; canDmSlack: boolean; items: string[] }
    >()
    for (const row of checkouts) {
      if (row.status !== "CHECKED_OUT" || !row.isOverdue) {
        continue
      }
      const existing = byCustodian.get(row.custodian.id) ?? {
        id: row.custodian.id,
        name: row.custodian.name,
        canDmSlack: row.custodian.canDmSlack,
        items: [],
      }
      existing.items.push(
        `${row.item.name} (${row.quantity} ${row.item.unitLabel})`,
      )
      byCustodian.set(row.custodian.id, existing)
    }
    return Array.from(byCustodian.values())
  }, [checkouts])

  const handlePingAllOverdue = async () => {
    const dmReady = overdueCustodians.filter((c) => c.canDmSlack)
    const skippedCount = overdueCustodians.length - dmReady.length
    if (dmReady.length === 0) {
      setBanner({
        type: "error",
        message:
          "None of the overdue custodians have a DM-ready Slack identity linked yet.",
      })
      return
    }

    setIsPingingOverdue(true)
    const linkUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/?tab=logistics`
        : null
    const results = await Promise.allSettled(
      dmReady.map((custodian) =>
        sendDirectSlackPing({
          targetUserId: custodian.id,
          message: `Overdue equipment return reminder: please return or update your custody for ${custodian.items.join(", ")}.`,
          linkUrl,
        }),
      ),
    )
    setIsPingingOverdue(false)

    const sentCount = results.filter((r) => r.status === "fulfilled").length
    const failedCount = results.length - sentCount
    const notes: string[] = [
      `Sent overdue return reminders to ${sentCount} custodian(s).`,
    ]
    if (skippedCount > 0) {
      notes.push(`${skippedCount} skipped (no Slack DM linked)`)
    }
    if (failedCount > 0) {
      notes.push(`${failedCount} failed`)
    }
    setBanner({
      type: sentCount > 0 ? "success" : "error",
      message: notes.join(" "),
    })
  }

  const handleResolveCheckout = async (
    row: InventoryCheckoutRecord,
    resolution: "RETURNED" | "DAMAGED_OR_LOST",
  ) => {
    setBusyKey(`chk:${row.id}:${resolution}`)
    try {
      await resolveInventoryCheckout(row.id, {
        resolution,
        ...(resolution === "DAMAGED_OR_LOST"
          ? { returnCondition: "DAMAGED" }
          : { returnCondition: "GOOD" }),
      })
      setBanner({
        type: "success",
        message:
          resolution === "RETURNED"
            ? `Returned ${row.quantity} ${row.item.unitLabel} of "${row.item.name}".`
            : `Marked "${row.item.name}" checkout as lost/damaged.`,
      })
      if (resolution === "DAMAGED_OR_LOST") {
        setConfirmDamagedRow(null)
      }
      void reloadData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to resolve checkout.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleArchiveItem = async (item: InventoryItemRecord) => {
    setBusyKey(`arch-item:${item.id}`)
    try {
      await updateInventoryItem(item.id, { isActive: !item.isActive })
      setConfirmArchiveItem(null)
      setBanner({
        type: "success",
        message: item.isActive
          ? `Archived "${item.name}".`
          : `Restored "${item.name}".`,
      })
      void reloadData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to update item.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleToggleVendorActive = async (vendor: VendorRecord) => {
    setBusyKey(`ven:${vendor.id}`)
    try {
      await updateVendor(vendor.id, { isActive: !vendor.isActive })
      setBanner({
        type: "success",
        message: `Updated vendor "${vendor.name}".`,
      })
      void reloadData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to update vendor.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleApproveProcurement = async (proc: ProcurementRecord) => {
    setBusyKey(`proc-app:${proc.id}`)
    try {
      await approveProcurementRequest(proc.id)
      setBanner({
        type: "success",
        message: `Approved procurement "${proc.title}".`,
      })
      void reloadData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to approve request.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  const handleCancelProcurement = async (proc: ProcurementRecord) => {
    setBusyKey(`proc-can:${proc.id}`)
    try {
      await cancelProcurementRequest(proc.id)
      setBanner({
        type: "success",
        message: `Cancelled procurement "${proc.title}".`,
      })
      void reloadData()
    } catch (err) {
      setBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to cancel request.",
      })
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Club Assets & Supply Chain"
        title="Store Room, Custody & Vendors"
        description="Track reusable hardware and consumables, assign member custody, and log planned vs. substituted club procurements."
        actions={
          canManage && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  setCheckoutPreselect(null)
                  setCheckoutOpen(true)
                }}
              >
                <ArrowLeftRight className="size-3.5" />
                Issue Item
              </Button>
              <Button
                type="button"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  if (subTab === "vendors") {
                    setEditingVendor(null)
                    setVendorDialogOpen(true)
                  } else if (subTab === "procurements") {
                    setEditingProc(null)
                    setProcDialogOpen(true)
                  } else {
                    setEditingItem(null)
                    setItemDialogOpen(true)
                  }
                }}
              >
                <Plus className="size-3.5" />
                {subTab === "vendors"
                  ? "Add Vendor"
                  : subTab === "procurements"
                    ? "Plan Procurement"
                    : "Add Store Item"}
              </Button>
            </>
          )
        }
      />

      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-lg border p-3 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-muted/40 text-foreground"
          }`}
        >
          <span className="flex items-start gap-2">
            {banner.type === "error" ? (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            )}
            <span>{banner.message}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {banner.type === "error" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[11px]"
                onClick={() => void reloadData()}
              >
                Retry
              </Button>
            )}
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BentoStatCard
          label="Active Store SKUs"
          value={items.length}
          badge={`${stats.lowStockCount} low stock`}
          badgeVariant={stats.lowStockCount > 0 ? "amber" : "emerald"}
          icon={<Store className="size-4" />}
        />
        <BentoStatCard
          label="Custody Rows Shown"
          value={checkouts.length}
          badge={`${stats.overdueCount} overdue`}
          badgeVariant={stats.overdueCount > 0 ? "destructive" : "outline"}
          icon={<ArrowLeftRight className="size-4" />}
        />
        {canManage && (
          <>
            <BentoStatCard
              label="Active Vendors"
              value={vendors.length}
              badge="Registry"
              badgeVariant="indigo"
              icon={<ShoppingCart className="size-4" />}
            />
            <BentoStatCard
              label="Spend / Substitutions"
              value={`₹${procData?.summary.totalActualSpendInr ?? 0}`}
              badge={`${procData?.summary.substitutedCount ?? 0} substituted`}
              badgeVariant="outline"
              icon={<CheckCircle2 className="size-4" />}
            />
          </>
        )}
      </div>

      <SegmentedTabs<LogisticsSubTab>
        value={subTab}
        onChange={setSubTab}
        items={[
          { id: "inventory", label: "Store Room", count: items.length },
          { id: "checkouts", label: "Custody Log", count: checkouts.length },
          ...(canManage
            ? [
                {
                  id: "vendors" as const,
                  label: "Vendors",
                  count: vendors.length,
                },
                {
                  id: "procurements" as const,
                  label: "Procurement & Substitutions",
                  count: procData?.procurements.length ?? 0,
                },
              ]
            : []),
        ]}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {subTab !== "checkouts" && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, SKU, location..."
                className="pl-8 text-xs"
              />
            </div>
          )}

          {subTab === "inventory" && (
            <>
              <Select value={itemCategory} onValueChange={setItemCategory}>
                <SelectTrigger className="w-44 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Categories</SelectItem>
                  <SelectItem value="AUDIO_VIDEO">Audio / Video</SelectItem>
                  <SelectItem value="CABLES_ADAPTERS">
                    Cables & Adapters
                  </SelectItem>
                  <SelectItem value="PRINT_SIGNAGE">Print & Signage</SelectItem>
                  <SelectItem value="STATIONERY">Stationery</SelectItem>
                  <SelectItem value="SWAG_PRIZES">Swag & Prizes</SelectItem>
                  <SelectItem value="HARDWARE_MISC">Hardware Misc</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant={lowStockOnly ? "default" : "outline"}
                onClick={() => setLowStockOnly((prev) => !prev)}
                className="text-xs"
              >
                Low Stock Only
              </Button>
            </>
          )}

          {subTab === "checkouts" && (
            <>
              <Select value={checkoutStatus} onValueChange={setCheckoutStatus}>
                <SelectTrigger className="w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CHECKED_OUT">Checked Out</SelectItem>
                  <SelectItem value="RETURNED">Returned</SelectItem>
                  <SelectItem value="CONSUMED">Consumed</SelectItem>
                  <SelectItem value="DAMAGED_OR_LOST">Lost / Damaged</SelectItem>
                  <SelectItem value="ALL">All History</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant={mineOnly ? "default" : "outline"}
                onClick={() => setMineOnly((prev) => !prev)}
                className="text-xs"
              >
                My Custody Only
              </Button>
              {allowSlackPing && overdueCustodians.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPingingOverdue}
                  onClick={() => void handlePingAllOverdue()}
                  className="gap-1.5 text-xs"
                >
                  <MessageSquare className="size-3.5" />
                  <span>
                    {isPingingOverdue
                      ? "Pinging Overdue..."
                      : `Ping Overdue (${overdueCustodians.length})`}
                  </span>
                </Button>
              )}
            </>
          )}

          {subTab === "procurements" && (
            <Select
              value={procurementStatus}
              onValueChange={setProcurementStatus}
            >
              <SelectTrigger className="w-40 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                <SelectItem value="PLANNED">Planned</SelectItem>
                <SelectItem value="APPROVED">Approved</SelectItem>
                <SelectItem value="PURCHASED">Purchased</SelectItem>
                <SelectItem value="SUBSTITUTED">Substituted</SelectItem>
                <SelectItem value="CANCELLED">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {subTab !== "vendors" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyKey === "log:export"}
              onClick={() => {
                setBusyKey("log:export")
                void downloadLogisticsCsv({
                  type: subTab,
                  search,
                  category: itemCategory,
                  status:
                    subTab === "checkouts" ? checkoutStatus : procurementStatus,
                  mineOnly,
                  lowStockOnly,
                })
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
              className="gap-1.5 text-xs"
            >
              <Download className="size-3.5" />
              <span>
                {busyKey === "log:export" ? "Exporting..." : "Export CSV"}
              </span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => void reloadData()}
            title="Refresh logistics data"
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      </div>

      {loading ? (
        <Card>
          <CardContent className="p-8 text-center font-mono text-xs text-muted-foreground">
            Loading store room & logistics data...
          </CardContent>
        </Card>
      ) : subTab === "inventory" ? (
        <Card>
          <CardContent className="p-0">
            {items.length === 0 ? (
              <div className="p-10 text-center font-mono text-xs text-muted-foreground">
                No store room items matched the current filters.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Item / Location</TableHead>
                    <TableHead className="text-xs">Type</TableHead>
                    <TableHead className="text-xs">Condition</TableHead>
                    <TableHead className="text-right text-xs">
                      Available / Total
                    </TableHead>
                    {canManage && (
                      <TableHead className="text-right text-xs">
                        Actions
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium">
                            {item.name}
                          </span>
                          {item.sku && (
                            <Badge
                              variant="outline"
                              className="font-mono text-[10px]"
                            >
                              {item.sku}
                            </Badge>
                          )}
                          {item.isLowStock && (
                            <Badge
                              variant="destructive"
                              className="font-mono text-[10px]"
                            >
                              Low Stock
                            </Badge>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {item.category.replaceAll("_", " ")}
                          {item.storageLocation
                            ? ` · ${item.storageLocation}`
                            : ""}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="secondary"
                          className="font-mono text-[10px]"
                        >
                          {item.kind === "REUSABLE_ASSET"
                            ? "Reusable"
                            : "Consumable"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          {item.condition}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        <span className="font-semibold">
                          {item.availableQty}
                        </span>{" "}
                        / {item.totalQty} {item.unitLabel}
                        {item.checkedOutQty > 0 && (
                          <span className="block text-[10px] text-muted-foreground">
                            {item.checkedOutQty} checked out
                          </span>
                        )}
                      </TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              disabled={item.availableQty === 0}
                              onClick={() => {
                                setCheckoutPreselect(item)
                                setCheckoutOpen(true)
                              }}
                            >
                              Issue
                            </Button>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              title="Edit item"
                              onClick={() => {
                                setEditingItem(item)
                                setItemDialogOpen(true)
                              }}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              title={item.isActive ? "Archive item" : "Restore item"}
                              aria-label={
                                item.isActive
                                  ? `Archive ${item.name}`
                                  : `Restore ${item.name}`
                              }
                              disabled={busyKey === `arch-item:${item.id}`}
                              onClick={() => setConfirmArchiveItem(item)}
                            >
                              <XCircle className="size-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : subTab === "checkouts" ? (
        <Card>
          <CardContent className="p-0">
            {checkouts.length === 0 ? (
              <div className="p-10 text-center font-mono text-xs text-muted-foreground">
                No checkout records matched the current filter.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">Item & Purpose</TableHead>
                    <TableHead className="text-xs">Custodian</TableHead>
                    <TableHead className="text-xs">Status / Due</TableHead>
                    <TableHead className="text-right text-xs">Qty</TableHead>
                    {(canManage || allowSlackPing) && (
                      <TableHead className="text-right text-xs">
                        Actions
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {checkouts.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="py-2.5">
                        <p className="text-xs font-medium">{row.item.name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {row.purpose || "General club use"}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="text-xs font-medium">
                          {row.custodian.name}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {row.custodian.email}
                        </p>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge
                            variant={
                              row.status === "CHECKED_OUT"
                                ? "default"
                                : "outline"
                            }
                            className="font-mono text-[10px]"
                          >
                            {row.status.replaceAll("_", " ")}
                          </Badge>
                          {row.isOverdue && (
                            <Badge
                              variant="destructive"
                              className="font-mono text-[10px]"
                            >
                              OVERDUE
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                          {row.dueAt
                            ? `Due ${new Date(row.dueAt).toLocaleString()}`
                            : row.returnedAt
                              ? `Resolved ${new Date(row.returnedAt).toLocaleDateString()}`
                              : `Out since ${new Date(row.checkedOutAt).toLocaleDateString()}`}
                        </p>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-medium">
                        {row.quantity} {row.item.unitLabel}
                      </TableCell>
                      {(canManage || allowSlackPing) && (
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1">
                            {allowSlackPing &&
                              row.custodian.canDmSlack &&
                              row.status === "CHECKED_OUT" && (
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  title="Nudge custodian via Slack DM"
                                  onClick={() =>
                                    setPingTarget({
                                      id: row.custodian.id,
                                      name: row.custodian.name,
                                      email: row.custodian.email,
                                      itemName: row.item.name,
                                    })
                                  }
                                >
                                  <MessageSquare className="size-3.5" />
                                </Button>
                              )}
                            {canManage && row.status === "CHECKED_OUT" && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 gap-1 px-2 text-xs"
                                  disabled={
                                    busyKey === `chk:${row.id}:RETURNED`
                                  }
                                  onClick={() =>
                                    void handleResolveCheckout(row, "RETURNED")
                                  }
                                >
                                  <Check className="size-3" />
                                  Returned
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs text-destructive"
                                  disabled={
                                    busyKey === `chk:${row.id}:DAMAGED_OR_LOST`
                                  }
                                  onClick={() => setConfirmDamagedRow(row)}
                                >
                                  Lost
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : subTab === "vendors" && canManage ? (
        vendors.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center font-mono text-xs text-muted-foreground">
              No vendors recorded yet. Add your designated print and hardware
              shops.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {vendors.map((vendor) => (
              <Card key={vendor.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CardTitle className="flex items-center gap-1.5 text-base">
                          <Store className="size-4 text-muted-foreground" />
                          {vendor.name}
                        </CardTitle>
                        <Badge
                          variant="secondary"
                          className="font-mono text-[10px]"
                        >
                          {vendor.category.replaceAll("_", " ")}
                        </Badge>
                        {vendor.isPreferred && (
                          <Badge className="font-mono text-[10px]">
                            Preferred
                          </Badge>
                        )}
                      </div>
                      <CardDescription className="font-mono text-[11px]">
                        {vendor.actualOrderCount} fulfilled ·{" "}
                        {vendor.plannedOrderCount} planned orders
                      </CardDescription>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingVendor(vendor)
                          setVendorDialogOpen(true)
                        }}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        disabled={busyKey === `ven:${vendor.id}`}
                        onClick={() => void handleToggleVendorActive(vendor)}
                      >
                        <XCircle className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-1.5 pt-0 text-xs">
                  {vendor.contactPerson && (
                    <p>
                      <span className="text-muted-foreground">Contact: </span>
                      {vendor.contactPerson}
                      {vendor.contactChannel
                        ? ` · ${vendor.contactChannel}`
                        : ""}
                    </p>
                  )}
                  {!vendor.contactPerson && vendor.contactChannel && (
                    <p>
                      <span className="text-muted-foreground">Contact: </span>
                      {vendor.contactChannel}
                    </p>
                  )}
                  {vendor.paymentTerms && (
                    <p>
                      <span className="text-muted-foreground">Terms: </span>
                      {vendor.paymentTerms}
                      {vendor.leadTimeDays !== null
                        ? ` · ${vendor.leadTimeDays}d lead time`
                        : ""}
                    </p>
                  )}
                  {vendor.address && (
                    <p className="text-muted-foreground">{vendor.address}</p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {(procData?.procurements ?? []).length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center font-mono text-xs text-muted-foreground">
                No procurement requests matched the selected filter.
              </CardContent>
            </Card>
          ) : (
            (procData?.procurements ?? []).map((proc) => (
              <Card key={proc.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CardTitle className="flex items-center gap-1.5 text-base">
                          <ShoppingCart className="size-4 text-muted-foreground" />
                          {proc.title}
                        </CardTitle>
                        <Badge
                          variant={
                            proc.status === "SUBSTITUTED"
                              ? "secondary"
                              : proc.status === "PURCHASED"
                                ? "default"
                                : "outline"
                          }
                          className="font-mono text-[10px]"
                        >
                          {proc.status}
                        </Badge>
                        {proc.eventLabel && (
                          <Badge
                            variant="outline"
                            className="font-mono text-[10px]"
                          >
                            {proc.eventLabel}
                          </Badge>
                        )}
                        {proc.restockedToInventory && (
                          <Badge
                            variant="secondary"
                            className="font-mono text-[10px]"
                          >
                            Restocked Store
                          </Badge>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        Requested by {proc.requestedBy?.name ?? "Unknown"}
                        {proc.neededBy
                          ? ` · Needed ${new Date(proc.neededBy).toLocaleDateString()}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(() => {
                        const safeReceiptUrl = sanitizeHttpUrl(proc.receiptUrl)
                        return safeReceiptUrl ? (
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-xs"
                          >
                            <a
                              href={safeReceiptUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Receipt
                              <ExternalLink className="size-3" />
                            </a>
                          </Button>
                        ) : null
                      })()}
                      {proc.status === "PLANNED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          disabled={busyKey === `proc-app:${proc.id}`}
                          onClick={() => void handleApproveProcurement(proc)}
                        >
                          Approve
                        </Button>
                      )}
                      {(proc.status === "PLANNED" ||
                        proc.status === "APPROVED") && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => setFulfillTarget(proc)}
                          >
                            Record Purchase
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => {
                              setEditingProc(proc)
                              setProcDialogOpen(true)
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs text-destructive"
                            disabled={busyKey === `proc-can:${proc.id}`}
                            onClick={() => void handleCancelProcurement(proc)}
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="pt-0 grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-border p-3 space-y-1">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      Planned Order
                    </p>
                    <p className="font-medium">
                      {proc.plannedQty} {proc.unitLabel} ·{" "}
                      {proc.plannedItemName}
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      Vendor: {proc.plannedVendor?.name ?? "Unspecified"} · Est:{" "}
                      {proc.estimatedCostInr !== null
                        ? `₹${proc.estimatedCostInr}`
                        : "—"}
                    </p>
                  </div>

                  <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-1">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      {proc.isSubstituted
                        ? "Actual Substituted Purchase"
                        : "Actual Purchase"}
                    </p>
                    {proc.status === "PURCHASED" ||
                    proc.status === "SUBSTITUTED" ? (
                      <>
                        <p className="font-medium">
                          {proc.actualQty ?? proc.plannedQty} {proc.unitLabel} ·{" "}
                          {proc.actualItemName ?? proc.plannedItemName}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          Vendor: {proc.actualVendor?.name ?? "Unspecified"} ·
                          Paid:{" "}
                          {proc.actualCostInr !== null
                            ? `₹${proc.actualCostInr}`
                            : "—"}
                        </p>
                        {proc.substitutionReason && (
                          <p className="text-[11px] text-foreground pt-1">
                            Reason: {proc.substitutionReason}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="font-mono text-[11px] text-muted-foreground">
                        Awaiting fulfillment ({proc.status})
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      <InventoryItemDialog
        open={itemDialogOpen}
        onOpenChange={setItemDialogOpen}
        item={editingItem}
        onSaved={(msg) => {
          setItemDialogOpen(false)
          setEditingItem(null)
          setBanner({ type: "success", message: msg })
          void reloadData()
        }}
      />

      <CheckoutItemDialog
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        preselectedItem={checkoutPreselect}
        options={options}
        onSaved={(msg) => {
          setCheckoutOpen(false)
          setCheckoutPreselect(null)
          setBanner({ type: "success", message: msg })
          void reloadData()
        }}
      />

      <VendorEditorDialog
        open={vendorDialogOpen}
        onOpenChange={setVendorDialogOpen}
        vendor={editingVendor}
        onSaved={(msg) => {
          setVendorDialogOpen(false)
          setEditingVendor(null)
          setBanner({ type: "success", message: msg })
          void reloadData()
        }}
      />

      <ProcurementEditorDialog
        open={procDialogOpen}
        onOpenChange={setProcDialogOpen}
        procurement={editingProc}
        options={options}
        onSaved={(msg) => {
          setProcDialogOpen(false)
          setEditingProc(null)
          setBanner({ type: "success", message: msg })
          void reloadData()
        }}
      />

      <ProcurementFulfillDialog
        procurement={fulfillTarget}
        onOpenChange={(open) => {
          if (!open) setFulfillTarget(null)
        }}
        options={options}
        onSaved={(msg) => {
          setFulfillTarget(null)
          setBanner({ type: "success", message: msg })
          void reloadData()
        }}
      />

      {pingTarget && (
        <SlackPingDialog
          open={Boolean(pingTarget)}
          onOpenChange={(open) => {
            if (!open) setPingTarget(null)
          }}
          targetUserId={pingTarget.id}
          targetName={pingTarget.name}
          targetEmail={pingTarget.email}
          defaultMessage={
            pingTarget.itemName
              ? `Equipment return check-in for "${pingTarget.itemName}": please return the item or confirm its custody status in Algonauts OS.`
              : null
          }
          defaultLinkUrl={
            typeof window !== "undefined"
              ? `${window.location.origin}/?tab=logistics`
              : "/?tab=logistics"
          }
        />
      )}

      <ConfirmActionDialog
        open={Boolean(confirmArchiveItem)}
        onOpenChange={(open) => {
          if (!open) setConfirmArchiveItem(null)
        }}
        title={
          confirmArchiveItem?.isActive
            ? "Archive Inventory Item"
            : "Restore Inventory Item"
        }
        destructive={Boolean(confirmArchiveItem?.isActive)}
        description={
          confirmArchiveItem
            ? confirmArchiveItem.isActive
              ? `Archive "${confirmArchiveItem.name}"? It will be hidden from active store checkouts.`
              : `Restore "${confirmArchiveItem.name}" to active store inventory?`
            : ""
        }
        confirmLabel={
          confirmArchiveItem?.isActive ? "Archive Item" : "Restore Item"
        }
        busy={Boolean(
          confirmArchiveItem && busyKey === `arch-item:${confirmArchiveItem.id}`,
        )}
        onConfirm={() => {
          if (confirmArchiveItem) {
            return handleArchiveItem(confirmArchiveItem)
          }
        }}
      />

      <ConfirmActionDialog
        open={Boolean(confirmDamagedRow)}
        onOpenChange={(open) => {
          if (!open) setConfirmDamagedRow(null)
        }}
        title="Mark Checkout Lost / Damaged"
        description={
          confirmDamagedRow
            ? `Write off ${confirmDamagedRow.quantity} ${confirmDamagedRow.item.unitLabel} of "${confirmDamagedRow.item.name}" checked out to ${confirmDamagedRow.custodian.name}? Total inventory stock will be permanently decremented.`
            : ""
        }
        confirmLabel="Confirm Write-Off"
        busy={Boolean(
          confirmDamagedRow &&
            busyKey === `chk:${confirmDamagedRow.id}:DAMAGED_OR_LOST`,
        )}
        onConfirm={() => {
          if (confirmDamagedRow) {
            return handleResolveCheckout(confirmDamagedRow, "DAMAGED_OR_LOST")
          }
        }}
      />
    </div>
  )
}
