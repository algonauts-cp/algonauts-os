import {
  CheckoutStatus,
  EventStatus,
  IncidentSeverity,
  IncidentStatus,
  MeetingRsvpStatus,
  MeetingStatus,
  ReimbursementStatus,
  SlackDispatchKind,
  SlackDispatchStatus,
  WorkflowTaskStatus,
} from "../../generated/prisma/client.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { actorCanAccessWorkspace } from "../roles/permissions.js"

export type InboxItemKind =
  | "TASK_ASSIGNED"
  | "INCIDENT_OPEN"
  | "CHECKOUT_OVERDUE"
  | "STORE_OVERDUE_ALERT"
  | "FINANCE_CLAIMS_PENDING"
  | "MEETING_RSVP"
  | "SLACK_PING_RECEIVED"

export interface ActionInboxItem {
  id: string
  kind: InboxItemKind
  severity: "HIGH" | "MEDIUM" | "LOW"
  title: string
  subtitle: string
  timestamp: string
  route: {
    tab:
      | "overview"
      | "events"
      | "logistics"
      | "finance"
      | "meetings"
      | "slack"
      | "academy"
    eventId?: string
    subtab?: "floor-map" | "workflow" | "assets" | "roster" | "execution"
  }
}

const SEVERITY_WEIGHT: Record<ActionInboxItem["severity"], number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
}

export async function getActionInboxForUser(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const now = new Date()
  const sevenDaysAhead = new Date(now.getTime() + 7 * 86400_000)
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86400_000)

  const canViewEvents = actorCanAccessWorkspace(actor, "events")
  const canViewLogistics = actorCanAccessWorkspace(actor, "logistics")
  const canViewMeetings = actorCanAccessWorkspace(actor, "meetings")
  const canManageLogistics =
    actor.isAdmin || actor.permissions.includes("logistics:manage")
  const canManageFinance =
    actor.isAdmin || actor.permissions.includes("finance:manage")

  const [
    assignedTasks,
    incidents,
    myOverdueCheckouts,
    clubOverdueCount,
    pendingClaimsCount,
    pendingMeetings,
    recentPings,
  ] = await Promise.all([
    canViewEvents
      ? prisma.eventTask.findMany({
          where: {
            status: { not: WorkflowTaskStatus.VERIFIED },
            event: {
              status: {
                in: [
                  EventStatus.DRAFT,
                  EventStatus.PLANNING,
                  EventStatus.READY,
                  EventStatus.LIVE,
                ],
              },
            },
            OR: [{ ownerUserId: actor.id }, { backupUserId: actor.id }],
          },
          include: {
            event: { select: { id: true, title: true } },
            dependencies: {
              include: {
                dependsOn: { select: { status: true } },
              },
            },
          },
          orderBy: [{ dueAt: "asc" }, { updatedAt: "desc" }],
          take: 15,
        })
      : Promise.resolve([]),
    canViewEvents
      ? prisma.eventIncident.findMany({
          where: {
            status: { not: IncidentStatus.RESOLVED },
            OR: [
              { assignedToUserId: actor.id },
              {
                severity: IncidentSeverity.CRITICAL,
                event: { leadUserId: actor.id },
              },
            ],
          },
          include: {
            event: { select: { id: true, title: true } },
            room: { select: { roomCode: true } },
          },
          orderBy: [{ severity: "desc" }, { createdAt: "desc" }],
          take: 10,
        })
      : Promise.resolve([]),
    canViewLogistics
      ? prisma.inventoryCheckout.findMany({
          where: {
            custodianUserId: actor.id,
            status: CheckoutStatus.CHECKED_OUT,
            dueAt: { lt: now },
          },
          include: {
            item: { select: { name: true } },
          },
          orderBy: { dueAt: "asc" },
          take: 10,
        })
      : Promise.resolve([]),
    canManageLogistics
      ? prisma.inventoryCheckout.count({
          where: {
            status: CheckoutStatus.CHECKED_OUT,
            dueAt: { lt: now },
          },
        })
      : Promise.resolve(0),
    canManageFinance
      ? prisma.reimbursementClaim.count({
          where: { status: ReimbursementStatus.SUBMITTED },
        })
      : Promise.resolve(0),
    canViewMeetings
      ? prisma.meetingAttendee.findMany({
          where: {
            userId: actor.id,
            rsvpStatus: MeetingRsvpStatus.INVITED,
            meeting: {
              status: MeetingStatus.SCHEDULED,
              startsAt: { gte: now, lte: sevenDaysAhead },
            },
          },
          include: {
            meeting: { select: { id: true, title: true, startsAt: true } },
          },
          orderBy: { meeting: { startsAt: "asc" } },
          take: 8,
        })
      : Promise.resolve([]),
    prisma.slackDispatchLog.findMany({
      where: {
        kind: SlackDispatchKind.DIRECT_PING,
        status: SlackDispatchStatus.SENT,
        targetUserId: actor.id,
        createdAt: { gte: sevenDaysAgo },
      },
      include: {
        actor: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  ])

  const items: ActionInboxItem[] = []

  for (const inc of incidents) {
    items.push({
      id: `inc:${inc.id}`,
      kind: "INCIDENT_OPEN",
      severity:
        inc.severity === IncidentSeverity.CRITICAL ||
        inc.severity === IncidentSeverity.HIGH
          ? "HIGH"
          : "MEDIUM",
      title: `Incident: ${inc.title}`,
      subtitle: `${inc.event.title}${inc.room ? ` · Room ${inc.room.roomCode}` : ""} · ${inc.status}`,
      timestamp: inc.createdAt.toISOString(),
      route: {
        tab: "events",
        eventId: inc.event.id,
        subtab: "execution",
      },
    })
  }

  for (const chk of myOverdueCheckouts) {
    items.push({
      id: `chk:${chk.id}`,
      kind: "CHECKOUT_OVERDUE",
      severity: "HIGH",
      title: `Return overdue hardware: ${chk.item.name} (x${chk.quantity})`,
      subtitle: chk.dueAt
        ? `Was due ${chk.dueAt.toLocaleDateString("en-IN")}`
        : "Store return overdue",
      timestamp: (chk.dueAt ?? chk.checkedOutAt).toISOString(),
      route: { tab: "logistics" },
    })
  }

  if (canManageLogistics && clubOverdueCount > 0) {
    items.push({
      id: "store:overdue-summary",
      kind: "STORE_OVERDUE_ALERT",
      severity: "MEDIUM",
      title: `${clubOverdueCount} overdue store checkout(s) across club`,
      subtitle: "Open Store & Vendors to ping custodians or mark returns",
      timestamp: now.toISOString(),
      route: { tab: "logistics" },
    })
  }

  if (canManageFinance && pendingClaimsCount > 0) {
    items.push({
      id: "finance:claims-pending",
      kind: "FINANCE_CLAIMS_PENDING",
      severity: "MEDIUM",
      title: `${pendingClaimsCount} reimbursement claim(s) awaiting review`,
      subtitle: "Open Finance & Reimbursements to approve or record payouts",
      timestamp: now.toISOString(),
      route: { tab: "finance" },
    })
  }

  for (const task of assignedTasks) {
    const blockedCount = task.dependencies.filter(
      (d) => d.dependsOn.status !== WorkflowTaskStatus.VERIFIED,
    ).length
    const isPrimary = task.ownerUserId === actor.id
    items.push({
      id: `task:${task.id}`,
      kind: "TASK_ASSIGNED",
      severity:
        task.priority === "CRITICAL"
          ? "HIGH"
          : blockedCount === 0
            ? "MEDIUM"
            : "LOW",
      title: task.title,
      subtitle: `${task.event.title} · ${isPrimary ? "Owner" : "Backup"}${blockedCount > 0 ? ` · Waiting on ${blockedCount} blocker(s)` : ` · ${task.status.replaceAll("_", " ")}`}`,
      timestamp: (task.dueAt ?? task.updatedAt).toISOString(),
      route: {
        tab: "events",
        eventId: task.event.id,
        subtab: "workflow",
      },
    })
  }

  for (const att of pendingMeetings) {
    items.push({
      id: `mtg:${att.meeting.id}`,
      kind: "MEETING_RSVP",
      severity: "LOW",
      title: `RSVP pending: ${att.meeting.title}`,
      subtitle: `Starts ${att.meeting.startsAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`,
      timestamp: att.meeting.startsAt.toISOString(),
      route: { tab: "meetings" },
    })
  }

  for (const ping of recentPings) {
    items.push({
      id: `ping:${ping.id}`,
      kind: "SLACK_PING_RECEIVED",
      severity: "LOW",
      title: `Ping from ${ping.actor?.name ?? "Club Officer"}`,
      subtitle: ping.messagePreview,
      timestamp: ping.createdAt.toISOString(),
      route: { tab: "overview" },
    })
  }

  items.sort((a, b) => SEVERITY_WEIGHT[a.severity] - SEVERITY_WEIGHT[b.severity])

  return {
    totalCount: items.length,
    highPriorityCount: items.filter((i) => i.severity === "HIGH").length,
    items,
  }
}
