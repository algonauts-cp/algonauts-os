import { z } from "zod"
import {
  EventStatus,
  FinanceCategory,
  FinanceEntryKind,
  type Prisma,
  ProcurementStatus,
  ReimbursementStatus,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { buildCsvDocument } from "../members/csv.js"

const FINANCE_KIND_VALUES = [
  FinanceEntryKind.INCOME,
  FinanceEntryKind.EXPENSE,
] as const

const FINANCE_CATEGORY_VALUES = [
  FinanceCategory.SPONSORSHIP,
  FinanceCategory.COLLEGE_ALLOCATION,
  FinanceCategory.REGISTRATION_FEE,
  FinanceCategory.EVENT_SUPPLIES,
  FinanceCategory.PRINTING,
  FinanceCategory.MERCHANDISE,
  FinanceCategory.PRIZES,
  FinanceCategory.SOFTWARE_INFRA,
  FinanceCategory.TRAVEL,
  FinanceCategory.REFRESHMENTS,
  FinanceCategory.OTHER,
] as const

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(400)
  .refine(
    (val) => {
      if (!val) return true
      try {
        const parsed = new URL(val)
        return parsed.protocol === "http:" || parsed.protocol === "https:"
      } catch {
        return false
      }
    },
    { message: "Receipt URL must start with http:// or https://." },
  )
  .optional()
  .nullable()

export const createFinanceTransactionSchema = z.object({
  kind: z.enum(FINANCE_KIND_VALUES),
  category: z.enum(FINANCE_CATEGORY_VALUES).default(FinanceCategory.OTHER),
  title: z.string().trim().min(2, "Transaction title is required.").max(140),
  amountInr: z.number().int().min(1, "Amount must be at least ₹1.").max(10_000_000),
  occurredAt: z.string().trim().optional().nullable(),
  sponsorOrCounterparty: z.string().trim().max(120).optional().nullable(),
  referenceCode: z.string().trim().max(80).optional().nullable(),
  receiptUrl: optionalHttpUrlSchema,
  notes: z.string().trim().max(600).optional().nullable(),
  eventId: z.string().trim().optional().nullable(),
})

export const createReimbursementClaimSchema = z.object({
  title: z.string().trim().min(2, "Expense description is required.").max(140),
  category: z.enum(FINANCE_CATEGORY_VALUES).default(FinanceCategory.EVENT_SUPPLIES),
  amountInr: z.number().int().min(1, "Amount must be at least ₹1.").max(1_000_000),
  incurredAt: z.string().trim().optional().nullable(),
  upiOrPaymentHint: z.string().trim().max(120).optional().nullable(),
  receiptUrl: optionalHttpUrlSchema,
  notes: z.string().trim().max(600).optional().nullable(),
  eventId: z.string().trim().optional().nullable(),
  procurementId: z.string().trim().optional().nullable(),
})

export const reviewClaimSchema = z.object({
  reviewNote: z.string().trim().max(400).optional().nullable(),
  paymentReference: z.string().trim().max(100).optional().nullable(),
})

export function canManageFinance(actor: AuthUser): boolean {
  return actor.isAdmin || actor.permissions.includes("finance:manage")
}

function normalizeOptionalString(value?: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : null
}

function parseOptionalDateOrNow(raw?: string | null): Date {
  const clean = normalizeOptionalString(raw)
  if (!clean) return new Date()
  const parsed = new Date(clean)
  if (Number.isNaN(parsed.getTime())) {
    throw new HttpError(400, "Invalid date timestamp.")
  }
  return parsed
}

function formatClaimCode(num: number): string {
  return `REIMB-${String(num).padStart(3, "0")}`
}

async function generateNextClaimCode(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.reimbursementClaim.findMany({
    select: { claimCode: true },
  })
  let maxNum = 0
  for (const row of rows) {
    const match = /^REIMB-(\d+)$/i.exec(row.claimCode)
    if (match) {
      const n = Number(match[1])
      if (Number.isInteger(n) && n > maxNum) maxNum = n
    }
  }
  return formatClaimCode(maxNum + 1)
}

async function assertEventAndProcurementExist(params: {
  eventId?: string | null
  procurementId?: string | null
  requireNonDraftEvent?: boolean
}): Promise<{ eventId: string | null; procurementId: string | null }> {
  const prisma = requirePrismaClient()
  const eventId = normalizeOptionalString(params.eventId)
  const procurementId = normalizeOptionalString(params.procurementId)

  if (eventId) {
    const ev = await prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, status: true },
    })
    if (
      !ev ||
      (params.requireNonDraftEvent &&
        (ev.status === EventStatus.DRAFT || ev.status === EventStatus.CANCELLED))
    ) {
      throw new HttpError(404, "Selected event was not found.")
    }
  }

  if (procurementId) {
    const proc = await prisma.procurementRequest.findUnique({
      where: { id: procurementId },
      select: { id: true },
    })
    if (!proc) throw new HttpError(404, "Selected procurement request not found.")
  }

  return { eventId, procurementId }
}

const claimInclude = {
  claimant: { select: { id: true, name: true, email: true } },
  event: { select: { id: true, title: true } },
  procurement: { select: { id: true, title: true, plannedItemName: true } },
  reviewedBy: { select: { id: true, name: true } },
} satisfies Prisma.ReimbursementClaimInclude

function serializeClaim(
  row: Prisma.ReimbursementClaimGetPayload<{ include: typeof claimInclude }>,
) {
  return {
    id: row.id,
    claimCode: row.claimCode,
    title: row.title,
    category: row.category,
    amountInr: row.amountInr,
    incurredAt: row.incurredAt.toISOString(),
    upiOrPaymentHint: row.upiOrPaymentHint,
    receiptUrl: row.receiptUrl,
    notes: row.notes,
    status: row.status,
    claimant: row.claimant,
    event: row.event,
    procurement: row.procurement,
    reviewedBy: row.reviewedBy,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote,
    reimbursedAt: row.reimbursedAt ? row.reimbursedAt.toISOString() : null,
    paymentReference: row.paymentReference,
    linkedLedgerTxId: row.linkedLedgerTxId,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function getFinanceWorkspace(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const canManage = canManageFinance(actor)

  const [
    transactions,
    claims,
    events,
    procurements,
    txKindGroups,
    txEventGroups,
    claimStatusGroups,
    claimPendingEventGroups,
    myClaimStatusGroups,
  ] = await Promise.all([
    canManage
      ? prisma.financeTransaction.findMany({
          include: {
            event: { select: { id: true, title: true } },
            recordedBy: { select: { id: true, name: true } },
          },
          orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
          take: 250,
        })
      : Promise.resolve([]),
    prisma.reimbursementClaim.findMany({
      where: canManage ? undefined : { claimantUserId: actor.id },
      include: claimInclude,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 250,
    }),
    prisma.event.findMany({
      where: { status: { not: "CANCELLED" } },
      select: { id: true, title: true, startsAt: true, status: true },
      orderBy: [{ startsAt: "desc" }],
      take: 30,
    }),
    canManage
      ? prisma.procurementRequest.findMany({
          where: {
            status: {
              in: [ProcurementStatus.PURCHASED, ProcurementStatus.SUBSTITUTED],
            },
          },
          select: {
            id: true,
            title: true,
            actualItemName: true,
            plannedItemName: true,
            actualCostInr: true,
            estimatedCostInr: true,
          },
          orderBy: [{ updatedAt: "desc" }],
          take: 30,
        })
      : Promise.resolve([]),
    canManage
      ? prisma.financeTransaction.groupBy({
          by: ["kind"],
          _sum: { amountInr: true },
        })
      : Promise.resolve([]),
    canManage
      ? prisma.financeTransaction.groupBy({
          by: ["eventId", "kind"],
          where: { eventId: { not: null } },
          _sum: { amountInr: true },
        })
      : Promise.resolve([]),
    canManage
      ? prisma.reimbursementClaim.groupBy({
          by: ["status"],
          _count: { _all: true },
          _sum: { amountInr: true },
        })
      : Promise.resolve([]),
    canManage
      ? prisma.reimbursementClaim.groupBy({
          by: ["eventId"],
          where: {
            eventId: { not: null },
            status: {
              in: [ReimbursementStatus.SUBMITTED, ReimbursementStatus.APPROVED],
            },
          },
          _sum: { amountInr: true },
        })
      : Promise.resolve([]),
    prisma.reimbursementClaim.groupBy({
      by: ["status"],
      where: { claimantUserId: actor.id },
      _count: { _all: true },
      _sum: { amountInr: true },
    }),
  ])

  let totalIncomeInr = 0
  let totalExpenseInr = 0
  for (const grp of txKindGroups) {
    const sum = grp._sum.amountInr ?? 0
    if (grp.kind === FinanceEntryKind.INCOME) totalIncomeInr += sum
    else totalExpenseInr += sum
  }

  const eventTitleById = new Map<string, string>()
  for (const ev of events) eventTitleById.set(ev.id, ev.title)
  for (const tx of transactions) {
    if (tx.event) eventTitleById.set(tx.event.id, tx.event.title)
  }
  for (const c of claims) {
    if (c.event) eventTitleById.set(c.event.id, c.event.title)
  }

  const missingEventIds = Array.from(
    new Set([
      ...txEventGroups.map((g) => g.eventId).filter((id): id is string => Boolean(id)),
      ...claimPendingEventGroups
        .map((g) => g.eventId)
        .filter((id): id is string => Boolean(id)),
    ]),
  ).filter((id) => !eventTitleById.has(id))

  if (missingEventIds.length > 0) {
    const missingEvents = await prisma.event.findMany({
      where: { id: { in: missingEventIds } },
      select: { id: true, title: true },
    })
    for (const ev of missingEvents) eventTitleById.set(ev.id, ev.title)
  }

  const eventMap = new Map<
    string,
    {
      eventId: string
      eventTitle: string
      incomeInr: number
      expenseInr: number
      pendingClaimsInr: number
    }
  >()

  for (const grp of txEventGroups) {
    if (!grp.eventId) continue
    const bucket = eventMap.get(grp.eventId) ?? {
      eventId: grp.eventId,
      eventTitle: eventTitleById.get(grp.eventId) ?? "Event",
      incomeInr: 0,
      expenseInr: 0,
      pendingClaimsInr: 0,
    }
    const sum = grp._sum.amountInr ?? 0
    if (grp.kind === FinanceEntryKind.INCOME) bucket.incomeInr += sum
    else bucket.expenseInr += sum
    eventMap.set(grp.eventId, bucket)
  }

  let submittedCount = 0
  let submittedAmountInr = 0
  let approvedUnpaidCount = 0
  let approvedUnpaidInr = 0
  let myPendingInr = 0
  let myReimbursedInr = 0

  if (canManage) {
    for (const grp of claimStatusGroups) {
      const sum = grp._sum.amountInr ?? 0
      if (grp.status === ReimbursementStatus.SUBMITTED) {
        submittedCount = grp._count._all
        submittedAmountInr = sum
      } else if (grp.status === ReimbursementStatus.APPROVED) {
        approvedUnpaidCount = grp._count._all
        approvedUnpaidInr = sum
      }
    }
    for (const grp of claimPendingEventGroups) {
      if (!grp.eventId) continue
      const bucket = eventMap.get(grp.eventId) ?? {
        eventId: grp.eventId,
        eventTitle: eventTitleById.get(grp.eventId) ?? "Event",
        incomeInr: 0,
        expenseInr: 0,
        pendingClaimsInr: 0,
      }
      bucket.pendingClaimsInr += grp._sum.amountInr ?? 0
      eventMap.set(grp.eventId, bucket)
    }
  } else {
    for (const grp of myClaimStatusGroups) {
      const sum = grp._sum.amountInr ?? 0
      if (grp.status === ReimbursementStatus.SUBMITTED) {
        submittedCount = grp._count._all
        submittedAmountInr = sum
      } else if (grp.status === ReimbursementStatus.APPROVED) {
        approvedUnpaidCount = grp._count._all
        approvedUnpaidInr = sum
      }
    }
  }

  for (const grp of myClaimStatusGroups) {
    const sum = grp._sum.amountInr ?? 0
    if (
      grp.status === ReimbursementStatus.SUBMITTED ||
      grp.status === ReimbursementStatus.APPROVED
    ) {
      myPendingInr += sum
    } else if (grp.status === ReimbursementStatus.REIMBURSED) {
      myReimbursedInr += sum
    }
  }

  return {
    canManage,
    summary: {
      totalIncomeInr,
      totalExpenseInr,
      netBalanceInr: totalIncomeInr - totalExpenseInr,
      submittedCount,
      submittedAmountInr,
      approvedUnpaidCount,
      approvedUnpaidInr,
      myPendingInr,
      myReimbursedInr,
    },
    eventBreakdown: Array.from(eventMap.values()).map((row) => ({
      ...row,
      netInr: row.incomeInr - row.expenseInr,
    })),
    transactions: transactions.map((tx) => ({
      id: tx.id,
      kind: tx.kind,
      category: tx.category,
      title: tx.title,
      amountInr: tx.amountInr,
      occurredAt: tx.occurredAt.toISOString(),
      sponsorOrCounterparty: tx.sponsorOrCounterparty,
      referenceCode: tx.referenceCode,
      receiptUrl: tx.receiptUrl,
      notes: tx.notes,
      event: tx.event,
      recordedBy: tx.recordedBy,
      createdAt: tx.createdAt.toISOString(),
    })),
    claims: claims.map(serializeClaim),
    options: {
      events: events.map((ev) => ({
        id: ev.id,
        title: ev.title,
        startsAt: ev.startsAt.toISOString(),
        status: ev.status,
      })),
      procurements: procurements.map((p) => ({
        id: p.id,
        title: p.title,
        itemName: p.actualItemName ?? p.plannedItemName,
        costInr: p.actualCostInr ?? p.estimatedCostInr,
      })),
    },
  }
}

export async function createFinanceTransaction(params: {
  actor: AuthUser
  input: z.infer<typeof createFinanceTransactionSchema>
}) {
  if (!canManageFinance(params.actor)) {
    throw new HttpError(
      403,
      "Finance management permission (finance:manage) required.",
    )
  }

  const { eventId } = await assertEventAndProcurementExist({
    eventId: params.input.eventId,
  })
  const occurredAt = parseOptionalDateOrNow(params.input.occurredAt)
  const prisma = requirePrismaClient()

  await prisma.$transaction(async (tx) => {
    const saved = await tx.financeTransaction.create({
      data: {
        kind: params.input.kind,
        category: params.input.category,
        title: params.input.title.trim(),
        amountInr: params.input.amountInr,
        occurredAt,
        sponsorOrCounterparty: normalizeOptionalString(
          params.input.sponsorOrCounterparty,
        ),
        referenceCode: normalizeOptionalString(params.input.referenceCode),
        receiptUrl: normalizeOptionalString(params.input.receiptUrl),
        notes: normalizeOptionalString(params.input.notes),
        eventId,
        recordedByUserId: params.actor.id,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "FINANCE_TX_CREATED",
        metadata: {
          transactionId: saved.id,
          kind: saved.kind,
          category: saved.category,
          amountInr: saved.amountInr,
          title: saved.title,
          eventId,
        },
      },
    })
  })

  return getFinanceWorkspace(params.actor)
}

export async function deleteFinanceTransaction(params: {
  actor: AuthUser
  transactionId: string
}) {
  if (!canManageFinance(params.actor)) {
    throw new HttpError(
      403,
      "Finance management permission (finance:manage) required.",
    )
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.financeTransaction.findUnique({
    where: { id: params.transactionId },
    include: {
      linkedClaims: { select: { claimCode: true } },
    },
  })
  if (!existing) {
    throw new HttpError(404, "Ledger entry not found.")
  }
  if (existing.linkedClaims.length > 0) {
    throw new HttpError(
      409,
      `This expense was recorded from reimbursement ${existing.linkedClaims[0].claimCode} and cannot be deleted independently.`,
    )
  }

  await prisma.$transaction([
    prisma.financeTransaction.delete({ where: { id: existing.id } }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "FINANCE_TX_DELETED",
        metadata: {
          transactionId: existing.id,
          title: existing.title,
          amountInr: existing.amountInr,
          kind: existing.kind,
        },
      },
    }),
  ])

  return getFinanceWorkspace(params.actor)
}

async function insertReimbursementClaim(params: {
  actor: AuthUser
  input: z.infer<typeof createReimbursementClaimSchema>
  allowProcurement: boolean
}) {
  const { eventId, procurementId } = await assertEventAndProcurementExist({
    eventId: params.input.eventId,
    procurementId: params.allowProcurement ? params.input.procurementId : null,
    requireNonDraftEvent: !params.allowProcurement,
  })
  const incurredAt = parseOptionalDateOrNow(params.input.incurredAt)
  const prisma = requirePrismaClient()

  return prisma.$transaction(async (tx) => {
    if (
      typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function"
    ) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(94021)`
    }
    const claimCode = await generateNextClaimCode(tx)
    const saved = await tx.reimbursementClaim.create({
      data: {
        claimCode,
        title: params.input.title.trim(),
        category: params.input.category,
        amountInr: params.input.amountInr,
        incurredAt,
        upiOrPaymentHint: normalizeOptionalString(
          params.input.upiOrPaymentHint,
        ),
        receiptUrl: normalizeOptionalString(params.input.receiptUrl),
        notes: normalizeOptionalString(params.input.notes),
        status: ReimbursementStatus.SUBMITTED,
        claimantUserId: params.actor.id,
        eventId,
        procurementId,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "FINANCE_CLAIM_SUBMITTED",
        metadata: {
          claimId: saved.id,
          claimCode: saved.claimCode,
          amountInr: saved.amountInr,
          title: saved.title,
          eventId,
        },
      },
    })

    return saved
  })
}

async function withdrawReimbursementClaimRecord(params: {
  actor: AuthUser
  claimId: string
  strictSelfOnly: boolean
}) {
  const prisma = requirePrismaClient()
  await prisma.$transaction(async (tx) => {
    const existing = await tx.reimbursementClaim.findUnique({
      where: { id: params.claimId },
    })
    if (!existing) {
      throw new HttpError(404, "Reimbursement claim not found.")
    }

    const canDelete =
      existing.claimantUserId === params.actor.id ||
      (!params.strictSelfOnly && canManageFinance(params.actor))
    if (!canDelete) {
      throw new HttpError(403, "You can only withdraw your own claims.")
    }
    if (existing.status !== ReimbursementStatus.SUBMITTED) {
      throw new HttpError(
        409,
        "Only pending SUBMITTED reimbursement claims can be withdrawn.",
      )
    }

    const deleted = await tx.reimbursementClaim.deleteMany({
      where: { id: existing.id, status: ReimbursementStatus.SUBMITTED },
    })
    if (deleted.count !== 1) {
      throw new HttpError(
        409,
        "Claim status changed concurrently and could not be withdrawn.",
      )
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "FINANCE_CLAIM_WITHDRAWN",
        metadata: {
          claimId: existing.id,
          claimCode: existing.claimCode,
          amountInr: existing.amountInr,
        },
      },
    })
  })
}

export async function getMemberReimbursementsPortal(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const [claims, events] = await Promise.all([
    prisma.reimbursementClaim.findMany({
      where: { claimantUserId: actor.id },
      include: claimInclude,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 250,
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
      select: { id: true, title: true, startsAt: true, status: true },
      orderBy: [{ startsAt: "desc" }],
      take: 40,
    }),
  ])

  let submittedCount = 0
  let submittedAmountInr = 0
  let approvedCount = 0
  let approvedAmountInr = 0
  let reimbursedCount = 0
  let reimbursedAmountInr = 0
  let rejectedCount = 0

  for (const c of claims) {
    if (c.status === ReimbursementStatus.SUBMITTED) {
      submittedCount += 1
      submittedAmountInr += c.amountInr
    } else if (c.status === ReimbursementStatus.APPROVED) {
      approvedCount += 1
      approvedAmountInr += c.amountInr
    } else if (c.status === ReimbursementStatus.REIMBURSED) {
      reimbursedCount += 1
      reimbursedAmountInr += c.amountInr
    } else if (c.status === ReimbursementStatus.REJECTED) {
      rejectedCount += 1
    }
  }

  return {
    summary: {
      totalCount: claims.length,
      submittedCount,
      submittedAmountInr,
      approvedCount,
      approvedAmountInr,
      reimbursedCount,
      reimbursedAmountInr,
      rejectedCount,
    },
    claims: claims.map(serializeClaim),
    events: events.map((ev) => ({
      id: ev.id,
      title: ev.title,
      startsAt: ev.startsAt.toISOString(),
      status: ev.status,
    })),
  }
}

export async function createMyReimbursementClaim(params: {
  actor: AuthUser
  input: z.infer<typeof createReimbursementClaimSchema>
}) {
  await insertReimbursementClaim({
    actor: params.actor,
    input: params.input,
    allowProcurement: false,
  })
  return getMemberReimbursementsPortal(params.actor)
}

export async function deleteMyReimbursementClaim(params: {
  actor: AuthUser
  claimId: string
}) {
  await withdrawReimbursementClaimRecord({
    actor: params.actor,
    claimId: params.claimId,
    strictSelfOnly: true,
  })
  return getMemberReimbursementsPortal(params.actor)
}

export async function createReimbursementClaim(params: {
  actor: AuthUser
  input: z.infer<typeof createReimbursementClaimSchema>
}) {
  if (!canManageFinance(params.actor)) {
    throw new HttpError(
      403,
      "Finance management permission (finance:manage) required; use My Reimbursements to file personal claims.",
    )
  }
  await insertReimbursementClaim({
    actor: params.actor,
    input: params.input,
    allowProcurement: true,
  })
  return getFinanceWorkspace(params.actor)
}

export async function deleteOwnReimbursementClaim(params: {
  actor: AuthUser
  claimId: string
}) {
  await withdrawReimbursementClaimRecord({
    actor: params.actor,
    claimId: params.claimId,
    strictSelfOnly: false,
  })
  return getFinanceWorkspace(params.actor)
}

export async function approveReimbursementClaim(params: {
  actor: AuthUser
  claimId: string
  input: z.infer<typeof reviewClaimSchema>
}) {
  if (!canManageFinance(params.actor)) {
    throw new HttpError(
      403,
      "Finance management permission (finance:manage) required.",
    )
  }

  const prisma = requirePrismaClient()
  const now = new Date()
  const reviewNote = normalizeOptionalString(params.input.reviewNote)

  await prisma.$transaction(async (tx) => {
    const claim = await tx.reimbursementClaim.findUnique({
      where: { id: params.claimId },
    })
    if (!claim) {
      throw new HttpError(404, "Reimbursement claim not found.")
    }
    if (claim.status !== ReimbursementStatus.SUBMITTED) {
      throw new HttpError(409, `Claim ${claim.claimCode} is already ${claim.status}.`)
    }
    if (claim.claimantUserId === params.actor.id) {
      throw new HttpError(
        403,
        "Dual-control required: another finance manager must approve your own reimbursement claim.",
      )
    }

    const updated = await tx.reimbursementClaim.updateMany({
      where: { id: claim.id, status: ReimbursementStatus.SUBMITTED },
      data: {
        status: ReimbursementStatus.APPROVED,
        reviewedByUserId: params.actor.id,
        reviewedAt: now,
        reviewNote,
      },
    })
    if (updated.count !== 1) {
      throw new HttpError(
        409,
        `Claim ${claim.claimCode} changed state concurrently. Refresh and retry.`,
      )
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: claim.claimantUserId,
        action: "FINANCE_CLAIM_APPROVED",
        metadata: {
          claimId: claim.id,
          claimCode: claim.claimCode,
          amountInr: claim.amountInr,
        },
      },
    })
  })

  return getFinanceWorkspace(params.actor)
}

export async function reimburseClaimAndRecordExpense(params: {
  actor: AuthUser
  claimId: string
  input: z.infer<typeof reviewClaimSchema>
}) {
  if (!canManageFinance(params.actor)) {
    throw new HttpError(
      403,
      "Finance management permission (finance:manage) required.",
    )
  }

  const prisma = requirePrismaClient()
  const now = new Date()
  const paymentRef = normalizeOptionalString(params.input.paymentReference)
  const reviewNote = normalizeOptionalString(params.input.reviewNote)

  await prisma.$transaction(async (tx) => {
    const claim = await tx.reimbursementClaim.findUnique({
      where: { id: params.claimId },
      include: {
        claimant: { select: { name: true, email: true } },
      },
    })
    if (!claim) {
      throw new HttpError(404, "Reimbursement claim not found.")
    }
    if (claim.claimantUserId === params.actor.id) {
      throw new HttpError(
        403,
        "Dual-control required: you cannot disburse or reimburse your own claim.",
      )
    }
    if (claim.status === ReimbursementStatus.REIMBURSED) {
      throw new HttpError(409, `Claim ${claim.claimCode} is already reimbursed.`)
    }
    if (claim.status === ReimbursementStatus.REJECTED) {
      throw new HttpError(409, "Rejected claims cannot be marked reimbursed.")
    }
    if (claim.status !== ReimbursementStatus.APPROVED) {
      throw new HttpError(
        409,
        `Claim ${claim.claimCode} must be APPROVED by another finance reviewer before reimbursement.`,
      )
    }

    // Atomically lock status transition before recording the ledger expense to prevent duplicate payouts.
    const claimedTransition = await tx.reimbursementClaim.updateMany({
      where: { id: claim.id, status: ReimbursementStatus.APPROVED },
      data: {
        status: ReimbursementStatus.REIMBURSED,
        reimbursedAt: now,
        paymentReference: paymentRef,
        ...(reviewNote ? { reviewNote } : {}),
      },
    })
    if (claimedTransition.count !== 1) {
      throw new HttpError(
        409,
        `Claim ${claim.claimCode} was already processed concurrently.`,
      )
    }

    const ledgerTx = await tx.financeTransaction.create({
      data: {
        kind: FinanceEntryKind.EXPENSE,
        category: claim.category,
        title: `Reimbursement ${claim.claimCode}: ${claim.title}`,
        amountInr: claim.amountInr,
        occurredAt: now,
        sponsorOrCounterparty: claim.claimant.name,
        referenceCode: paymentRef ?? claim.claimCode,
        receiptUrl: claim.receiptUrl,
        notes: claim.notes,
        eventId: claim.eventId,
        recordedByUserId: params.actor.id,
      },
    })

    await tx.reimbursementClaim.update({
      where: { id: claim.id },
      data: {
        linkedLedgerTxId: ledgerTx.id,
      },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: claim.claimantUserId,
        action: "FINANCE_CLAIM_REIMBURSED",
        metadata: {
          claimId: claim.id,
          claimCode: claim.claimCode,
          amountInr: claim.amountInr,
          paymentReference: paymentRef,
          ledgerTxId: ledgerTx.id,
        },
      },
    })
  })

  return getFinanceWorkspace(params.actor)
}

export async function rejectReimbursementClaim(params: {
  actor: AuthUser
  claimId: string
  input: z.infer<typeof reviewClaimSchema>
}) {
  if (!canManageFinance(params.actor)) {
    throw new HttpError(
      403,
      "Finance management permission (finance:manage) required.",
    )
  }

  const prisma = requirePrismaClient()
  const now = new Date()
  const reviewNote = normalizeOptionalString(params.input.reviewNote)

  await prisma.$transaction(async (tx) => {
    const claim = await tx.reimbursementClaim.findUnique({
      where: { id: params.claimId },
    })
    if (!claim) {
      throw new HttpError(404, "Reimbursement claim not found.")
    }
    if (claim.status === ReimbursementStatus.REIMBURSED) {
      throw new HttpError(409, "Already reimbursed claims cannot be rejected.")
    }
    if (claim.status === ReimbursementStatus.REJECTED) {
      throw new HttpError(409, `Claim ${claim.claimCode} is already rejected.`)
    }

    const updated = await tx.reimbursementClaim.updateMany({
      where: {
        id: claim.id,
        status: {
          in: [ReimbursementStatus.SUBMITTED, ReimbursementStatus.APPROVED],
        },
      },
      data: {
        status: ReimbursementStatus.REJECTED,
        reviewedByUserId: params.actor.id,
        reviewedAt: now,
        reviewNote,
      },
    })
    if (updated.count !== 1) {
      throw new HttpError(
        409,
        `Claim ${claim.claimCode} changed state concurrently. Refresh and retry.`,
      )
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        targetUserId: claim.claimantUserId,
        action: "FINANCE_CLAIM_REJECTED",
        metadata: {
          claimId: claim.id,
          claimCode: claim.claimCode,
          amountInr: claim.amountInr,
          reviewNote,
        },
      },
    })
  })

  return getFinanceWorkspace(params.actor)
}

export async function exportFinanceCsv(params: {
  actor: AuthUser
  type: "transactions" | "claims"
}): Promise<{ filename: string; csv: string }> {
  if (!canManageFinance(params.actor)) {
    throw new HttpError(
      403,
      "Finance management permission required to export ledgers.",
    )
  }

  const prisma = requirePrismaClient()
  if (params.type === "claims") {
    const claims = await prisma.reimbursementClaim.findMany({
      include: claimInclude,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    })
    return {
      filename: "algonauts-reimbursement-claims.csv",
      csv: buildCsvDocument(
        [
          "Claim Code",
          "Title",
          "Category",
          "Amount (INR)",
          "Status",
          "Claimant",
          "Claimant Email",
          "Event",
          "Incurred At",
          "Payment Ref",
          "Receipt URL",
          "Review Note",
        ],
        claims.map(serializeClaim).map((c) => [
          c.claimCode,
          c.title,
          c.category,
          c.amountInr,
          c.status,
          c.claimant.name,
          c.claimant.email,
          c.event?.title ?? "",
          c.incurredAt,
          c.paymentReference ?? "",
          c.receiptUrl ?? "",
          c.reviewNote ?? "",
        ]),
      ),
    }
  }

  const transactions = await prisma.financeTransaction.findMany({
    include: {
      event: { select: { id: true, title: true } },
      recordedBy: { select: { id: true, name: true } },
    },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
  })
  return {
    filename: "algonauts-finance-ledger.csv",
    csv: buildCsvDocument(
      [
        "Date",
        "Kind",
        "Category",
        "Title",
        "Amount (INR)",
        "Counterparty / Sponsor",
        "Reference Code",
        "Event",
        "Recorded By",
        "Receipt URL",
      ],
      transactions.map((t) => [
        t.occurredAt.toISOString(),
        t.kind,
        t.category,
        t.title,
        t.amountInr,
        t.sponsorOrCounterparty ?? "",
        t.referenceCode ?? "",
        t.event?.title ?? "",
        t.recordedBy?.name ?? "",
        t.receiptUrl ?? "",
      ]),
    ),
  }
}
