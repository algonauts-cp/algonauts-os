import { useCallback, useEffect, useState } from "react"
import { Bell, RefreshCw, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  type ActionInboxItem,
  type ActionInboxResponse,
  getActionInbox,
} from "@/lib/api"

export function ActionInboxMenu({
  onNavigate,
}: {
  onNavigate: (route: ActionInboxItem["route"]) => void
}) {
  const [open, setOpen] = useState(false)
  const [inbox, setInbox] = useState<ActionInboxResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const refreshInbox = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setLoadError(null)
    try {
      const data = await getActionInbox(signal)
      if (!signal?.aborted) {
        setInbox(data)
      }
    } catch {
      if (!signal?.aborted) {
        setLoadError("Could not refresh inbox.")
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    getActionInbox(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setInbox(data)
          setLoadError(null)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoadError("Inbox unavailable right now.")
        }
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])

  const totalCount = inbox?.totalCount ?? 0
  const highCount = inbox?.highPriorityCount ?? 0

  return (
    <div className="relative">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const nextOpen = !open
          setOpen(nextOpen)
          if (nextOpen) {
            void refreshInbox()
          }
        }}
        aria-label="Open Action Inbox"
        className="relative h-8 gap-1.5 px-2.5 font-mono text-xs"
      >
        <Bell className="size-3.5" />
        <span className="hidden sm:inline">Inbox</span>
        {totalCount > 0 && (
          <Badge
            variant={highCount > 0 ? "destructive" : "default"}
            className="h-4 min-w-4 px-1 font-mono text-[10px]"
          >
            {totalCount}
          </Badge>
        )}
      </Button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setOpen(false)}
          />
          <div className="fixed right-4 top-16 z-30 w-[calc(100vw-2rem)] max-w-sm rounded-xl border border-border bg-popover shadow-2xl dark:border-white/[0.1] sm:absolute sm:right-0 sm:top-10 sm:w-96">
            <div className="flex items-center justify-between border-b border-border/80 px-3.5 py-2.5">
              <div>
                <div className="text-xs font-semibold">Action Inbox</div>
                <div className="font-mono text-[10px] text-muted-foreground">
                  {totalCount} open item{totalCount === 1 ? "" : "s"}
                  {highCount > 0 ? ` · ${highCount} urgent` : ""}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={loading}
                  onClick={() => void refreshInbox()}
                  aria-label="Refresh inbox"
                  title="Refresh inbox"
                >
                  <RefreshCw
                    className={`size-3.5 ${loading ? "animate-spin" : ""}`}
                  />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  onClick={() => setOpen(false)}
                  aria-label="Close inbox"
                  title="Close inbox"
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-border/60">
              {loadError ? (
                <div className="space-y-2 p-6 text-center text-xs text-destructive">
                  <p>{loadError}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void refreshInbox()}
                  >
                    Retry
                  </Button>
                </div>
              ) : !inbox || inbox.items.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  All caught up — no urgent tasks, overdue items, or pending
                  RSVPs right now.
                </div>
              ) : (
                inbox.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.route)
                      setOpen(false)
                    }}
                    className="flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/40"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="truncate text-xs font-medium">
                        {item.title}
                      </div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {item.subtitle}
                      </div>
                    </div>
                    <Badge
                      variant={
                        item.severity === "HIGH"
                          ? "destructive"
                          : item.severity === "MEDIUM"
                            ? "secondary"
                            : "outline"
                      }
                      className="mt-0.5 shrink-0 font-mono text-[9px]"
                    >
                      {item.severity}
                    </Badge>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
