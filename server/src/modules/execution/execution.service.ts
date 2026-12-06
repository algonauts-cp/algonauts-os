import { z } from "zod"
import {
  AssetStage,
  CheckinStatus,
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
  type Prisma,
  RoomAllocationStatus,
  RoomZoneKind,
  RunsheetStatus,
  TaskPriority,
  WorkflowTaskStatus,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { sendAutomatedPassConfirmation } from "../mail/mail.service.js"
import { buildCsvDocument, parseCsvRows } from "../members/csv.js"
import { notifyCoordinatorAuditChannels } from "../slack/slack.service.js"

const CHECKIN_STATUS_VALUES = [
  CheckinStatus.REGISTERED,
  CheckinStatus.CHECKED_IN,
  CheckinStatus.NO_SHOW,
] as const

const RUNSHEET_STATUS_VALUES = [
  RunsheetStatus.UPCOMING,
  RunsheetStatus.ACTIVE,
  RunsheetStatus.COMPLETED,
  RunsheetStatus.DELAYED,
  RunsheetStatus.SKIPPED,
] as const

const INCIDENT_SEVERITY_VALUES = [
  IncidentSeverity.LOW,
  IncidentSeverity.MEDIUM,
  IncidentSeverity.HIGH,
  IncidentSeverity.CRITICAL,
] as const

const INCIDENT_CATEGORY_VALUES = [
  IncidentCategory.TECH_AV,
  IncidentCategory.NETWORK_JUDGE,
  IncidentCategory.FACILITY_SEATING,
  IncidentCategory.LOGISTICS_SUPPLIES,
  IncidentCategory.PARTICIPANT_DISCIPLINE,
  IncidentCategory.OTHER,
] as const

const INCIDENT_STATUS_VALUES = [
  IncidentStatus.OPEN,
  IncidentStatus.INVESTIGATING,
  IncidentStatus.RESOLVED,
] as const

const ROOM_CHECKIN_PRIORITY: Record<RoomZoneKind, number> = {
  CONTEST_LAB: 0,
  WORKSHOP_ROOM: 1,
  MAIN_STAGE: 2,
  REGISTRATION: 3,
  HELP_DESK: 4,
  HOLDING_STORAGE: 5,
  REFRESHMENTS: 6,
  OTHER: 7,
}

export const registerParticipantSchema = z.object({
  participantName: z.string().trim().min(2, "Participant name is required.").max(120),
  participantEmail: z.string().trim().email("Valid participant email is required.").max(160),
  rollNumber: z.string().trim().max(40).optional().nullable(),
  batch: z.string().trim().max(40).optional().nullable(),
  teamOrHandle: z.string().trim().max(80).optional().nullable(),
  status: z.enum(CHECKIN_STATUS_VALUES).default(CheckinStatus.REGISTERED),
  assignedRoomId: z.string().trim().optional().nullable(),
  autoAssignRoom: z.boolean().default(false),
  notes: z.string().trim().max(400).optional().nullable(),
})

export const importCheckinsCsvSchema = z.object({
  csvText: z.string().trim().min(1, "CSV content is required.").max(250_000),
})

export const updateCheckinSchema = z.object({
  status: z.enum(CHECKIN_STATUS_VALUES).optional(),
  assignedRoomId: z.string().trim().optional().nullable(),
  autoAssignRoom: z.boolean().optional(),
  teamOrHandle: z.string().trim().max(80).optional().nullable(),
  rollNumber: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
})

export const scanCheckinSchema = z.object({
  code: z.string().trim().min(1, "Pass code, QR payload, or email is required.").max(400),
  assignedRoomId: z.string().trim().optional().nullable(),
  autoAssignRoom: z.boolean().default(true),
})

export const createRunsheetItemSchema = z.object({
  title: z.string().trim().min(2, "Runsheet title is required.").max(140),
  description: z.string().trim().max(1000).optional().nullable(),
  scheduledAt: z.string().trim().min(1, "Scheduled timestamp is required."),
  durationMinutes: z.number().int().min(5).max(720).default(30),
  roomId: z.string().trim().optional().nullable(),
  ownerUserId: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
})

export const updateRunsheetItemSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  scheduledAt: z.string().trim().min(1).optional(),
  durationMinutes: z.number().int().min(5).max(720).optional(),
  roomId: z.string().trim().optional().nullable(),
  ownerUserId: z.string().trim().optional().nullable(),
  status: z.enum(RUNSHEET_STATUS_VALUES).optional(),
  delayMinutes: z.number().int().min(0).max(480).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
})

export const reportIncidentSchema = z.object({
  title: z.string().trim().min(3, "Incident title is required.").max(140),
  description: z.string().trim().max(2000).optional().nullable(),
  severity: z.enum(INCIDENT_SEVERITY_VALUES).default(IncidentSeverity.MEDIUM),
  category: z.enum(INCIDENT_CATEGORY_VALUES).default(IncidentCategory.OTHER),
  roomId: z.string().trim().optional().nullable(),
  assignedToUserId: z.string().trim().optional().nullable(),
  escalateToSlack: z.boolean().default(false),
})

export const updateIncidentSchema = z.object({
  status: z.enum(INCIDENT_STATUS_VALUES).optional(),
  severity: z.enum(INCIDENT_SEVERITY_VALUES).optional(),
  assignedToUserId: z.string().trim().optional().nullable(),
  resolutionNote: z.string().trim().max(1000).optional().nullable(),
})

const userSelect = {
  id: true,
  name: true,
  email: true,
} as const

const roomSelect = {
  id: true,
  roomCode: true,
  name: true,
  floorLabel: true,
} as const

function normalizeOptionalId(value?: string | null): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function getNextPassCodeNumber(existingCodes: string[]): number {
  let maxNum = 0
  for (const code of existingCodes) {
    const match = /^ALG-(\d+)$/i.exec(code.trim())
    if (match) {
      const parsed = Number(match[1])
      if (Number.isInteger(parsed) && parsed > maxNum) {
        maxNum = parsed
      }
    }
  }
  return maxNum + 1
}

export function formatPassCode(num: number): string {
  return `ALG-${String(num).padStart(3, "0")}`
}

async function loadExecutionAuthContext(params: {
  actor: AuthUser
  eventId: string
}) {
  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: params.eventId },
    select: {
      id: true,
      title: true,
      status: true,
      startsAt: true,
      endsAt: true,
      timezone: true,
      leadUserId: true,
      roster: {
        select: { userId: true, isEventLead: true, temporaryRole: true },
      },
    },
  })
  if (!event) {
    throw new HttpError(404, "Event not found.")
  }

  const actorRoster = event.roster.find((r) => r.userId === params.actor.id) ?? null
  const isEventLead =
    event.leadUserId === params.actor.id || Boolean(actorRoster?.isEventLead)

  const canManageExecution =
    params.actor.isAdmin ||
    params.actor.permissions.includes("events:create") ||
    params.actor.permissions.includes("tasks:manage") ||
    isEventLead

  const role = actorRoster?.temporaryRole ?? null
  const canOperateCheckin =
    canManageExecution ||
    role === "REGISTRATION_DESK" ||
    role === "ROOM_IN_CHARGE" ||
    role === "STAGE_COORDINATOR"

  const canReportIncident =
    canOperateCheckin || Boolean(actorRoster) || params.actor.isAdmin

  const canResolveIncident =
    canManageExecution ||
    role === "TECH_SUPPORT" ||
    role === "ROOM_IN_CHARGE" ||
    role === "STAGE_COORDINATOR"

  const canViewWorkspace =
    canReportIncident || params.actor.permissions.includes("view:events")

  if (!canViewWorkspace) {
    throw new HttpError(
      403,
      "You do not have access to this event live execution console.",
    )
  }

  return {
    event,
    isEventLead,
    canManageExecution,
    canOperateCheckin,
    canReportIncident,
    canResolveIncident,
  }
}

async function findAutoAssignRoomId(
  tx: Prisma.TransactionClient,
  eventId: string,
): Promise<string> {
  const rooms = await tx.eventRoom.findMany({
    where: {
      eventId,
      status: { not: RoomAllocationStatus.CLOSED },
    },
    orderBy: [
      { floorLabel: "asc" },
      { gridRow: "asc" },
      { gridCol: "asc" },
      { roomCode: "asc" },
    ],
  })

  const openRooms = rooms
    .filter((r) => r.allocatedCount < r.capacity)
    .sort((a, b) => {
      const pa = ROOM_CHECKIN_PRIORITY[a.zoneKind]
      const pb = ROOM_CHECKIN_PRIORITY[b.zoneKind]
      if (pa !== pb) return pa - pb
      if (a.gridRow !== b.gridRow) return a.gridRow - b.gridRow
      if (a.gridCol !== b.gridCol) return a.gridCol - b.gridCol
      return a.roomCode.localeCompare(b.roomCode)
    })

  if (openRooms.length === 0) {
    throw new HttpError(
      409,
      "All mapped rooms on this event are at full capacity or closed.",
    )
  }

  return openRooms[0].id
}

async function syncRoomCheckinOccupancy(
  tx: Prisma.TransactionClient,
  params: {
    eventId: string
    prevRoomId: string | null
    nextRoomId: string | null
  },
) {
  if (params.prevRoomId === params.nextRoomId) {
    return
  }

  if (params.nextRoomId) {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "EventRoom" WHERE id = ${params.nextRoomId} FOR UPDATE`
    }
    const target = await tx.eventRoom.findFirst({
      where: { id: params.nextRoomId, eventId: params.eventId },
    })
    if (!target) {
      throw new HttpError(404, "Selected room does not belong to this event.")
    }
    if (target.status === RoomAllocationStatus.CLOSED) {
      throw new HttpError(
        400,
        `Room ${target.roomCode} (${target.name}) is CLOSED and cannot accept check-ins.`,
      )
    }
    if (target.allocatedCount >= target.capacity) {
      throw new HttpError(
        409,
        `Room ${target.roomCode} (${target.name}) is at full capacity (${target.allocatedCount}/${target.capacity}). Pick another room or increase capacity.`,
      )
    }

    const nextAllocated = target.allocatedCount + 1
    const nextStatus =
      nextAllocated >= target.capacity
        ? RoomAllocationStatus.FULL
        : target.status === RoomAllocationStatus.PLANNED ||
            target.status === RoomAllocationStatus.READY
          ? RoomAllocationStatus.ACTIVE
          : target.status

    await tx.eventRoom.update({
      where: { id: target.id },
      data: {
        allocatedCount: nextAllocated,
        status: nextStatus,
      },
    })
  }

  if (params.prevRoomId) {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "EventRoom" WHERE id = ${params.prevRoomId} FOR UPDATE`
    }
    const prev = await tx.eventRoom.findFirst({
      where: { id: params.prevRoomId, eventId: params.eventId },
    })
    if (prev) {
      const nextAllocated = Math.max(0, prev.allocatedCount - 1)
      const nextStatus =
        prev.status === RoomAllocationStatus.FULL &&
        nextAllocated < prev.capacity
          ? RoomAllocationStatus.ACTIVE
          : prev.status
      await tx.eventRoom.update({
        where: { id: prev.id },
        data: {
          allocatedCount: nextAllocated,
          status: nextStatus,
        },
      })
    }
  }
}

export async function getEventExecutionWorkspace(params: {
  actor: AuthUser
  eventId: string
}) {
  const ctx = await loadExecutionAuthContext(params)
  const prisma = requirePrismaClient()

  const [rooms, checkins, runsheetItems, incidents, tasks, assets, roster, members] =
    await Promise.all([
      prisma.eventRoom.findMany({
        where: { eventId: params.eventId },
        orderBy: [
          { floorLabel: "asc" },
          { gridRow: "asc" },
          { gridCol: "asc" },
          { roomCode: "asc" },
        ],
      }),
      prisma.eventCheckin.findMany({
        where: { eventId: params.eventId },
        include: {
          assignedRoom: { select: roomSelect },
          checkedInBy: { select: userSelect },
        },
        orderBy: [{ status: "asc" }, { participantName: "asc" }],
      }),
      prisma.eventRunsheetItem.findMany({
        where: { eventId: params.eventId },
        include: {
          room: { select: roomSelect },
          owner: { select: userSelect },
        },
        orderBy: { scheduledAt: "asc" },
      }),
      prisma.eventIncident.findMany({
        where: { eventId: params.eventId },
        include: {
          room: { select: roomSelect },
          reportedBy: { select: userSelect },
          assignedTo: { select: userSelect },
          resolvedBy: { select: userSelect },
        },
        orderBy: [{ status: "asc" }, { severity: "desc" }, { createdAt: "desc" }],
      }),
      prisma.eventTask.findMany({
        where: { eventId: params.eventId },
        select: { id: true, priority: true, status: true },
      }),
      prisma.eventAsset.findMany({
        where: { eventId: params.eventId },
        select: { id: true, stage: true },
      }),
      prisma.eventRosterMember.findMany({
        where: { eventId: params.eventId },
        select: { id: true, temporaryRole: true },
      }),
      prisma.user.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          email: true,
          graduationYear: true,
          batch: true,
        },
        orderBy: { name: "asc" },
      }),
    ])

  const totalCapacity = rooms.reduce((sum, r) => sum + r.capacity, 0)
  const totalOccupiedSeats = rooms.reduce((sum, r) => sum + r.allocatedCount, 0)
  const registeredCount = checkins.filter(
    (c) => c.status === CheckinStatus.REGISTERED,
  ).length
  const checkedInCount = checkins.filter(
    (c) => c.status === CheckinStatus.CHECKED_IN,
  ).length
  const noShowCount = checkins.filter(
    (c) => c.status === CheckinStatus.NO_SHOW,
  ).length

  const criticalTasks = tasks.filter((t) => t.priority === TaskPriority.CRITICAL)
  const criticalVerified = criticalTasks.filter(
    (t) => t.status === WorkflowTaskStatus.VERIFIED,
  ).length
  const lockedAssets = assets.filter((a) => a.stage === AssetStage.LOCKED).length
  const printReadyAssets = assets.filter(
    (a) => a.stage === AssetStage.PRINT_READY,
  ).length
  const deskCrewCount = roster.filter(
    (r) =>
      r.temporaryRole === "REGISTRATION_DESK" ||
      r.temporaryRole === "ROOM_IN_CHARGE",
  ).length

  const openIncidents = incidents.filter(
    (i) => i.status !== IncidentStatus.RESOLVED,
  )
  const openCriticalIncidents = openIncidents.filter(
    (i) => i.severity === IncidentSeverity.CRITICAL,
  ).length

  const readinessChecks = [
    {
      key: "rooms",
      label: "Campus Floor Plan Mapped",
      passed: rooms.length > 0,
      detail:
        rooms.length > 0
          ? `${rooms.length} room(s) mapped · ${totalOccupiedSeats}/${totalCapacity} seats allocated`
          : "No NST campus rooms allocated yet",
    },
    {
      key: "workflow",
      label: "Critical DAG Tasks Verified",
      passed:
        criticalTasks.length === 0 || criticalVerified === criticalTasks.length,
      detail:
        criticalTasks.length === 0
          ? `${tasks.length} workflow tasks (0 flagged critical)`
          : `${criticalVerified}/${criticalTasks.length} critical workflow tasks verified`,
    },
    {
      key: "assets",
      label: "Print & Rules Deliverables",
      passed: lockedAssets > 0 || printReadyAssets > 0,
      detail:
        assets.length === 0
          ? "No deliverable assets tracked yet"
          : `${lockedAssets} locked · ${printReadyAssets} print-ready (${assets.length} total)`,
    },
    {
      key: "crew",
      label: "Check-In & Room Crew Assigned",
      passed: roster.length > 0,
      detail: `${roster.length} crew assigned (${deskCrewCount} desk/room-in-charge)`,
    },
    {
      key: "incidents",
      label: "No Critical Live Blockers",
      passed: openCriticalIncidents === 0,
      detail: `${openIncidents.length} open incident(s), ${openCriticalIncidents} critical`,
    },
  ]

  const passedChecks = readinessChecks.filter((c) => c.passed).length

  return {
    eventId: ctx.event.id,
    eventTitle: ctx.event.title,
    eventStatus: ctx.event.status,
    startsAt: ctx.event.startsAt.toISOString(),
    endsAt: ctx.event.endsAt.toISOString(),
    timezone: ctx.event.timezone,
    permissions: {
      isEventLead: ctx.isEventLead,
      canManageExecution: ctx.canManageExecution,
      canOperateCheckin: ctx.canOperateCheckin,
      canReportIncident: ctx.canReportIncident,
      canResolveIncident: ctx.canResolveIncident,
    },
    summary: {
      totalCheckins: checkins.length,
      registeredCount,
      checkedInCount,
      noShowCount,
      totalCapacity,
      totalOccupiedSeats,
      runsheetCompleted: runsheetItems.filter(
        (r) => r.status === RunsheetStatus.COMPLETED,
      ).length,
      runsheetTotal: runsheetItems.length,
      openIncidentsCount: openIncidents.length,
      criticalIncidentsCount: openCriticalIncidents,
      readinessScorePct: Math.round(
        (passedChecks / readinessChecks.length) * 100,
      ),
    },
    readinessChecks,
    rooms: rooms.map((r) => ({
      id: r.id,
      roomCode: r.roomCode,
      name: r.name,
      floorLabel: r.floorLabel,
      zoneKind: r.zoneKind,
      capacity: r.capacity,
      allocatedCount: r.allocatedCount,
      status: r.status,
    })),
    checkins: checkins.map((c) => ({
      id: c.id,
      passCode: c.passCode,
      participantName: c.participantName,
      participantEmail: c.participantEmail,
      rollNumber: c.rollNumber,
      batch: c.batch,
      teamOrHandle: c.teamOrHandle,
      status: c.status,
      assignedRoom: c.assignedRoom,
      checkedInAt: c.checkedInAt ? c.checkedInAt.toISOString() : null,
      checkedInBy: c.checkedInBy,
      notes: c.notes,
      createdAt: c.createdAt.toISOString(),
    })),
    runsheet: runsheetItems.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      scheduledAt: item.scheduledAt.toISOString(),
      durationMinutes: item.durationMinutes,
      room: item.room,
      owner: item.owner,
      status: item.status,
      actualStartedAt: item.actualStartedAt
        ? item.actualStartedAt.toISOString()
        : null,
      actualCompletedAt: item.actualCompletedAt
        ? item.actualCompletedAt.toISOString()
        : null,
      delayMinutes: item.delayMinutes,
      notes: item.notes,
    })),
    incidents: incidents.map((inc) => ({
      id: inc.id,
      title: inc.title,
      description: inc.description,
      severity: inc.severity,
      category: inc.category,
      status: inc.status,
      room: inc.room,
      reportedBy: inc.reportedBy,
      assignedTo: inc.assignedTo,
      resolutionNote: inc.resolutionNote,
      resolvedBy: inc.resolvedBy,
      resolvedAt: inc.resolvedAt ? inc.resolvedAt.toISOString() : null,
      createdAt: inc.createdAt.toISOString(),
      updatedAt: inc.updatedAt.toISOString(),
    })),
    options: {
      members,
    },
  }
}

export async function registerEventParticipant(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof registerParticipantSchema>
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canOperateCheckin) {
    throw new HttpError(
      403,
      "Registration Desk, Room-In-Charge, Event Lead, or workflow manager access required.",
    )
  }

  const emailNormalized = params.input.participantEmail.trim().toLowerCase()
  const prisma = requirePrismaClient()

  const duplicate = await prisma.eventCheckin.findUnique({
    where: {
      eventId_participantEmail: {
        eventId: params.eventId,
        participantEmail: emailNormalized,
      },
    },
    select: { id: true },
  })
  if (duplicate) {
    throw new HttpError(
      409,
      `${emailNormalized} is already registered for this event.`,
    )
  }

  const createdPassCode = await prisma.$transaction(async (tx) => {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "Event" WHERE id = ${params.eventId} FOR UPDATE`
    }
    const existingCodes = await tx.eventCheckin.findMany({
      where: { eventId: params.eventId },
      select: { passCode: true },
    })
    const passCode = formatPassCode(
      getNextPassCodeNumber(existingCodes.map((r) => r.passCode)),
    )

    let targetRoomId = normalizeOptionalId(params.input.assignedRoomId) ?? null
    if (
      params.input.status === CheckinStatus.CHECKED_IN &&
      !targetRoomId &&
      params.input.autoAssignRoom
    ) {
      targetRoomId = await findAutoAssignRoomId(tx, params.eventId)
    }

    await syncRoomCheckinOccupancy(tx, {
      eventId: params.eventId,
      prevRoomId: null,
      nextRoomId:
        params.input.status === CheckinStatus.CHECKED_IN ? targetRoomId : null,
    })

    await tx.eventCheckin.create({
      data: {
        eventId: params.eventId,
        passCode,
        participantName: params.input.participantName.trim(),
        participantEmail: emailNormalized,
        rollNumber: params.input.rollNumber?.trim() || null,
        batch: params.input.batch?.trim() || null,
        teamOrHandle: params.input.teamOrHandle?.trim() || null,
        status: params.input.status,
        assignedRoomId: targetRoomId,
        checkedInAt:
          params.input.status === CheckinStatus.CHECKED_IN ? new Date() : null,
        checkedInByUserId:
          params.input.status === CheckinStatus.CHECKED_IN
            ? params.actor.id
            : null,
        notes: params.input.notes?.trim() || null,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action:
          params.input.status === CheckinStatus.CHECKED_IN
            ? "EXECUTION_PARTICIPANT_CHECKED_IN"
            : "EXECUTION_PARTICIPANT_REGISTERED",
        metadata: {
          eventId: params.eventId,
          passCode,
          participantEmail: emailNormalized,
        },
      },
    })

    return passCode
  })

  await sendAutomatedPassConfirmation({
    recipientName: params.input.participantName.trim(),
    recipientEmail: emailNormalized,
    eventId: params.eventId,
    passCode: createdPassCode,
    triggerSource: "DESK_REGISTER",
  })

  return getEventExecutionWorkspace(params)
}

export async function importEventCheckinsCsv(params: {
  actor: AuthUser
  eventId: string
  csvText: string
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canManageExecution && !ctx.canOperateCheckin) {
    throw new HttpError(
      403,
      "Check-in desk or event management access required to import registrants.",
    )
  }

  const matrix = parseCsvRows(params.csvText)
  if (matrix.length === 0) {
    throw new HttpError(400, "CSV input contains no rows.")
  }

  const headers = matrix[0].map((h) => h.trim().toLowerCase())
  const hasHeader = headers.some(
    (h) => h.includes("email") || h.includes("name"),
  )

  const nameIdx = hasHeader
    ? headers.findIndex((h) => h.includes("name"))
    : 0
  const emailIdx = hasHeader
    ? headers.findIndex((h) => h.includes("email"))
    : 1
  const rollIdx = hasHeader
    ? headers.findIndex(
        (h) => h.includes("roll") || h.includes("id") || h.includes("urn"),
      )
    : 2
  const batchIdx = hasHeader
    ? headers.findIndex((h) => h.includes("batch") || h.includes("year"))
    : 3
  const handleIdx = hasHeader
    ? headers.findIndex(
        (h) =>
          h.includes("team") || h.includes("handle") || h.includes("codeforces"),
      )
    : 4

  if (emailIdx < 0 || nameIdx < 0) {
    throw new HttpError(
      400,
      "CSV must include at least 'name' and 'email' columns.",
    )
  }

  const dataRows = hasHeader ? matrix.slice(1) : matrix
  const prisma = requirePrismaClient()
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  const importSummary = await prisma.$transaction(async (tx) => {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "Event" WHERE id = ${params.eventId} FOR UPDATE`
    }
    const existingRows = await tx.eventCheckin.findMany({
      where: { eventId: params.eventId },
      select: { participantEmail: true, passCode: true },
    })
    const seenEmails = new Set(
      existingRows.map((r) => r.participantEmail.toLowerCase()),
    )
    let nextNum = getNextPassCodeNumber(existingRows.map((r) => r.passCode))

    const toCreate: Prisma.EventCheckinCreateManyInput[] = []
    let skippedCount = 0

    for (const row of dataRows) {
      const rawName = (row[nameIdx] ?? "").trim()
      const rawEmail = (row[emailIdx] ?? "").trim().toLowerCase()
      if (!rawName || !rawEmail || !emailRegex.test(rawEmail)) {
        skippedCount += 1
        continue
      }
      if (seenEmails.has(rawEmail)) {
        skippedCount += 1
        continue
      }
      seenEmails.add(rawEmail)
      toCreate.push({
        eventId: params.eventId,
        passCode: formatPassCode(nextNum),
        participantName: rawName.slice(0, 120),
        participantEmail: rawEmail.slice(0, 160),
        rollNumber: rollIdx >= 0 ? (row[rollIdx] ?? "").trim() || null : null,
        batch: batchIdx >= 0 ? (row[batchIdx] ?? "").trim() || null : null,
        teamOrHandle:
          handleIdx >= 0 ? (row[handleIdx] ?? "").trim() || null : null,
        status: CheckinStatus.REGISTERED,
      })
      nextNum += 1
    }

    if (toCreate.length > 0) {
      await tx.eventCheckin.createMany({ data: toCreate })
      await tx.auditLog.create({
        data: {
          actorUserId: params.actor.id,
          action: "EXECUTION_CHECKIN_IMPORTED",
          metadata: {
            eventId: params.eventId,
            importedCount: toCreate.length,
            skippedCount,
          },
        },
      })
    }

    return { importedCount: toCreate.length, skippedCount }
  })

  const workspace = await getEventExecutionWorkspace({
    actor: params.actor,
    eventId: params.eventId,
  })
  return {
    importedCount: importSummary.importedCount,
    skippedCount: importSummary.skippedCount,
    workspace,
  }
}

export async function updateEventCheckin(params: {
  actor: AuthUser
  eventId: string
  checkinId: string
  input: z.infer<typeof updateCheckinSchema>
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canOperateCheckin) {
    throw new HttpError(
      403,
      "Registration Desk, Room-In-Charge, or event manager access required.",
    )
  }

  const prisma = requirePrismaClient()
  await prisma.$transaction(async (tx) => {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "EventCheckin" WHERE id = ${params.checkinId} FOR UPDATE`
    }
    const existing = await tx.eventCheckin.findFirst({
      where: { id: params.checkinId, eventId: params.eventId },
    })
    if (!existing) {
      throw new HttpError(404, "Participant registration record not found.")
    }

    const nextStatus = params.input.status ?? existing.status
    let nextRoomId =
      params.input.assignedRoomId !== undefined
        ? normalizeOptionalId(params.input.assignedRoomId) ?? null
        : existing.assignedRoomId

    if (
      nextStatus === CheckinStatus.CHECKED_IN &&
      !nextRoomId &&
      params.input.autoAssignRoom
    ) {
      nextRoomId = await findAutoAssignRoomId(tx, params.eventId)
    }

    const prevOccupyingRoom =
      existing.status === CheckinStatus.CHECKED_IN
        ? existing.assignedRoomId
        : null
    const nextOccupyingRoom =
      nextStatus === CheckinStatus.CHECKED_IN ? nextRoomId : null

    await syncRoomCheckinOccupancy(tx, {
      eventId: params.eventId,
      prevRoomId: prevOccupyingRoom,
      nextRoomId: nextOccupyingRoom,
    })

    const becameCheckedIn =
      nextStatus === CheckinStatus.CHECKED_IN &&
      existing.status !== CheckinStatus.CHECKED_IN

    await tx.eventCheckin.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        assignedRoomId: nextRoomId,
        ...(params.input.teamOrHandle !== undefined
          ? { teamOrHandle: params.input.teamOrHandle?.trim() || null }
          : {}),
        ...(params.input.rollNumber !== undefined
          ? { rollNumber: params.input.rollNumber?.trim() || null }
          : {}),
        ...(params.input.notes !== undefined
          ? { notes: params.input.notes?.trim() || null }
          : {}),
        ...(becameCheckedIn
          ? { checkedInAt: new Date(), checkedInByUserId: params.actor.id }
          : {}),
        ...(nextStatus !== CheckinStatus.CHECKED_IN
          ? { checkedInAt: null, checkedInByUserId: null }
          : {}),
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action:
          nextStatus === CheckinStatus.CHECKED_IN
            ? "EXECUTION_PARTICIPANT_CHECKED_IN"
            : "EXECUTION_CHECKIN_UPDATED",
        metadata: {
          eventId: params.eventId,
          passCode: existing.passCode,
          status: nextStatus,
          assignedRoomId: nextRoomId,
        },
      },
    })
  })

  return getEventExecutionWorkspace(params)
}

export async function deleteEventCheckin(params: {
  actor: AuthUser
  eventId: string
  checkinId: string
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canManageExecution) {
    throw new HttpError(
      403,
      "Only admins, Event Leads, or workflow managers can delete check-in records.",
    )
  }

  const prisma = requirePrismaClient()
  await prisma.$transaction(async (tx) => {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "EventCheckin" WHERE id = ${params.checkinId} FOR UPDATE`
    }
    const existing = await tx.eventCheckin.findFirst({
      where: { id: params.checkinId, eventId: params.eventId },
    })
    if (!existing) {
      throw new HttpError(404, "Participant registration record not found.")
    }
    if (
      existing.status === CheckinStatus.CHECKED_IN &&
      existing.assignedRoomId
    ) {
      await syncRoomCheckinOccupancy(tx, {
        eventId: params.eventId,
        prevRoomId: existing.assignedRoomId,
        nextRoomId: null,
      })
    }
    await tx.eventCheckin.delete({ where: { id: existing.id } })
    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EXECUTION_CHECKIN_REMOVED",
        metadata: {
          eventId: params.eventId,
          passCode: existing.passCode,
          participantEmail: existing.participantEmail,
        },
      },
    })
  })

  return getEventExecutionWorkspace(params)
}

function extractCheckinLookupToken(rawCode: string): {
  passCode: string | null
  fallbackRaw: string
} {
  const trimmed = rawCode.trim()
  let candidate = trimmed

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsedUrl = new URL(trimmed)
      const qPass =
        parsedUrl.searchParams.get("scan") ?? parsedUrl.searchParams.get("pass")
      if (qPass?.trim()) {
        candidate = qPass.trim()
      }
    } catch {
      // Ignore invalid URL syntax
    }
  } else if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsedJson = JSON.parse(trimmed) as { passCode?: unknown }
      if (typeof parsedJson.passCode === "string" && parsedJson.passCode.trim()) {
        candidate = parsedJson.passCode.trim()
      }
    } catch {
      // Ignore non-JSON payload
    }
  }

  const algMatch = /(ALG-\d+)/i.exec(candidate)
  return {
    passCode: algMatch ? algMatch[1].toUpperCase() : null,
    fallbackRaw: candidate,
  }
}

export async function scanEventParticipantPass(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof scanCheckinSchema>
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canOperateCheckin) {
    throw new HttpError(
      403,
      "Registration Desk, Room-In-Charge, or event manager access required.",
    )
  }

  const { passCode, fallbackRaw } = extractCheckinLookupToken(params.input.code)
  const prisma = requirePrismaClient()

  const scanOutcome = await prisma.$transaction(async (tx) => {
    const found = await tx.eventCheckin.findFirst({
      where: {
        eventId: params.eventId,
        OR: [
          ...(passCode ? [{ passCode }] : []),
          { participantEmail: fallbackRaw.toLowerCase() },
          { rollNumber: { equals: fallbackRaw, mode: "insensitive" } },
        ],
      },
      include: {
        assignedRoom: { select: roomSelect },
      },
    })

    if (!found) {
      throw new HttpError(
        404,
        `No participant pass matching "${fallbackRaw}" was found on this event.`,
      )
    }

    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "EventCheckin" WHERE id = ${found.id} FOR UPDATE`
    }

    const existing = await tx.eventCheckin.findUnique({
      where: { id: found.id },
      include: {
        assignedRoom: { select: roomSelect },
      },
    })
    if (!existing) {
      throw new HttpError(404, "Participant pass no longer exists.")
    }

    if (existing.status === CheckinStatus.CHECKED_IN) {
      return { alreadyCheckedIn: true as const, row: existing }
    }

    let targetRoomId =
      normalizeOptionalId(params.input.assignedRoomId) ??
      existing.assignedRoomId ??
      null

    if (!targetRoomId && params.input.autoAssignRoom) {
      targetRoomId = await findAutoAssignRoomId(tx, params.eventId)
    }

    await syncRoomCheckinOccupancy(tx, {
      eventId: params.eventId,
      prevRoomId: null,
      nextRoomId: targetRoomId,
    })

    const saved = await tx.eventCheckin.update({
      where: { id: existing.id },
      data: {
        status: CheckinStatus.CHECKED_IN,
        assignedRoomId: targetRoomId,
        checkedInAt: new Date(),
        checkedInByUserId: params.actor.id,
      },
      include: {
        assignedRoom: { select: roomSelect },
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EXECUTION_PARTICIPANT_QR_CHECKIN",
        metadata: {
          eventId: params.eventId,
          passCode: saved.passCode,
          participantEmail: saved.participantEmail,
          assignedRoomId: targetRoomId,
        },
      },
    })

    return { alreadyCheckedIn: false as const, row: saved }
  })

  if (scanOutcome.alreadyCheckedIn) {
    const existing = scanOutcome.row
    const workspace = await getEventExecutionWorkspace(params)
    return {
      alreadyCheckedIn: true,
      checkin: {
        id: existing.id,
        passCode: existing.passCode,
        participantName: existing.participantName,
        participantEmail: existing.participantEmail,
        assignedRoom: existing.assignedRoom,
      },
      workspace,
    }
  }

  const checkedInRow = scanOutcome.row

  const workspace = await getEventExecutionWorkspace(params)
  return {
    alreadyCheckedIn: false,
    checkin: {
      id: checkedInRow.id,
      passCode: checkedInRow.passCode,
      participantName: checkedInRow.participantName,
      participantEmail: checkedInRow.participantEmail,
      assignedRoom: checkedInRow.assignedRoom,
    },
    workspace,
  }
}

export async function exportEventCheckinsCsv(params: {
  actor: AuthUser
  eventId: string
}): Promise<{ filename: string; csv: string }> {
  const ctx = await loadExecutionAuthContext(params)
  const prisma = requirePrismaClient()
  const rows = await prisma.eventCheckin.findMany({
    where: { eventId: params.eventId },
    include: {
      assignedRoom: { select: { roomCode: true, name: true, floorLabel: true } },
      checkedInBy: { select: { name: true, email: true } },
    },
    orderBy: [{ passCode: "asc" }],
  })

  const safeSlug = ctx.event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || params.eventId

  const csv = buildCsvDocument(
    [
      "Pass Code",
      "Participant Name",
      "Email",
      "Roll Number",
      "Batch",
      "Team / Handle",
      "Status",
      "Assigned Room",
      "Floor",
      "Checked In At",
      "Checked In By",
      "Notes",
    ],
    rows.map((r) => [
      r.passCode,
      r.participantName,
      r.participantEmail,
      r.rollNumber ?? "",
      r.batch ?? "",
      r.teamOrHandle ?? "",
      r.status,
      r.assignedRoom ? `${r.assignedRoom.roomCode} - ${r.assignedRoom.name}` : "",
      r.assignedRoom?.floorLabel ?? "",
      r.checkedInAt ? r.checkedInAt.toISOString() : "",
      r.checkedInBy?.name ?? "",
      r.notes ?? "",
    ]),
  )

  return {
    filename: `${safeSlug}-attendance.csv`,
    csv,
  }
}

export async function seedRunsheetTemplate(params: {
  actor: AuthUser
  eventId: string
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canManageExecution) {
    throw new HttpError(
      403,
      "Event management permission required to seed event-day runsheet.",
    )
  }

  const prisma = requirePrismaClient()
  const existingCount = await prisma.eventRunsheetItem.count({
    where: { eventId: params.eventId },
  })
  if (existingCount > 0) {
    throw new HttpError(
      409,
      "Runsheet already contains schedule blocks for this event.",
    )
  }

  const startMs = ctx.event.startsAt.getTime()
  const endMs = ctx.event.endsAt.getTime()
  const midMs = Math.round((startMs + endMs) / 2)

  const blocks = [
    {
      title: "Room Door Locks, Power & Judge Dry Check",
      description: "Verify extension cords, projector feeds, and judge portal readiness.",
      scheduledAt: new Date(startMs - 45 * 60_000),
      durationMinutes: 20,
    },
    {
      title: "Open Registration & Reception Desk Check-In",
      description: "Begin scanning pass codes and assigning open campus labs.",
      scheduledAt: new Date(startMs - 30 * 60_000),
      durationMinutes: 30,
    },
    {
      title: "Opening Briefing & Event Window Go-Live",
      description: "Share rulebook reminder and start official session timer.",
      scheduledAt: new Date(startMs),
      durationMinutes: 20,
    },
    {
      title: "Mid-Event Desk Check & Refreshments Round",
      description: "Audit attendance headcounts across rooms and replenish water supplies.",
      scheduledAt: new Date(midMs),
      durationMinutes: 20,
    },
    {
      title: "Final 15-Minute Countdown Warning",
      description: "Broadcast final submission reminder and freeze late entry.",
      scheduledAt: new Date(Math.max(startMs, endMs - 15 * 60_000)),
      durationMinutes: 15,
    },
    {
      title: "Closing Wrap-Up, Editorial & Store Return",
      description: "Close contest window, lock results, and check returned club hardware.",
      scheduledAt: new Date(endMs),
      durationMinutes: 30,
    },
  ]

  await prisma.$transaction([
    prisma.eventRunsheetItem.createMany({
      data: blocks.map((b) => ({
        eventId: params.eventId,
        title: b.title,
        description: b.description,
        scheduledAt: b.scheduledAt,
        durationMinutes: b.durationMinutes,
        ownerUserId: params.actor.id,
        status: RunsheetStatus.UPCOMING,
      })),
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EXECUTION_RUNSHEET_SEEDED",
        metadata: {
          eventId: params.eventId,
          blockCount: blocks.length,
        },
      },
    }),
  ])

  return getEventExecutionWorkspace(params)
}

export async function createRunsheetItem(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof createRunsheetItemSchema>
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canManageExecution) {
    throw new HttpError(403, "Event management access required.")
  }

  const scheduledAt = new Date(params.input.scheduledAt)
  if (Number.isNaN(scheduledAt.getTime())) {
    throw new HttpError(400, "Invalid runsheet scheduled timestamp.")
  }

  const roomId = normalizeOptionalId(params.input.roomId) ?? null
  const ownerUserId = normalizeOptionalId(params.input.ownerUserId) ?? null
  const prisma = requirePrismaClient()

  if (roomId) {
    const rm = await prisma.eventRoom.findFirst({
      where: { id: roomId, eventId: params.eventId },
      select: { id: true },
    })
    if (!rm) throw new HttpError(400, "Room does not belong to this event.")
  }

  if (ownerUserId) {
    const owner = await prisma.user.findFirst({
      where: { id: ownerUserId, isActive: true },
      select: { id: true },
    })
    if (!owner) throw new HttpError(400, "Assigned owner user was not found or is inactive.")
  }

  await prisma.$transaction([
    prisma.eventRunsheetItem.create({
      data: {
        eventId: params.eventId,
        title: params.input.title.trim(),
        description: params.input.description?.trim() || null,
        scheduledAt,
        durationMinutes: params.input.durationMinutes,
        roomId,
        ownerUserId,
        notes: params.input.notes?.trim() || null,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EXECUTION_RUNSHEET_CREATED",
        metadata: {
          eventId: params.eventId,
          title: params.input.title.trim(),
        },
      },
    }),
  ])

  return getEventExecutionWorkspace(params)
}

export async function updateRunsheetItem(params: {
  actor: AuthUser
  eventId: string
  itemId: string
  input: z.infer<typeof updateRunsheetItemSchema>
}) {
  const ctx = await loadExecutionAuthContext(params)
  const prisma = requirePrismaClient()

  const existing = await prisma.eventRunsheetItem.findFirst({
    where: { id: params.itemId, eventId: params.eventId },
  })
  if (!existing) {
    throw new HttpError(404, "Runsheet item not found.")
  }

  if (!ctx.canManageExecution && existing.ownerUserId !== params.actor.id) {
    throw new HttpError(
      403,
      "Only event managers or block owners can update runsheet items.",
    )
  }

  let scheduledAt = existing.scheduledAt
  if (params.input.scheduledAt) {
    const parsed = new Date(params.input.scheduledAt)
    if (Number.isNaN(parsed.getTime())) {
      throw new HttpError(400, "Invalid runsheet scheduled timestamp.")
    }
    scheduledAt = parsed
  }

  const nextStatus = params.input.status ?? existing.status
  const now = new Date()

  let nextRoomIdUpdate: { roomId: string | null } | undefined
  if (params.input.roomId !== undefined) {
    const normalizedRoomId = normalizeOptionalId(params.input.roomId) ?? null
    if (normalizedRoomId) {
      const rm = await prisma.eventRoom.findFirst({
        where: { id: normalizedRoomId, eventId: params.eventId },
        select: { id: true },
      })
      if (!rm) {
        throw new HttpError(400, "Room does not belong to this event.")
      }
    }
    nextRoomIdUpdate = { roomId: normalizedRoomId }
  }

  let nextOwnerUpdate: { ownerUserId: string | null } | undefined
  if (params.input.ownerUserId !== undefined) {
    const normalizedOwnerId =
      normalizeOptionalId(params.input.ownerUserId) ?? null
    if (normalizedOwnerId) {
      const owner = await prisma.user.findFirst({
        where: { id: normalizedOwnerId, isActive: true },
        select: { id: true },
      })
      if (!owner) {
        throw new HttpError(
          400,
          "Assigned owner user was not found or is inactive.",
        )
      }
    }
    nextOwnerUpdate = { ownerUserId: normalizedOwnerId }
  }

  await prisma.$transaction([
    prisma.eventRunsheetItem.update({
      where: { id: existing.id },
      data: {
        ...(params.input.title !== undefined
          ? { title: params.input.title.trim() }
          : {}),
        ...(params.input.description !== undefined
          ? { description: params.input.description?.trim() || null }
          : {}),
        scheduledAt,
        ...(params.input.durationMinutes !== undefined
          ? { durationMinutes: params.input.durationMinutes }
          : {}),
        ...(nextRoomIdUpdate ?? {}),
        ...(nextOwnerUpdate ?? {}),
        status: nextStatus,
        ...(params.input.delayMinutes !== undefined
          ? { delayMinutes: params.input.delayMinutes }
          : {}),
        ...(params.input.notes !== undefined
          ? { notes: params.input.notes?.trim() || null }
          : {}),
        ...(nextStatus === RunsheetStatus.ACTIVE && !existing.actualStartedAt
          ? { actualStartedAt: now }
          : {}),
        ...(nextStatus === RunsheetStatus.COMPLETED &&
        !existing.actualCompletedAt
          ? {
              actualStartedAt: existing.actualStartedAt ?? now,
              actualCompletedAt: now,
            }
          : {}),
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EXECUTION_RUNSHEET_UPDATED",
        metadata: {
          eventId: params.eventId,
          title: params.input.title ?? existing.title,
          status: nextStatus,
        },
      },
    }),
  ])

  return getEventExecutionWorkspace(params)
}

export async function deleteRunsheetItem(params: {
  actor: AuthUser
  eventId: string
  itemId: string
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canManageExecution) {
    throw new HttpError(403, "Event management access required.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.eventRunsheetItem.findFirst({
    where: { id: params.itemId, eventId: params.eventId },
    select: { id: true, title: true },
  })
  if (!existing) {
    throw new HttpError(404, "Runsheet item not found.")
  }

  await prisma.$transaction([
    prisma.eventRunsheetItem.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EXECUTION_RUNSHEET_DELETED",
        metadata: {
          eventId: params.eventId,
          title: existing.title,
        },
      },
    }),
  ])

  return getEventExecutionWorkspace(params)
}

export async function reportEventIncident(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof reportIncidentSchema>
}) {
  const ctx = await loadExecutionAuthContext(params)
  if (!ctx.canReportIncident) {
    throw new HttpError(
      403,
      "Event crew or admin permission required to log live incidents.",
    )
  }

  const roomId = normalizeOptionalId(params.input.roomId) ?? null
  const assignedToUserId =
    normalizeOptionalId(params.input.assignedToUserId) ?? null
  const prisma = requirePrismaClient()

  let roomCodeLabel: string | null = null
  if (roomId) {
    const rm = await prisma.eventRoom.findFirst({
      where: { id: roomId, eventId: params.eventId },
      select: { id: true, roomCode: true },
    })
    if (!rm) throw new HttpError(400, "Selected room does not belong to event.")
    roomCodeLabel = rm.roomCode
  }

  await prisma.$transaction([
    prisma.eventIncident.create({
      data: {
        eventId: params.eventId,
        title: params.input.title.trim(),
        description: params.input.description?.trim() || null,
        severity: params.input.severity,
        category: params.input.category,
        status: IncidentStatus.OPEN,
        roomId,
        reportedByUserId: params.actor.id,
        assignedToUserId,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EXECUTION_INCIDENT_REPORTED",
        metadata: {
          eventId: params.eventId,
          title: params.input.title.trim(),
          severity: params.input.severity,
          category: params.input.category,
          roomCode: roomCodeLabel,
        },
      },
    }),
  ])

  if (params.input.escalateToSlack) {
    void notifyCoordinatorAuditChannels({
      actorUserId: params.actor.id,
      title: `Live Incident [${params.input.severity}]: ${ctx.event.title}`,
      message: `• Issue: ${params.input.title.trim()}\n• Category: ${params.input.category}${roomCodeLabel ? `\n• Room: ${roomCodeLabel}` : ""}\n• Reported by: ${params.actor.name}`,
    })
  }

  return getEventExecutionWorkspace(params)
}

export async function updateEventIncident(params: {
  actor: AuthUser
  eventId: string
  incidentId: string
  input: z.infer<typeof updateIncidentSchema>
}) {
  const ctx = await loadExecutionAuthContext(params)
  const prisma = requirePrismaClient()

  const existing = await prisma.eventIncident.findFirst({
    where: { id: params.incidentId, eventId: params.eventId },
  })
  if (!existing) {
    throw new HttpError(404, "Incident record not found.")
  }

  const canModify =
    ctx.canResolveIncident || existing.assignedToUserId === params.actor.id
  if (!canModify) {
    throw new HttpError(
      403,
      "Only Tech Support, Room-In-Charge, Event Lead, assignees, or Admins can update incidents.",
    )
  }

  const nextStatus = params.input.status ?? existing.status
  const becameResolved =
    nextStatus === IncidentStatus.RESOLVED &&
    existing.status !== IncidentStatus.RESOLVED
  const reopened =
    nextStatus !== IncidentStatus.RESOLVED &&
    existing.status === IncidentStatus.RESOLVED

  await prisma.$transaction([
    prisma.eventIncident.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ...(params.input.severity !== undefined
          ? { severity: params.input.severity }
          : {}),
        ...(params.input.assignedToUserId !== undefined
          ? {
              assignedToUserId:
                normalizeOptionalId(params.input.assignedToUserId) ?? null,
            }
          : {}),
        ...(params.input.resolutionNote !== undefined
          ? { resolutionNote: params.input.resolutionNote?.trim() || null }
          : {}),
        ...(becameResolved
          ? { resolvedByUserId: params.actor.id, resolvedAt: new Date() }
          : {}),
        ...(reopened ? { resolvedByUserId: null, resolvedAt: null } : {}),
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: becameResolved
          ? "EXECUTION_INCIDENT_RESOLVED"
          : "EXECUTION_INCIDENT_UPDATED",
        metadata: {
          eventId: params.eventId,
          title: existing.title,
          status: nextStatus,
        },
      },
    }),
  ])

  return getEventExecutionWorkspace(params)
}
