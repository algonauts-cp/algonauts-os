import crypto from "node:crypto"
import { z } from "zod"
import {
  CertificateKind,
  CheckinStatus,
  type Prisma,
  SkillNodeProgressStatus,
  SkillSkipAttemptStatus,
} from "../../generated/prisma/client.js"
import { env } from "../../config/env.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import {
  canManageCurriculum,
  getAcademySkillTree,
} from "../academy/skill-tree.service.js"
import type { AuthUser } from "../auth/auth.service.js"
import { sendCertificateIssuedEmails } from "../mail/mail.service.js"

const CERTIFICATE_KIND_VALUES = [
  CertificateKind.PARTICIPATION,
  CertificateKind.MERIT_WINNER,
  CertificateKind.ORGANIZER_ROLE,
  CertificateKind.SKILL_TRACK,
] as const

const certificateRecipientSchema = z.object({
  name: z.string().trim().min(2, "Recipient name is required.").max(120),
  email: z.string().trim().email("Valid email is required.").max(160),
  roleTitle: z.string().trim().min(2).max(120).optional(),
  kind: z.enum(CERTIFICATE_KIND_VALUES).optional(),
})

export const issueEventCertificatesSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  roleTitle: z.string().trim().min(2).max(120).default("Participant"),
  kind: z.enum(CERTIFICATE_KIND_VALUES).default(CertificateKind.PARTICIPATION),
  signatoryName: z.string().trim().max(120).optional().nullable(),
  signatoryTitle: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  checkinIds: z.array(z.string().trim().min(1)).max(500).optional(),
  includeAllCheckedIn: z.boolean().optional().default(true),
  customRecipients: z.array(certificateRecipientSchema).max(200).optional().default([]),
  sendEmail: z.boolean().optional().default(false),
})

export const issueContestCertificatesSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  defaultRoleTitle: z.string().trim().min(2).max(120).default("Participant"),
  kind: z.enum(CERTIFICATE_KIND_VALUES).default(CertificateKind.PARTICIPATION),
  signatoryName: z.string().trim().max(120).optional().nullable(),
  signatoryTitle: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  participantUserIds: z.array(z.string().trim().min(1)).max(500).optional(),
  topRanksCount: z.number().int().min(1).max(20).optional().nullable(),
  customRecipients: z.array(certificateRecipientSchema).max(200).optional().default([]),
  sendEmail: z.boolean().optional().default(false),
})

export const issueStandaloneCertificatesSchema = z.object({
  title: z.string().trim().min(2, "Certificate citation title is required.").max(160),
  defaultRoleTitle: z.string().trim().min(2).max(120).default("Recipient"),
  kind: z.enum(CERTIFICATE_KIND_VALUES).default(CertificateKind.PARTICIPATION),
  signatoryName: z.string().trim().max(120).optional().nullable(),
  signatoryTitle: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  recipients: z.array(certificateRecipientSchema).min(1).max(200),
  sendEmail: z.boolean().optional().default(false),
})

export const revokeCertificateSchema = z.object({
  reason: z.string().trim().min(2, "Enter a revocation reason.").max(300),
})

function normalizeOptionalString(value?: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : null
}

function generateCertCode(): string {
  const token = crypto.randomBytes(4).toString("hex").toUpperCase()
  return `ALG-CERT-${token}`
}

const certificateInclude = {
  event: {
    select: {
      id: true,
      title: true,
      startsAt: true,
      venueSummary: true,
    },
  },
  contest: {
    select: {
      id: true,
      title: true,
      platform: true,
      startsAt: true,
    },
  },
  issuedBy: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.CertificateInclude

function serializeCertificate(
  row: Prisma.CertificateGetPayload<{ include: typeof certificateInclude }>,
  options?: { maskEmail?: boolean },
) {
  return {
    id: row.id,
    certCode: row.certCode,
    kind: row.kind,
    status: row.revokedAt ? ("REVOKED" as const) : ("VALID" as const),
    recipientName: row.recipientName,
    recipientEmail: options?.maskEmail ? null : row.recipientEmail,
    userId: options?.maskEmail ? null : row.userId,
    title: row.title,
    roleTitle: row.roleTitle,
    skillTrackKey: row.skillTrackKey,
    skillTrackLabel: row.skillTrackLabel,
    signatoryName: row.signatoryName,
    signatoryTitle: row.signatoryTitle,
    notes: row.notes,
    issuedAt: row.issuedAt.toISOString(),
    issuedBy: row.issuedBy,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    revokedReason: row.revokedReason,
    event: row.event
      ? {
          id: row.event.id,
          title: row.event.title,
          startsAt: row.event.startsAt.toISOString(),
          venueSummary: row.event.venueSummary,
        }
      : null,
    contest: row.contest
      ? {
          id: row.contest.id,
          title: row.contest.title,
          platform: row.contest.platform,
          startsAt: row.contest.startsAt.toISOString(),
        }
      : null,
  }
}

async function assertCanManageEventCertificates(params: {
  actor: AuthUser
  eventId: string
}) {
  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: params.eventId },
    select: {
      id: true,
      title: true,
      startsAt: true,
      venueSummary: true,
      leadUserId: true,
      roster: {
        select: { userId: true, isEventLead: true, temporaryRole: true },
      },
    },
  })
  if (!event) {
    throw new HttpError(404, "Event not found.")
  }

  const actorRoster =
    event.roster.find((r) => r.userId === params.actor.id) ?? null
  const isEventLead =
    event.leadUserId === params.actor.id || Boolean(actorRoster?.isEventLead)
  const isEventScopedAllowed =
    Boolean(actorRoster) &&
    (params.actor.permissions.includes("tasks:manage") ||
      params.actor.permissions.includes("events:manage_roles"))
  const allowed =
    params.actor.isAdmin ||
    isEventLead ||
    actorRoster?.temporaryRole === "REGISTRATION_DESK" ||
    params.actor.permissions.includes("events:create") ||
    params.actor.permissions.includes("forms:manage") ||
    isEventScopedAllowed

  if (!allowed) {
    throw new HttpError(
      403,
      "Event organizer or registration lead permission required to manage certificates.",
    )
  }

  return event
}

function assertCanManageContestCertificates(actor: AuthUser) {
  const allowed =
    actor.isAdmin || actor.permissions.includes("academy:manage_contests")
  if (!allowed) {
    throw new HttpError(
      403,
      "Contest organizer permission (academy:manage_contests) required to manage certificates.",
    )
  }
}

export function canIssueStandaloneCertificates(actor: AuthUser): boolean {
  return (
    actor.isAdmin ||
    actor.permissions.includes("events:create") ||
    actor.permissions.includes("academy:manage_contests") ||
    actor.permissions.includes("forms:manage")
  )
}

interface NormalizedRecipientTarget {
  name: string
  email: string
  userId?: string | null
  roleTitle: string
  kind: CertificateKind
}

async function issueCertificatesBatch(params: {
  actor: AuthUser
  eventId: string | null
  contestId: string | null
  title: string
  signatoryName?: string | null
  signatoryTitle?: string | null
  notes?: string | null
  targets: NormalizedRecipientTarget[]
  sendEmail: boolean
}) {
  if (params.targets.length === 0) {
    throw new HttpError(400, "Select or add at least one eligible recipient.")
  }

  if (
    params.sendEmail &&
    !params.actor.isAdmin &&
    !params.actor.permissions.includes("mail:send") &&
    !params.actor.permissions.includes("events:create") &&
    !params.actor.permissions.includes("academy:manage_contests")
  ) {
    throw new HttpError(
      403,
      "Club Mailer (mail:send) or primary organizer permission is required to dispatch certificate emails.",
    )
  }

  const prisma = requirePrismaClient()
  const dedupedTargets = new Map<string, NormalizedRecipientTarget>()
  for (const t of params.targets) {
    const email = t.email.trim().toLowerCase()
    const key = `${email}::${t.roleTitle.trim().toLowerCase()}`
    if (!dedupedTargets.has(key)) {
      dedupedTargets.set(key, {
        ...t,
        email,
        name: t.name.trim(),
        roleTitle: t.roleTitle.trim(),
      })
    }
  }

  const normalizedList = Array.from(dedupedTargets.values())
  const targetEmails = Array.from(new Set(normalizedList.map((t) => t.email)))
  const signName =
    normalizeOptionalString(params.signatoryName) ?? params.actor.name
  const signTitle =
    normalizeOptionalString(params.signatoryTitle) ?? "Algonauts Club Lead"
  const cleanNotes = normalizeOptionalString(params.notes)

  const txResult = await prisma.$transaction(async (tx) => {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      if (params.eventId) {
        await tx.$executeRaw`SELECT id FROM "Event" WHERE id = ${params.eventId} FOR UPDATE`
      } else if (params.contestId) {
        await tx.$executeRaw`SELECT id FROM "AcademyContest" WHERE id = ${params.contestId} FOR UPDATE`
      }
    }

    const [matchedUsers, existingCerts] = await Promise.all([
      tx.user.findMany({
        where: { email: { in: targetEmails } },
        select: { id: true, email: true },
      }),
      params.eventId || params.contestId
        ? tx.certificate.findMany({
            where: {
              revokedAt: null,
              ...(params.eventId ? { eventId: params.eventId } : {}),
              ...(params.contestId ? { contestId: params.contestId } : {}),
              recipientEmail: { in: targetEmails },
            },
            select: { recipientEmail: true, roleTitle: true },
          })
        : Promise.resolve([]),
    ])

    const userByEmail = new Map(
      matchedUsers.map((u) => [u.email.toLowerCase(), u.id]),
    )
    const existingPairs = new Set(
      existingCerts.map(
        (c) =>
          `${c.recipientEmail.toLowerCase()}::${c.roleTitle.trim().toLowerCase()}`,
      ),
    )

    const toCreate = normalizedList.filter(
      (t) => !existingPairs.has(`${t.email}::${t.roleTitle.toLowerCase()}`),
    )
    const skippedDuplicates = normalizedList.length - toCreate.length

    if (toCreate.length === 0) {
      return {
        skippedDuplicates,
        createdRows: [] as Array<
          Prisma.CertificateGetPayload<{ include: typeof certificateInclude }>
        >,
      }
    }

    const createdRows = []
    for (const item of toCreate) {
      const cert = await tx.certificate.create({
        data: {
          certCode: generateCertCode(),
          kind: item.kind,
          recipientName: item.name,
          recipientEmail: item.email,
          userId: item.userId ?? userByEmail.get(item.email) ?? null,
          eventId: params.eventId,
          contestId: params.contestId,
          title: params.title.trim(),
          roleTitle: item.roleTitle,
          signatoryName: signName,
          signatoryTitle: signTitle,
          notes: cleanNotes,
          issuedByUserId: params.actor.id,
        },
        include: certificateInclude,
      })
      createdRows.push(cert)
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "CERTIFICATES_ISSUED",
        metadata: {
          count: createdRows.length,
          skippedDuplicates,
          eventId: params.eventId,
          contestId: params.contestId,
          title: params.title.trim(),
        },
      },
    })

    return { skippedDuplicates, createdRows }
  })

  const createdCerts = txResult.createdRows
  const skippedDuplicates = txResult.skippedDuplicates

  if (params.sendEmail && createdCerts.length > 0) {
    const clientOrigin = env.CLIENT_ORIGIN.replace(/\/+$/, "")
    await sendCertificateIssuedEmails({
      actorUserId: params.actor.id,
      eventId: params.eventId,
      citationTitle: params.title.trim(),
      recipients: createdCerts.map((cert) => ({
        email: cert.recipientEmail,
        name: cert.recipientName,
        certCode: cert.certCode,
        roleTitle: cert.roleTitle,
        verifyUrl: `${clientOrigin}/verify/${cert.certCode}`,
      })),
    })
  }

  return {
    issuedCount: createdCerts.length,
    skippedDuplicates,
    createdCerts,
  }
}

export async function verifyPublicCertificate(certCode: string) {
  const cleanCode = certCode.trim().toUpperCase()
  if (!cleanCode) {
    throw new HttpError(400, "Certificate verification code is required.")
  }

  const prisma = requirePrismaClient()
  const cert = await prisma.certificate.findUnique({
    where: { certCode: cleanCode },
    include: certificateInclude,
  })

  if (!cert) {
    throw new HttpError(404, "No Algonauts certificate matched this verification code.")
  }

  return {
    certificate: serializeCertificate(cert, { maskEmail: true }),
  }
}

export async function listMyCertificates(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const normalizedEmail = actor.email.trim().toLowerCase()

  const rows = await prisma.certificate.findMany({
    where: {
      OR: [{ userId: actor.id }, { recipientEmail: normalizedEmail }],
    },
    include: certificateInclude,
    orderBy: [{ issuedAt: "desc" }],
    take: 250,
  })

  return {
    certificates: rows.map((row) => serializeCertificate(row)),
  }
}

export async function getEventCertificatesWorkspace(params: {
  actor: AuthUser
  eventId: string
}) {
  const event = await assertCanManageEventCertificates(params)
  const prisma = requirePrismaClient()

  const [checkins, issued] = await Promise.all([
    prisma.eventCheckin.findMany({
      where: {
        eventId: event.id,
        status: CheckinStatus.CHECKED_IN,
      },
      orderBy: [{ checkedInAt: "asc" }, { participantName: "asc" }],
    }),
    prisma.certificate.findMany({
      where: { eventId: event.id },
      include: certificateInclude,
      orderBy: [{ issuedAt: "desc" }],
    }),
  ])

  const issuedEmailSet = new Set(
    issued
      .filter((c) => !c.revokedAt)
      .map((c) => c.recipientEmail.toLowerCase()),
  )

  return {
    event: {
      id: event.id,
      title: event.title,
      startsAt: event.startsAt.toISOString(),
      venueSummary: event.venueSummary,
    },
    eligibleCheckins: checkins.map((c) => ({
      id: c.id,
      passCode: c.passCode,
      participantName: c.participantName,
      participantEmail: c.participantEmail,
      rollNumber: c.rollNumber,
      batch: c.batch,
      teamOrHandle: c.teamOrHandle,
      alreadyIssued: issuedEmailSet.has(c.participantEmail.toLowerCase()),
    })),
    certificates: issued.map((row) => serializeCertificate(row)),
  }
}

export async function issueEventCertificates(params: {
  actor: AuthUser
  eventId: string
  input: z.infer<typeof issueEventCertificatesSchema>
}) {
  const event = await assertCanManageEventCertificates(params)
  const prisma = requirePrismaClient()

  const hasExplicitCheckins = params.input.checkinIds !== undefined
  const targets: NormalizedRecipientTarget[] = []
  if (
    (hasExplicitCheckins && (params.input.checkinIds?.length ?? 0) > 0) ||
    (!hasExplicitCheckins && params.input.includeAllCheckedIn)
  ) {
    const checkins = await prisma.eventCheckin.findMany({
      where: {
        eventId: event.id,
        status: CheckinStatus.CHECKED_IN,
        ...(params.input.checkinIds?.length
          ? { id: { in: params.input.checkinIds } }
          : {}),
      },
      orderBy: [{ checkedInAt: "asc" }],
    })

    for (const row of checkins) {
      targets.push({
        name: row.participantName,
        email: row.participantEmail,
        roleTitle: params.input.roleTitle,
        kind: params.input.kind,
      })
    }
  }

  for (const custom of params.input.customRecipients) {
    targets.push({
      name: custom.name,
      email: custom.email,
      roleTitle: custom.roleTitle ?? params.input.roleTitle,
      kind: custom.kind ?? params.input.kind,
    })
  }

  const batch = await issueCertificatesBatch({
    actor: params.actor,
    eventId: event.id,
    contestId: null,
    title: params.input.title?.trim() || event.title,
    signatoryName: params.input.signatoryName,
    signatoryTitle: params.input.signatoryTitle,
    notes: params.input.notes,
    targets,
    sendEmail: params.input.sendEmail,
  })

  const workspace = await getEventCertificatesWorkspace(params)
  return {
    ...workspace,
    issuedCount: batch.issuedCount,
    skippedDuplicates: batch.skippedDuplicates,
  }
}

export async function getContestCertificatesWorkspace(params: {
  actor: AuthUser
  contestId: string
}) {
  assertCanManageContestCertificates(params.actor)
  const prisma = requirePrismaClient()

  const contest = await prisma.academyContest.findUnique({
    where: { id: params.contestId },
    select: {
      id: true,
      title: true,
      platform: true,
      startsAt: true,
      participations: {
        where: { participated: true },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              cfHandle: true,
            },
          },
        },
        orderBy: [{ rank: "asc" }, { problemsSolved: "desc" }],
      },
    },
  })
  if (!contest) {
    throw new HttpError(404, "Contest not found.")
  }

  const issued = await prisma.certificate.findMany({
    where: { contestId: contest.id },
    include: certificateInclude,
    orderBy: [{ issuedAt: "desc" }],
  })

  const issuedEmailSet = new Set(
    issued
      .filter((c) => !c.revokedAt)
      .map((c) => c.recipientEmail.toLowerCase()),
  )

  return {
    contest: {
      id: contest.id,
      title: contest.title,
      platform: contest.platform,
      startsAt: contest.startsAt.toISOString(),
    },
    eligibleParticipations: contest.participations.map((p) => ({
      userId: p.userId,
      name: p.user.name,
      email: p.user.email,
      cfHandle: p.user.cfHandle,
      rank: p.rank,
      problemsSolved: p.problemsSolved,
      alreadyIssued: issuedEmailSet.has(p.user.email.toLowerCase()),
    })),
    certificates: issued.map((row) => serializeCertificate(row)),
  }
}

function defaultContestRankRole(
  rank: number | null,
  fallbackRole: string,
): { roleTitle: string; kind: CertificateKind } {
  if (rank === 1) {
    return { roleTitle: "1st Place", kind: CertificateKind.MERIT_WINNER }
  }
  if (rank === 2) {
    return { roleTitle: "2nd Place", kind: CertificateKind.MERIT_WINNER }
  }
  if (rank === 3) {
    return { roleTitle: "3rd Place", kind: CertificateKind.MERIT_WINNER }
  }
  return {
    roleTitle: rank ? `Rank #${rank}` : fallbackRole,
    kind: CertificateKind.PARTICIPATION,
  }
}

export async function issueContestCertificates(params: {
  actor: AuthUser
  contestId: string
  input: z.infer<typeof issueContestCertificatesSchema>
}) {
  assertCanManageContestCertificates(params.actor)
  const prisma = requirePrismaClient()

  const contest = await prisma.academyContest.findUnique({
    where: { id: params.contestId },
    select: {
      id: true,
      title: true,
      participations: {
        where: { participated: true },
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
        orderBy: [{ rank: "asc" }, { problemsSolved: "desc" }],
      },
    },
  })
  if (!contest) {
    throw new HttpError(404, "Contest not found.")
  }

  const selectedSet = params.input.participantUserIds?.length
    ? new Set(params.input.participantUserIds)
    : null
  const rankCap = params.input.topRanksCount ?? null

  const targets: NormalizedRecipientTarget[] = []
  for (const row of contest.participations) {
    if (selectedSet && !selectedSet.has(row.userId)) {
      continue
    }
    if (rankCap !== null && (!row.rank || row.rank > rankCap)) {
      continue
    }
    const citation =
      params.input.kind === CertificateKind.MERIT_WINNER && row.rank && row.rank <= 3
        ? defaultContestRankRole(row.rank, params.input.defaultRoleTitle)
        : {
            roleTitle: params.input.defaultRoleTitle,
            kind: params.input.kind,
          }

    targets.push({
      name: row.user.name,
      email: row.user.email,
      userId: row.userId,
      roleTitle: citation.roleTitle,
      kind: citation.kind,
    })
  }

  for (const custom of params.input.customRecipients) {
    targets.push({
      name: custom.name,
      email: custom.email,
      roleTitle: custom.roleTitle ?? params.input.defaultRoleTitle,
      kind: custom.kind ?? params.input.kind,
    })
  }

  const batch = await issueCertificatesBatch({
    actor: params.actor,
    eventId: null,
    contestId: contest.id,
    title: params.input.title?.trim() || contest.title,
    signatoryName: params.input.signatoryName,
    signatoryTitle: params.input.signatoryTitle,
    notes: params.input.notes,
    targets,
    sendEmail: params.input.sendEmail,
  })

  const workspace = await getContestCertificatesWorkspace(params)
  return {
    ...workspace,
    issuedCount: batch.issuedCount,
    skippedDuplicates: batch.skippedDuplicates,
  }
}

export async function issueStandaloneCertificates(params: {
  actor: AuthUser
  input: z.infer<typeof issueStandaloneCertificatesSchema>
}) {
  if (!canIssueStandaloneCertificates(params.actor)) {
    throw new HttpError(
      403,
      "Organizer or leadership permission required to issue standalone certificates.",
    )
  }

  const batch = await issueCertificatesBatch({
    actor: params.actor,
    eventId: null,
    contestId: null,
    title: params.input.title,
    signatoryName: params.input.signatoryName,
    signatoryTitle: params.input.signatoryTitle,
    notes: params.input.notes,
    targets: params.input.recipients.map((r) => ({
      name: r.name,
      email: r.email,
      roleTitle: r.roleTitle ?? params.input.defaultRoleTitle,
      kind: r.kind ?? params.input.kind,
    })),
    sendEmail: params.input.sendEmail,
  })

  return {
    issuedCount: batch.issuedCount,
    skippedDuplicates: batch.skippedDuplicates,
    certificates: batch.createdCerts.map((row) => serializeCertificate(row)),
  }
}

export const claimSkillTrackCertificateSchema = z.object({
  trackKey: z.string().trim().min(2).max(120),
})

export const issueSkillTrackCertificatesSchema = z.object({
  trackKey: z.string().trim().min(2).max(120),
  userIds: z.array(z.string().trim().min(1)).min(1).max(200),
  signatoryName: z.string().trim().max(120).optional().nullable(),
  signatoryTitle: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  sendEmail: z.boolean().optional().default(false),
})

export async function claimSkillTrackCertificate(params: {
  actor: AuthUser
  input: z.infer<typeof claimSkillTrackCertificateSchema>
}) {
  const prisma = requirePrismaClient()
  const tree = await getAcademySkillTree(params.actor)
  const milestone = tree.milestones.find(
    (m) => m.trackKey === params.input.trackKey,
  )
  if (!milestone) {
    throw new HttpError(404, "Skill Track milestone not found.")
  }
  if (!milestone.eligible) {
    throw new HttpError(
      409,
      `Complete all required topics in "${milestone.label}" (or pass their Skip Tests) before claiming this Mastery Certificate.`,
    )
  }

  const existing = await prisma.certificate.findFirst({
    where: {
      userId: params.actor.id,
      kind: CertificateKind.SKILL_TRACK,
      skillTrackKey: milestone.trackKey,
      revokedAt: null,
    },
    include: certificateInclude,
  })
  if (existing) {
    return {
      certificate: serializeCertificate(existing),
      alreadyIssued: true,
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const saved = await tx.certificate.create({
      data: {
        certCode: generateCertCode(),
        kind: CertificateKind.SKILL_TRACK,
        recipientName: params.actor.name,
        recipientEmail: params.actor.email,
        userId: params.actor.id,
        skillTrackKey: milestone.trackKey,
        skillTrackLabel: milestone.label,
        title: `Algonauts Academy — ${milestone.label}`,
        roleTitle: "Certificate of Mastery",
        notes: `Mastered ${milestone.completedNodes}/${milestone.totalNodes} topics in ${milestone.label}.`,
        issuedByUserId: params.actor.id,
      },
      include: certificateInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "SKILL_TRACK_CERTIFICATE_CLAIMED",
        metadata: {
          certificateId: saved.id,
          certCode: saved.certCode,
          skillTrackKey: milestone.trackKey,
        },
      },
    })

    return saved
  })

  return {
    certificate: serializeCertificate(created),
    alreadyIssued: false,
  }
}

export async function issueSkillTrackCertificates(params: {
  actor: AuthUser
  input: z.infer<typeof issueSkillTrackCertificatesSchema>
}) {
  if (
    !canManageCurriculum(params.actor) &&
    !canIssueStandaloneCertificates(params.actor)
  ) {
    throw new HttpError(
      403,
      "Curriculum or organizer permission required to batch-issue Skill Track certificates.",
    )
  }

  const prisma = requirePrismaClient()
  const [publishedNodes, users, existingCerts] = await Promise.all([
    prisma.skillNode.findMany({
      where: { isPublished: true },
      select: { id: true, category: true, tier: true },
    }),
    prisma.user.findMany({
      where: { id: { in: params.input.userIds }, isActive: true },
      select: { id: true, name: true, email: true },
    }),
    prisma.certificate.findMany({
      where: {
        userId: { in: params.input.userIds },
        kind: CertificateKind.SKILL_TRACK,
        skillTrackKey: params.input.trackKey,
        revokedAt: null,
      },
      select: { userId: true },
    }),
  ])

  const matchingNodes = publishedNodes.filter((n) => {
    if (params.input.trackKey === `tier:${n.tier}`) return true
    const catSlug = n.category
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
    return params.input.trackKey === `category:${catSlug}`
  })
  if (matchingNodes.length === 0) {
    throw new HttpError(404, "Skill Track milestone not found.")
  }

  const trackLabel = params.input.trackKey.startsWith("tier:")
    ? `Tier ${matchingNodes[0]!.tier} Mastery`
    : `${matchingNodes[0]!.category} Track`

  const matchingNodeIds = matchingNodes.map((n) => n.id)
  const [progressRows, passedSkipRows] = await Promise.all([
    prisma.memberSkillNodeProgress.findMany({
      where: {
        userId: { in: params.input.userIds },
        nodeId: { in: matchingNodeIds },
      },
      select: { userId: true, nodeId: true, status: true },
    }),
    prisma.skillSkipAttempt.findMany({
      where: {
        userId: { in: params.input.userIds },
        nodeId: { in: matchingNodeIds },
        status: SkillSkipAttemptStatus.PASSED,
      },
      select: { userId: true, nodeId: true },
    }),
  ])

  const passedSet = new Set(
    passedSkipRows.map((r) => `${r.userId}::${r.nodeId}`),
  )
  const progByUser = new Map<string, Map<string, SkillNodeProgressStatus>>()
  for (const row of progressRows) {
    const m = progByUser.get(row.userId) ?? new Map()
    m.set(row.nodeId, row.status)
    progByUser.set(row.userId, m)
  }

  const alreadyIssuedUsers = new Set(
    existingCerts.map((c) => c.userId).filter((id): id is string => Boolean(id)),
  )

  const createdCerts: Prisma.CertificateGetPayload<{
    include: typeof certificateInclude
  }>[] = []
  let skippedDuplicates = 0
  let skippedIneligible = 0

  await prisma.$transaction(async (tx) => {
    for (const user of users) {
      if (alreadyIssuedUsers.has(user.id)) {
        skippedDuplicates += 1
        continue
      }
      const userProg = progByUser.get(user.id) ?? new Map()
      const completedCount = matchingNodes.filter((n) => {
        const st = userProg.get(n.id)
        return (
          st === SkillNodeProgressStatus.COMPLETED ||
          (st === SkillNodeProgressStatus.SKIPPED_BY_TEST &&
            passedSet.has(`${user.id}::${n.id}`))
        )
      }).length

      if (completedCount < matchingNodes.length) {
        skippedIneligible += 1
        continue
      }

      const saved = await tx.certificate.create({
        data: {
          certCode: generateCertCode(),
          kind: CertificateKind.SKILL_TRACK,
          recipientName: user.name,
          recipientEmail: user.email,
          userId: user.id,
          skillTrackKey: params.input.trackKey,
          skillTrackLabel: trackLabel,
          title: `Algonauts Academy — ${trackLabel}`,
          roleTitle: "Certificate of Mastery",
          signatoryName: normalizeOptionalString(params.input.signatoryName),
          signatoryTitle: normalizeOptionalString(params.input.signatoryTitle),
          notes:
            normalizeOptionalString(params.input.notes) ??
            `Mastered ${completedCount}/${matchingNodes.length} topics in ${trackLabel}.`,
          issuedByUserId: params.actor.id,
        },
        include: certificateInclude,
      })
      createdCerts.push(saved)
    }
  })

  if (params.input.sendEmail && createdCerts.length > 0) {
    const clientOrigin = env.CLIENT_ORIGIN.replace(/\/+$/, "")
    await sendCertificateIssuedEmails({
      actorUserId: params.actor.id,
      eventId: null,
      citationTitle: `Algonauts Academy — ${trackLabel}`,
      recipients: createdCerts.map((cert) => ({
        email: cert.recipientEmail,
        name: cert.recipientName,
        certCode: cert.certCode,
        roleTitle: cert.roleTitle,
        verifyUrl: `${clientOrigin}/verify/${cert.certCode}`,
      })),
    }).catch(() => undefined)
  }

  return {
    issuedCount: createdCerts.length,
    skippedDuplicates,
    skippedIneligible,
    certificates: createdCerts.map((row) => serializeCertificate(row)),
  }
}

export async function revokeCertificate(params: {
  actor: AuthUser
  certificateId: string
  input: z.infer<typeof revokeCertificateSchema>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.certificate.findUnique({
    where: { id: params.certificateId },
    select: {
      id: true,
      certCode: true,
      eventId: true,
      contestId: true,
      revokedAt: true,
    },
  })

  if (!existing) {
    throw new HttpError(404, "Certificate not found.")
  }

  if (existing.eventId) {
    await assertCanManageEventCertificates({
      actor: params.actor,
      eventId: existing.eventId,
    })
  } else if (existing.contestId) {
    assertCanManageContestCertificates(params.actor)
  } else if (!canIssueStandaloneCertificates(params.actor)) {
    throw new HttpError(
      403,
      "Organizer permission required to revoke certificates.",
    )
  }

  if (existing.revokedAt) {
    throw new HttpError(409, "This certificate is already revoked.")
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.certificate.update({
      where: { id: existing.id },
      data: {
        revokedAt: new Date(),
        revokedReason: params.input.reason.trim(),
      },
      include: certificateInclude,
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "CERTIFICATE_REVOKED",
        metadata: {
          certificateId: existing.id,
          certCode: existing.certCode,
          reason: params.input.reason.trim(),
        },
      },
    })

    return saved
  })

  return {
    certificate: serializeCertificate(updated),
  }
}
