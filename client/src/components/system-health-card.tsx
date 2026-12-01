import { useCallback, useEffect, useRef, useState } from "react"
import { Activity, Database, RefreshCw, Server } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { LivePulseDot } from "@/components/ui/page-header"
import { getHealth, type HealthResponse } from "@/lib/api"

type HealthState =
  | { kind: "checking" }
  | { kind: "ready"; data: HealthResponse }
  | { kind: "unreachable"; error: string }

function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
}

async function fetchHealthState(signal?: AbortSignal): Promise<HealthState> {
  try {
    const data = await getHealth(signal)
    return { kind: "ready", data }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error
    }
    return {
      kind: "unreachable",
      error: "Backend server did not respond on /api/health/system.",
    }
  }
}

export function SystemHealthCard() {
  const [health, setHealth] = useState<HealthState>({ kind: "checking" })
  const [isRefreshing, setIsRefreshing] = useState(false)
  const activeRequestRef = useRef<AbortController | null>(null)

  const handleRefresh = useCallback(async () => {
    activeRequestRef.current?.abort()
    const controller = new AbortController()
    activeRequestRef.current = controller
    setIsRefreshing(true)

    try {
      const next = await fetchHealthState(controller.signal)
      setHealth(next)
    } catch {
      // Ignore aborted requests.
    } finally {
      if (activeRequestRef.current === controller) {
        setIsRefreshing(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    activeRequestRef.current = controller

    fetchHealthState(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setHealth(next)
        }
      })
      .catch(() => {
        // Ignore aborted requests on unmount.
      })

    return () => {
      controller.abort()
    }
  }, [])

  const apiBadge =
    health.kind === "checking"
      ? { label: "Checking", variant: "secondary" as const }
      : health.kind === "ready"
        ? { label: "Online", variant: "emerald" as const }
        : { label: "Unreachable", variant: "destructive" as const }

  const dbStatus = health.kind === "ready" ? health.data.database.status : null

  const dbBadge =
    health.kind === "checking"
      ? { label: "Checking", variant: "secondary" as const }
      : health.kind === "unreachable"
        ? { label: "Unknown", variant: "outline" as const }
        : dbStatus === "connected"
          ? { label: "Connected", variant: "emerald" as const }
          : dbStatus === "not_configured"
            ? { label: "Not configured", variant: "amber" as const }
            : { label: "Error", variant: "destructive" as const }

  const dbLatency =
    health.kind === "ready" && typeof health.data.database.latencyMs === "number"
      ? health.data.database.latencyMs
      : null

  return (
    <Card>
      <CardHeader className="border-b border-border/70 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <Activity className="size-4 text-emerald-500" />
              System Telemetry
            </CardTitle>
            <Badge variant="amber" className="font-mono text-[10px]">
              SUPER ADMIN
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Express API and Neon PostgreSQL connectivity diagnostics.
          </CardDescription>
        </div>
        <CardAction>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing || health.kind === "checking"}
            className="h-7 gap-1.5 px-2.5 font-mono text-xs"
          >
            <RefreshCw
              className={`size-3 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>Check</span>
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="space-y-2.5 pt-4">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-3.5 py-3 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2.5 min-w-0">
            {health.kind === "ready" ? (
              <LivePulseDot />
            ) : (
              <Server className="size-4 text-muted-foreground shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium leading-none">
                Express API Core
              </p>
              <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                {health.kind === "ready"
                  ? `env: ${health.data.environment}`
                  : "endpoint: /api/health/system"}
              </p>
            </div>
          </div>
          <Badge variant={apiBadge.variant} className="font-mono text-[10px]">
            {apiBadge.label}
          </Badge>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-3.5 py-3 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2.5 min-w-0">
            {dbStatus === "connected" ? (
              <LivePulseDot />
            ) : (
              <Database className="size-4 text-muted-foreground shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium leading-none">
                Neon PostgreSQL
              </p>
              <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                {health.kind === "ready" &&
                dbStatus === "connected" &&
                dbLatency !== null
                  ? `round-trip: ${dbLatency}ms · pooled`
                  : health.kind === "ready" && health.data.database.message
                    ? health.data.database.message
                    : "Prisma ORM · pooled connection"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {dbLatency !== null && (
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                {dbLatency}ms
              </span>
            )}
            <Badge variant={dbBadge.variant} className="font-mono text-[10px]">
              {dbBadge.label}
            </Badge>
          </div>
        </div>
      </CardContent>

      <CardFooter className="justify-between py-3 font-mono text-[11px] text-muted-foreground">
        <span className="truncate">
          {health.kind === "ready"
            ? `Checked ${formatTimestamp(health.data.timestamp)}`
            : health.kind === "unreachable"
              ? health.error
              : "Contacting /api/health/system..."}
        </span>
        <span className="shrink-0">rbac-protected</span>
      </CardFooter>
    </Card>
  )
}
