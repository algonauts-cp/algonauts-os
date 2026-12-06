import { z } from "zod"
import {
  EventCategory,
  EventStatus,
  EventTempRole,
  FormStatus,
  FormSubmissionStatus,
  type Prisma,
  RoomAllocationStatus,
  RoomZoneKind,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import { slugifyLabel } from "../../lib/slug.js"
import type { AuthUser } from "../auth/auth.service.js"
import { notifyCoordinatorAuditChannels } from "../slack/slack.service.js"
import {
  DEFAULT_PRESET_ROOM_STATUS,
  NST_CAMPUS_ROOM_TEMPLATES,
} from "./campus-presets.js"

const FLOOR_ENUM_VALUES = [
  "Third Floor",
  "Fourth Floor",
  "Fifth Floor",
] as const

export const seedCampusFloorSchema = z
  .object({
    floors: z
      .array(z.enum(FLOOR_ENUM_VALUES))
      .max(3)
      .optional()
      .default([]),
    roomCodes: z
      .array(z.string().trim().min(1).max(30))
      .max(40)
      .optional()
      .default([]),
    includeSupportRooms: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.floors.length === 0 && data.roomCodes.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["floors"],
        message: "Select at least one floor or room code to load.",
      })
    }
  })

const NON_LEAD_TEMP_ROLES = new Set<EventTempRole>([
  EventTempRole.STAGE_COORDINATOR,
  EventTempRole.ROOM_IN_CHARGE,
  EventTempRole.REGISTRATION_DESK,
  EventTempRole.TECH_SUPPORT,
  EventTempRole.PROBLEM_SETTER,
  EventTempRole.JUDGE,
  EventTempRole.LOGISTICS_RUNNER,
  EventTempRole.PHOTOGRAPHY_MEDIA,
  EventTempRole.VOLUNTEER,
])

export const createEventSchema = z.object({
  title: z.string().trim().min(2, "Event title is required.").max(140),
  category: z
    .enum([
      EventCategory.CONTEST,
      EventCategory.WORKSHOP,
      EventCategory.HACKATHON,
      EventCategory.ORIENTATION,
      EventCategory.GENERAL,
    ])
    .default(EventCategory.CONTEST),
  status: z
    .enum([
      EventStatus.DRAFT,
      EventStatus.PLANNING,
      EventStatus.READY,
      EventStatus.LIVE,
    ])
    .default(EventStatus.PLANNING),
  description: z.string().trim().max(2000).optional().nullable(),
  venueSummary: z.string().trim().max(200).optional().nullable(),
  startsAt: z.string().trim().min(1, "Start time is required."),
  endsAt: z.string().trim().min(1, "End time is required."),
  timezone: z.string().trim().min(2).max(64).default("Asia/Kolkata"),
  expectedParticipants: z.number().int().min(1).max(20000).optional().nullable(),
  leadUserId: z.string().trim().optional().nullable(),
})

export const updateEventSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  category: z
    .enum([
      EventCategory.CONTEST,
      EventCategory.WORKSHOP,
      EventCategory.HACKATHON,
      EventCategory.ORIENTATION,
      EventCategory.GENERAL,
    ])
    .optional(),
  status: z
    .enum([
      EventStatus.DRAFT,
      EventStatus.PLANNING,
      EventStatus.READY,
      EventStatus.LIVE,
      EventStatus.COMPLETED,
      EventStatus.CANCELLED,
    ])
    .optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  venueSummary: z.string().trim().max(200).optional().nullable(),
  startsAt: z.string().trim().min(1).optional(),
  endsAt: z.string().trim().min(1).optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  expectedParticipants: z.number().int().min(1).max(20000).optional().nullable(),
  leadUserId: z.string().trim().optional().nullable(),
})

export const upsertRoomSchema = z.object({
  roomCode: z
    .string()
    .trim()
    .min(1, "Room code is required.")
    .max(30)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Room name is required.").max(100),
  building: z.string().trim().max(80).optional().nullable(),
  floorLabel: z.string().trim().min(1).max(40).default("Floor 1"),
  zoneKind: z
    .enum([
      RoomZoneKind.REGISTRATION,
      RoomZoneKind.MAIN_STAGE,
      RoomZoneKind.CONTEST_LAB,
      RoomZoneKind.WORKSHOP_ROOM,
      RoomZoneKind.HELP_DESK,
      RoomZoneKind.HOLDING_STORAGE,
      RoomZoneKind.REFRESHMENTS,
      RoomZoneKind.OTHER,
    ])
    .default(RoomZoneKind.CONTEST_LAB),
  capacity: z.number().int().min(1).max(5000),
  allocatedCount: z.number().int().min(0).max(5000).default(0),
  gridRow: z.number().int().min(1).max(12).default(1),
  gridCol: z.number().int().min(1).max(6).default(1),
  facilities: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  notes: z.string().trim().max(500).optional().nullable(),
  status: z
    .enum([
      RoomAllocationStatus.PLANNED,
      RoomAllocationStatus.READY,
      RoomAllocationStatus.ACTIVE,
      RoomAllocationStatus.FULL,
      RoomAllocationStatus.CLOSED,
    ])
    .default(RoomAllocationStatus.PLANNED),
})

export const addRosterMemberSchema = z.object({
  userId: z.string().trim().min(1, "Select an active club member."),
  isEventLead: z.boolean().optional().default(false),
  temporaryRole: z
    .enum([
      EventTempRole.EVENT_LEAD,
      EventTempRole.STAGE_COORDINATOR,
      EventTempRole.ROOM_IN_CHARGE,
      EventTempRole.REGISTRATION_DESK,
      EventTempRole.TECH_SUPPORT,
      EventTempRole.PROBLEM_SETTER,
      EventTempRole.JUDGE,
      EventTempRole.LOGISTICS_RUNNER,
      EventTempRole.PHOTOGRAPHY_MEDIA,
      EventTempRole.VOLUNTEER,
    ])
    .default(EventTempRole.VOLUNTEER),
  roleLabel: z.string().trim().max(80).optional().nullable(),
  assignedRoomId: z.string().trim().optional().nullable(),
})

export const updateRosterMemberSchema = z.object({
  isEventLead: z.boolean().optional(),
  temporaryRole: z
    .enum([
      EventTempRole.EVENT_LEAD,
      EventTempRole.STAGE_COORDINATOR,
      EventTempRole.ROOM_IN_CHARGE,
      EventTempRole.REGISTRATION_DESK,
      EventTempRole.TECH_SUPPORT,
      EventTempRole.PROBLEM_SETTER,
      EventTempRole.JUDGE,
      EventTempRole.LOGISTICS_RUNNER,
      EventTempRole.PHOTOGRAPHY_MEDIA,
      EventTempRole.VOLUNTEER,
    ])
    .optional(),
  roleLabel: z.string().trim().max(80).optional().nullable(),
  assignedRoomId: z.string().trim().optional().nullable(),
})

function validateTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date())
    return timeZone
  } catch {
    throw new HttpError(400, `Invalid timezone: ${timeZone}`)
  }
}

function parseEventRange(startsAtRaw: string, endsAtRaw: string) {
  const startsAt = new Date(startsAtRaw)
  const endsAt = new Date(endsAtRaw)
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    throw new HttpError(400, "Enter valid event start and end timestamps.")
  }
  if (endsAt <= startsAt) {
    throw new HttpError(400, "Event end time must be after start time.")
  }
  return { startsAt, endsAt }
}

const eventInclude = {
  lead: { select: { id: true, name: true, email: true } },
  createdBy: { select: { id: true, name: true, email: true } },
  rooms: {
    orderBy: [
      { floorLabel: "asc" as const },
      { gridRow: "asc" as const },
      { gridCol: "asc" as const },
      { roomCode: "asc" as const },
    ],
  },
  roster: {
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          graduationYear: true,
          batch: true,
          slackIdentities: {
            where: {
              workspace: { isActive: true, botTokenEnc: { not: null } },
            },
            select: { id: true },
          },
        },
      },
      assignedRoom: {
        select: { id: true, roomCode: true, name: true, floorLabel: true },
      },
    },
    orderBy: [{ isEventLead: "desc" as const }, { user: { name: "asc" as const } }],
  },
  _count: {
    select: {
      tasks: true,
      assets: true,
      checkins: true,
      incidents: true,
      logisticsItems: true,
    },
  },
} satisfies Prisma.EventInclude

type EventWithRelations = Prisma.EventGetPayload<{
  include: typeof eventInclude
}>

function computeActorEventCapabilities(
  event: EventWithRelations,
  actor: AuthUser,
) {
  const canCreateEvents =
    actor.isAdmin || actor.permissions.includes("events:create")
  const actorRoster = event.roster.find((row) => row.userId === actor.id) ?? null
  const isLeadOfEvent =
    event.leadUserId === actor.id || Boolean(actorRoster?.isEventLead)

  const canManageWorkspace = canCreateEvents
  const canManageRoles =
    canCreateEvents ||
    (isLeadOfEvent && actor.permissions.includes("events:manage_roles"))
  const canDelegateRoster =
    canCreateEvents ||
    (isLeadOfEvent && actor.permissions.includes("team:manage_members"))
  const canManageTasks =
    actor.isAdmin || actor.permissions.includes("tasks:manage") || isLeadOfEvent
  const canApproveAssets =
    actor.isAdmin || actor.permissions.includes("docs:approve_lock")
  const canManageLogistics =
    actor.isAdmin ||
    canCreateEvents ||
    isLeadOfEvent ||
    actor.permissions.includes("logistics:manage") ||
    actor.permissions.includes("tasks:manage")

  return {
    isLeadOfEvent,
    canManageWorkspace,
    canManageRoles,
    canDelegateRoster,
    canManageTasks,
    canApproveAssets,
    canManageLogistics,
  }
}

function formatEventRecord(event: EventWithRelations, actor: AuthUser) {
  const caps = computeActorEventCapabilities(event, actor)

  const totalRoomCapacity = event.rooms.reduce((sum, r) => sum + r.capacity, 0)
  const totalAllocatedSeats = event.rooms.reduce(
    (sum, r) => sum + r.allocatedCount,
    0,
  )

  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    category: event.category,
    status: event.status,
    description: event.description,
    venueSummary: event.venueSummary,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
    timezone: event.timezone,
    expectedParticipants: event.expectedParticipants,
    lead: event.lead,
    createdBy: event.createdBy,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
    capabilities: caps,
    stats: {
      roomCount: event.rooms.length,
      totalRoomCapacity,
      totalAllocatedSeats,
      rosterCount: event.roster.length,
      leadCount: event.roster.filter((r) => r.isEventLead).length,
      taskCount: event._count.tasks,
      assetCount: event._count.assets,
      checkinCount: event._count.checkins,
      incidentCount: event._count.incidents,
      logisticsCount: event._count.logisticsItems,
    },
    rooms: event.rooms.map((room) => ({
      id: room.id,
      roomCode: room.roomCode,
      name: room.name,
      building: room.building,
      floorLabel: room.floorLabel,
      zoneKind: room.zoneKind,
      capacity: room.capacity,
      allocatedCount: room.allocatedCount,
      gridRow: room.gridRow,
      gridCol: room.gridCol,
      facilities: room.facilities,
      notes: room.notes,
      status: room.status,
      assignedCrewCount: event.roster.filter((r) => r.assignedRoomId === room.id)
        .length,
    })),
    roster: event.roster.map((row) => ({
      id: row.id,
      userId: row.userId,
      name: row.user.name,
      email: row.user.email,
      graduationYear: row.user.graduationYear,
      batch: row.user.batch,
      canDmSlack: row.user.slackIdentities.length > 0,
      isEventLead: row.isEventLead,
      temporaryRole: row.temporaryRole,
      roleLabel: row.roleLabel,
      assignedRoom: row.assignedRoom,
      createdAt: row.createdAt.toISOString(),
    })),
  }
}

async function generateUniqueEventSlug(title: string): Promise<string> {
  const prisma = requirePrismaClient()
  const base = slugifyLabel(title) || "algonauts-event"
  const existing = await prisma.event.findUnique({ where: { slug: base } })
  if (!existing) {
    return base
  }
  return `${base}-${Date.now().toString(36).slice(-4)}`
}

export async function listEvents(params: {
  actor: AuthUser
  filter?: string
}) {
  const prisma = requirePrismaClient()
  const hasGlobalView =
    params.actor.isAdmin ||
    params.actor.permissions.includes("view:events") ||
    params.actor.permissions.includes("events:create") ||
    params.actor.permissions.includes("tasks:manage") ||
    params.actor.permissions.includes("docs:approve_lock")

  const visibilityWhere: Prisma.EventWhereInput = hasGlobalView
    ? {}
    : {
        OR: [
          { leadUserId: params.actor.id },
          { roster: { some: { userId: params.actor.id } } },
          {
            tasks: {
              some: {
                OR: [
                  { ownerUserId: params.actor.id },
                  { backupUserId: params.actor.id },
                ],
              },
            },
          },
          {
            status: {
              in: [EventStatus.READY, EventStatus.LIVE, EventStatus.COMPLETED],
            },
          },
        ],
      }

  const filter = params.filter ?? "active"
  const statusWhere: Prisma.EventWhereInput =
    filter === "active"
      ? {
          status: {
            in: [
              EventStatus.DRAFT,
              EventStatus.PLANNING,
              EventStatus.READY,
              EventStatus.LIVE,
            ],
          },
        }
      : filter === "completed"
        ? { status: EventStatus.COMPLETED }
        : {}

  const rows = await prisma.event.findMany({
    where: { AND: [visibilityWhere, statusWhere] },
    include: eventInclude,
    orderBy: [{ startsAt: filter === "completed" ? "desc" : "asc" }],
    take: 80,
  })

  return {
    events: rows.map((row) => formatEventRecord(row, params.actor)),
  }
}

export async function listEventCandidates() {
  const prisma = requirePrismaClient()
  const members = await prisma.user.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      email: true,
      graduationYear: true,
      batch: true,
    },
    orderBy: { name: "asc" },
  })
  return { members }
}

export async function createEvent(params: {
  actor: AuthUser
  input: z.infer<typeof createEventSchema>
}) {
  const timezone = validateTimeZone(params.input.timezone)
  const { startsAt, endsAt } = parseEventRange(
    params.input.startsAt,
    params.input.endsAt,
  )
  const prisma = requirePrismaClient()

  const leadUserId = params.input.leadUserId?.trim() || null
  if (leadUserId) {
    const leadUser = await prisma.user.findUnique({
      where: { id: leadUserId },
      select: { id: true, isActive: true },
    })
    if (!leadUser || !leadUser.isActive) {
      throw new HttpError(404, "Selected Event Lead was not found or inactive.")
    }
  }

  const slug = await generateUniqueEventSlug(params.input.title)
  const created = await prisma.event.create({
    data: {
      slug,
      title: params.input.title,
      category: params.input.category,
      status: params.input.status,
      description: params.input.description?.trim() || null,
      venueSummary: params.input.venueSummary?.trim() || null,
      startsAt,
      endsAt,
      timezone,
      expectedParticipants: params.input.expectedParticipants ?? null,
      leadUserId,
      createdByUserId: params.actor.id,
      ...(leadUserId
        ? {
            roster: {
              create: {
                userId: leadUserId,
                isEventLead: true,
                temporaryRole: EventTempRole.EVENT_LEAD,
                roleLabel: "Event Lead",
                addedByUserId: params.actor.id,
              },
            },
          }
        : {}),
    },
    include: eventInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      targetUserId: leadUserId,
      action: "EVENT_CREATED",
      metadata: {
        eventId: created.id,
        title: created.title,
        status: created.status,
        leadUserId,
      },
    },
  })

  return { event: formatEventRecord(created, params.actor) }
}

export async function updateEvent(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof updateEventSchema>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.event.findUnique({
    where: { id: params.eventId },
  })
  if (!existing) {
    throw new HttpError(404, "Event workspace not found.")
  }

  const timezone = params.input.timezone
    ? validateTimeZone(params.input.timezone)
    : existing.timezone
  const range =
    params.input.startsAt || params.input.endsAt
      ? parseEventRange(
          params.input.startsAt ?? existing.startsAt.toISOString(),
          params.input.endsAt ?? existing.endsAt.toISOString(),
        )
      : { startsAt: existing.startsAt, endsAt: existing.endsAt }

  const nextLeadUserId =
    params.input.leadUserId !== undefined
      ? params.input.leadUserId?.trim() || null
      : existing.leadUserId

  if (nextLeadUserId) {
    const leadUser = await prisma.user.findUnique({
      where: { id: nextLeadUserId },
      select: { id: true, isActive: true },
    })
    if (!leadUser || !leadUser.isActive) {
      throw new HttpError(404, "Selected Event Lead was not found or inactive.")
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (nextLeadUserId && nextLeadUserId !== existing.leadUserId) {
      await tx.eventRosterMember.upsert({
        where: {
          eventId_userId: { eventId: existing.id, userId: nextLeadUserId },
        },
        create: {
          eventId: existing.id,
          userId: nextLeadUserId,
          isEventLead: true,
          temporaryRole: EventTempRole.EVENT_LEAD,
          roleLabel: "Event Lead",
          addedByUserId: params.actor.id,
        },
        update: {
          isEventLead: true,
          temporaryRole: EventTempRole.EVENT_LEAD,
        },
      })
    }

    return tx.event.update({
      where: { id: existing.id },
      data: {
        ...(params.input.title !== undefined ? { title: params.input.title } : {}),
        ...(params.input.category !== undefined
          ? { category: params.input.category }
          : {}),
        ...(params.input.status !== undefined
          ? { status: params.input.status }
          : {}),
        ...(params.input.description !== undefined
          ? { description: params.input.description?.trim() || null }
          : {}),
        ...(params.input.venueSummary !== undefined
          ? { venueSummary: params.input.venueSummary?.trim() || null }
          : {}),
        startsAt: range.startsAt,
        endsAt: range.endsAt,
        timezone,
        ...(params.input.expectedParticipants !== undefined
          ? { expectedParticipants: params.input.expectedParticipants }
          : {}),
        leadUserId: nextLeadUserId,
      },
      include: eventInclude,
    })
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action:
        params.input.status !== undefined &&
        params.input.status !== existing.status
          ? "EVENT_STATUS_CHANGED"
          : "EVENT_UPDATED",
      metadata: {
        eventId: updated.id,
        title: updated.title,
        status: updated.status,
      },
    },
  })

  return { event: formatEventRecord(updated, params.actor) }
}

export async function deleteEvent(params: {
  actor: AuthUser
  eventId: string
}) {
  if (!params.actor.isAdmin) {
    throw new HttpError(403, "Administrator access required.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.event.findUnique({
    where: { id: params.eventId },
    select: {
      id: true,
      slug: true,
      title: true,
      status: true,
      _count: {
        select: {
          rooms: true,
          roster: true,
        },
      },
    },
  })

  if (!existing) {
    throw new HttpError(404, "Event not found.")
  }

  await prisma.$transaction([
    prisma.event.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EVENT_DELETED",
        metadata: {
          eventId: existing.id,
          slug: existing.slug,
          title: existing.title,
          status: existing.status,
          deletedRooms: existing._count.rooms,
          deletedRosterCount: existing._count.roster,
        },
      },
    }),
  ])

  return {
    deletedId: existing.id,
    title: existing.title,
  }
}

export async function createEventRoom(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof upsertRoomSchema>
}) {
  if (params.input.allocatedCount > params.input.capacity) {
    throw new HttpError(
      400,
      "Allocated count cannot exceed room seating capacity.",
    )
  }

  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: params.eventId },
    select: { id: true, title: true },
  })
  if (!event) {
    throw new HttpError(404, "Event not found.")
  }

  const duplicate = await prisma.eventRoom.findUnique({
    where: {
      eventId_roomCode: {
        eventId: event.id,
        roomCode: params.input.roomCode,
      },
    },
  })
  if (duplicate) {
    throw new HttpError(
      409,
      `Room code "${params.input.roomCode}" already exists in this event map.`,
    )
  }

  await prisma.eventRoom.create({
    data: {
      eventId: event.id,
      roomCode: params.input.roomCode,
      name: params.input.name,
      building: params.input.building?.trim() || null,
      floorLabel: params.input.floorLabel,
      zoneKind: params.input.zoneKind,
      capacity: params.input.capacity,
      allocatedCount: params.input.allocatedCount,
      gridRow: params.input.gridRow,
      gridCol: params.input.gridCol,
      facilities: Array.from(new Set(params.input.facilities)),
      notes: params.input.notes?.trim() || null,
      status: params.input.status,
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "EVENT_ROOM_SAVED",
      metadata: {
        eventId: event.id,
        roomCode: params.input.roomCode,
        name: params.input.name,
        floorLabel: params.input.floorLabel,
        capacity: params.input.capacity,
      },
    },
  })

  const updated = await prisma.event.findUniqueOrThrow({
    where: { id: event.id },
    include: eventInclude,
  })
  return { event: formatEventRecord(updated, params.actor) }
}

export async function updateEventRoom(params: {
  actor: AuthUser
  eventId: string
  roomId: string
  input: Partial<z.infer<typeof upsertRoomSchema>>
}) {
  const prisma = requirePrismaClient()
  const room = await prisma.eventRoom.findFirst({
    where: { id: params.roomId, eventId: params.eventId },
  })
  if (!room) {
    throw new HttpError(404, "Room not found in this event.")
  }

  const nextCapacity = params.input.capacity ?? room.capacity
  const nextAllocated = params.input.allocatedCount ?? room.allocatedCount
  if (nextAllocated > nextCapacity) {
    throw new HttpError(
      400,
      `Allocated seats (${nextAllocated}) cannot exceed capacity (${nextCapacity}).`,
    )
  }

  if (
    params.input.roomCode &&
    params.input.roomCode !== room.roomCode
  ) {
    const conflict = await prisma.eventRoom.findUnique({
      where: {
        eventId_roomCode: {
          eventId: params.eventId,
          roomCode: params.input.roomCode,
        },
      },
    })
    if (conflict && conflict.id !== room.id) {
      throw new HttpError(
        409,
        `Room code "${params.input.roomCode}" is already used on this event map.`,
      )
    }
  }

  await prisma.eventRoom.update({
    where: { id: room.id },
    data: {
      ...(params.input.roomCode !== undefined
        ? { roomCode: params.input.roomCode }
        : {}),
      ...(params.input.name !== undefined ? { name: params.input.name } : {}),
      ...(params.input.building !== undefined
        ? { building: params.input.building?.trim() || null }
        : {}),
      ...(params.input.floorLabel !== undefined
        ? { floorLabel: params.input.floorLabel }
        : {}),
      ...(params.input.zoneKind !== undefined
        ? { zoneKind: params.input.zoneKind }
        : {}),
      capacity: nextCapacity,
      allocatedCount: nextAllocated,
      ...(params.input.gridRow !== undefined
        ? { gridRow: params.input.gridRow }
        : {}),
      ...(params.input.gridCol !== undefined
        ? { gridCol: params.input.gridCol }
        : {}),
      ...(params.input.facilities !== undefined
        ? { facilities: Array.from(new Set(params.input.facilities)) }
        : {}),
      ...(params.input.notes !== undefined
        ? { notes: params.input.notes?.trim() || null }
        : {}),
      ...(params.input.status !== undefined
        ? { status: params.input.status }
        : {}),
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "EVENT_ROOM_SAVED",
      metadata: {
        eventId: params.eventId,
        roomId: room.id,
        roomCode: params.input.roomCode ?? room.roomCode,
      },
    },
  })

  const updated = await prisma.event.findUniqueOrThrow({
    where: { id: params.eventId },
    include: eventInclude,
  })
  return { event: formatEventRecord(updated, params.actor) }
}

export async function deleteEventRoom(params: {
  actor: AuthUser
  eventId: string
  roomId: string
}) {
  const prisma = requirePrismaClient()
  const room = await prisma.eventRoom.findFirst({
    where: { id: params.roomId, eventId: params.eventId },
  })
  if (!room) {
    throw new HttpError(404, "Room not found in this event.")
  }

  await prisma.$transaction([
    prisma.eventRoom.delete({ where: { id: room.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EVENT_ROOM_REMOVED",
        metadata: {
          eventId: params.eventId,
          roomCode: room.roomCode,
          name: room.name,
        },
      },
    }),
  ])

  const updated = await prisma.event.findUniqueOrThrow({
    where: { id: params.eventId },
    include: eventInclude,
  })
  return { event: formatEventRecord(updated, params.actor) }
}

export async function addEventRosterMember(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof addRosterMemberSchema>
}) {
  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: params.eventId },
    include: eventInclude,
  })
  if (!event) {
    throw new HttpError(404, "Event not found.")
  }

  const caps = computeActorEventCapabilities(event, params.actor)
  if (!caps.canDelegateRoster) {
    throw new HttpError(
      403,
      "Only admins, event creators, or event leads with team delegation can add event crew.",
    )
  }

  if (!caps.canManageWorkspace && params.input.isEventLead) {
    throw new HttpError(
      403,
      "Only admins or event creators can promote event leads.",
    )
  }

  const canAssignTempRole =
    caps.canManageWorkspace || caps.canManageRoles
  if (
    !canAssignTempRole &&
    params.input.temporaryRole !== EventTempRole.VOLUNTEER
  ) {
    throw new HttpError(
      403,
      "You need events:manage_roles to assign specific temporary operational roles.",
    )
  }

  if (
    !caps.canManageWorkspace &&
    !NON_LEAD_TEMP_ROLES.has(params.input.temporaryRole)
  ) {
    throw new HttpError(
      403,
      "Delegated event leads cannot assign the EVENT_LEAD temporary role.",
    )
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: params.input.userId },
    select: { id: true, name: true, isActive: true },
  })
  if (!targetUser || !targetUser.isActive) {
    throw new HttpError(404, "Selected club member not found or inactive.")
  }

  const assignedRoomId = params.input.assignedRoomId?.trim() || null
  if (assignedRoomId) {
    const room = await prisma.eventRoom.findFirst({
      where: { id: assignedRoomId, eventId: event.id },
      select: { id: true },
    })
    if (!room) {
      throw new HttpError(400, "Assigned room does not belong to this event.")
    }
  }

  const existingMember = await prisma.eventRosterMember.findUnique({
    where: {
      eventId_userId: { eventId: event.id, userId: targetUser.id },
    },
  })
  if (existingMember) {
    throw new HttpError(
      409,
      `${targetUser.name} is already on the roster for this event.`,
    )
  }

  await prisma.$transaction([
    prisma.eventRosterMember.create({
      data: {
        eventId: event.id,
        userId: targetUser.id,
        isEventLead: caps.canManageWorkspace ? params.input.isEventLead : false,
        temporaryRole: params.input.temporaryRole,
        roleLabel: params.input.roleLabel?.trim() || null,
        assignedRoomId,
        addedByUserId: params.actor.id,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: targetUser.id,
        action: "EVENT_ROSTER_ADDED",
        metadata: {
          eventId: event.id,
          eventTitle: event.title,
          temporaryRole: params.input.temporaryRole,
          delegatedByLead: !caps.canManageWorkspace,
        },
      },
    }),
  ])

  if (!caps.canManageWorkspace) {
    void notifyCoordinatorAuditChannels({
      actorUserId: params.actor.id,
      targetUserId: targetUser.id,
      title: `Event Crew Added (${event.title})`,
      message: `${params.actor.name} added ${targetUser.name} to event "${event.title}" as ${params.input.temporaryRole}.`,
    })
  }

  const updated = await prisma.event.findUniqueOrThrow({
    where: { id: event.id },
    include: eventInclude,
  })
  return { event: formatEventRecord(updated, params.actor) }
}

export async function updateEventRosterMember(params: {
  actor: AuthUser
  eventId: string
  userId: string
  input: z.infer<typeof updateRosterMemberSchema>
}) {
  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: params.eventId },
    include: eventInclude,
  })
  if (!event) {
    throw new HttpError(404, "Event not found.")
  }

  const caps = computeActorEventCapabilities(event, params.actor)
  if (!caps.canManageRoles) {
    throw new HttpError(
      403,
      "Only admins, event creators, or leading event organizers with events:manage_roles can update temporary roles.",
    )
  }

  if (!caps.canManageWorkspace && params.input.isEventLead !== undefined) {
    throw new HttpError(
      403,
      "Only admins or event creators can modify Event Lead status.",
    )
  }

  const memberRow = event.roster.find((r) => r.userId === params.userId)
  if (!memberRow) {
    throw new HttpError(404, "Member is not part of this event roster.")
  }

  if (
    !caps.canManageWorkspace &&
    params.input.temporaryRole !== undefined &&
    !NON_LEAD_TEMP_ROLES.has(params.input.temporaryRole)
  ) {
    throw new HttpError(
      403,
      "Delegated event leads cannot grant the EVENT_LEAD role.",
    )
  }

  const nextRoomId =
    params.input.assignedRoomId !== undefined
      ? params.input.assignedRoomId?.trim() || null
      : memberRow.assignedRoomId

  if (nextRoomId) {
    const room = await prisma.eventRoom.findFirst({
      where: { id: nextRoomId, eventId: event.id },
      select: { id: true },
    })
    if (!room) {
      throw new HttpError(400, "Assigned room does not belong to this event.")
    }
  }

  await prisma.$transaction([
    prisma.eventRosterMember.update({
      where: { id: memberRow.id },
      data: {
        ...(caps.canManageWorkspace && params.input.isEventLead !== undefined
          ? { isEventLead: params.input.isEventLead }
          : {}),
        ...(params.input.temporaryRole !== undefined
          ? { temporaryRole: params.input.temporaryRole }
          : {}),
        ...(params.input.roleLabel !== undefined
          ? { roleLabel: params.input.roleLabel?.trim() || null }
          : {}),
        assignedRoomId: nextRoomId,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: params.userId,
        action: "EVENT_ROSTER_ROLE_UPDATED",
        metadata: {
          eventId: event.id,
          eventTitle: event.title,
          temporaryRole: params.input.temporaryRole ?? memberRow.temporaryRole,
          assignedRoomId: nextRoomId,
        },
      },
    }),
  ])

  const updated = await prisma.event.findUniqueOrThrow({
    where: { id: event.id },
    include: eventInclude,
  })
  return { event: formatEventRecord(updated, params.actor) }
}

export async function removeEventRosterMember(params: {
  actor: AuthUser
  eventId: string
  userId: string
}) {
  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: params.eventId },
    include: eventInclude,
  })
  if (!event) {
    throw new HttpError(404, "Event not found.")
  }

  const caps = computeActorEventCapabilities(event, params.actor)
  if (!caps.canDelegateRoster) {
    throw new HttpError(
      403,
      "Only admins, event creators, or event leads with team delegation can remove event crew.",
    )
  }

  const memberRow = event.roster.find((r) => r.userId === params.userId)
  if (!memberRow) {
    throw new HttpError(404, "Member is not on this event roster.")
  }

  if (event.leadUserId === params.userId) {
    throw new HttpError(
      400,
      "Reassign the Primary Event Lead before removing them from the roster.",
    )
  }

  if (!caps.canManageWorkspace && memberRow.isEventLead) {
    throw new HttpError(
      403,
      "Delegated event leads cannot remove co-leads.",
    )
  }

  await prisma.$transaction([
    prisma.eventRosterMember.delete({ where: { id: memberRow.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: params.userId,
        action: "EVENT_ROSTER_REMOVED",
        metadata: {
          eventId: event.id,
          eventTitle: event.title,
          delegatedByLead: !caps.canManageWorkspace,
        },
      },
    }),
  ])

  if (!caps.canManageWorkspace) {
    void notifyCoordinatorAuditChannels({
      actorUserId: params.actor.id,
      targetUserId: params.userId,
      title: `Event Crew Removed (${event.title})`,
      message: `${params.actor.name} removed ${memberRow.user.name} from event "${event.title}".`,
    })
  }

  const updated = await prisma.event.findUniqueOrThrow({
    where: { id: event.id },
    include: eventInclude,
  })
  return { event: formatEventRecord(updated, params.actor) }
}

export async function seedCampusEventRooms(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof seedCampusFloorSchema>
}) {
  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: params.eventId },
    include: {
      rooms: { select: { roomCode: true } },
    },
  })

  if (!event) {
    throw new HttpError(404, "Event not found.")
  }

  const floorSet = new Set(params.input.floors)
  const requestedCodeSet = new Set(
    params.input.roomCodes.map((code) => code.trim().toUpperCase()),
  )
  const existingCodes = new Set(
    event.rooms.map((r) => r.roomCode.trim().toUpperCase()),
  )

  const candidates = NST_CAMPUS_ROOM_TEMPLATES.filter((tpl) => {
    const codeUpper = tpl.roomCode.toUpperCase()
    if (existingCodes.has(codeUpper)) {
      return false
    }
    if (requestedCodeSet.size > 0) {
      return requestedCodeSet.has(codeUpper)
    }
    if (!floorSet.has(tpl.floorLabel)) {
      return false
    }
    if (!params.input.includeSupportRooms && tpl.isSupportSpace) {
      return false
    }
    return true
  })

  if (candidates.length > 0) {
    await prisma.$transaction([
      prisma.eventRoom.createMany({
        data: candidates.map((tpl) => ({
          eventId: event.id,
          roomCode: tpl.roomCode,
          name: tpl.name,
          building: tpl.building,
          floorLabel: tpl.floorLabel,
          zoneKind: tpl.zoneKind,
          capacity: tpl.defaultCapacity,
          allocatedCount: 0,
          gridRow: tpl.gridRow,
          gridCol: tpl.gridCol,
          facilities: tpl.facilities,
          status: DEFAULT_PRESET_ROOM_STATUS,
        })),
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: params.actor.id,
          action: "EVENT_CAMPUS_PRESET_LOADED",
          metadata: {
            eventId: event.id,
            floors: params.input.floors,
            roomCodes: params.input.roomCodes,
            addedCount: candidates.length,
          },
        },
      }),
    ])
  }

  const updated = await prisma.event.findUniqueOrThrow({
    where: { id: event.id },
    include: eventInclude,
  })

  return {
    event: formatEventRecord(updated, params.actor),
    addedCount: candidates.length,
  }
}

export async function getMemberEventsPortal(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const normalizedEmail = actor.email.trim().toLowerCase()

  const [myCheckins, myWaitlistRows, eventRows] = await Promise.all([
    prisma.eventCheckin.findMany({
      where: {
        participantEmail: normalizedEmail,
        event: {
          status: {
            in: [
              EventStatus.PLANNING,
              EventStatus.READY,
              EventStatus.LIVE,
              EventStatus.COMPLETED,
            ],
          },
        },
      },
      include: {
        assignedRoom: {
          select: {
            id: true,
            roomCode: true,
            name: true,
            building: true,
            floorLabel: true,
          },
        },
        event: {
          select: {
            id: true,
            slug: true,
            title: true,
            category: true,
            status: true,
            startsAt: true,
            endsAt: true,
            timezone: true,
            venueSummary: true,
          },
        },
      },
      orderBy: [{ event: { startsAt: "asc" } }, { createdAt: "desc" }],
    }),
    prisma.clubFormSubmission.findMany({
      where: {
        status: FormSubmissionStatus.WAITLISTED,
        OR: [
          { submittedByUserId: actor.id },
          { submitterEmail: normalizedEmail },
        ],
      },
      include: {
        form: {
          select: {
            id: true,
            slug: true,
            title: true,
            eventId: true,
            maxSubmissions: true,
            waitlistEnabled: true,
            event: {
              select: {
                id: true,
                slug: true,
                title: true,
                category: true,
                status: true,
                startsAt: true,
                endsAt: true,
                timezone: true,
                venueSummary: true,
              },
            },
          },
        },
      },
      orderBy: [{ createdAt: "asc" }],
    }),
    prisma.event.findMany({
      where: {
        status: {
          in: [
            EventStatus.PLANNING,
            EventStatus.READY,
            EventStatus.LIVE,
            EventStatus.COMPLETED,
          ],
        },
      },
      include: {
        lead: { select: { id: true, name: true } },
        forms: {
          where: { status: FormStatus.PUBLISHED },
          orderBy: [{ updatedAt: "desc" }],
          select: {
            id: true,
            slug: true,
            title: true,
            visibility: true,
            autoSyncCheckin: true,
            maxSubmissions: true,
            waitlistEnabled: true,
            closesAt: true,
          },
        },
        _count: {
          select: {
            checkins: true,
          },
        },
      },
      orderBy: [{ startsAt: "asc" }],
      take: 80,
    }),
  ])

  const allPortalFormIds = Array.from(
    new Set(eventRows.flatMap((ev) => ev.forms.map((f) => f.id))),
  )
  const waitlistedFormIds = Array.from(
    new Set(myWaitlistRows.map((row) => row.formId)),
  )

  const [formCountRows, waitlistOrderRows] = await Promise.all([
    allPortalFormIds.length > 0
      ? prisma.clubFormSubmission.groupBy({
          by: ["formId", "status"],
          where: { formId: { in: allPortalFormIds } },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    waitlistedFormIds.length > 0
      ? prisma.clubFormSubmission.findMany({
          where: {
            formId: { in: waitlistedFormIds },
            status: FormSubmissionStatus.WAITLISTED,
          },
          select: { id: true, formId: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        })
      : Promise.resolve([]),
  ])

  const countsByForm = new Map<
    string,
    { confirmedCount: number; waitlistCount: number }
  >()
  for (const row of formCountRows) {
    const entry = countsByForm.get(row.formId) ?? {
      confirmedCount: 0,
      waitlistCount: 0,
    }
    if (row.status === FormSubmissionStatus.WAITLISTED) {
      entry.waitlistCount += row._count._all
    } else {
      entry.confirmedCount += row._count._all
    }
    countsByForm.set(row.formId, entry)
  }

  const waitlistPosBySubmissionId = new Map<string, number>()
  const posCounter = new Map<string, number>()
  for (const row of waitlistOrderRows) {
    const nextPos = (posCounter.get(row.formId) ?? 0) + 1
    posCounter.set(row.formId, nextPos)
    waitlistPosBySubmissionId.set(row.id, nextPos)
  }

  const passes = myCheckins.map((c) => ({
    id: c.id,
    eventId: c.eventId,
    passCode: c.passCode,
    participantName: c.participantName,
    participantEmail: c.participantEmail,
    status: c.status,
    checkedInAt: c.checkedInAt ? c.checkedInAt.toISOString() : null,
    assignedRoom: c.assignedRoom,
    event: {
      id: c.event.id,
      slug: c.event.slug,
      title: c.event.title,
      category: c.event.category,
      status: c.event.status,
      startsAt: c.event.startsAt.toISOString(),
      endsAt: c.event.endsAt.toISOString(),
      timezone: c.event.timezone,
      venueSummary: c.event.venueSummary,
    },
  }))

  const waitlistEntries = myWaitlistRows
    .filter(
      (row) =>
        !row.form.event ||
        (row.form.event.status !== EventStatus.CANCELLED &&
          row.form.event.status !== EventStatus.DRAFT),
    )
    .map((row) => ({
      submissionId: row.id,
      formId: row.formId,
      formSlug: row.form.slug,
      formTitle: row.form.title,
      eventId: row.form.eventId,
      waitlistPosition: waitlistPosBySubmissionId.get(row.id) ?? 1,
      createdAt: row.createdAt.toISOString(),
      event: row.form.event
        ? {
            id: row.form.event.id,
            slug: row.form.event.slug,
            title: row.form.event.title,
            category: row.form.event.category,
            status: row.form.event.status,
            startsAt: row.form.event.startsAt.toISOString(),
            endsAt: row.form.event.endsAt.toISOString(),
            timezone: row.form.event.timezone,
            venueSummary: row.form.event.venueSummary,
          }
        : null,
    }))

  const passByEventId = new Map<string, (typeof passes)[number]>()
  for (const p of passes) {
    if (!passByEventId.has(p.eventId)) {
      passByEventId.set(p.eventId, p)
    }
  }

  const waitlistByEventId = new Map<
    string,
    (typeof waitlistEntries)[number]
  >()
  for (const w of waitlistEntries) {
    if (w.eventId && !waitlistByEventId.has(w.eventId)) {
      waitlistByEventId.set(w.eventId, w)
    }
  }

  const events = eventRows.map((ev) => {
    const primaryForm = ev.forms[0] ?? null
    const counts = primaryForm ? countsByForm.get(primaryForm.id) : null
    const confirmedCount = counts?.confirmedCount ?? 0
    const waitlistCount = counts?.waitlistCount ?? 0
    const maxSubmissions = primaryForm?.maxSubmissions ?? null
    const isFull = maxSubmissions !== null && confirmedCount >= maxSubmissions
    const remainingSeats =
      maxSubmissions !== null ? Math.max(0, maxSubmissions - confirmedCount) : null
    const pass = passByEventId.get(ev.id) ?? null
    const waitlist = waitlistByEventId.get(ev.id) ?? null

    return {
      id: ev.id,
      slug: ev.slug,
      title: ev.title,
      category: ev.category,
      status: ev.status,
      description: ev.description,
      venueSummary: ev.venueSummary,
      startsAt: ev.startsAt.toISOString(),
      endsAt: ev.endsAt.toISOString(),
      timezone: ev.timezone,
      expectedParticipants: ev.expectedParticipants,
      registeredCount: ev._count.checkins,
      leadName: ev.lead?.name ?? null,
      registrationForm: primaryForm
        ? {
            id: primaryForm.id,
            slug: primaryForm.slug,
            title: primaryForm.title,
            visibility: primaryForm.visibility,
            autoSyncCheckin: primaryForm.autoSyncCheckin,
            maxSubmissions,
            waitlistEnabled: primaryForm.waitlistEnabled,
            confirmedCount,
            waitlistCount,
            remainingSeats,
            isFull,
            closesAt: primaryForm.closesAt
              ? primaryForm.closesAt.toISOString()
              : null,
          }
        : null,
      myPass: pass
        ? {
            id: pass.id,
            passCode: pass.passCode,
            status: pass.status,
            assignedRoom: pass.assignedRoom,
            checkedInAt: pass.checkedInAt,
          }
        : null,
      myWaitlist: waitlist
        ? {
            submissionId: waitlist.submissionId,
            waitlistPosition: waitlist.waitlistPosition,
            formSlug: waitlist.formSlug,
          }
        : null,
    }
  })

  return {
    events,
    passes,
    waitlistEntries,
  }
}
