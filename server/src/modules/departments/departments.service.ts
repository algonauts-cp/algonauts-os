import { z } from "zod"
import {
  type BaseRole,
  DepartmentMemberRole,
  type Prisma,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import { slugifyLabel } from "../../lib/slug.js"
import type { AuthUser } from "../auth/auth.service.js"
import { notifyCoordinatorAuditChannels } from "../slack/slack.service.js"

const optionalTextSchema = z.string().trim().max(240).optional().nullable()

const optionalSlackChannelSchema = z
  .string()
  .trim()
  .max(80, "Channel hint must be 80 characters or fewer.")
  .refine((val) => !/\s/.test(val), "Channel hint cannot contain spaces.")
  .optional()
  .nullable()

export const createDepartmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Department name must be at least 2 characters.")
    .max(60, "Department name must be 60 characters or fewer."),
  description: optionalTextSchema,
  slackChannelHint: optionalSlackChannelSchema,
})

export const updateDepartmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Department name must be at least 2 characters.")
    .max(60, "Department name must be 60 characters or fewer.")
    .optional(),
  description: optionalTextSchema,
  slackChannelHint: optionalSlackChannelSchema,
  isActive: z.boolean().optional(),
})

export const addDepartmentMemberSchema = z.object({
  userId: z.string().trim().min(1, "Member is required."),
  role: z
    .enum([DepartmentMemberRole.IN_CHARGE, DepartmentMemberRole.JUNIOR])
    .default(DepartmentMemberRole.JUNIOR),
})

export const updateDepartmentMemberRoleSchema = z.object({
  role: z.enum([DepartmentMemberRole.IN_CHARGE, DepartmentMemberRole.JUNIOR]),
})

export interface DepartmentMemberRecord {
  id: string
  userId: string
  name: string
  email: string
  avatarUrl: string | null
  baseRole: BaseRole
  graduationYear: number | null
  batch: string | null
  role: DepartmentMemberRole
  canDmSlack: boolean
  addedAt: string
}

export interface DepartmentRecord {
  id: string
  slug: string
  name: string
  description: string | null
  slackChannelHint: string | null
  isActive: boolean
  canManageMembers: boolean
  inChargeCount: number
  juniorCount: number
  members: DepartmentMemberRecord[]
  createdAt: string
  updatedAt: string
}

export interface DepartmentCandidate {
  id: string
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
  baseRole: BaseRole
}

const departmentInclude = {
  members: {
    where: { user: { isActive: true } },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          baseRole: true,
          graduationYear: true,
          batch: true,
          slackIdentities: {
            where: {
              workspace: {
                isActive: true,
                botTokenEnc: { not: null },
              },
            },
            select: { id: true },
          },
        },
      },
    },
    orderBy: [{ role: "asc" as const }, { user: { name: "asc" as const } }],
  },
} satisfies Prisma.DepartmentInclude

type DepartmentWithMembers = Prisma.DepartmentGetPayload<{
  include: typeof departmentInclude
}>

function normalizeOptionalText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizeChannelHint(value: string | null | undefined): string | null {
  const normalized = normalizeOptionalText(value)
  if (!normalized) {
    return null
  }
  return normalized.startsWith("#") ? normalized : `#${normalized}`
}

function canActorManageDepartment(
  actor: AuthUser,
  dept: DepartmentWithMembers,
): boolean {
  if (actor.isAdmin) {
    return true
  }
  if (!dept.isActive || !actor.permissions.includes("team:manage_members")) {
    return false
  }
  return dept.members.some(
    (member) =>
      member.userId === actor.id &&
      member.role === DepartmentMemberRole.IN_CHARGE,
  )
}

function serializeDepartment(
  dept: DepartmentWithMembers,
  actor: AuthUser,
): DepartmentRecord {
  const inChargeCount = dept.members.filter(
    (m) => m.role === DepartmentMemberRole.IN_CHARGE,
  ).length
  const juniorCount = dept.members.length - inChargeCount

  return {
    id: dept.id,
    slug: dept.slug,
    name: dept.name,
    description: dept.description,
    slackChannelHint: dept.slackChannelHint,
    isActive: dept.isActive,
    canManageMembers: canActorManageDepartment(actor, dept),
    inChargeCount,
    juniorCount,
    members: dept.members.map((m) => ({
      id: m.id,
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      avatarUrl: m.user.avatarUrl,
      baseRole: m.user.baseRole,
      graduationYear: m.user.graduationYear,
      batch: m.user.batch,
      role: m.role,
      canDmSlack: m.user.slackIdentities.length > 0,
      addedAt: m.createdAt.toISOString(),
    })),
    createdAt: dept.createdAt.toISOString(),
    updatedAt: dept.updatedAt.toISOString(),
  }
}

export async function listDepartments(
  actor: AuthUser,
): Promise<{ departments: DepartmentRecord[] }> {
  const prisma = requirePrismaClient()

  const where: Prisma.DepartmentWhereInput = actor.isAdmin
    ? {}
    : actor.permissions.includes("view:departments")
      ? { isActive: true }
      : {
          isActive: true,
          members: {
            some: { userId: actor.id },
          },
        }

  const rows = await prisma.department.findMany({
    where,
    include: departmentInclude,
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  })

  return {
    departments: rows.map((dept) => serializeDepartment(dept, actor)),
  }
}

export async function listDepartmentCandidates(params: {
  actor: AuthUser
  departmentId: string
}): Promise<{ candidates: DepartmentCandidate[] }> {
  const prisma = requirePrismaClient()
  const dept = await prisma.department.findUnique({
    where: { id: params.departmentId },
    include: departmentInclude,
  })
  if (!dept) {
    throw new HttpError(404, "Department not found.")
  }

  if (!canActorManageDepartment(params.actor, dept)) {
    throw new HttpError(
      403,
      "You do not have permission to add members to this department.",
    )
  }

  const existingIds = dept.members.map((m) => m.userId)
  const candidates = await prisma.user.findMany({
    where: {
      isActive: true,
      ...(existingIds.length > 0 ? { id: { notIn: existingIds } } : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      graduationYear: true,
      batch: true,
      baseRole: true,
    },
    orderBy: { name: "asc" },
  })

  return { candidates }
}

export async function createDepartment(params: {
  actor: AuthUser
  input: z.infer<typeof createDepartmentSchema>
}): Promise<DepartmentRecord> {
  const name = params.input.name.trim()
  const slug = slugifyLabel(name)
  if (slug.length < 2) {
    throw new HttpError(
      400,
      "Department name must contain at least 2 alphanumeric characters.",
    )
  }

  const prisma = requirePrismaClient()
  const conflict = await prisma.department.findFirst({
    where: {
      OR: [{ slug }, { name: { equals: name, mode: "insensitive" } }],
    },
  })
  if (conflict) {
    throw new HttpError(409, `Department "${name}" already exists.`)
  }

  const created = await prisma.$transaction(async (tx) => {
    const dept = await tx.department.create({
      data: {
        name,
        slug,
        description: normalizeOptionalText(params.input.description),
        slackChannelHint: normalizeChannelHint(params.input.slackChannelHint),
        isActive: true,
        createdByUserId: params.actor.id,
      },
      include: departmentInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "DEPARTMENT_CREATED",
        metadata: {
          departmentId: dept.id,
          name: dept.name,
          slackChannelHint: dept.slackChannelHint,
        },
      },
    })

    return dept
  })

  return serializeDepartment(created, params.actor)
}

export async function updateDepartment(params: {
  actor: AuthUser
  departmentId: string
  input: z.infer<typeof updateDepartmentSchema>
}): Promise<DepartmentRecord> {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.department.findUnique({
      where: { id: params.departmentId },
    })
    if (!existing) {
      throw new HttpError(404, "Department not found.")
    }

    let nextName = existing.name
    let nextSlug = existing.slug

    if (params.input.name !== undefined) {
      nextName = params.input.name.trim()
      nextSlug = slugifyLabel(nextName)
      if (nextSlug.length < 2) {
        throw new HttpError(
          400,
          "Department name must contain at least 2 alphanumeric characters.",
        )
      }

      const conflict = await tx.department.findFirst({
        where: {
          id: { not: existing.id },
          OR: [
            { slug: nextSlug },
            { name: { equals: nextName, mode: "insensitive" } },
          ],
        },
      })
      if (conflict) {
        throw new HttpError(409, `Department "${nextName}" already exists.`)
      }
    }

    const saved = await tx.department.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        slug: nextSlug,
        ...(params.input.description !== undefined
          ? { description: normalizeOptionalText(params.input.description) }
          : {}),
        ...(params.input.slackChannelHint !== undefined
          ? {
              slackChannelHint: normalizeChannelHint(
                params.input.slackChannelHint,
              ),
            }
          : {}),
        ...(params.input.isActive !== undefined
          ? { isActive: params.input.isActive }
          : {}),
      },
      include: departmentInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "DEPARTMENT_UPDATED",
        metadata: {
          departmentId: saved.id,
          name: saved.name,
          isActive: saved.isActive,
        },
      },
    })

    return saved
  })

  return serializeDepartment(updated, params.actor)
}

export async function addDepartmentMember(params: {
  actor: AuthUser
  departmentId: string
  input: z.infer<typeof addDepartmentMemberSchema>
}): Promise<DepartmentRecord> {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const dept = await tx.department.findUnique({
      where: { id: params.departmentId },
      include: departmentInclude,
    })
    if (!dept) {
      throw new HttpError(404, "Department not found.")
    }
    if (!dept.isActive) {
      throw new HttpError(
        400,
        "Cannot add members to an archived department.",
      )
    }

    if (!canActorManageDepartment(params.actor, dept)) {
      throw new HttpError(
        403,
        "You do not have permission to add members to this department.",
      )
    }

    if (
      !params.actor.isAdmin &&
      params.input.role === DepartmentMemberRole.IN_CHARGE
    ) {
      throw new HttpError(
        403,
        "Only President or Coordinators can appoint a department In-charge.",
      )
    }

    const targetUser = await tx.user.findUnique({
      where: { id: params.input.userId },
      select: { id: true, name: true, email: true, isActive: true },
    })
    if (!targetUser) {
      throw new HttpError(404, "Selected club member not found.")
    }
    if (!targetUser.isActive) {
      throw new HttpError(
        400,
        "Cannot add a deactivated member to a department.",
      )
    }

    const existingMembership = await tx.departmentMember.findUnique({
      where: {
        departmentId_userId: {
          departmentId: dept.id,
          userId: targetUser.id,
        },
      },
    })
    if (existingMembership) {
      throw new HttpError(
        409,
        `${targetUser.name} is already a member of ${dept.name}.`,
      )
    }

    await tx.departmentMember.create({
      data: {
        departmentId: dept.id,
        userId: targetUser.id,
        role: params.input.role,
        addedByUserId: params.actor.id,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: targetUser.id,
        action: "DEPARTMENT_MEMBER_ADDED",
        metadata: {
          department: dept.name,
          memberRole: params.input.role,
          delegated: !params.actor.isAdmin,
        },
      },
    })

    const nextDept = await tx.department.findUniqueOrThrow({
      where: { id: dept.id },
      include: departmentInclude,
    })

    return { nextDept, deptName: dept.name, targetUser }
  })

  if (!params.actor.isAdmin) {
    void notifyCoordinatorAuditChannels({
      actorUserId: params.actor.id,
      targetUserId: updated.targetUser.id,
      title: `Delegated Team Change · ${updated.deptName}`,
      message: `*${params.actor.name}* added *${updated.targetUser.name}* (${updated.targetUser.email}) as *${params.input.role}* in *${updated.deptName}*.`,
    })
  }

  return serializeDepartment(updated.nextDept, params.actor)
}

export async function updateDepartmentMemberRole(params: {
  actor: AuthUser
  departmentId: string
  targetUserId: string
  role: DepartmentMemberRole
}): Promise<DepartmentRecord> {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const dept = await tx.department.findUnique({
      where: { id: params.departmentId },
    })
    if (!dept) {
      throw new HttpError(404, "Department not found.")
    }

    const membership = await tx.departmentMember.findUnique({
      where: {
        departmentId_userId: {
          departmentId: dept.id,
          userId: params.targetUserId,
        },
      },
    })
    if (!membership) {
      throw new HttpError(404, "Department membership not found.")
    }

    await tx.departmentMember.update({
      where: { id: membership.id },
      data: { role: params.role },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: params.targetUserId,
        action: "DEPARTMENT_MEMBER_ROLE_CHANGED",
        metadata: {
          department: dept.name,
          previousRole: membership.role,
          newRole: params.role,
        },
      },
    })

    return tx.department.findUniqueOrThrow({
      where: { id: dept.id },
      include: departmentInclude,
    })
  })

  return serializeDepartment(updated, params.actor)
}

export async function removeDepartmentMember(params: {
  actor: AuthUser
  departmentId: string
  targetUserId: string
}): Promise<DepartmentRecord> {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const dept = await tx.department.findUnique({
      where: { id: params.departmentId },
      include: departmentInclude,
    })
    if (!dept) {
      throw new HttpError(404, "Department not found.")
    }

    if (!canActorManageDepartment(params.actor, dept)) {
      throw new HttpError(
        403,
        "You do not have permission to remove members from this department.",
      )
    }

    const membership = await tx.departmentMember.findUnique({
      where: {
        departmentId_userId: {
          departmentId: dept.id,
          userId: params.targetUserId,
        },
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    })
    if (!membership) {
      throw new HttpError(404, "Department membership not found.")
    }

    if (
      !params.actor.isAdmin &&
      membership.role === DepartmentMemberRole.IN_CHARGE
    ) {
      throw new HttpError(
        403,
        "Only President or Coordinators can remove a department In-charge.",
      )
    }

    await tx.departmentMember.delete({ where: { id: membership.id } })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: params.targetUserId,
        action: "DEPARTMENT_MEMBER_REMOVED",
        metadata: {
          department: dept.name,
          previousRole: membership.role,
          delegated: !params.actor.isAdmin,
        },
      },
    })

    const nextDept = await tx.department.findUniqueOrThrow({
      where: { id: dept.id },
      include: departmentInclude,
    })

    return { nextDept, deptName: dept.name, targetUser: membership.user }
  })

  if (!params.actor.isAdmin) {
    void notifyCoordinatorAuditChannels({
      actorUserId: params.actor.id,
      targetUserId: updated.targetUser.id,
      title: `Delegated Team Change · ${updated.deptName}`,
      message: `*${params.actor.name}* removed *${updated.targetUser.name}* (${updated.targetUser.email}) from *${updated.deptName}*.`,
    })
  }

  return serializeDepartment(updated.nextDept, params.actor)
}
