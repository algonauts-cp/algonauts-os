import { useEffect, useState } from "react"
import { ArrowRight, GitBranch } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { listMyWorkflowTasks, type MyWorkflowTaskRecord } from "@/lib/api"

export function MyWorkflowTasksCard({
  onOpenEvents,
}: {
  onOpenEvents: () => void
}) {
  const [tasks, setTasks] = useState<MyWorkflowTaskRecord[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    listMyWorkflowTasks(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setTasks(res.tasks)
          setLoaded(true)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoaded(true)
        }
      })
    return () => controller.abort()
  }, [])

  const pendingTasks = tasks.filter((t) => t.status !== "VERIFIED")

  return (
    <Card>
      <CardHeader className="border-b border-border/70 pb-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <GitBranch className="size-4 text-indigo-400" />
                My Workflow Deliverables
              </CardTitle>
              {loaded && (
                <Badge
                  variant={pendingTasks.length > 0 ? "indigo" : "outline"}
                  className="font-mono text-[10px]"
                >
                  {pendingTasks.length} actionable
                </Badge>
              )}
            </div>
            <CardDescription className="text-xs">
              Active event DAG tasks where you are Primary or Backup owner.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenEvents}
            className="h-7 w-fit gap-1.5 px-2.5 text-xs"
          >
            Open Events
            <ArrowRight className="size-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {!loaded ? (
          <div className="px-4 py-5 font-mono text-xs text-muted-foreground">
            Loading assigned tasks...
          </div>
        ) : pendingTasks.length === 0 ? (
          <div className="px-4 py-5 text-xs text-muted-foreground">
            No pending workflow deliverables assigned to you right now.
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {pendingTasks.slice(0, 6).map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-muted/25"
              >
                <div className="min-w-0 space-y-1">
                  <div className="truncate font-medium text-foreground">
                    {task.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                    <span className="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5">
                      {task.event.title}
                    </span>
                    <span>· {task.roleInTask}</span>
                    {task.room && <span>· Room {task.room.roomCode}</span>}
                  </div>
                </div>
                <Badge
                  variant={
                    task.isBlockedByDependencies
                      ? "destructive"
                      : task.status === "IN_REVIEW"
                        ? "indigo"
                        : "outline"
                  }
                  className="shrink-0 font-mono text-[10px]"
                >
                  {task.isBlockedByDependencies
                    ? `BLOCKED (${task.blockingCount})`
                    : task.status.replaceAll("_", " ")}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
