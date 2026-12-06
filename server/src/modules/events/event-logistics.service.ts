import { z } from "zod"
import {
  EventLogisticsStatus,
  EventStatus,
  type Prisma,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { buildCsvDocument, parseCsvRows } from "../members/csv.js"

const LOGISTICS_STATUS_VALUES = [
  EventLogisticsStatus.NEEDED,
  EventLogisticsStatus.ORDERED,
  EventLogisticsStatus.READY,
  EventLogisticsStatus.PACKED,
  EventLogisticsStatus.DEPLOYED,
] as const

export const createEventLogisticsSchema = z.object({
  itemName: z
    .string()
    .trim()
    .min(1, "Item name is required.")
    .max(120, "Item name must be 120 characters or fewer."),
  category: z.string().trim().min(1).max(60).default("General"),
  requiredQty: z
    .number()
    .int()
    .min(1, "Required quantity must be at least 1.")
    .max(100000),
  securedQty: z
    .number()
    .int()
    .min(0, "Secured quantity cannot be negative.")
    .max(100000)
    .default(0),
  unitLabel: z.string().trim().min(1).max(24).default("pcs"),
  status: z.enum(LOGISTICS_STATUS_VALUES).default(EventLogisticsStatus.NEEDED),
  estimatedUnitCostInr: z
    .number()
    .int()
    .min(0)
    .max(10000000)
    .optional()
    .nullable(),
  assignedRoomId: z.string().trim().optional().nullable(),
  assigneeUserId: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
})

export const updateEventLogisticsSchema = createEventLogisticsSchema.partial()

export const logisticsCsvSchema = z.object({
  csvText: z.string().trim().min(1, "CSV content is required."),
})

export interface EventLogisticsItemRecord {
  id: string
  eventId: string
  itemName: string
  category: string
  requiredQty: number
  securedQty: number
  unitLabel: string
  status: EventLogisticsStatus
  estimatedUnitCostInr: number | null
  totalEstimatedCostInr: number | null
  assignedRoom: {
    id: string
    roomCode: string
    name: string
    floorLabel: string
  } | null
  assignee: {
    id: string
    name: string
    email: string
  } | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface EventLogisticsWorkspace {
  eventId: string
  eventSlug: string
  eventTitle: string
  canManage: boolean
  summary: {
    totalItems: number
    totalRequiredQty: number
    totalSecuredQty: number
    readyOrDeployedCount: number
    deficitCount: number
    totalEstimatedCostInr: number
  }
  items: EventLogisticsItemRecord[]
}

export interface EventLogisticsCsvPreviewRow {
  rowNumber: number
  itemName: string
  category: string
  requiredQty: number
  securedQty: number
  unitLabel: string
  status: EventLogisticsStatus
  estimatedUnitCostInr: number | null
  roomCode: string | null
  assignedRoomId: string | null
  notes: string | null
  valid: boolean
  reason?: string
}

export interface EventLogisticsCsvPreviewResult {
  summary: {
    totalRows: number
    validCount: number
    invalidCount: number
  }
  rows: EventLogisticsCsvPreviewRow[]
}

const itemInclude = {
  assignedRoom: {
    select: { id: true, roomCode: true, name: true, floorLabel: true },
  },
  assignee: {
    select: { id: true, name: true, email: true },
  },
} satisfies Prisma.EventLogisticsItemInclude

type ItemWithRelations = Prisma.EventLogisticsItemGetPayload<{
  include: typeof itemInclude
}>

function normalizeOptional(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function serializeItem(item: ItemWithRelations): EventLogisticsItemRecord {
  const totalEstimatedCostInr =
    typeof item.estimatedUnitCostInr === "number"
      ? item.estimatedUnitCostInr * item.requiredQty
      : null

  return {
    id: item.id,
    eventId: item.eventId,
    itemName: item.itemName,
    category: item.category,
    requiredQty: item.requiredQty,
    securedQty: item.securedQty,
    unitLabel: item.unitLabel,
    status: item.status,
    estimatedUnitCostInr: item.estimatedUnitCostInr,
    totalEstimatedCostInr,
    assignedRoom: item.assignedRoom,
    assignee: item.assignee,
    notes: item.notes,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }
}

async function resolveEventAndPermissions(eventId: string, actor: AuthUser) {
  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: {
      roster: {
        where: { userId: actor.id },
        select: { isEventLead: true },
      },
      rooms: {
        select: { id: true, roomCode: true, name: true, floorLabel: true },
      },
    },
  })

  if (!event) {
    throw new HttpError(404, "Event workspace not found.")
  }

  const isLeadOfEvent =
    event.leadUserId === actor.id ||
    event.roster.some((entry) => entry.isEventLead)

  const canManage =
    actor.isAdmin ||
    isLeadOfEvent ||
    actor.permissions.includes("events:create") ||
    actor.permissions.includes("logistics:manage") ||
    actor.permissions.includes("tasks:manage")

  if (event.status === EventStatus.DRAFT && !canManage) {
    throw new HttpError(
      403,
      "Draft event logistics are restricted to event leads and logistics/events managers.",
    )
  }

  return { event, canManage }
}

function assertManageLogistics(canManage: boolean) {
  if (!canManage) {
    throw new HttpError(
      403,
      "Event logistics management permission required.",
    )
  }
}

export async function getEventLogisticsWorkspace(params: {
  actor: AuthUser
  eventId: string
}): Promise<EventLogisticsWorkspace> {
  const prisma = requirePrismaClient()
  const { event, canManage } = await resolveEventAndPermissions(
    params.eventId,
    params.actor,
  )

  const rows = await prisma.eventLogisticsItem.findMany({
    where: { eventId: event.id },
    include: itemInclude,
    orderBy: [{ category: "asc" }, { itemName: "asc" }, { createdAt: "asc" }],
  })

  const items = rows.map(serializeItem)
  const totalRequiredQty = items.reduce((sum, i) => sum + i.requiredQty, 0)
  const totalSecuredQty = items.reduce((sum, i) => sum + i.securedQty, 0)
  const readyOrDeployedCount = items.filter(
    (i) =>
      i.status === EventLogisticsStatus.READY ||
      i.status === EventLogisticsStatus.PACKED ||
      i.status === EventLogisticsStatus.DEPLOYED,
  ).length
  const deficitCount = items.filter(
    (i) => i.securedQty < i.requiredQty,
  ).length
  const totalEstimatedCostInr = items.reduce(
    (sum, i) => sum + (i.totalEstimatedCostInr ?? 0),
    0,
  )

  return {
    eventId: event.id,
    eventSlug: event.slug,
    eventTitle: event.title,
    canManage,
    summary: {
      totalItems: items.length,
      totalRequiredQty,
      totalSecuredQty,
      readyOrDeployedCount,
      deficitCount,
      totalEstimatedCostInr,
    },
    items,
  }
}

export async function createEventLogisticsItem(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof createEventLogisticsSchema>
}): Promise<EventLogisticsWorkspace> {
  const prisma = requirePrismaClient()
  const { event, canManage } = await resolveEventAndPermissions(
    params.eventId,
    params.actor,
  )
  assertManageLogistics(canManage)

  const assignedRoomId = normalizeOptional(params.input.assignedRoomId)
  if (assignedRoomId) {
    const validRoom = event.rooms.some((r) => r.id === assignedRoomId)
    if (!validRoom) {
      throw new HttpError(400, "Selected room does not belong to this event.")
    }
  }

  const assigneeUserId = normalizeOptional(params.input.assigneeUserId)
  if (assigneeUserId) {
    const assignee = await prisma.user.findFirst({
      where: { id: assigneeUserId, isActive: true },
      select: { id: true },
    })
    if (!assignee) {
      throw new HttpError(400, "Assigned user was not found or is inactive.")
    }
  }

  await prisma.$transaction(async (tx) => {
    const item = await tx.eventLogisticsItem.create({
      data: {
        eventId: event.id,
        itemName: params.input.itemName.trim(),
        category: params.input.category.trim() || "General",
        requiredQty: params.input.requiredQty,
        securedQty: params.input.securedQty,
        unitLabel: params.input.unitLabel.trim() || "pcs",
        status: params.input.status,
        estimatedUnitCostInr: params.input.estimatedUnitCostInr ?? null,
        assignedRoomId,
        assigneeUserId,
        notes: normalizeOptional(params.input.notes),
        createdByUserId: params.actor.id,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EVENT_LOGISTICS_ITEM_CREATED",
        metadata: {
          eventId: event.id,
          itemId: item.id,
          itemName: item.itemName,
          requiredQty: item.requiredQty,
        },
      },
    })
  })

  return getEventLogisticsWorkspace({
    actor: params.actor,
    eventId: event.id,
  })
}

export async function updateEventLogisticsItem(params: {
  actor: AuthUser
  eventId: string
  itemId: string
  input: z.infer<typeof updateEventLogisticsSchema>
}): Promise<EventLogisticsWorkspace> {
  const prisma = requirePrismaClient()
  const { event, canManage } = await resolveEventAndPermissions(
    params.eventId,
    params.actor,
  )
  assertManageLogistics(canManage)

  const existing = await prisma.eventLogisticsItem.findUnique({
    where: { id: params.itemId },
  })
  if (!existing || existing.eventId !== event.id) {
    throw new HttpError(404, "Event logistics item not found.")
  }

  let nextRoomId = existing.assignedRoomId
  if (params.input.assignedRoomId !== undefined) {
    nextRoomId = normalizeOptional(params.input.assignedRoomId)
    if (nextRoomId && !event.rooms.some((r) => r.id === nextRoomId)) {
      throw new HttpError(400, "Selected room does not belong to this event.")
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.eventLogisticsItem.update({
      where: { id: existing.id },
      data: {
        ...(params.input.itemName !== undefined
          ? { itemName: params.input.itemName.trim() }
          : {}),
        ...(params.input.category !== undefined
          ? { category: params.input.category.trim() || "General" }
          : {}),
        ...(params.input.requiredQty !== undefined
          ? { requiredQty: params.input.requiredQty }
          : {}),
        ...(params.input.securedQty !== undefined
          ? { securedQty: params.input.securedQty }
          : {}),
        ...(params.input.unitLabel !== undefined
          ? { unitLabel: params.input.unitLabel.trim() || "pcs" }
          : {}),
        ...(params.input.status !== undefined
          ? { status: params.input.status }
          : {}),
        ...(params.input.estimatedUnitCostInr !== undefined
          ? { estimatedUnitCostInr: params.input.estimatedUnitCostInr }
          : {}),
        assignedRoomId: nextRoomId,
        ...(params.input.assigneeUserId !== undefined
          ? { assigneeUserId: normalizeOptional(params.input.assigneeUserId) }
          : {}),
        ...(params.input.notes !== undefined
          ? { notes: normalizeOptional(params.input.notes) }
          : {}),
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EVENT_LOGISTICS_ITEM_UPDATED",
        metadata: {
          eventId: event.id,
          itemId: existing.id,
          itemName: params.input.itemName ?? existing.itemName,
        },
      },
    })
  })

  return getEventLogisticsWorkspace({
    actor: params.actor,
    eventId: event.id,
  })
}

export async function deleteEventLogisticsItem(params: {
  actor: AuthUser
  eventId: string
  itemId: string
}): Promise<EventLogisticsWorkspace> {
  const prisma = requirePrismaClient()
  const { event, canManage } = await resolveEventAndPermissions(
    params.eventId,
    params.actor,
  )
  assertManageLogistics(canManage)

  const existing = await prisma.eventLogisticsItem.findUnique({
    where: { id: params.itemId },
  })
  if (!existing || existing.eventId !== event.id) {
    throw new HttpError(404, "Event logistics item not found.")
  }

  await prisma.$transaction(async (tx) => {
    await tx.eventLogisticsItem.delete({ where: { id: existing.id } })
    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EVENT_LOGISTICS_ITEM_DELETED",
        metadata: {
          eventId: event.id,
          itemId: existing.id,
          itemName: existing.itemName,
        },
      },
    })
  })

  return getEventLogisticsWorkspace({
    actor: params.actor,
    eventId: event.id,
  })
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "")
}

const STATUS_ALIASES: Record<string, EventLogisticsStatus> = {
  needed: EventLogisticsStatus.NEEDED,
  ordered: EventLogisticsStatus.ORDERED,
  ready: EventLogisticsStatus.READY,
  packed: EventLogisticsStatus.PACKED,
  deployed: EventLogisticsStatus.DEPLOYED,
}

function parseLogisticsCsvMatrix(
  csvText: string,
  rooms: Array<{ id: string; roomCode: string; name: string }>,
): EventLogisticsCsvPreviewResult {
  const matrix = parseCsvRows(csvText)
  if (matrix.length < 2) {
    throw new HttpError(
      400,
      "CSV must include a header row and at least one logistics item row.",
    )
  }
  if (matrix.length - 1 > 500) {
    throw new HttpError(400, "CSV import is limited to 500 items per upload.")
  }

  const headers = matrix[0].map(normalizeHeader)
  const colIndex = (candidates: string[]) =>
    headers.findIndex((h) => candidates.includes(h))

  const idxName = colIndex(["itemname", "item", "name", "title"])
  if (idxName === -1) {
    throw new HttpError(
      400,
      'CSV header must include an "itemName" (or "item" / "name") column.',
    )
  }

  const idxCat = colIndex(["category", "type", "group"])
  const idxReq = colIndex(["requiredqty", "required", "qty", "quantity", "amount"])
  const idxSec = colIndex(["securedqty", "secured", "readyqty", "available"])
  const idxUnit = colIndex(["unitlabel", "unit", "units"])
  const idxStatus = colIndex(["status", "state"])
  const idxCost = colIndex(["estimatedunitcostinr", "unitcost", "cost", "price"])
  const idxRoom = colIndex(["roomcode", "room"])
  const idxNotes = colIndex(["notes", "note", "remarks"])

  const roomByCode = new Map<string, string>()
  for (const room of rooms) {
    roomByCode.set(room.roomCode.trim().toLowerCase(), room.id)
    roomByCode.set(room.name.trim().toLowerCase(), room.id)
  }

  const rows: EventLogisticsCsvPreviewRow[] = []

  for (let i = 1; i < matrix.length; i += 1) {
    const raw = matrix[i]
    const get = (idx: number) => (idx >= 0 ? (raw[idx] ?? "").trim() : "")

    const itemName = get(idxName)
    const category = get(idxCat) || "General"
    const rawReq = get(idxReq)
    const rawSec = get(idxSec)
    const unitLabel = get(idxUnit) || "pcs"
    const rawStatus = get(idxStatus)
    const rawCost = get(idxCost)
    const roomCode = get(idxRoom) || null
    const notes = get(idxNotes) || null

    let reason: string | undefined
    if (!itemName || itemName.length > 120) {
      reason = "Item name is required (max 120 chars)."
    }

    const parsedReq = rawReq === "" ? 1 : Number(rawReq)
    if (!reason && (!Number.isInteger(parsedReq) || parsedReq < 1 || parsedReq > 100000)) {
      reason = `Invalid requiredQty "${rawReq}".`
    }

    const parsedSec = rawSec === "" ? 0 : Number(rawSec)
    if (!reason && (!Number.isInteger(parsedSec) || parsedSec < 0 || parsedSec > 100000)) {
      reason = `Invalid securedQty "${rawSec}".`
    }

    let status: EventLogisticsStatus = EventLogisticsStatus.NEEDED
    if (!reason && rawStatus) {
      const mapped = STATUS_ALIASES[rawStatus.toLowerCase()]
      if (!mapped) {
        reason = `Invalid status "${rawStatus}" (use NEEDED, ORDERED, READY, PACKED, DEPLOYED).`
      } else {
        status = mapped
      }
    }

    let estimatedUnitCostInr: number | null = null
    if (!reason && rawCost !== "") {
      const parsedCost = Number(rawCost)
      if (!Number.isInteger(parsedCost) || parsedCost < 0 || parsedCost > 10000000) {
        reason = `Invalid unit cost "${rawCost}".`
      } else {
        estimatedUnitCostInr = parsedCost
      }
    }

    const assignedRoomId = roomCode
      ? roomByCode.get(roomCode.toLowerCase()) ?? null
      : null

    rows.push({
      rowNumber: i + 1,
      itemName,
      category,
      requiredQty: Number.isInteger(parsedReq) && parsedReq > 0 ? parsedReq : 1,
      securedQty: Number.isInteger(parsedSec) && parsedSec >= 0 ? parsedSec : 0,
      unitLabel,
      status,
      estimatedUnitCostInr,
      roomCode,
      assignedRoomId,
      notes,
      valid: !reason,
      ...(reason ? { reason } : {}),
    })
  }

  const validCount = rows.filter((r) => r.valid).length
  return {
    summary: {
      totalRows: rows.length,
      validCount,
      invalidCount: rows.length - validCount,
    },
    rows,
  }
}

export async function previewEventLogisticsCsv(params: {
  actor: AuthUser
  eventId: string
  csvText: string
}): Promise<EventLogisticsCsvPreviewResult> {
  const { event, canManage } = await resolveEventAndPermissions(
    params.eventId,
    params.actor,
  )
  assertManageLogistics(canManage)
  return parseLogisticsCsvMatrix(params.csvText, event.rooms)
}

export async function commitEventLogisticsCsv(params: {
  actor: AuthUser
  eventId: string
  csvText: string
}): Promise<{
  createdCount: number
  skippedCount: number
  workspace: EventLogisticsWorkspace
}> {
  const prisma = requirePrismaClient()
  const { event, canManage } = await resolveEventAndPermissions(
    params.eventId,
    params.actor,
  )
  assertManageLogistics(canManage)

  const preview = parseLogisticsCsvMatrix(params.csvText, event.rooms)
  const validRows = preview.rows.filter((r) => r.valid)
  if (validRows.length === 0) {
    throw new HttpError(400, "No valid logistics rows found in CSV.")
  }

  await prisma.$transaction(async (tx) => {
    await tx.eventLogisticsItem.createMany({
      data: validRows.map((row) => ({
        eventId: event.id,
        itemName: row.itemName,
        category: row.category,
        requiredQty: row.requiredQty,
        securedQty: row.securedQty,
        unitLabel: row.unitLabel,
        status: row.status,
        estimatedUnitCostInr: row.estimatedUnitCostInr,
        assignedRoomId: row.assignedRoomId,
        notes: row.notes,
        createdByUserId: params.actor.id,
      })),
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "EVENT_LOGISTICS_CSV_IMPORTED",
        metadata: {
          eventId: event.id,
          createdCount: validRows.length,
          skippedCount: preview.summary.invalidCount,
        },
      },
    })
  })

  const workspace = await getEventLogisticsWorkspace({
    actor: params.actor,
    eventId: event.id,
  })

  return {
    createdCount: validRows.length,
    skippedCount: preview.summary.invalidCount,
    workspace,
  }
}

export async function exportEventLogisticsCsv(params: {
  actor: AuthUser
  eventId: string
}): Promise<{ filename: string; csv: string }> {
  const workspace = await getEventLogisticsWorkspace(params)
  const headers = [
    "itemName",
    "category",
    "requiredQty",
    "securedQty",
    "unitLabel",
    "status",
    "estimatedUnitCostInr",
    "totalEstimatedCostInr",
    "roomCode",
    "assignee",
    "notes",
  ]
  const rows = workspace.items.map((item) => [
    item.itemName,
    item.category,
    item.requiredQty,
    item.securedQty,
    item.unitLabel,
    item.status,
    item.estimatedUnitCostInr ?? "",
    item.totalEstimatedCostInr ?? "",
    item.assignedRoom?.roomCode ?? "",
    item.assignee?.name ?? "",
    item.notes ?? "",
  ])

  const slug =
    workspace.eventSlug.replace(/[^a-z0-9-]+/gi, "-") || workspace.eventId

  return {
    filename: `${slug}-logistics.csv`,
    csv: buildCsvDocument(headers, rows),
  }
}
