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
      <CardHeader className="border-b border-border/70 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <GitBranch className="size-4 text-muted-foreground" />
              My Workflow Deliverables
            </CardTitle>
            <CardDescription className="text-xs">
              Active event DAG tasks where you are Primary or Backup owner.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenEvents}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            Open Events
            <ArrowRight className="size-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {!loaded ? (
          <div className="px-4 py-4 font-mono text-xs text-muted-foreground">
            Loading assigned tasks...
          </div>
        ) : pendingTasks.length === 0 ? (
          <div className="px-4 py-4 text-xs text-muted-foreground">
            No pending workflow deliverables assigned to you right now.
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {pendingTasks.slice(0, 6).map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{task.title}</div>
                  <div className="truncate font-mono text-[10px] text-muted-foreground">
                    {task.event.title} · {task.roleInTask}
                    {task.room ? ` · Room ${task.room.roomCode}` : ""}
                  </div>
                </div>
                <Badge
                  variant={
                    task.isBlockedByDependencies
                      ? "destructive"
                      : task.status === "IN_REVIEW"
                        ? "secondary"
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
