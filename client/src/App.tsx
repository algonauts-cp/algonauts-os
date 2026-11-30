import { useCallback, useEffect, useRef, useState } from "react"
import { Activity, Database, RefreshCw, Server } from "lucide-react"
import { ThemeToggle } from "@/components/theme-toggle"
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

interface HealthResponse {
  status: "ok" | "degraded"
  service: string
  environment: string
  timestamp: string
  database: {
    status: "connected" | "not_configured" | "error"
    latencyMs?: number
    message?: string
  }
}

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

async function fetchHealth(signal?: AbortSignal): Promise<HealthState> {
  try {
    const response = await fetch("/api/health", {
      signal,
      headers: { Accept: "application/json" },
    })
    const payload = (await response.json()) as HealthResponse
    if (!payload || typeof payload.status !== "string" || !payload.database) {
      return {
        kind: "unreachable",
        error: `Unexpected health response (${response.status})`,
      }
    }
    return { kind: "ready", data: payload }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error
    }
    return {
      kind: "unreachable",
      error: "Backend server did not respond on /api/health.",
    }
  }
}

function App() {
  const [health, setHealth] = useState<HealthState>({ kind: "checking" })
  const [isRefreshing, setIsRefreshing] = useState(false)
  const activeRequestRef = useRef<AbortController | null>(null)

  const handleRefresh = useCallback(async () => {
    activeRequestRef.current?.abort()
    const controller = new AbortController()
    activeRequestRef.current = controller
    setIsRefreshing(true)

    try {
      const next = await fetchHealth(controller.signal)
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

    fetchHealth(controller.signal)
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
        ? { label: "Online", variant: "default" as const }
        : { label: "Unreachable", variant: "destructive" as const }

  const dbStatus = health.kind === "ready" ? health.data.database.status : null

  const dbBadge =
    health.kind === "checking"
      ? { label: "Checking", variant: "secondary" as const }
      : health.kind === "unreachable"
        ? { label: "Unknown", variant: "outline" as const }
        : dbStatus === "connected"
          ? { label: "Connected", variant: "default" as const }
          : dbStatus === "not_configured"
            ? { label: "Not configured", variant: "outline" as const }
            : { label: "Error", variant: "destructive" as const }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border/80 bg-background/95 backdrop-blur-xs sticky top-0 z-10">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-7 items-center justify-center rounded-md bg-foreground text-background text-xs font-semibold tracking-tight">
              A
            </div>
            <span className="text-sm font-semibold tracking-tight">
              Algonauts OS
            </span>
            <span className="hidden sm:inline-block text-border">/</span>
            <span className="hidden sm:inline-block font-mono text-xs text-muted-foreground">
              foundation
            </span>
          </div>

          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-xl space-y-8">
          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
              NST-ADYPU · Club Operating System
            </p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              Operational Control Plane
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Single source of truth for Algonauts people, roles, contests,
              events, and logistics. Built incrementally, one verified module at
              a time.
            </p>
          </div>

          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Activity className="size-4 text-muted-foreground" />
                System Health
              </CardTitle>
              <CardDescription className="text-xs">
                Live connectivity check across the client proxy, Express API,
                and Neon PostgreSQL.
              </CardDescription>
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

            <CardContent className="divide-y divide-border/70 px-0">
              <div className="flex items-center justify-between px-4 py-3.5">
                <div className="flex items-center gap-2.5">
                  <Server className="size-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium leading-none">
                      Express API
                    </p>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">
                      {health.kind === "ready"
                        ? `env: ${health.data.environment}`
                        : "endpoint: /api/health"}
                    </p>
                  </div>
                </div>
                <Badge variant={apiBadge.variant} className="font-mono">
                  {apiBadge.label}
                </Badge>
              </div>

              <div className="flex items-center justify-between px-4 py-3.5">
                <div className="flex items-center gap-2.5">
                  <Database className="size-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium leading-none">
                      Neon PostgreSQL
                    </p>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">
                      {health.kind === "ready" &&
                      health.data.database.status === "connected" &&
                      typeof health.data.database.latencyMs === "number"
                        ? `round-trip: ${health.data.database.latencyMs}ms`
                        : health.kind === "ready" &&
                            health.data.database.message
                          ? health.data.database.message
                          : "Prisma ORM · pooled connection"}
                    </p>
                  </div>
                </div>
                <Badge variant={dbBadge.variant} className="font-mono">
                  {dbBadge.label}
                </Badge>
              </div>
            </CardContent>

            <CardFooter className="justify-between border-t border-border/70 py-3 font-mono text-[11px] text-muted-foreground">
              <span>
                {health.kind === "ready"
                  ? `checked ${formatTimestamp(health.data.timestamp)}`
                  : health.kind === "unreachable"
                    ? health.error
                    : "contacting /api/health..."}
              </span>
              <span>PR 1 · foundation</span>
            </CardFooter>
          </Card>
        </div>
      </main>
    </div>
  )
}

export default App
