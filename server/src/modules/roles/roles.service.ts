import { z } from "zod"
import { BaseRole, type Prisma } from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import {
  isAssignablePermission,
  PERMISSION_CATALOG,
  type PermissionKey,
} from "./permissions.js"

const rolePermissionsInputSchema = z
  .array(z.string().trim().min(1))
  .default([])
  .superRefine((keys, ctx) => {
    for (let i = 0; i < keys.length; i += 1) {
      if (!isAssignablePermission(keys[i])) {
        ctx.addIssue({
          code: "custom",
          path: [i],
          message: `Permission "${keys[i]}" cannot be assigned to custom roles.`,
        })
      }
    }
  })

export const createRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Role name must be at least 2 characters.")
    .max(60, "Role name must be 60 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(240, "Description must be 240 characters or fewer.")
    .optional()
    .nullable(),
  permissions: rolePermissionsInputSchema,
})

export const updateRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Role name must be at least 2 characters.")
    .max(60, "Role name must be 60 characters or fewer.")
    .optional(),
  description: z
    .string()
    .trim()
    .max(240, "Description must be 240 characters or fewer.")
    .optional()
    .nullable(),
  permissions: rolePermissionsInputSchema.optional(),
})

export const assignMemberRolesSchema = z.object({
  roleIds: z.array(z.string().trim().min(1)).max(50),
})

export interface RoleRecord {
  id: string
  slug: string
  name: string
  description: string | null
  permissions: PermissionKey[]
  memberCount: number
  createdAt: string
  updatedAt: string
}

const roleInclude = {
  permissions: {
    select: { permissionKey: true },
    orderBy: { permissionKey: "asc" as const },
  },
  _count: {
    select: { userRoles: true },
  },
} satisfies Prisma.RoleInclude

type RoleWithCounts = Prisma.RoleGetPayload<{ include: typeof roleInclude }>

function serializeRole(role: RoleWithCounts): RoleRecord {
  return {
    id: role.id,
    slug: role.slug,
    name: role.name,
    description: role.description,
    permissions: role.permissions
      .map((item) => item.permissionKey)
      .filter(isAssignablePermission),
    memberCount: role._count.userRoles,
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
  }
}

export function slugifyRoleName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return slug
}

function normalizeDescription(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function dedupePermissions(keys: string[]): PermissionKey[] {
  return Array.from(new Set(keys)).filter(isAssignablePermission).sort()
}

export async function listRoles() {
  const prisma = requirePrismaClient()
  const roles = await prisma.role.findMany({
    include: roleInclude,
    orderBy: { name: "asc" },
  })

  return {
    roles: roles.map(serializeRole),
    permissionCatalog: PERMISSION_CATALOG,
  }
}

export async function createRole(params: {
  actor: AuthUser
  input: z.infer<typeof createRoleSchema>
}): Promise<RoleRecord> {
  const name = params.input.name.trim()
  const slug = slugifyRoleName(name)
  if (slug.length < 2) {
    throw new HttpError(
      400,
      "Role name must contain at least 2 alphanumeric characters.",
    )
  }

  const permissions = dedupePermissions(params.input.permissions)
  const prisma = requirePrismaClient()

  const conflict = await prisma.role.findFirst({
    where: {
      OR: [{ slug }, { name: { equals: name, mode: "insensitive" } }],
    },
  })
  if (conflict) {
    throw new HttpError(409, `Role "${name}" already exists.`)
  }

  const created = await prisma.$transaction(async (tx) => {
    const role = await tx.role.create({
      data: {
        name,
        slug,
        description: normalizeDescription(params.input.description),
        createdByUserId: params.actor.id,
        permissions: {
          create: permissions.map((permissionKey) => ({ permissionKey })),
        },
      },
      include: roleInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "ROLE_CREATED",
        metadata: {
          roleId: role.id,
          name: role.name,
          slug: role.slug,
          permissions,
        },
      },
    })

    return role
  })

  return serializeRole(created)
}

export async function updateRole(params: {
  actor: AuthUser
  roleId: string
  input: z.infer<typeof updateRoleSchema>
}): Promise<RoleRecord> {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.role.findUnique({
      where: { id: params.roleId },
      include: roleInclude,
    })
    if (!existing) {
      throw new HttpError(404, "Role not found.")
    }

    let nextName = existing.name
    let nextSlug = existing.slug

    if (params.input.name !== undefined) {
      nextName = params.input.name.trim()
      nextSlug = slugifyRoleName(nextName)
      if (nextSlug.length < 2) {
        throw new HttpError(
          400,
          "Role name must contain at least 2 alphanumeric characters.",
        )
      }

      const conflict = await tx.role.findFirst({
        where: {
          id: { not: existing.id },
          OR: [
            { slug: nextSlug },
            { name: { equals: nextName, mode: "insensitive" } },
          ],
        },
      })
      if (conflict) {
        throw new HttpError(409, `Role "${nextName}" already exists.`)
      }
    }

    const nextPermissions =
      params.input.permissions !== undefined
        ? dedupePermissions(params.input.permissions)
        : undefined

    if (nextPermissions !== undefined) {
      await tx.rolePermission.deleteMany({ where: { roleId: existing.id } })
      if (nextPermissions.length > 0) {
        await tx.rolePermission.createMany({
          data: nextPermissions.map((permissionKey) => ({
            roleId: existing.id,
            permissionKey,
          })),
        })
      }
    }

    const saved = await tx.role.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        slug: nextSlug,
        ...(params.input.description !== undefined
          ? { description: normalizeDescription(params.input.description) }
          : {}),
      },
      include: roleInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "ROLE_UPDATED",
        metadata: {
          roleId: saved.id,
          name: saved.name,
          permissions: saved.permissions.map((p) => p.permissionKey),
        },
      },
    })

    return saved
  })

  return serializeRole(updated)
}

export async function deleteRole(params: {
  actor: AuthUser
  roleId: string
}): Promise<void> {
  const prisma = requirePrismaClient()

  await prisma.$transaction(async (tx) => {
    const existing = await tx.role.findUnique({
      where: { id: params.roleId },
      include: { _count: { select: { userRoles: true } } },
    })
    if (!existing) {
      throw new HttpError(404, "Role not found.")
    }

    await tx.role.delete({ where: { id: existing.id } })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "ROLE_DELETED",
        metadata: {
          roleId: existing.id,
          name: existing.name,
          affectedMembers: existing._count.userRoles,
        },
      },
    })
  })
}

export async function assignRolesToMember(params: {
  actor: AuthUser
  targetUserId: string
  roleIds: string[]
}) {
  const uniqueRoleIds = Array.from(new Set(params.roleIds))
  const prisma = requirePrismaClient()

  const result = await prisma.$transaction(async (tx) => {
    const targetUser = await tx.user.findUnique({
      where: { id: params.targetUserId },
      include: {
        userRoles: {
          include: {
            role: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    })

    if (!targetUser) {
      throw new HttpError(404, "Member not found.")
    }

    if (
      targetUser.baseRole === BaseRole.SUPER_ADMIN &&
      params.actor.baseRole !== BaseRole.SUPER_ADMIN
    ) {
      throw new HttpError(
        403,
        "Only a Super Admin can modify roles for a Super Admin.",
      )
    }

    const validRoles =
      uniqueRoleIds.length > 0
        ? await tx.role.findMany({
            where: { id: { in: uniqueRoleIds } },
            select: { id: true, name: true, slug: true },
            orderBy: { name: "asc" },
          })
        : []

    if (validRoles.length !== uniqueRoleIds.length) {
      throw new HttpError(400, "One or more selected roles no longer exist.")
    }

    const previousIds = new Set(targetUser.userRoles.map((ur) => ur.roleId))
    const nextIds = new Set(uniqueRoleIds)

    const toRemove = targetUser.userRoles.filter(
      (ur) => !nextIds.has(ur.roleId),
    )
    const toAdd = validRoles.filter((role) => !previousIds.has(role.id))

    if (toRemove.length > 0) {
      await tx.userRole.deleteMany({
        where: {
          userId: targetUser.id,
          roleId: { in: toRemove.map((ur) => ur.roleId) },
        },
      })
    }

    if (toAdd.length > 0) {
      await tx.userRole.createMany({
        data: toAdd.map((role) => ({
          userId: targetUser.id,
          roleId: role.id,
          assignedByUserId: params.actor.id,
        })),
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: targetUser.id,
        action: "MEMBER_ROLES_UPDATED",
        metadata: {
          addedRoles: toAdd.map((r) => r.name),
          removedRoles: toRemove.map((ur) => ur.role.name),
          currentRoles: validRoles.map((r) => r.name),
        },
      },
    })

    return validRoles
  })

  return result
}
