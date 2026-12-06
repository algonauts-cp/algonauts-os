import { z } from "zod"
import {
  AssetStage,
  EventAssetType,
  EventStatus,
  type Prisma,
  TaskPriority,
  WorkflowPhase,
  WorkflowTaskStatus,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import {
  WORKFLOW_PLAYBOOK_ASSETS,
  WORKFLOW_PLAYBOOK_TASKS,
} from "./workflows.presets.js"

const PHASE_VALUES = [
  WorkflowPhase.PRE_EVENT,
  WorkflowPhase.DAY_BEFORE,
  WorkflowPhase.EVENT_DAY,
  WorkflowPhase.POST_EVENT,
] as const

const PRIORITY_VALUES = [
  TaskPriority.LOW,
  TaskPriority.MEDIUM,
  TaskPriority.HIGH,
  TaskPriority.CRITICAL,
] as const

const TASK_STATUS_VALUES = [
  WorkflowTaskStatus.BACKLOG,
  WorkflowTaskStatus.READY,
  WorkflowTaskStatus.IN_PROGRESS,
  WorkflowTaskStatus.IN_REVIEW,
  WorkflowTaskStatus.VERIFIED,
  WorkflowTaskStatus.BLOCKED,
] as const

const ASSET_TYPE_VALUES = [
  EventAssetType.POSTER_DESIGN,
  EventAssetType.BANNER_PRINT,
  EventAssetType.PROBLEM_SET,
  EventAssetType.EDITORIAL_SOLUTIONS,
  EventAssetType.RULEBOOK,
  EventAssetType.SLIDE_DECK,
  EventAssetType.RUNBOOK,
  EventAssetType.FORM_LINK,
  EventAssetType.OTHER,
] as const

const ASSET_STAGE_VALUES = [
  AssetStage.DRAFT,
  AssetStage.STAGING,
  AssetStage.REVIEW,
  AssetStage.PRINT_READY,
  AssetStage.LOCKED,
] as const

const PHASE_RANK: Record<WorkflowPhase, number> = {
  PRE_EVENT: 0,
  DAY_BEFORE: 1,
  EVENT_DAY: 2,
  POST_EVENT: 3,
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
}

export const createTaskSchema = z.object({
  title: z.string().trim().min(2, "Task title is required.").max(140),
  description: z.string().trim().max(2000).optional().nullable(),
  phase: z.enum(PHASE_VALUES).default(WorkflowPhase.PRE_EVENT),
  priority: z.enum(PRIORITY_VALUES).default(TaskPriority.MEDIUM),
  status: z.enum(TASK_STATUS_VALUES).default(WorkflowTaskStatus.READY),
  ownerUserId: z.string().trim().optional().nullable(),
  backupUserId: z.string().trim().optional().nullable(),
  departmentId: z.string().trim().optional().nullable(),
  roomId: z.string().trim().optional().nullable(),
  dueAt: z.string().trim().optional().nullable(),
  estimatedMinutes: z.number().int().min(5).max(10080).optional().nullable(),
  verificationNote: z.string().trim().max(500).optional().nullable(),
  dependsOnTaskIds: z.array(z.string().trim().min(1)).max(30).default([]),
})

export const updateTaskSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  phase: z.enum(PHASE_VALUES).optional(),
  priority: z.enum(PRIORITY_VALUES).optional(),
  status: z.enum(TASK_STATUS_VALUES).optional(),
  ownerUserId: z.string().trim().optional().nullable(),
  backupUserId: z.string().trim().optional().nullable(),
  departmentId: z.string().trim().optional().nullable(),
  roomId: z.string().trim().optional().nullable(),
  dueAt: z.string().trim().optional().nullable(),
  estimatedMinutes: z.number().int().min(5).max(10080).optional().nullable(),
  verificationNote: z.string().trim().max(500).optional().nullable(),
})

export const dependencyEdgeSchema = z.object({
  taskId: z.string().trim().min(1, "Target task ID is required."),
  dependsOnTaskId: z.string().trim().min(1, "Prerequisite task ID is required."),
})

export const createAssetSchema = z.object({
  title: z.string().trim().min(2, "Asset title is required.").max(140),
  assetType: z.enum(ASSET_TYPE_VALUES).default(EventAssetType.OTHER),
  stage: z.enum(ASSET_STAGE_VALUES).default(AssetStage.DRAFT),
  versionLabel: z.string().trim().min(1).max(32).default("v1.0"),
  stagingUrl: z.string().trim().max(1000).optional().nullable(),
  finalUrl: z.string().trim().max(1000).optional().nullable(),
  specs: z.string().trim().max(300).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  linkedTaskId: z.string().trim().optional().nullable(),
  inventoryItemId: z.string().trim().optional().nullable(),
  ownerUserId: z.string().trim().optional().nullable(),
})

export const updateAssetSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  assetType: z.enum(ASSET_TYPE_VALUES).optional(),
  stage: z.enum(ASSET_STAGE_VALUES).optional(),
  versionLabel: z.string().trim().min(1).max(32).optional(),
  stagingUrl: z.string().trim().max(1000).optional().nullable(),
  finalUrl: z.string().trim().max(1000).optional().nullable(),
  specs: z.string().trim().max(300).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  linkedTaskId: z.string().trim().optional().nullable(),
  inventoryItemId: z.string().trim().optional().nullable(),
  ownerUserId: z.string().trim().optional().nullable(),
})

const userSummarySelect = {
  id: true,
  name: true,
  email: true,
} as const

const taskInclude = {
  owner: { select: userSummarySelect },
  backupOwner: { select: userSummarySelect },
  verifiedBy: { select: userSummarySelect },
  department: { select: { id: true, name: true, slug: true } },
  room: { select: { id: true, roomCode: true, name: true, floorLabel: true } },
  _count: { select: { assets: true } },
} satisfies Prisma.EventTaskInclude

const assetInclude = {
  owner: { select: userSummarySelect },
  approvedBy: { select: userSummarySelect },
  lockedBy: { select: userSummarySelect },
  linkedTask: { select: { id: true, title: true, status: true } },
  inventoryItem: { select: { id: true, name: true, sku: true } },
} satisfies Prisma.EventAssetInclude

type TaskWithRelations = Prisma.EventTaskGetPayload<{
  include: typeof taskInclude
}>

type AssetWithRelations = Prisma.EventAssetGetPayload<{
  include: typeof assetInclude
}>

function normalizeOptionalId(value?: string | null): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizeOptionalDate(
  raw: string | null | undefined,
  label: string,
): Date | null | undefined {
  if (raw === undefined) return undefined
  if (raw === null) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    throw new HttpError(400, `${label} must be a valid date/time.`)
  }
  return parsed
}

function normalizeOptionalHttpUrl(
  raw: string | null | undefined,
  label: string,
): string | null | undefined {
  if (raw === undefined) return undefined
  if (raw === null) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new HttpError(400, `${label} must be a valid URL (https://...).`)
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new HttpError(400, `${label} must use http:// or https://.`)
  }
  return parsed.toString()
}

export function wouldCreateCycle(
  edges: Array<{ taskId: string; dependsOnTaskId: string }>,
  targetTaskId: string,
  dependsOnTaskId: string,
): boolean {
  if (targetTaskId === dependsOnTaskId) {
    return true
  }

  const prereqMap = new Map<string, string[]>()
  for (const edge of edges) {
    const existing = prereqMap.get(edge.taskId) ?? []
    existing.push(edge.dependsOnTaskId)
    prereqMap.set(edge.taskId, existing)
  }

  // Walk upstream prerequisites starting from dependsOnTaskId.
  // If we can reach targetTaskId, then targetTaskId already precedes dependsOnTaskId -> adding this edge creates a loop.
  const visited = new Set<string>([dependsOnTaskId])
  const queue: string[] = [dependsOnTaskId]
  while (queue.length > 0) {
    const current = queue.shift()!
    const upstream = prereqMap.get(current) ?? []
    for (const parentId of upstream) {
      if (parentId === targetTaskId) {
        return true
      }
      if (!visited.has(parentId)) {
        visited.add(parentId)
        queue.push(parentId)
      }
    }
  }
  return false
}

function computeDagLayers(
  taskIds: string[],
  edges: Array<{ taskId: string; dependsOnTaskId: string }>,
): Map<string, number> {
  const prereqMap = new Map<string, string[]>()
  for (const id of taskIds) {
    prereqMap.set(id, [])
  }
  for (const edge of edges) {
    const arr = prereqMap.get(edge.taskId)
    if (arr && prereqMap.has(edge.dependsOnTaskId)) {
      arr.push(edge.dependsOnTaskId)
    }
  }

  const memo = new Map<string, number>()
  const visiting = new Set<string>()

  const getLayer = (id: string): number => {
    if (memo.has(id)) return memo.get(id)!
    if (visiting.has(id)) return 0
    visiting.add(id)
    const prereqs = prereqMap.get(id) ?? []
    let maxParent = -1
    for (const pid of prereqs) {
      maxParent = Math.max(maxParent, getLayer(pid))
    }
    visiting.delete(id)
    const depth = maxParent + 1
    memo.set(id, depth)
    return depth
  }

  for (const id of taskIds) {
    getLayer(id)
  }
  return memo
}

async function loadEventAuthContext(params: {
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
      leadUserId: true,
      roster: {
        select: { userId: true, isEventLead: true },
      },
    },
  })
  if (!event) {
    throw new HttpError(404, "Event not found.")
  }

  const inRoster = event.roster.some((r) => r.userId === params.actor.id)
  const isEventLead =
    event.leadUserId === params.actor.id ||
    event.roster.some((r) => r.userId === params.actor.id && r.isEventLead)

  const canManageTasks =
    params.actor.isAdmin ||
    params.actor.permissions.includes("tasks:manage") ||
    isEventLead

  const canApproveAssets =
    params.actor.isAdmin || params.actor.permissions.includes("docs:approve_lock")

  const canManageAssets =
    canManageTasks ||
    canApproveAssets ||
    params.actor.permissions.includes("events:create")

  const canViewWorkspace =
    canManageTasks ||
    canManageAssets ||
    params.actor.permissions.includes("view:events") ||
    inRoster ||
    event.status === EventStatus.READY ||
    event.status === EventStatus.LIVE ||
    event.status === EventStatus.COMPLETED

  if (!canViewWorkspace) {
    const assignedTaskCount = await prisma.eventTask.count({
      where: {
        eventId: event.id,
        OR: [
          { ownerUserId: params.actor.id },
          { backupUserId: params.actor.id },
        ],
      },
    })
    if (assignedTaskCount === 0) {
      throw new HttpError(
        403,
        "You do not have access to this event workflow workspace.",
      )
    }
  }

  return {
    event,
    isEventLead,
    canManageTasks,
    canApproveAssets,
    canManageAssets,
  }
}

async function validateTaskRefs(params: {
  eventId: string
  ownerUserId?: string | null
  backupUserId?: string | null
  departmentId?: string | null
  roomId?: string | null
}) {
  const prisma = requirePrismaClient()
  if (
    params.ownerUserId &&
    params.backupUserId &&
    params.ownerUserId === params.backupUserId
  ) {
    throw new HttpError(
      400,
      "Backup owner must be a different member from the primary owner.",
    )
  }

  const memberIdsToCheck = [params.ownerUserId, params.backupUserId].filter(
    (v): v is string => Boolean(v),
  )
  if (memberIdsToCheck.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: memberIdsToCheck }, isActive: true },
      select: { id: true },
    })
    if (users.length !== memberIdsToCheck.length) {
      throw new HttpError(400, "Assigned owner or backup must be active club members.")
    }
  }

  if (params.departmentId) {
    const dept = await prisma.department.findFirst({
      where: { id: params.departmentId, isActive: true },
      select: { id: true },
    })
    if (!dept) {
      throw new HttpError(400, "Selected department is invalid or inactive.")
    }
  }

  if (params.roomId) {
    const room = await prisma.eventRoom.findFirst({
      where: { id: params.roomId, eventId: params.eventId },
      select: { id: true },
    })
    if (!room) {
      throw new HttpError(400, "Selected room does not belong to this event.")
    }
  }
}

function formatWorkspaceTasks(
  tasks: TaskWithRelations[],
  edges: Array<{ id: string; taskId: string; dependsOnTaskId: string }>,
) {
  const taskById = new Map(tasks.map((t) => [t.id, t]))
  const layers = computeDagLayers(
    tasks.map((t) => t.id),
    edges,
  )

  const prereqEdgesByTask = new Map<string, string[]>()
  const depEdgesByTask = new Map<string, string[]>()
  for (const edge of edges) {
    const p = prereqEdgesByTask.get(edge.taskId) ?? []
    p.push(edge.dependsOnTaskId)
    prereqEdgesByTask.set(edge.taskId, p)

    const d = depEdgesByTask.get(edge.dependsOnTaskId) ?? []
    d.push(edge.taskId)
    depEdgesByTask.set(edge.dependsOnTaskId, d)
  }

  const formatted = tasks.map((task) => {
    const prereqIds = prereqEdgesByTask.get(task.id) ?? []
    const dependentIds = depEdgesByTask.get(task.id) ?? []

    const upstreamTasks = prereqIds
      .map((pid) => taskById.get(pid))
      .filter((t): t is TaskWithRelations => Boolean(t))
      .map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
      }))

    const blockingUpstream = upstreamTasks.filter(
      (t) => t.status !== WorkflowTaskStatus.VERIFIED,
    )

    const downstreamTasks = dependentIds
      .map((did) => taskById.get(did))
      .filter((t): t is TaskWithRelations => Boolean(t))
      .map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
      }))

    return {
      id: task.id,
      eventId: task.eventId,
      title: task.title,
      description: task.description,
      phase: task.phase,
      priority: task.priority,
      status: task.status,
      dagLayer: layers.get(task.id) ?? 0,
      owner: task.owner,
      backupOwner: task.backupOwner,
      department: task.department,
      room: task.room,
      dueAt: task.dueAt ? task.dueAt.toISOString() : null,
      estimatedMinutes: task.estimatedMinutes,
      verificationNote: task.verificationNote,
      verifiedBy: task.verifiedBy,
      verifiedAt: task.verifiedAt ? task.verifiedAt.toISOString() : null,
      linkedAssetCount: task._count.assets,
      prerequisites: upstreamTasks,
      dependents: downstreamTasks,
      blockingPrerequisites: blockingUpstream,
      isBlockedByDependencies: blockingUpstream.length > 0,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
    }
  })

  formatted.sort((a, b) => {
    if (a.dagLayer !== b.dagLayer) return a.dagLayer - b.dagLayer
    if (PHASE_RANK[a.phase] !== PHASE_RANK[b.phase]) {
      return PHASE_RANK[a.phase] - PHASE_RANK[b.phase]
    }
    if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) {
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    }
    return a.title.localeCompare(b.title)
  })

  return formatted
}

function formatWorkspaceAsset(asset: AssetWithRelations) {
  return {
    id: asset.id,
    eventId: asset.eventId,
    title: asset.title,
    assetType: asset.assetType,
    stage: asset.stage,
    versionLabel: asset.versionLabel,
    stagingUrl: asset.stagingUrl,
    finalUrl: asset.finalUrl,
    specs: asset.specs,
    notes: asset.notes,
    linkedTask: asset.linkedTask,
    inventoryItem: asset.inventoryItem,
    owner: asset.owner,
    approvedBy: asset.approvedBy,
    approvedAt: asset.approvedAt ? asset.approvedAt.toISOString() : null,
    lockedBy: asset.lockedBy,
    lockedAt: asset.lockedAt ? asset.lockedAt.toISOString() : null,
    createdAt: asset.createdAt.toISOString(),
    updatedAt: asset.updatedAt.toISOString(),
  }
}

export async function getEventWorkflowWorkspace(params: {
  actor: AuthUser
  eventId: string
}) {
  const ctx = await loadEventAuthContext(params)
  const prisma = requirePrismaClient()

  const [tasks, dependencies, assets, departments, rooms, members, inventoryItems] =
    await Promise.all([
      prisma.eventTask.findMany({
        where: { eventId: params.eventId },
        include: taskInclude,
      }),
      prisma.eventTaskDependency.findMany({
        where: { eventId: params.eventId },
        select: { id: true, taskId: true, dependsOnTaskId: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.eventAsset.findMany({
        where: { eventId: params.eventId },
        include: assetInclude,
        orderBy: [{ stage: "desc" }, { updatedAt: "desc" }],
      }),
      prisma.department.findMany({
        where: { isActive: true },
        select: { id: true, name: true, slug: true },
        orderBy: { name: "asc" },
      }),
      prisma.eventRoom.findMany({
        where: { eventId: params.eventId },
        select: { id: true, roomCode: true, name: true, floorLabel: true },
        orderBy: [{ floorLabel: "asc" }, { roomCode: "asc" }],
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
      prisma.inventoryItem.findMany({
        where: { isActive: true },
        select: { id: true, name: true, sku: true, availableQty: true },
        orderBy: { name: "asc" },
        take: 100,
      }),
    ])

  const formattedTasks = formatWorkspaceTasks(tasks, dependencies)
  const formattedAssets = assets.map(formatWorkspaceAsset)

  const summary = {
    totalTasks: formattedTasks.length,
    verifiedCount: formattedTasks.filter(
      (t) => t.status === WorkflowTaskStatus.VERIFIED,
    ).length,
    readyCount: formattedTasks.filter(
      (t) =>
        t.status !== WorkflowTaskStatus.VERIFIED && !t.isBlockedByDependencies,
    ).length,
    blockedCount: formattedTasks.filter(
      (t) =>
        t.status === WorkflowTaskStatus.BLOCKED ||
        (t.status !== WorkflowTaskStatus.VERIFIED && t.isBlockedByDependencies),
    ).length,
    inProgressCount: formattedTasks.filter(
      (t) =>
        t.status === WorkflowTaskStatus.IN_PROGRESS ||
        t.status === WorkflowTaskStatus.IN_REVIEW,
    ).length,
    criticalCount: formattedTasks.filter(
      (t) => t.priority === TaskPriority.CRITICAL,
    ).length,
    assetCount: formattedAssets.length,
    printReadyCount: formattedAssets.filter(
      (a) => a.stage === AssetStage.PRINT_READY,
    ).length,
    lockedCount: formattedAssets.filter((a) => a.stage === AssetStage.LOCKED)
      .length,
  }

  return {
    eventId: ctx.event.id,
    eventTitle: ctx.event.title,
    permissions: {
      isEventLead: ctx.isEventLead,
      canManageTasks: ctx.canManageTasks,
      canManageAssets: ctx.canManageAssets,
      canApproveAssets: ctx.canApproveAssets,
    },
    summary,
    tasks: formattedTasks,
    dependencies,
    assets: formattedAssets,
    options: {
      departments,
      rooms,
      members,
      inventoryItems,
    },
  }
}

export async function listMyWorkflowTasks(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const rows = await prisma.eventTask.findMany({
    where: {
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
      event: {
        select: { id: true, title: true, status: true, startsAt: true },
      },
      dependencies: {
        include: {
          dependsOn: { select: { id: true, title: true, status: true } },
        },
      },
      room: { select: { id: true, roomCode: true, name: true } },
    },
    orderBy: [{ dueAt: "asc" }, { updatedAt: "desc" }],
    take: 40,
  })

  return {
    tasks: rows.map((row) => {
      const blocking = row.dependencies
        .map((d) => d.dependsOn)
        .filter((up) => up.status !== WorkflowTaskStatus.VERIFIED)
      return {
        id: row.id,
        title: row.title,
        phase: row.phase,
        priority: row.priority,
        status: row.status,
        roleInTask: row.ownerUserId === actor.id ? "OWNER" : "BACKUP",
        dueAt: row.dueAt ? row.dueAt.toISOString() : null,
        event: {
          id: row.event.id,
          title: row.event.title,
          status: row.event.status,
          startsAt: row.event.startsAt.toISOString(),
        },
        room: row.room,
        isBlockedByDependencies: blocking.length > 0,
        blockingCount: blocking.length,
      }
    }),
  }
}

export async function seedWorkflowPlaybook(params: {
  actor: AuthUser
  eventId: string
}) {
  const ctx = await loadEventAuthContext(params)
  if (!ctx.canManageTasks) {
    throw new HttpError(
      403,
      "Missing tasks:manage permission (or Event Lead role) to seed workflow playbook.",
    )
  }

  const prisma = requirePrismaClient()
  const existingCount = await prisma.eventTask.count({
    where: { eventId: params.eventId },
  })
  if (existingCount > 0) {
    throw new HttpError(
      409,
      "Workflow already has tasks. Add individual tasks or edges on top of the current graph.",
    )
  }

  await prisma.$transaction(async (tx) => {
    const keyToTaskId = new Map<string, string>()

    for (const def of WORKFLOW_PLAYBOOK_TASKS) {
      const hasPrereqs = def.dependsOnKeys.length > 0
      const created = await tx.eventTask.create({
        data: {
          eventId: params.eventId,
          title: def.title,
          description: def.description,
          phase: def.phase,
          priority: def.priority,
          status: hasPrereqs ? WorkflowTaskStatus.BACKLOG : WorkflowTaskStatus.READY,
          estimatedMinutes: def.estimatedMinutes,
          ownerUserId: def.dependsOnKeys.length === 0 ? params.actor.id : null,
          createdByUserId: params.actor.id,
        },
        select: { id: true },
      })
      keyToTaskId.set(def.key, created.id)
    }

    const edgeRows: Array<{
      eventId: string
      taskId: string
      dependsOnTaskId: string
    }> = []
    for (const def of WORKFLOW_PLAYBOOK_TASKS) {
      const taskId = keyToTaskId.get(def.key)
      if (!taskId) continue
      for (const depKey of def.dependsOnKeys) {
        const depId = keyToTaskId.get(depKey)
        if (depId) {
          edgeRows.push({
            eventId: params.eventId,
            taskId,
            dependsOnTaskId: depId,
          })
        }
      }
    }

    if (edgeRows.length > 0) {
      await tx.eventTaskDependency.createMany({ data: edgeRows })
    }

    const existingAssetsCount = await tx.eventAsset.count({
      where: { eventId: params.eventId },
    })
    if (existingAssetsCount === 0) {
      await tx.eventAsset.createMany({
        data: WORKFLOW_PLAYBOOK_ASSETS.map((asset) => ({
          eventId: params.eventId,
          title: asset.title,
          assetType: asset.assetType,
          stage: AssetStage.DRAFT,
          versionLabel: asset.versionLabel,
          specs: asset.specs,
          linkedTaskId: keyToTaskId.get(asset.linkedTaskKey) ?? null,
          ownerUserId: params.actor.id,
        })),
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "WORKFLOW_PLAYBOOK_SEEDED",
        metadata: {
          eventId: params.eventId,
          taskCount: WORKFLOW_PLAYBOOK_TASKS.length,
          edgeCount: edgeRows.length,
        },
      },
    })
  })

  return getEventWorkflowWorkspace(params)
}

export async function createWorkflowTask(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof createTaskSchema>
}) {
  const ctx = await loadEventAuthContext(params)
  if (!ctx.canManageTasks) {
    throw new HttpError(
      403,
      "Missing tasks:manage permission (or Event Lead role) to create workflow tasks.",
    )
  }

  const ownerUserId = normalizeOptionalId(params.input.ownerUserId) ?? null
  const backupUserId = normalizeOptionalId(params.input.backupUserId) ?? null
  const departmentId = normalizeOptionalId(params.input.departmentId) ?? null
  const roomId = normalizeOptionalId(params.input.roomId) ?? null
  const dueAt = normalizeOptionalDate(params.input.dueAt, "Due timestamp") ?? null

  await validateTaskRefs({
    eventId: params.eventId,
    ownerUserId,
    backupUserId,
    departmentId,
    roomId,
  })

  const uniquePrereqIds = Array.from(new Set(params.input.dependsOnTaskIds))
  const prisma = requirePrismaClient()
  if (uniquePrereqIds.length > 0) {
    const prereqTasks = await prisma.eventTask.findMany({
      where: { id: { in: uniquePrereqIds }, eventId: params.eventId },
      select: { id: true, title: true, status: true },
    })
    if (prereqTasks.length !== uniquePrereqIds.length) {
      throw new HttpError(
        400,
        "One or more prerequisite tasks do not belong to this event.",
      )
    }

    if (params.input.status === WorkflowTaskStatus.VERIFIED) {
      const incomplete = prereqTasks.filter(
        (t) => t.status !== WorkflowTaskStatus.VERIFIED,
      )
      if (incomplete.length > 0) {
        throw new HttpError(
          400,
          `Cannot verify task immediately while prerequisites remain unverified: ${incomplete.map((t) => t.title).join(", ")}.`,
        )
      }
    }
  }

  const isVerified = params.input.status === WorkflowTaskStatus.VERIFIED
  await prisma.$transaction(async (tx) => {
    const created = await tx.eventTask.create({
      data: {
        eventId: params.eventId,
        title: params.input.title,
        description: params.input.description?.trim() || null,
        phase: params.input.phase,
        priority: params.input.priority,
        status: params.input.status,
        ownerUserId,
        backupUserId,
        departmentId,
        roomId,
        dueAt,
        estimatedMinutes: params.input.estimatedMinutes ?? null,
        verificationNote: params.input.verificationNote?.trim() || null,
        verifiedByUserId: isVerified ? params.actor.id : null,
        verifiedAt: isVerified ? new Date() : null,
        createdByUserId: params.actor.id,
      },
      select: { id: true, title: true },
    })

    if (uniquePrereqIds.length > 0) {
      await tx.eventTaskDependency.createMany({
        data: uniquePrereqIds.map((dependsOnTaskId) => ({
          eventId: params.eventId,
          taskId: created.id,
          dependsOnTaskId,
        })),
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: isVerified ? "WORKFLOW_TASK_VERIFIED" : "WORKFLOW_TASK_CREATED",
        metadata: {
          eventId: params.eventId,
          taskId: created.id,
          title: created.title,
          prerequisiteCount: uniquePrereqIds.length,
        },
      },
    })
  })

  return getEventWorkflowWorkspace(params)
}

export async function updateWorkflowTask(params: {
  actor: AuthUser
  eventId: string
  taskId: string
  input: z.infer<typeof updateTaskSchema>
}) {
  const ctx = await loadEventAuthContext(params)
  const prisma = requirePrismaClient()

  const existing = await prisma.eventTask.findFirst({
    where: { id: params.taskId, eventId: params.eventId },
    include: {
      dependencies: {
        include: {
          dependsOn: { select: { id: true, title: true, status: true } },
        },
      },
    },
  })
  if (!existing) {
    throw new HttpError(404, "Workflow task not found in this event.")
  }

  const isAssignee =
    existing.ownerUserId === params.actor.id ||
    existing.backupUserId === params.actor.id

  if (!ctx.canManageTasks) {
    if (!isAssignee) {
      throw new HttpError(
        403,
        "Only task managers, event leads, or assigned task owners/backups can update this task.",
      )
    }

    const forbiddenFieldEdit =
      params.input.title !== undefined ||
      params.input.description !== undefined ||
      params.input.phase !== undefined ||
      params.input.priority !== undefined ||
      params.input.ownerUserId !== undefined ||
      params.input.backupUserId !== undefined ||
      params.input.departmentId !== undefined ||
      params.input.roomId !== undefined ||
      params.input.dueAt !== undefined ||
      params.input.estimatedMinutes !== undefined

    if (forbiddenFieldEdit) {
      throw new HttpError(
        403,
        "Only task managers (tasks:manage) can edit task structure or ownership; assignees may update status and completion notes.",
      )
    }

    if (params.input.status === WorkflowTaskStatus.VERIFIED) {
      throw new HttpError(
        403,
        "Missing tasks:manage permission to verify a task. Move it to IN_REVIEW for verification.",
      )
    }
  }

  const nextOwnerUserId =
    params.input.ownerUserId !== undefined
      ? normalizeOptionalId(params.input.ownerUserId) ?? null
      : existing.ownerUserId
  const nextBackupUserId =
    params.input.backupUserId !== undefined
      ? normalizeOptionalId(params.input.backupUserId) ?? null
      : existing.backupUserId
  const nextDepartmentId =
    params.input.departmentId !== undefined
      ? normalizeOptionalId(params.input.departmentId) ?? null
      : existing.departmentId
  const nextRoomId =
    params.input.roomId !== undefined
      ? normalizeOptionalId(params.input.roomId) ?? null
      : existing.roomId

  await validateTaskRefs({
    eventId: params.eventId,
    ownerUserId: nextOwnerUserId,
    backupUserId: nextBackupUserId,
    departmentId: nextDepartmentId,
    roomId: nextRoomId,
  })

  const nextDueAt =
    params.input.dueAt !== undefined
      ? normalizeOptionalDate(params.input.dueAt, "Due timestamp") ?? null
      : existing.dueAt

  const nextStatus = params.input.status ?? existing.status
  if (nextStatus === WorkflowTaskStatus.VERIFIED) {
    const blocking = existing.dependencies
      .map((d) => d.dependsOn)
      .filter((up) => up.status !== WorkflowTaskStatus.VERIFIED)
    if (blocking.length > 0) {
      throw new HttpError(
        400,
        `Cannot verify this task while upstream prerequisite(s) remain unverified: ${blocking.map((b) => b.title).join(", ")}.`,
      )
    }
  }

  const becameVerified =
    nextStatus === WorkflowTaskStatus.VERIFIED &&
    existing.status !== WorkflowTaskStatus.VERIFIED
  const leftVerified =
    nextStatus !== WorkflowTaskStatus.VERIFIED &&
    existing.status === WorkflowTaskStatus.VERIFIED

  await prisma.$transaction([
    prisma.eventTask.update({
      where: { id: existing.id },
      data: {
        ...(params.input.title !== undefined
          ? { title: params.input.title }
          : {}),
        ...(params.input.description !== undefined
          ? { description: params.input.description?.trim() || null }
          : {}),
        ...(params.input.phase !== undefined
          ? { phase: params.input.phase }
          : {}),
        ...(params.input.priority !== undefined
          ? { priority: params.input.priority }
          : {}),
        status: nextStatus,
        ownerUserId: nextOwnerUserId,
        backupUserId: nextBackupUserId,
        departmentId: nextDepartmentId,
        roomId: nextRoomId,
        dueAt: nextDueAt,
        ...(params.input.estimatedMinutes !== undefined
          ? { estimatedMinutes: params.input.estimatedMinutes }
          : {}),
        ...(params.input.verificationNote !== undefined
          ? { verificationNote: params.input.verificationNote?.trim() || null }
          : {}),
        ...(becameVerified
          ? { verifiedByUserId: params.actor.id, verifiedAt: new Date() }
          : {}),
        ...(leftVerified ? { verifiedByUserId: null, verifiedAt: null } : {}),
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: becameVerified
          ? "WORKFLOW_TASK_VERIFIED"
          : "WORKFLOW_TASK_UPDATED",
        metadata: {
          eventId: params.eventId,
          taskId: existing.id,
          title: params.input.title ?? existing.title,
          status: nextStatus,
        },
      },
    }),
  ])

  return getEventWorkflowWorkspace(params)
}

export async function deleteWorkflowTask(params: {
  actor: AuthUser
  eventId: string
  taskId: string
}) {
  const ctx = await loadEventAuthContext(params)
  if (!ctx.canManageTasks) {
    throw new HttpError(
      403,
      "Missing tasks:manage permission (or Event Lead role) to delete workflow tasks.",
    )
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.eventTask.findFirst({
    where: { id: params.taskId, eventId: params.eventId },
    select: { id: true, title: true },
  })
  if (!existing) {
    throw new HttpError(404, "Workflow task not found.")
  }

  await prisma.$transaction([
    prisma.eventTask.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "WORKFLOW_TASK_DELETED",
        metadata: {
          eventId: params.eventId,
          taskId: existing.id,
          title: existing.title,
        },
      },
    }),
  ])

  return getEventWorkflowWorkspace(params)
}

export async function addWorkflowDependency(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof dependencyEdgeSchema>
}) {
  const ctx = await loadEventAuthContext(params)
  if (!ctx.canManageTasks) {
    throw new HttpError(
      403,
      "Missing tasks:manage permission (or Event Lead role) to link task dependencies.",
    )
  }

  const { taskId, dependsOnTaskId } = params.input
  if (taskId === dependsOnTaskId) {
    throw new HttpError(400, "A task cannot depend on itself.")
  }

  const prisma = requirePrismaClient()
  await prisma.$transaction(async (tx) => {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "Event" WHERE id = ${params.eventId} FOR UPDATE`
    }

    const [tasks, edges] = await Promise.all([
      tx.eventTask.findMany({
        where: { eventId: params.eventId, id: { in: [taskId, dependsOnTaskId] } },
        select: { id: true, title: true, status: true },
      }),
      tx.eventTaskDependency.findMany({
        where: { eventId: params.eventId },
        select: { id: true, taskId: true, dependsOnTaskId: true },
      }),
    ])

    const targetTask = tasks.find((t) => t.id === taskId)
    const prereqTask = tasks.find((t) => t.id === dependsOnTaskId)
    if (!targetTask || !prereqTask) {
      throw new HttpError(
        400,
        "Both tasks must belong to the same event workflow.",
      )
    }

    const alreadyExists = edges.some(
      (e) => e.taskId === taskId && e.dependsOnTaskId === dependsOnTaskId,
    )
    if (alreadyExists) {
      throw new HttpError(409, "This dependency edge already exists.")
    }

    if (wouldCreateCycle(edges, taskId, dependsOnTaskId)) {
      throw new HttpError(
        400,
        `Cycle detected: "${prereqTask.title}" already depends on "${targetTask.title}", so linking them would break the acyclic workflow DAG.`,
      )
    }

    // If the downstream task was already VERIFIED while adding an unverified upstream prerequisite, block it cleanly
    const downgradeTarget =
      targetTask.status === WorkflowTaskStatus.VERIFIED &&
      prereqTask.status !== WorkflowTaskStatus.VERIFIED

    await tx.eventTaskDependency.create({
      data: {
        eventId: params.eventId,
        taskId,
        dependsOnTaskId,
      },
    })

    if (downgradeTarget) {
      await tx.eventTask.update({
        where: { id: targetTask.id },
        data: {
          status: WorkflowTaskStatus.BLOCKED,
          verifiedByUserId: null,
          verifiedAt: null,
        },
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "WORKFLOW_DEPENDENCY_ADDED",
        metadata: {
          eventId: params.eventId,
          taskId,
          taskTitle: targetTask.title,
          dependsOnTaskId,
          dependsOnTitle: prereqTask.title,
        },
      },
    })
  })

  return getEventWorkflowWorkspace(params)
}

export async function removeWorkflowDependency(params: {
  actor: AuthUser
  eventId: string
  dependencyId: string
}) {
  const ctx = await loadEventAuthContext(params)
  if (!ctx.canManageTasks) {
    throw new HttpError(
      403,
      "Missing tasks:manage permission (or Event Lead role) to unlink dependencies.",
    )
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.eventTaskDependency.findFirst({
    where: { id: params.dependencyId, eventId: params.eventId },
    select: { id: true, taskId: true, dependsOnTaskId: true },
  })
  if (!existing) {
    throw new HttpError(404, "Dependency edge not found.")
  }

  await prisma.$transaction([
    prisma.eventTaskDependency.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "WORKFLOW_DEPENDENCY_REMOVED",
        metadata: {
          eventId: params.eventId,
          taskId: existing.taskId,
          dependsOnTaskId: existing.dependsOnTaskId,
        },
      },
    }),
  ])

  return getEventWorkflowWorkspace(params)
}

async function validateAssetRefs(params: {
  eventId: string
  linkedTaskId?: string | null
  inventoryItemId?: string | null
  ownerUserId?: string | null
}) {
  const prisma = requirePrismaClient()
  if (params.linkedTaskId) {
    const task = await prisma.eventTask.findFirst({
      where: { id: params.linkedTaskId, eventId: params.eventId },
      select: { id: true },
    })
    if (!task) {
      throw new HttpError(400, "Linked task does not belong to this event.")
    }
  }
  if (params.inventoryItemId) {
    const item = await prisma.inventoryItem.findFirst({
      where: { id: params.inventoryItemId, isActive: true },
      select: { id: true },
    })
    if (!item) {
      throw new HttpError(400, "Linked Store item is invalid or inactive.")
    }
  }
  if (params.ownerUserId) {
    const user = await prisma.user.findFirst({
      where: { id: params.ownerUserId, isActive: true },
      select: { id: true },
    })
    if (!user) {
      throw new HttpError(400, "Asset owner must be an active club member.")
    }
  }
}

export async function createEventAsset(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof createAssetSchema>
}) {
  const ctx = await loadEventAuthContext(params)
  if (!ctx.canManageAssets) {
    throw new HttpError(
      403,
      "Event workflow or asset permission required to register event assets.",
    )
  }

  const requiresApproveLock =
    params.input.stage === AssetStage.PRINT_READY ||
    params.input.stage === AssetStage.LOCKED

  if (requiresApproveLock && !ctx.canApproveAssets) {
    throw new HttpError(
      403,
      "Missing docs:approve_lock permission to create assets directly in PRINT_READY or LOCKED state.",
    )
  }

  const stagingUrl =
    normalizeOptionalHttpUrl(params.input.stagingUrl, "Staging URL") ?? null
  const finalUrl =
    normalizeOptionalHttpUrl(params.input.finalUrl, "Final URL") ?? null

  if (requiresApproveLock && !finalUrl && !stagingUrl) {
    throw new HttpError(
      400,
      "Provide a staging or final URL before approving or locking an asset.",
    )
  }

  const linkedTaskId = normalizeOptionalId(params.input.linkedTaskId) ?? null
  const inventoryItemId =
    normalizeOptionalId(params.input.inventoryItemId) ?? null
  const ownerUserId =
    normalizeOptionalId(params.input.ownerUserId) ?? params.actor.id

  await validateAssetRefs({
    eventId: params.eventId,
    linkedTaskId,
    inventoryItemId,
    ownerUserId,
  })

  const now = new Date()
  const prisma = requirePrismaClient()
  await prisma.$transaction(async (tx) => {
    const created = await tx.eventAsset.create({
      data: {
        eventId: params.eventId,
        title: params.input.title,
        assetType: params.input.assetType,
        stage: params.input.stage,
        versionLabel: params.input.versionLabel,
        stagingUrl,
        finalUrl,
        specs: params.input.specs?.trim() || null,
        notes: params.input.notes?.trim() || null,
        linkedTaskId,
        inventoryItemId,
        ownerUserId,
        approvedByUserId: requiresApproveLock ? params.actor.id : null,
        approvedAt: requiresApproveLock ? now : null,
        lockedByUserId:
          params.input.stage === AssetStage.LOCKED ? params.actor.id : null,
        lockedAt: params.input.stage === AssetStage.LOCKED ? now : null,
      },
      select: { id: true, title: true, stage: true },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action:
          created.stage === AssetStage.LOCKED
            ? "ASSET_LOCKED"
            : "ASSET_CREATED",
        metadata: {
          eventId: params.eventId,
          assetId: created.id,
          title: created.title,
          stage: created.stage,
        },
      },
    })
  })

  return getEventWorkflowWorkspace(params)
}

export async function updateEventAsset(params: {
  actor: AuthUser
  eventId: string
  assetId: string
  input: z.infer<typeof updateAssetSchema>
}) {
  const ctx = await loadEventAuthContext(params)
  const prisma = requirePrismaClient()

  const existing = await prisma.eventAsset.findFirst({
    where: { id: params.assetId, eventId: params.eventId },
  })
  if (!existing) {
    throw new HttpError(404, "Event asset not found.")
  }

  const isAssetOwner = existing.ownerUserId === params.actor.id
  if (!ctx.canManageAssets && !isAssetOwner) {
    throw new HttpError(403, "You do not have permission to modify this asset.")
  }

  const nextStage = params.input.stage ?? existing.stage

  if (existing.stage === AssetStage.LOCKED) {
    if (nextStage === AssetStage.LOCKED) {
      throw new HttpError(
        409,
        "This asset is locked. Unlock it first with docs:approve_lock permission before making changes.",
      )
    }
    if (!ctx.canApproveAssets) {
      throw new HttpError(
        403,
        "Missing docs:approve_lock permission to unlock a locked asset.",
      )
    }
  }

  if (
    existing.stage === AssetStage.PRINT_READY &&
    nextStage === AssetStage.PRINT_READY &&
    !ctx.canApproveAssets
  ) {
    throw new HttpError(
      403,
      "This deliverable is Print Ready and cannot be edited without docs:approve_lock (move it back to Draft/In Review or request approver permission).",
    )
  }

  const promotingToRestricted =
    (nextStage === AssetStage.PRINT_READY || nextStage === AssetStage.LOCKED) &&
    existing.stage !== nextStage

  if (promotingToRestricted && !ctx.canApproveAssets) {
    throw new HttpError(
      403,
      "Only administrators or holders of docs:approve_lock can promote an asset to PRINT_READY or LOCKED.",
    )
  }

  const nextStagingUrl =
    params.input.stagingUrl !== undefined
      ? normalizeOptionalHttpUrl(params.input.stagingUrl, "Staging URL") ?? null
      : existing.stagingUrl
  const nextFinalUrl =
    params.input.finalUrl !== undefined
      ? normalizeOptionalHttpUrl(params.input.finalUrl, "Final URL") ?? null
      : existing.finalUrl

  if (
    (nextStage === AssetStage.PRINT_READY || nextStage === AssetStage.LOCKED) &&
    !nextFinalUrl &&
    !nextStagingUrl
  ) {
    throw new HttpError(
      400,
      "Attach a staging or final file URL before marking an asset Print-Ready or Locked.",
    )
  }

  const nextLinkedTaskId =
    params.input.linkedTaskId !== undefined
      ? normalizeOptionalId(params.input.linkedTaskId) ?? null
      : existing.linkedTaskId
  const nextInventoryItemId =
    params.input.inventoryItemId !== undefined
      ? normalizeOptionalId(params.input.inventoryItemId) ?? null
      : existing.inventoryItemId
  const nextOwnerUserId =
    params.input.ownerUserId !== undefined
      ? normalizeOptionalId(params.input.ownerUserId) ?? null
      : existing.ownerUserId

  await validateAssetRefs({
    eventId: params.eventId,
    linkedTaskId: nextLinkedTaskId,
    inventoryItemId: nextInventoryItemId,
    ownerUserId: nextOwnerUserId,
  })

  const now = new Date()
  const becamePrintReady =
    nextStage === AssetStage.PRINT_READY &&
    existing.stage !== AssetStage.PRINT_READY
  const becameLocked =
    nextStage === AssetStage.LOCKED && existing.stage !== AssetStage.LOCKED
  const unlocked =
    existing.stage === AssetStage.LOCKED && nextStage !== AssetStage.LOCKED

  const actionName = becameLocked
    ? "ASSET_LOCKED"
    : unlocked
      ? "ASSET_UNLOCKED"
      : becamePrintReady
        ? "ASSET_PROMOTED_PRINT_READY"
        : "ASSET_UPDATED"

  await prisma.$transaction([
    prisma.eventAsset.update({
      where: { id: existing.id },
      data: {
        ...(params.input.title !== undefined
          ? { title: params.input.title }
          : {}),
        ...(params.input.assetType !== undefined
          ? { assetType: params.input.assetType }
          : {}),
        stage: nextStage,
        ...(params.input.versionLabel !== undefined
          ? { versionLabel: params.input.versionLabel }
          : {}),
        stagingUrl: nextStagingUrl,
        finalUrl: nextFinalUrl,
        ...(params.input.specs !== undefined
          ? { specs: params.input.specs?.trim() || null }
          : {}),
        ...(params.input.notes !== undefined
          ? { notes: params.input.notes?.trim() || null }
          : {}),
        linkedTaskId: nextLinkedTaskId,
        inventoryItemId: nextInventoryItemId,
        ownerUserId: nextOwnerUserId,
        ...(becamePrintReady || becameLocked
          ? {
              approvedByUserId: existing.approvedByUserId ?? params.actor.id,
              approvedAt: existing.approvedAt ?? now,
            }
          : {}),
        ...(becameLocked
          ? { lockedByUserId: params.actor.id, lockedAt: now }
          : {}),
        ...(unlocked ? { lockedByUserId: null, lockedAt: null } : {}),
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: actionName,
        metadata: {
          eventId: params.eventId,
          assetId: existing.id,
          title: params.input.title ?? existing.title,
          fromStage: existing.stage,
          toStage: nextStage,
        },
      },
    }),
  ])

  return getEventWorkflowWorkspace(params)
}

export async function deleteEventAsset(params: {
  actor: AuthUser
  eventId: string
  assetId: string
}) {
  const ctx = await loadEventAuthContext(params)
  if (!ctx.canManageAssets) {
    throw new HttpError(403, "Missing permission to remove event assets.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.eventAsset.findFirst({
    where: { id: params.assetId, eventId: params.eventId },
    select: { id: true, title: true, stage: true },
  })
  if (!existing) {
    throw new HttpError(404, "Event asset not found.")
  }
  if (existing.stage === AssetStage.LOCKED) {
    throw new HttpError(
      409,
      "Locked assets cannot be deleted. Unlock the asset with docs:approve_lock first.",
    )
  }

  await prisma.$transaction([
    prisma.eventAsset.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "ASSET_DELETED",
        metadata: {
          eventId: params.eventId,
          assetId: existing.id,
          title: existing.title,
        },
      },
    }),
  ])

  return getEventWorkflowWorkspace(params)
}
