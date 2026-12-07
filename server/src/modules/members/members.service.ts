import { z } from "zod"
import { env } from "../../config/env.js"
import { BaseRole, type Prisma } from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import {
  type AssignedRoleSummary,
  type AuthUser,
  isAdminRole,
  type MemberSlackIdentitySummary,
  type UserDepartmentSummary,
  type UserWithRoles,
  userWithRolesInclude,
} from "../auth/auth.service.js"
import {
  hasFullLeadershipPermissions,
  resolveEffectivePermissions,
} from "../roles/permissions.js"
import { parseCsvRows } from "./csv.js"

const ADMIN_ROLES: BaseRole[] = [BaseRole.SUPER_ADMIN]

const MIN_GRADUATION_YEAR = 2020
const MAX_GRADUATION_YEAR = 2040
const MAX_CSV_DATA_ROWS = 1000

const optionalHandleSchema = z
  .string()
  .trim()
  .max(64, "Handle must be 64 characters or fewer.")
  .refine((val) => !/\s/.test(val), "Handle cannot contain spaces.")
  .optional()
  .nullable()

const optionalLinkedinSchema = z
  .string()
  .trim()
  .max(255, "URL must be 255 characters or fewer.")
  .refine(
    (val) => {
      if (!val) {
        return true
      }
      try {
        const parsed = new URL(val)
        return parsed.protocol === "https:" || parsed.protocol === "http:"
      } catch {
        return false
      }
    },
    "Enter a valid http:// or https:// LinkedIn URL.",
  )
  .optional()
  .nullable()

const optionalBatchSchema = z
  .string()
  .trim()
  .max(40, "Batch must be 40 characters or fewer.")
  .optional()
  .nullable()

const optionalGraduationYearSchema = z
  .number()
  .int()
  .min(MIN_GRADUATION_YEAR, `Year must be at least ${MIN_GRADUATION_YEAR}.`)
  .max(MAX_GRADUATION_YEAR, `Year must be at most ${MAX_GRADUATION_YEAR}.`)
  .optional()
  .nullable()

export const createMemberSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  baseRole: z
    .enum([BaseRole.SUPER_ADMIN, BaseRole.MEMBER])
    .default(BaseRole.MEMBER),
  allowPersonalEmail: z.boolean().optional().default(false),
  graduationYear: optionalGraduationYearSchema,
  batch: optionalBatchSchema,
  cfHandle: optionalHandleSchema,
})

export const updateMemberSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(100)
    .optional(),
  baseRole: z.enum([BaseRole.SUPER_ADMIN, BaseRole.MEMBER]).optional(),
  allowPersonalEmail: z.boolean().optional(),
  graduationYear: optionalGraduationYearSchema,
  batch: optionalBatchSchema,
  cfHandle: optionalHandleSchema,
  leetcodeHandle: optionalHandleSchema,
  codechefHandle: optionalHandleSchema,
  atcoderHandle: optionalHandleSchema,
  githubHandle: optionalHandleSchema,
  linkedinUrl: optionalLinkedinSchema,
})

export const updateSelfProfileSchema = z.object({
  cfHandle: optionalHandleSchema,
  leetcodeHandle: optionalHandleSchema,
  codechefHandle: optionalHandleSchema,
  atcoderHandle: optionalHandleSchema,
  githubHandle: optionalHandleSchema,
  linkedinUrl: optionalLinkedinSchema,
})

export const updateMemberStatusSchema = z.object({
  isActive: z.boolean(),
})

export const csvImportSchema = z.object({
  csvText: z.string().trim().min(1, "CSV content is required."),
})

export interface MemberRecord {
  id: string
  name: string
  email: string
  avatarUrl: string | null
  baseRole: BaseRole
  isAdmin: boolean
  isActive: boolean
  allowPersonalEmail: boolean
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  leetcodeHandle: string | null
  codechefHandle: string | null
  atcoderHandle: string | null
  githubHandle: string | null
  linkedinUrl: string | null
  lastLoginAt: string | null
  createdAt: string
  roles: AssignedRoleSummary[]
  departments: UserDepartmentSummary[]
  slackIdentities: MemberSlackIdentitySummary[]
}

export interface DirectoryResponse {
  members: MemberRecord[]
  stats: {
    activeCount: number
    inactiveCount: number
    adminCount: number
  }
  filters: {
    graduationYears: number[]
    batches: string[]
  }
}

export interface CsvPreviewRow {
  rowNumber: number
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  baseRole: BaseRole
  status: "valid" | "duplicate_existing" | "invalid"
  reason?: string
}

export interface CsvPreviewResult {
  rows: CsvPreviewRow[]
  summary: {
    total: number
    valid: number
    duplicateExisting: number
    invalid: number
  }
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizeHandle(value: string | null | undefined): string | null {
  const normalized = normalizeOptionalText(value)
  if (!normalized) {
    return null
  }
  return normalized.startsWith("@") ? normalized.slice(1) : normalized
}

export function serializeMember(user: UserWithRoles): MemberRecord {
  const effectivePermissions = resolveEffectivePermissions(
    user.baseRole,
    user.userRoles.flatMap((entry) =>
      entry.role.permissions.map((perm) => perm.permissionKey),
    ),
  )
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    baseRole: user.baseRole,
    isAdmin:
      isAdminRole(user.baseRole) ||
      hasFullLeadershipPermissions(effectivePermissions),
    isActive: user.isActive,
    allowPersonalEmail: user.allowPersonalEmail,
    graduationYear: user.graduationYear,
    batch: user.batch,
    cfHandle: user.cfHandle,
    leetcodeHandle: user.leetcodeHandle,
    codechefHandle: user.codechefHandle,
    atcoderHandle: user.atcoderHandle,
    githubHandle: user.githubHandle,
    linkedinUrl: user.linkedinUrl,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    roles: user.userRoles.map((entry) => ({
      id: entry.role.id,
      slug: entry.role.slug,
      name: entry.role.name,
    })),
    departments: user.departmentMemberships
      .filter((entry) => entry.department.isActive)
      .map((entry) => ({
        id: entry.department.id,
        slug: entry.department.slug,
        name: entry.department.name,
        role: entry.role,
      })),
    slackIdentities: user.slackIdentities
      .filter((entry) => entry.workspace.isActive)
      .map((entry) => ({
        id: entry.id,
        workspaceId: entry.workspaceId,
        workspaceName: entry.workspace.name,
        workspaceKind: entry.workspace.kind,
        slackUserId: entry.slackUserId,
        slackHandle: entry.slackHandle,
        canDm: Boolean(entry.workspace.botTokenEnc),
      })),
  }
}

function assertDomainPolicy(params: {
  email: string
  allowPersonalEmail: boolean
  actor: AuthUser
}) {
  const collegeSuffix = `@${env.ALLOWED_GOOGLE_DOMAIN}`
  const isCollegeEmail = params.email.endsWith(collegeSuffix)

  if (!isCollegeEmail && !params.allowPersonalEmail) {
    throw new HttpError(
      400,
      `Member emails must end with @${env.ALLOWED_GOOGLE_DOMAIN}.`,
    )
  }

  if (
    params.allowPersonalEmail &&
    params.actor.baseRole !== BaseRole.SUPER_ADMIN
  ) {
    throw new HttpError(
      403,
      "Only a Super Admin can enable a personal email exception.",
    )
  }
}

function assertRoleAssignmentAllowed(actor: AuthUser, targetRole: BaseRole) {
  if (
    targetRole === BaseRole.SUPER_ADMIN &&
    actor.baseRole !== BaseRole.SUPER_ADMIN
  ) {
    throw new HttpError(
      403,
      "Only a Super Admin can assign the Super Admin role.",
    )
  }
}

function assertCanManageTargetMember(actor: AuthUser, targetRole: BaseRole) {
  if (
    targetRole === BaseRole.SUPER_ADMIN &&
    actor.baseRole !== BaseRole.SUPER_ADMIN
  ) {
    throw new HttpError(403, "Only a Super Admin can modify a Super Admin.")
  }
}

async function countOtherActiveAdmins(
  tx: Prisma.TransactionClient,
  excludedUserId: string,
): Promise<number> {
  return tx.user.count({
    where: {
      id: { not: excludedUserId },
      isActive: true,
      baseRole: { in: ADMIN_ROLES },
    },
  })
}

export async function listMembers(params: {
  actor: AuthUser
  search?: string
  graduationYear?: number
  batch?: string
  baseRole?: BaseRole
  status?: "active" | "inactive" | "all"
  limit?: number
  cursor?: string
}): Promise<DirectoryResponse & { nextCursor: string | null }> {
  const prisma = requirePrismaClient()
  const canManageRoster =
    params.actor.isAdmin || params.actor.permissions.includes("members:manage")

  const effectiveStatus = canManageRoster
    ? (params.status ?? "active")
    : "active"

  const where: Prisma.UserWhereInput = {}

  if (effectiveStatus === "active") {
    where.isActive = true
  } else if (effectiveStatus === "inactive") {
    where.isActive = false
  }

  if (params.graduationYear !== undefined) {
    where.graduationYear = params.graduationYear
  }

  if (params.batch) {
    where.batch = params.batch
  }

  if (params.baseRole) {
    where.baseRole = params.baseRole
  }

  if (params.search) {
    const query = params.search.trim()
    if (query.length > 0) {
      where.OR = [
        { name: { contains: query, mode: "insensitive" } },
        { email: { contains: query, mode: "insensitive" } },
        { cfHandle: { contains: query, mode: "insensitive" } },
      ]
    }
  }

  const effectiveLimit = params.limit
  const [membersRaw, activeCount, inactiveCount, adminCount, filterRows] =
    await Promise.all([
      prisma.user.findMany({
        where,
        include: userWithRolesInclude,
        orderBy: [{ isActive: "desc" }, { name: "asc" }, { id: "asc" }],
        ...(effectiveLimit !== undefined ? { take: effectiveLimit + 1 } : {}),
        ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      }),
      prisma.user.count({ where: { isActive: true } }),
      canManageRoster
        ? prisma.user.count({ where: { isActive: false } })
        : Promise.resolve(0),
      prisma.user.count({
        where: { isActive: true, baseRole: { in: ADMIN_ROLES } },
      }),
      prisma.user.findMany({
        where: canManageRoster ? {} : { isActive: true },
        select: { graduationYear: true, batch: true },
        distinct: ["graduationYear", "batch"],
      }),
    ])

  const hasMore =
    effectiveLimit !== undefined && membersRaw.length > effectiveLimit
  const members = hasMore ? membersRaw.slice(0, effectiveLimit) : membersRaw
  const nextCursor = hasMore ? members[members.length - 1]?.id ?? null : null

  const graduationYears = Array.from(
    new Set(
      filterRows
        .map((row) => row.graduationYear)
        .filter((year): year is number => typeof year === "number"),
    ),
  ).sort((a, b) => a - b)

  const batches = Array.from(
    new Set(
      filterRows
        .map((row) => row.batch)
        .filter((batch): batch is string => Boolean(batch)),
    ),
  ).sort((a, b) => a.localeCompare(b))

  return {
    members: members.map(serializeMember),
    nextCursor,
    stats: {
      activeCount,
      inactiveCount,
      adminCount,
    },
    filters: {
      graduationYears,
      batches,
    },
  }
}

export async function updateSelfProfile(params: {
  actor: AuthUser
  input: z.infer<typeof updateSelfProfileSchema>
}): Promise<MemberRecord> {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: params.actor.id },
      data: {
        ...(params.input.cfHandle !== undefined
          ? { cfHandle: normalizeHandle(params.input.cfHandle) }
          : {}),
        ...(params.input.leetcodeHandle !== undefined
          ? { leetcodeHandle: normalizeHandle(params.input.leetcodeHandle) }
          : {}),
        ...(params.input.codechefHandle !== undefined
          ? { codechefHandle: normalizeHandle(params.input.codechefHandle) }
          : {}),
        ...(params.input.atcoderHandle !== undefined
          ? { atcoderHandle: normalizeHandle(params.input.atcoderHandle) }
          : {}),
        ...(params.input.githubHandle !== undefined
          ? { githubHandle: normalizeHandle(params.input.githubHandle) }
          : {}),
        ...(params.input.linkedinUrl !== undefined
          ? { linkedinUrl: normalizeOptionalText(params.input.linkedinUrl) }
          : {}),
      },
      include: userWithRolesInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: params.actor.id,
        action: "MEMBER_SELF_PROFILE_UPDATED",
      },
    })

    return user
  })

  return serializeMember(updated)
}

export async function createMember(params: {
  actor: AuthUser
  input: z.infer<typeof createMemberSchema>
}): Promise<MemberRecord> {
  const email = params.input.email.trim().toLowerCase()
  const allowPersonalEmail = params.input.allowPersonalEmail ?? false

  assertRoleAssignmentAllowed(params.actor, params.input.baseRole)
  assertDomainPolicy({
    email,
    allowPersonalEmail,
    actor: params.actor,
  })

  const prisma = requirePrismaClient()
  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    throw new HttpError(409, `A member with ${email} already exists.`)
  }

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: params.input.name.trim(),
        email,
        baseRole: params.input.baseRole,
        allowPersonalEmail,
        isActive: true,
        graduationYear: params.input.graduationYear ?? null,
        batch: normalizeOptionalText(params.input.batch),
        cfHandle: normalizeHandle(params.input.cfHandle),
      },
      include: userWithRolesInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: user.id,
        action: "MEMBER_CREATED",
        metadata: {
          email: user.email,
          baseRole: user.baseRole,
        },
      },
    })

    return user
  })

  return serializeMember(created)
}

export async function updateMember(params: {
  actor: AuthUser
  targetId: string
  input: z.infer<typeof updateMemberSchema>
}): Promise<MemberRecord> {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: params.targetId } })
    if (!target) {
      throw new HttpError(404, "Member not found.")
    }

    assertCanManageTargetMember(params.actor, target.baseRole)

    if (params.input.baseRole !== undefined) {
      assertRoleAssignmentAllowed(params.actor, params.input.baseRole)
    }

    if (params.input.allowPersonalEmail !== undefined) {
      if (params.actor.baseRole !== BaseRole.SUPER_ADMIN) {
        throw new HttpError(
          403,
          "Only a Super Admin can change personal email exemptions.",
        )
      }
      const collegeSuffix = `@${env.ALLOWED_GOOGLE_DOMAIN}`
      if (!target.email.endsWith(collegeSuffix) && !params.input.allowPersonalEmail) {
        throw new HttpError(
          400,
          `Cannot remove personal email exemption from non-@${env.ALLOWED_GOOGLE_DOMAIN} account.`,
        )
      }
    }

    const nextRole = params.input.baseRole ?? target.baseRole
    if (target.isActive && isAdminRole(target.baseRole) && !isAdminRole(nextRole)) {
      const remainingAdmins = await countOtherActiveAdmins(tx, target.id)
      if (remainingAdmins === 0) {
        throw new HttpError(
          400,
          "Cannot demote the last active administrator.",
        )
      }
    }

    const saved = await tx.user.update({
      where: { id: target.id },
      data: {
        ...(params.input.name !== undefined
          ? { name: params.input.name.trim() }
          : {}),
        ...(params.input.baseRole !== undefined
          ? { baseRole: params.input.baseRole }
          : {}),
        ...(params.input.allowPersonalEmail !== undefined
          ? { allowPersonalEmail: params.input.allowPersonalEmail }
          : {}),
        ...(params.input.graduationYear !== undefined
          ? { graduationYear: params.input.graduationYear }
          : {}),
        ...(params.input.batch !== undefined
          ? { batch: normalizeOptionalText(params.input.batch) }
          : {}),
        ...(params.input.cfHandle !== undefined
          ? { cfHandle: normalizeHandle(params.input.cfHandle) }
          : {}),
        ...(params.input.leetcodeHandle !== undefined
          ? { leetcodeHandle: normalizeHandle(params.input.leetcodeHandle) }
          : {}),
        ...(params.input.codechefHandle !== undefined
          ? { codechefHandle: normalizeHandle(params.input.codechefHandle) }
          : {}),
        ...(params.input.atcoderHandle !== undefined
          ? { atcoderHandle: normalizeHandle(params.input.atcoderHandle) }
          : {}),
        ...(params.input.githubHandle !== undefined
          ? { githubHandle: normalizeHandle(params.input.githubHandle) }
          : {}),
        ...(params.input.linkedinUrl !== undefined
          ? { linkedinUrl: normalizeOptionalText(params.input.linkedinUrl) }
          : {}),
      },
      include: userWithRolesInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: saved.id,
        action: "MEMBER_UPDATED",
        metadata: {
          baseRole: saved.baseRole,
        },
      },
    })

    return saved
  })

  return serializeMember(updated)
}

export async function updateMemberStatus(params: {
  actor: AuthUser
  targetId: string
  isActive: boolean
}): Promise<MemberRecord> {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: params.targetId } })
    if (!target) {
      throw new HttpError(404, "Member not found.")
    }

    if (target.id === params.actor.id && !params.isActive) {
      throw new HttpError(400, "You cannot deactivate your own account.")
    }

    assertCanManageTargetMember(params.actor, target.baseRole)

    if (!params.isActive && isAdminRole(target.baseRole)) {
      const remainingAdmins = await countOtherActiveAdmins(tx, target.id)
      if (remainingAdmins === 0) {
        throw new HttpError(
          400,
          "Cannot deactivate the last active administrator.",
        )
      }
    }

    const saved = await tx.user.update({
      where: { id: target.id },
      data: { isActive: params.isActive },
      include: userWithRolesInclude,
    })

    if (!params.isActive) {
      await tx.session.deleteMany({ where: { userId: saved.id } })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: saved.id,
        action: params.isActive ? "MEMBER_REACTIVATED" : "MEMBER_DEACTIVATED",
      },
    })

    return saved
  })

  return serializeMember(updated)
}

function normalizeHeaderKey(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "")
}

const ROLE_ALIAS_MAP: Record<string, BaseRole> = {
  standard: BaseRole.MEMBER,
  none: BaseRole.MEMBER,
  user: BaseRole.MEMBER,
  member: BaseRole.MEMBER,
  superadmin: BaseRole.SUPER_ADMIN,
}

export async function previewMemberCsvImport(params: {
  actor: AuthUser
  csvText: string
}): Promise<CsvPreviewResult> {
  const matrix = parseCsvRows(params.csvText)
  if (matrix.length < 2) {
    throw new HttpError(
      400,
      "CSV must contain a header row and at least one member row.",
    )
  }

  const headerKeys = matrix[0].map(normalizeHeaderKey)
  const nameIdx = headerKeys.findIndex((h) => h === "name" || h === "fullname")
  const emailIdx = headerKeys.findIndex(
    (h) => h === "email" || h === "gmail" || h === "emailaddress",
  )
  const gradYearIdx = headerKeys.findIndex(
    (h) => h === "graduationyear" || h === "gradyear" || h === "year",
  )
  const batchIdx = headerKeys.findIndex((h) => h === "batch")
  const cfIdx = headerKeys.findIndex(
    (h) => h === "cfhandle" || h === "cf" || h === "cfid" || h === "codeforces",
  )
  const roleIdx = headerKeys.findIndex(
    (h) => h === "baserole" || h === "role",
  )

  if (nameIdx === -1 || emailIdx === -1) {
    throw new HttpError(
      400,
      "CSV headers must include 'name' and 'email' columns.",
    )
  }

  const dataRows = matrix.slice(1)
  if (dataRows.length > MAX_CSV_DATA_ROWS) {
    throw new HttpError(
      400,
      `CSV import supports up to ${MAX_CSV_DATA_ROWS} rows per upload.`,
    )
  }

  const candidateEmails = Array.from(
    new Set(
      dataRows
        .map((row) => (row[emailIdx] ?? "").trim().toLowerCase())
        .filter((email) => email.length > 0),
    ),
  )

  const prisma = requirePrismaClient()
  const existingUsers =
    candidateEmails.length > 0
      ? await prisma.user.findMany({
          where: { email: { in: candidateEmails } },
          select: { email: true },
        })
      : []

  const existingSet = new Set(existingUsers.map((u) => u.email))
  const seenCsvEmails = new Set<string>()
  const collegeSuffix = `@${env.ALLOWED_GOOGLE_DOMAIN}`

  const rows: CsvPreviewRow[] = dataRows.map((cells, index) => {
    const rowNumber = index + 2
    const name = (cells[nameIdx] ?? "").trim()
    const email = (cells[emailIdx] ?? "").trim().toLowerCase()
    const rawGradYear = gradYearIdx >= 0 ? (cells[gradYearIdx] ?? "").trim() : ""
    const rawBatch = batchIdx >= 0 ? (cells[batchIdx] ?? "").trim() : ""
    const rawCf = cfIdx >= 0 ? (cells[cfIdx] ?? "").trim() : ""
    const rawRole = roleIdx >= 0 ? (cells[roleIdx] ?? "").trim() : ""

    let graduationYear: number | null = null
    if (rawGradYear) {
      const parsedYear = Number(rawGradYear)
      if (
        !Number.isInteger(parsedYear) ||
        parsedYear < MIN_GRADUATION_YEAR ||
        parsedYear > MAX_GRADUATION_YEAR
      ) {
        return {
          rowNumber,
          name,
          email,
          graduationYear: null,
          batch: normalizeOptionalText(rawBatch),
          cfHandle: normalizeHandle(rawCf),
          baseRole: BaseRole.MEMBER,
          status: "invalid",
          reason: `Invalid graduationYear "${rawGradYear}" (${MIN_GRADUATION_YEAR}-${MAX_GRADUATION_YEAR}).`,
        }
      }
      graduationYear = parsedYear
    }

    let baseRole: BaseRole = BaseRole.MEMBER
    if (rawRole) {
      const mapped = ROLE_ALIAS_MAP[normalizeHeaderKey(rawRole)]
      if (!mapped) {
        return {
          rowNumber,
          name,
          email,
          graduationYear,
          batch: normalizeOptionalText(rawBatch),
          cfHandle: normalizeHandle(rawCf),
          baseRole: BaseRole.MEMBER,
          status: "invalid",
          reason: `Unknown role "${rawRole}".`,
        }
      }
      baseRole = mapped
    }

    if (
      baseRole === BaseRole.SUPER_ADMIN &&
      params.actor.baseRole !== BaseRole.SUPER_ADMIN
    ) {
      return {
        rowNumber,
        name,
        email,
        graduationYear,
        batch: normalizeOptionalText(rawBatch),
        cfHandle: normalizeHandle(rawCf),
        baseRole,
        status: "invalid",
        reason: "Only a Super Admin can import SUPER_ADMIN accounts.",
      }
    }

    const emailCheck = z.string().email().safeParse(email)
    if (!emailCheck.success) {
      return {
        rowNumber,
        name,
        email,
        graduationYear,
        batch: normalizeOptionalText(rawBatch),
        cfHandle: normalizeHandle(rawCf),
        baseRole,
        status: "invalid",
        reason: "Invalid email format.",
      }
    }

    if (name.length < 2) {
      return {
        rowNumber,
        name,
        email,
        graduationYear,
        batch: normalizeOptionalText(rawBatch),
        cfHandle: normalizeHandle(rawCf),
        baseRole,
        status: "invalid",
        reason: "Name must be at least 2 characters.",
      }
    }

    if (!email.endsWith(collegeSuffix)) {
      return {
        rowNumber,
        name,
        email,
        graduationYear,
        batch: normalizeOptionalText(rawBatch),
        cfHandle: normalizeHandle(rawCf),
        baseRole,
        status: "invalid",
        reason: `Email must end with ${collegeSuffix}.`,
      }
    }

    if (seenCsvEmails.has(email)) {
      return {
        rowNumber,
        name,
        email,
        graduationYear,
        batch: normalizeOptionalText(rawBatch),
        cfHandle: normalizeHandle(rawCf),
        baseRole,
        status: "invalid",
        reason: "Duplicate email within this CSV.",
      }
    }
    seenCsvEmails.add(email)

    const cfHandle = normalizeHandle(rawCf)
    if (cfHandle && /\s/.test(cfHandle)) {
      return {
        rowNumber,
        name,
        email,
        graduationYear,
        batch: normalizeOptionalText(rawBatch),
        cfHandle,
        baseRole,
        status: "invalid",
        reason: "Codeforces handle cannot contain spaces.",
      }
    }

    if (existingSet.has(email)) {
      return {
        rowNumber,
        name,
        email,
        graduationYear,
        batch: normalizeOptionalText(rawBatch),
        cfHandle,
        baseRole,
        status: "duplicate_existing",
        reason: "Already provisioned in Algonauts OS.",
      }
    }

    return {
      rowNumber,
      name,
      email,
      graduationYear,
      batch: normalizeOptionalText(rawBatch),
      cfHandle,
      baseRole,
      status: "valid",
    }
  })

  const valid = rows.filter((row) => row.status === "valid").length
  const duplicateExisting = rows.filter(
    (row) => row.status === "duplicate_existing",
  ).length
  const invalid = rows.filter((row) => row.status === "invalid").length

  return {
    rows,
    summary: {
      total: rows.length,
      valid,
      duplicateExisting,
      invalid,
    },
  }
}

export async function commitMemberCsvImport(params: {
  actor: AuthUser
  csvText: string
}): Promise<{
  createdCount: number
  skippedCount: number
  invalidCount: number
  createdMembers: MemberRecord[]
}> {
  const preview = await previewMemberCsvImport(params)
  const validRows = preview.rows.filter((row) => row.status === "valid")

  if (validRows.length === 0) {
    throw new HttpError(400, "No valid new members found in CSV.")
  }

  const prisma = requirePrismaClient()

  const createdUsers = await prisma.$transaction(async (tx) => {
    const inserted: UserWithRoles[] = []
    for (const row of validRows) {
      const user = await tx.user.create({
        data: {
          name: row.name,
          email: row.email,
          baseRole: row.baseRole,
          allowPersonalEmail: false,
          isActive: true,
          graduationYear: row.graduationYear,
          batch: row.batch,
          cfHandle: row.cfHandle,
        },
        include: userWithRolesInclude,
      })
      inserted.push(user)
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "MEMBERS_BULK_IMPORTED",
        metadata: {
          createdCount: inserted.length,
          skippedCount: preview.summary.duplicateExisting,
          invalidCount: preview.summary.invalid,
        },
      },
    })

    return inserted
  })

  return {
    createdCount: createdUsers.length,
    skippedCount: preview.summary.duplicateExisting,
    invalidCount: preview.summary.invalid,
    createdMembers: createdUsers.map(serializeMember),
  }
}
