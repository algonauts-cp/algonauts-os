import crypto from "node:crypto"
import { OAuth2Client } from "google-auth-library"
import { env } from "../../config/env.js"
import {
  BaseRole,
  type DepartmentMemberRole,
  type Prisma,
  type SlackWorkspaceKind,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import {
  hasFullLeadershipPermissions,
  isTopAdminRole,
  type PermissionKey,
  resolveEffectivePermissions,
} from "../roles/permissions.js"

export const SESSION_COOKIE_NAME = "algonauts_session"

const oauthClient = new OAuth2Client()

export interface AssignedRoleSummary {
  id: string
  slug: string
  name: string
}

export interface UserDepartmentSummary {
  id: string
  slug: string
  name: string
  role: DepartmentMemberRole
}

export interface MemberSlackIdentitySummary {
  id: string
  workspaceId: string
  workspaceName: string
  workspaceKind: SlackWorkspaceKind
  slackUserId: string
  slackHandle: string | null
  canDm: boolean
}

export interface AuthUser {
  id: string
  name: string
  email: string
  avatarUrl: string | null
  baseRole: BaseRole
  isAdmin: boolean
  allowPersonalEmail: boolean
  isActive: boolean
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  leetcodeHandle: string | null
  codechefHandle: string | null
  atcoderHandle: string | null
  githubHandle: string | null
  linkedinUrl: string | null
  lastLoginAt: string | null
  roles: AssignedRoleSummary[]
  permissions: PermissionKey[]
  departments: UserDepartmentSummary[]
  slackIdentities: MemberSlackIdentitySummary[]
}

export const userWithRolesInclude = {
  userRoles: {
    include: {
      role: {
        include: {
          permissions: {
            select: { permissionKey: true },
          },
        },
      },
    },
    orderBy: {
      role: { name: "asc" as const },
    },
  },
  departmentMemberships: {
    include: {
      department: {
        select: {
          id: true,
          slug: true,
          name: true,
          isActive: true,
        },
      },
    },
    orderBy: {
      department: { name: "asc" as const },
    },
  },
  slackIdentities: {
    include: {
      workspace: {
        select: {
          id: true,
          name: true,
          kind: true,
          isActive: true,
          botTokenEnc: true,
        },
      },
    },
    orderBy: {
      workspace: { name: "asc" as const },
    },
  },
} satisfies Prisma.UserInclude

export type UserWithRoles = Prisma.UserGetPayload<{
  include: typeof userWithRolesInclude
}>

export const AuthHttpError = HttpError

export function isAdminRole(role: BaseRole): boolean {
  return isTopAdminRole(role)
}

export function serializeAuthUser(user: UserWithRoles): AuthUser {
  const roles: AssignedRoleSummary[] = user.userRoles.map((entry) => ({
    id: entry.role.id,
    slug: entry.role.slug,
    name: entry.role.name,
  }))
  const rawPermissions = user.userRoles.flatMap((entry) =>
    entry.role.permissions.map((perm) => perm.permissionKey),
  )
  const departments: UserDepartmentSummary[] = user.departmentMemberships
    .filter((entry) => entry.department.isActive)
    .map((entry) => ({
      id: entry.department.id,
      slug: entry.department.slug,
      name: entry.department.name,
      role: entry.role,
    }))
  const slackIdentities: MemberSlackIdentitySummary[] = user.slackIdentities
    .filter((entry) => entry.workspace.isActive)
    .map((entry) => ({
      id: entry.id,
      workspaceId: entry.workspaceId,
      workspaceName: entry.workspace.name,
      workspaceKind: entry.workspace.kind,
      slackUserId: entry.slackUserId,
      slackHandle: entry.slackHandle,
      canDm: Boolean(entry.workspace.botTokenEnc),
    }))

  const permissions = resolveEffectivePermissions(user.baseRole, rawPermissions)

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    baseRole: user.baseRole,
    isAdmin:
      isTopAdminRole(user.baseRole) ||
      hasFullLeadershipPermissions(permissions),
    allowPersonalEmail: user.allowPersonalEmail,
    isActive: user.isActive,
    graduationYear: user.graduationYear,
    batch: user.batch,
    cfHandle: user.cfHandle,
    leetcodeHandle: user.leetcodeHandle,
    codechefHandle: user.codechefHandle,
    atcoderHandle: user.atcoderHandle,
    githubHandle: user.githubHandle,
    linkedinUrl: user.linkedinUrl,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    roles,
    permissions,
    departments,
    slackIdentities,
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex")
}

export function getSessionCookieOptions(expiresAt?: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.NODE_ENV === "production",
    path: "/",
    ...(expiresAt ? { expires: expiresAt } : {}),
  }
}

async function logDeniedLogin(params: {
  targetUserId?: string
  email: string
  reason: string
}) {
  const prisma = requirePrismaClient()
  await prisma.auditLog.create({
    data: {
      targetUserId: params.targetUserId ?? null,
      action: "AUTH_LOGIN_DENIED",
      metadata: {
        email: params.email,
        reason: params.reason,
      },
    },
  })
}

export async function verifyGoogleLogin(params: {
  idToken: string
  userAgent?: string
  ipAddress?: string
}): Promise<{ rawToken: string; expiresAt: Date; user: AuthUser }> {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new HttpError(
      503,
      "Google OAuth is not configured on the server yet.",
    )
  }

  let payload
  try {
    const ticket = await oauthClient.verifyIdToken({
      idToken: params.idToken,
      audience: env.GOOGLE_CLIENT_ID,
    })
    payload = ticket.getPayload()
  } catch {
    throw new HttpError(401, "Invalid or expired Google credential.")
  }

  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new HttpError(
      401,
      "Google account must have a verified email address.",
    )
  }

  const email = payload.email.trim().toLowerCase()
  const googleSub = payload.sub
  const prisma = requirePrismaClient()

  const user = await prisma.user.findUnique({ where: { email } })

  if (!user) {
    await logDeniedLogin({ email, reason: "NOT_PROVISIONED" })
    throw new HttpError(
      403,
      "This account has not been provisioned by an Algonauts administrator.",
    )
  }

  if (!user.isActive) {
    await logDeniedLogin({
      targetUserId: user.id,
      email,
      reason: "DEACTIVATED",
    })
    throw new HttpError(
      403,
      "This account is currently deactivated. Contact a Super Admin.",
    )
  }

  const collegeSuffix = `@${env.ALLOWED_GOOGLE_DOMAIN}`
  const isCollegeDomain = email.endsWith(collegeSuffix)
  if (!isCollegeDomain && !user.allowPersonalEmail) {
    await logDeniedLogin({
      targetUserId: user.id,
      email,
      reason: "DOMAIN_NOT_ALLOWED",
    })
    throw new HttpError(
      403,
      `Sign-in is restricted to @${env.ALLOWED_GOOGLE_DOMAIN} accounts.`,
    )
  }

  if (user.googleSub && user.googleSub !== googleSub) {
    await logDeniedLogin({
      targetUserId: user.id,
      email,
      reason: "SUB_MISMATCH",
    })
    throw new HttpError(
      403,
      "Google identity mismatch for this provisioned account.",
    )
  }

  const rawToken = crypto.randomBytes(32).toString("hex")
  const tokenHash = hashSessionToken(rawToken)
  const expiresAt = new Date(
    Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
  )

  const updatedUser = await prisma.$transaction(async (tx) => {
    const savedUser = await tx.user.update({
      where: { id: user.id },
      data: {
        googleSub: user.googleSub ?? googleSub,
        avatarUrl: payload.picture ?? user.avatarUrl,
        lastLoginAt: new Date(),
      },
      include: userWithRolesInclude,
    })

    await tx.session.create({
      data: {
        userId: savedUser.id,
        tokenHash,
        expiresAt,
        userAgent: params.userAgent ?? null,
        ipAddress: params.ipAddress ?? null,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: savedUser.id,
        targetUserId: savedUser.id,
        action: "AUTH_LOGIN_SUCCESS",
        metadata: {
          email: savedUser.email,
        },
      },
    })

    return savedUser
  })

  return {
    rawToken,
    expiresAt,
    user: serializeAuthUser(updatedUser),
  }
}

export async function getSessionContext(
  rawToken: string,
): Promise<{ sessionId: string; user: AuthUser } | null> {
  if (!rawToken) {
    return null
  }

  const prisma = requirePrismaClient()
  const tokenHash = hashSessionToken(rawToken)
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: userWithRolesInclude,
      },
    },
  })

  if (!session) {
    return null
  }

  if (session.expiresAt <= new Date() || !session.user.isActive) {
    await prisma.session.deleteMany({ where: { id: session.id } })
    return null
  }

  return {
    sessionId: session.id,
    user: serializeAuthUser(session.user),
  }
}

export async function revokeSessionToken(rawToken: string): Promise<void> {
  if (!rawToken) {
    return
  }

  const prisma = requirePrismaClient()
  const tokenHash = hashSessionToken(rawToken)

  await prisma.$transaction(async (tx) => {
    const session = await tx.session.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    })

    if (!session) {
      return
    }

    await tx.session.delete({ where: { id: session.id } })
    await tx.auditLog.create({
      data: {
        actorUserId: session.userId,
        targetUserId: session.userId,
        action: "AUTH_LOGOUT",
      },
    })
  })
}

export async function purgeExpiredSessions(): Promise<number> {
  const prisma = requirePrismaClient()
  const result = await prisma.session.deleteMany({
    where: {
      expiresAt: { lt: new Date() },
    },
  })
  return result.count
}
