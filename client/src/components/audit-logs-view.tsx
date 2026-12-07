import { useCallback, useEffect, useState } from "react"
import { AlertCircle, Download, RefreshCw, ScrollText, Search } from "lucide-react"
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
import { PageHeader } from "@/components/ui/page-header"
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
  type AuditLogRecord,
  downloadAuditLogsCsv,
  listAuditLogs,
} from "@/lib/api"

function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return date.toLocaleString([], {
    dateStyle: "short",
    timeStyle: "short",
  })
}

function summarizeMetadata(metadata: Record<string, unknown> | null): string {
  if (!metadata) {
    return "—"
  }
  const entries = Object.entries(metadata).filter(
    ([, val]) => val !== null && val !== undefined && val !== "",
  )
  if (entries.length === 0) {
    return "—"
  }
  return entries
    .map(([key, val]) => {
      if (Array.isArray(val)) {
        return `${key}: [${val.join(", ")}]`
      }
      return `${key}: ${String(val)}`
    })
    .join(" · ")
}

export function AuditLogsView() {
  const [category, setCategory] = useState("all")
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [logs, setLogs] = useState<AuditLogRecord[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(id)
  }, [search])

  const reload = useCallback(async () => {
    setIsRefreshing(true)
    try {
      const res = await listAuditLogs({
        category,
        search: debouncedSearch,
        limit: 80,
      })
      setLogs(res.logs)
      setNextCursor(res.nextCursor ?? null)
      setError(null)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load audit logs.",
      )
    } finally {
      setLoading(false)
      setIsRefreshing(false)
    }
  }, [category, debouncedSearch])

  useEffect(() => {
    const controller = new AbortController()
    listAuditLogs(
      { category, search: debouncedSearch, limit: 80 },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setLogs(res.logs)
          setNextCursor(res.nextCursor ?? null)
          setError(null)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          return
        }
        setError(
          err instanceof ApiError ? err.message : "Failed to load audit logs.",
        )
        setLoading(false)
      })

    return () => {
      controller.abort()
    }
  }, [category, debouncedSearch])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Governance · Security Trail"
        liveDot
        title="Audit Log"
        description="Immutable ledger of RBAC updates, Slack pings, mailer settings, finance payouts, and member roster mutations."
        badge={
          <Badge variant="outline" className="font-mono text-[11px]">
            {logs.length} Event{logs.length === 1 ? "" : "s"}
          </Badge>
        }
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exporting}
              onClick={() => {
                setExporting(true)
                void downloadAuditLogsCsv({ category, search })
                  .catch((err) => {
                    setError(
                      err instanceof ApiError
                        ? err.message
                        : "Audit log CSV export failed.",
                    )
                  })
                  .finally(() => setExporting(false))
              }}
              className="gap-1.5 font-mono text-xs"
            >
              <Download className="size-3.5" />
              <span>{exporting ? "Exporting..." : "Export CSV"}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRefreshing}
              onClick={() => void reload()}
              className="gap-1.5 font-mono text-xs"
            >
              <RefreshCw
                className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              <span>{isRefreshing ? "Refreshing" : "Refresh"}</span>
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <ScrollText className="size-4 text-muted-foreground" />
                Activity Trail
              </CardTitle>
              <CardDescription className="text-xs">
                Immutable chronological record of authentication, provisioning,
                and role changes.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search actor, target, action..."
                  className="pl-8 text-xs"
                />
              </div>

              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Events</SelectItem>
                  <SelectItem value="auth">Auth</SelectItem>
                  <SelectItem value="members">Members</SelectItem>
                  <SelectItem value="roles">Roles</SelectItem>
                  <SelectItem value="departments">Departments</SelectItem>
                  <SelectItem value="meetings">Meetings</SelectItem>
                  <SelectItem value="academy">Academy</SelectItem>
                  <SelectItem value="logistics">Store & Logistics</SelectItem>
                  <SelectItem value="events">Events</SelectItem>
                  <SelectItem value="forms">Forms</SelectItem>
                  <SelectItem value="mail">Club Mailer</SelectItem>
                  <SelectItem value="finance">Finance & Reimbursements</SelectItem>
                  <SelectItem value="workflows">Workflow DAG</SelectItem>
                  <SelectItem value="assets">Event Assets</SelectItem>
                  <SelectItem value="execution">Live Execution</SelectItem>
                  <SelectItem value="insights">AI Insights</SelectItem>
                  <SelectItem value="slack">Slack</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {error && (
            <div
              role="alert"
              className="m-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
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
                onClick={() => void reload()}
              >
                Retry
              </Button>
            </div>
          )}

          {loading ? (
            <div className="p-8 text-center font-mono text-xs text-muted-foreground">
              Loading audit trail...
            </div>
          ) : logs.length === 0 ? (
            <div className="p-10 text-center font-mono text-xs text-muted-foreground">
              No audit events recorded for this filter.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-4">When</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead className="px-4">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="px-4 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {formatTimestamp(log.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          log.action.includes("DENIED") ||
                          log.action.includes("DEACTIVATED") ||
                          log.action.includes("DELETED")
                            ? "destructive"
                            : "outline"
                        }
                        className="font-mono text-[11px]"
                      >
                        {log.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {log.actor ? (
                        <div>
                          <p className="font-medium">{log.actor.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {log.actor.email}
                          </p>
                        </div>
                      ) : (
                        <span className="font-mono text-muted-foreground">
                          system
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {log.target ? (
                        <div>
                          <p className="font-medium">{log.target.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {log.target.email}
                          </p>
                        </div>
                      ) : (
                        <span className="font-mono text-muted-foreground">
                          —
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="px-4 font-mono text-[11px] text-muted-foreground max-w-xs truncate">
                      {summarizeMetadata(log.metadata)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {nextCursor && (
            <div className="flex justify-center border-t border-border/60 p-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingMore}
                onClick={() => {
                  if (!nextCursor || loadingMore) return
                  setLoadingMore(true)
                  void listAuditLogs({
                    category,
                    search: debouncedSearch,
                    limit: 80,
                    cursor: nextCursor,
                  })
                    .then((res) => {
                      setLogs((prev) => [...prev, ...res.logs])
                      setNextCursor(res.nextCursor ?? null)
                    })
                    .catch((err) => {
                      setError(
                        err instanceof ApiError
                          ? err.message
                          : "Failed to load more audit logs.",
                      )
                    })
                    .finally(() => setLoadingMore(false))
                }}
                className="h-7 text-xs"
              >
                {loadingMore ? "Loading..." : "Load older entries"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
