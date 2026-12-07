import { z } from "zod"
import {
  CheckinStatus,
  FormFieldType,
  FormStatus,
  FormSubmissionStatus,
  FormVisibility,
  type Prisma,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import { slugifyLabel } from "../../lib/slug.js"
import type { AuthUser } from "../auth/auth.service.js"
import {
  formatPassCode,
  getNextPassCodeNumber,
} from "../execution/execution.service.js"
import { sendAutomatedPassConfirmation } from "../mail/mail.service.js"
import { buildCsvDocument } from "../members/csv.js"

const FORM_STATUS_VALUES = [
  FormStatus.DRAFT,
  FormStatus.PUBLISHED,
  FormStatus.CLOSED,
  FormStatus.ARCHIVED,
] as const

const FORM_VISIBILITY_VALUES = [
  FormVisibility.PUBLIC,
  FormVisibility.CLUB_ONLY,
] as const

const FORM_FIELD_TYPE_VALUES = [
  FormFieldType.SHORT_TEXT,
  FormFieldType.LONG_TEXT,
  FormFieldType.EMAIL,
  FormFieldType.PHONE,
  FormFieldType.NUMBER,
  FormFieldType.SELECT,
  FormFieldType.MULTI_SELECT,
  FormFieldType.CHECKBOX,
  FormFieldType.URL,
] as const

export const CHECKIN_MAPPING_VALUES = [
  "PARTICIPANT_NAME",
  "PARTICIPANT_EMAIL",
  "ROLL_NUMBER",
  "BATCH",
  "TEAM_OR_HANDLE",
  "NOTES",
] as const

export type CheckinFieldMapping = (typeof CHECKIN_MAPPING_VALUES)[number]

export const formFieldInputSchema = z
  .object({
    key: z.string().trim().max(64).optional(),
    label: z.string().trim().min(1, "Field label is required.").max(140),
    helpText: z.string().trim().max(240).optional().nullable(),
    fieldType: z.enum(FORM_FIELD_TYPE_VALUES).default(FormFieldType.SHORT_TEXT),
    required: z.boolean().default(false),
    placeholder: z.string().trim().max(160).optional().nullable(),
    options: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
    checkinMapping: z.enum(CHECKIN_MAPPING_VALUES).optional().nullable(),
  })
  .superRefine((field, ctx) => {
    const needsOptions =
      field.fieldType === FormFieldType.SELECT ||
      field.fieldType === FormFieldType.MULTI_SELECT
    if (needsOptions && field.options.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: `Field "${field.label}" requires at least one choice option.`,
      })
    }
  })

const formCoreShape = {
  title: z.string().trim().min(2, "Form title is required.").max(140),
  slug: z.string().trim().max(100).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  status: z.enum(FORM_STATUS_VALUES),
  visibility: z.enum(FORM_VISIBILITY_VALUES),
  eventId: z.string().trim().optional().nullable(),
  autoSyncCheckin: z.boolean(),
  allowMultiple: z.boolean(),
  maxSubmissions: z.number().int().min(1).max(20000).optional().nullable(),
  waitlistEnabled: z.boolean(),
  closesAt: z.string().trim().optional().nullable(),
  confirmationMessage: z.string().trim().max(600).optional().nullable(),
  fields: z
    .array(formFieldInputSchema)
    .min(1, "Add at least one field to the form.")
    .max(40),
}

export const upsertFormSchema = z.object({
  ...formCoreShape,
  status: formCoreShape.status.default(FormStatus.DRAFT),
  visibility: formCoreShape.visibility.default(FormVisibility.PUBLIC),
  autoSyncCheckin: formCoreShape.autoSyncCheckin.default(false),
  allowMultiple: formCoreShape.allowMultiple.default(false),
  waitlistEnabled: formCoreShape.waitlistEnabled.default(false),
})

export const patchFormSchema = z.object(formCoreShape).partial()

export const submitPublicFormSchema = z.object({
  answers: z.record(z.string(), z.unknown()),
})

const EMAIL_SCHEMA = z.string().trim().email().max(160)

export function canManageForms(actor: AuthUser): boolean {
  return (
    actor.isAdmin ||
    actor.permissions.includes("forms:manage") ||
    actor.permissions.includes("events:create")
  )
}

function normalizeOptionalString(value?: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : null
}

function parseOptionalCloseDate(value?: string | null): Date | null {
  const normalized = normalizeOptionalString(value)
  if (!normalized) {
    return null
  }
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "Invalid closing deadline timestamp.")
  }
  return date
}

function normalizeFieldKey(
  rawKey: string | undefined,
  label: string,
  index: number,
  usedKeys: Set<string>,
): string {
  const candidate = (rawKey?.trim() || label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
  const base = candidate || `field_${index + 1}`

  let resolved = base
  let suffix = 2
  while (usedKeys.has(resolved)) {
    resolved = `${base}_${suffix}`
    suffix += 1
  }
  usedKeys.add(resolved)
  return resolved
}

function prepareFieldsForPersistence(
  fields: z.infer<typeof formFieldInputSchema>[],
): Array<
  z.infer<typeof formFieldInputSchema> & {
    key: string
    sortOrder: number
    options: string[]
  }
> {
  const usedKeys = new Set<string>()
  return fields.map((field, index) => {
    const isChoiceType =
      field.fieldType === FormFieldType.SELECT ||
      field.fieldType === FormFieldType.MULTI_SELECT
    const dedupedOptions = isChoiceType
      ? Array.from(new Set(field.options.map((opt) => opt.trim()).filter(Boolean)))
      : []

    return {
      ...field,
      key: normalizeFieldKey(field.key, field.label, index, usedKeys),
      helpText: normalizeOptionalString(field.helpText),
      placeholder: normalizeOptionalString(field.placeholder),
      options: dedupedOptions,
      checkinMapping: field.checkinMapping ?? null,
      sortOrder: index,
    }
  })
}

async function resolveFormSlug(params: {
  explicitSlug?: string | null
  title: string
  excludeFormId?: string
}): Promise<string> {
  const prisma = requirePrismaClient()
  const rawExplicit = normalizeOptionalString(params.explicitSlug)

  if (rawExplicit) {
    const clean = slugifyLabel(rawExplicit)
    if (clean.length < 2) {
      throw new HttpError(
        400,
        "Form slug must contain at least 2 alphanumeric characters.",
      )
    }
    const existing = await prisma.clubForm.findFirst({
      where: {
        slug: clean,
        ...(params.excludeFormId ? { id: { not: params.excludeFormId } } : {}),
      },
      select: { id: true },
    })
    if (existing) {
      throw new HttpError(409, `Form link slug "/f/${clean}" is already in use.`)
    }
    return clean
  }

  const base = slugifyLabel(params.title) || "club-form"
  let candidate = base
  let suffix = 2
  while (true) {
    const existing = await prisma.clubForm.findFirst({
      where: {
        slug: candidate,
        ...(params.excludeFormId ? { id: { not: params.excludeFormId } } : {}),
      },
      select: { id: true },
    })
    if (!existing) {
      return candidate
    }
    candidate = `${base}-${suffix}`
    suffix += 1
  }
}

async function assertLinkedEventExists(eventId?: string | null): Promise<string | null> {
  const cleanId = normalizeOptionalString(eventId)
  if (!cleanId) {
    return null
  }
  const prisma = requirePrismaClient()
  const exists = await prisma.event.findUnique({
    where: { id: cleanId },
    select: { id: true },
  })
  if (!exists) {
    throw new HttpError(404, "Linked event was not found.")
  }
  return cleanId
}

interface ExtractedCheckinIdentity {
  participantName: string | null
  participantEmail: string | null
  rollNumber: string | null
  batch: string | null
  teamOrHandle: string | null
  notes: string | null
}

function answerToText(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (Array.isArray(value)) {
    const joined = value.map((v) => String(v).trim()).filter(Boolean).join(", ")
    return joined || null
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No"
  }
  const str = String(value).trim()
  return str.length > 0 ? str : null
}

function extractCheckinIdentity(params: {
  fields: Array<{ key: string; fieldType: FormFieldType; checkinMapping: string | null }>
  answers: Record<string, unknown>
  fallbackUser?: { name: string; email: string; batch: string | null } | null
}): ExtractedCheckinIdentity {
  const byMapping = new Map<string, string>()

  for (const field of params.fields) {
    const text = answerToText(params.answers[field.key])
    if (!text) continue

    if (field.checkinMapping) {
      byMapping.set(field.checkinMapping, text)
      continue
    }

    const k = field.key.toLowerCase()
    if (!byMapping.has("PARTICIPANT_EMAIL") && (field.fieldType === FormFieldType.EMAIL || k.includes("email"))) {
      byMapping.set("PARTICIPANT_EMAIL", text)
    } else if (!byMapping.has("PARTICIPANT_NAME") && (k === "name" || k === "full_name" || k === "participant_name")) {
      byMapping.set("PARTICIPANT_NAME", text)
    } else if (!byMapping.has("ROLL_NUMBER") && k.includes("roll")) {
      byMapping.set("ROLL_NUMBER", text)
    } else if (!byMapping.has("BATCH") && (k === "batch" || k === "year")) {
      byMapping.set("BATCH", text)
    } else if (
      !byMapping.has("TEAM_OR_HANDLE") &&
      (k.includes("handle") || k.includes("team") || k.includes("cf"))
    ) {
      byMapping.set("TEAM_OR_HANDLE", text)
    }
  }

  const rawEmail =
    byMapping.get("PARTICIPANT_EMAIL") ?? params.fallbackUser?.email ?? null
  const normalizedEmail =
    rawEmail && EMAIL_SCHEMA.safeParse(rawEmail).success
      ? rawEmail.trim().toLowerCase()
      : null

  return {
    participantName:
      byMapping.get("PARTICIPANT_NAME")?.slice(0, 120) ??
      params.fallbackUser?.name?.slice(0, 120) ??
      null,
    participantEmail: normalizedEmail,
    rollNumber: byMapping.get("ROLL_NUMBER")?.slice(0, 40) ?? null,
    batch:
      byMapping.get("BATCH")?.slice(0, 40) ??
      params.fallbackUser?.batch?.slice(0, 40) ??
      null,
    teamOrHandle: byMapping.get("TEAM_OR_HANDLE")?.slice(0, 80) ?? null,
    notes: byMapping.get("NOTES")?.slice(0, 400) ?? null,
  }
}

function validateAndNormalizeFieldValue(
  field: {
    key: string
    label: string
    fieldType: FormFieldType
    required: boolean
    options: string[]
  },
  rawValue: unknown,
): string | string[] | boolean | null {
  switch (field.fieldType) {
    case FormFieldType.CHECKBOX: {
      const checked = rawValue === true || rawValue === "true" || rawValue === "on"
      if (field.required && !checked) {
        throw new HttpError(400, `"${field.label}" must be checked.`)
      }
      return checked
    }

    case FormFieldType.MULTI_SELECT: {
      const values = Array.isArray(rawValue)
        ? rawValue.map((item) => String(item).trim()).filter(Boolean)
        : []
      const allowed = new Set(field.options)
      const validValues = values.filter((v) => allowed.has(v))
      if (values.length !== validValues.length) {
        throw new HttpError(400, `Invalid selection submitted for "${field.label}".`)
      }
      if (field.required && validValues.length === 0) {
        throw new HttpError(400, `Select at least one option for "${field.label}".`)
      }
      return validValues
    }

    case FormFieldType.SELECT: {
      const val = typeof rawValue === "string" ? rawValue.trim() : ""
      if (!val) {
        if (field.required) {
          throw new HttpError(400, `Please select an option for "${field.label}".`)
        }
        return null
      }
      if (!field.options.includes(val)) {
        throw new HttpError(400, `Invalid option chosen for "${field.label}".`)
      }
      return val
    }

    case FormFieldType.EMAIL: {
      const val = typeof rawValue === "string" ? rawValue.trim().toLowerCase() : ""
      if (!val) {
        if (field.required) {
          throw new HttpError(400, `"${field.label}" is required.`)
        }
        return null
      }
      if (!EMAIL_SCHEMA.safeParse(val).success) {
        throw new HttpError(400, `Enter a valid email address for "${field.label}".`)
      }
      return val
    }

    case FormFieldType.URL: {
      const val = typeof rawValue === "string" ? rawValue.trim() : ""
      if (!val) {
        if (field.required) {
          throw new HttpError(400, `"${field.label}" is required.`)
        }
        return null
      }
      try {
        const parsedUrl = new URL(val)
        if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
          throw new Error("Invalid protocol")
        }
        return parsedUrl.toString()
      } catch {
        throw new HttpError(400, `Enter a valid http(s) URL for "${field.label}".`)
      }
    }

    case FormFieldType.NUMBER: {
      const val =
        typeof rawValue === "number"
          ? String(rawValue)
          : typeof rawValue === "string"
            ? rawValue.trim()
            : ""
      if (!val) {
        if (field.required) {
          throw new HttpError(400, `"${field.label}" is required.`)
        }
        return null
      }
      const num = Number(val)
      if (!Number.isFinite(num)) {
        throw new HttpError(400, `"${field.label}" must be a valid number.`)
      }
      return val
    }

    case FormFieldType.PHONE:
    case FormFieldType.SHORT_TEXT:
    case FormFieldType.LONG_TEXT: {
      const maxLen = field.fieldType === FormFieldType.LONG_TEXT ? 5000 : 500
      const val = typeof rawValue === "string" ? rawValue.trim() : ""
      if (!val) {
        if (field.required) {
          throw new HttpError(400, `"${field.label}" is required.`)
        }
        return null
      }
      if (val.length > maxLen) {
        throw new HttpError(
          400,
          `"${field.label}" exceeds the ${maxLen}-character limit.`,
        )
      }
      return val
    }
  }
}

/** Upserts a form submission into EventCheckin idempotently, issuing an ALG-XXX pass code. */
async function syncOneSubmissionInTransaction(
  tx: Prisma.TransactionClient,
  params: {
    eventId: string
    submissionId: string
    identity: ExtractedCheckinIdentity
    formTitle: string
    actorUserId: string | null
  },
): Promise<{
  status: "synced" | "already_linked" | "skipped_missing_identity"
  checkinId: string | null
  passCode: string | null
}> {
  if (!params.identity.participantName || !params.identity.participantEmail) {
    return { status: "skipped_missing_identity", checkinId: null, passCode: null }
  }

  const existingCheckin = await tx.eventCheckin.findUnique({
    where: {
      eventId_participantEmail: {
        eventId: params.eventId,
        participantEmail: params.identity.participantEmail,
      },
    },
    select: { id: true, passCode: true },
  })

  if (existingCheckin) {
    await tx.clubFormSubmission.update({
      where: { id: params.submissionId },
      data: {
        syncedCheckinId: existingCheckin.id,
        passCode: existingCheckin.passCode,
      },
    })
    return {
      status: "already_linked",
      checkinId: existingCheckin.id,
      passCode: existingCheckin.passCode,
    }
  }

  const existingCodes = await tx.eventCheckin.findMany({
    where: { eventId: params.eventId },
    select: { passCode: true },
  })
  const passCode = formatPassCode(
    getNextPassCodeNumber(existingCodes.map((row) => row.passCode)),
  )

  const createdCheckin = await tx.eventCheckin.create({
    data: {
      eventId: params.eventId,
      passCode,
      participantName: params.identity.participantName,
      participantEmail: params.identity.participantEmail,
      rollNumber: params.identity.rollNumber,
      batch: params.identity.batch,
      teamOrHandle: params.identity.teamOrHandle,
      status: CheckinStatus.REGISTERED,
      notes:
        params.identity.notes ?? `Registered via form: ${params.formTitle}`,
    },
    select: { id: true, passCode: true },
  })

  await tx.clubFormSubmission.update({
    where: { id: params.submissionId },
    data: {
      syncedCheckinId: createdCheckin.id,
      passCode: createdCheckin.passCode,
    },
  })

  await tx.auditLog.create({
    data: {
      actorUserId: params.actorUserId,
      action: "FORM_SUBMISSION_SYNCED_TO_CHECKIN",
      metadata: {
        eventId: params.eventId,
        submissionId: params.submissionId,
        checkinId: createdCheckin.id,
        passCode: createdCheckin.passCode,
        participantEmail: params.identity.participantEmail,
      },
    },
  })

  return {
    status: "synced",
    checkinId: createdCheckin.id,
    passCode: createdCheckin.passCode,
  }
}

const formSummaryInclude = {
  event: {
    select: {
      id: true,
      title: true,
      startsAt: true,
      venueSummary: true,
      status: true,
    },
  },
  createdBy: {
    select: { id: true, name: true, email: true },
  },
  _count: {
    select: {
      fields: true,
      submissions: true,
    },
  },
} satisfies Prisma.ClubFormInclude

interface FormSubmissionCounts {
  confirmedCount: number
  waitlistCount: number
}

async function loadFormSubmissionCountsMap(
  formIds: string[],
): Promise<Map<string, FormSubmissionCounts>> {
  const countsMap = new Map<string, FormSubmissionCounts>()
  if (formIds.length === 0) {
    return countsMap
  }
  const prisma = requirePrismaClient()
  const rows = await prisma.clubFormSubmission.groupBy({
    by: ["formId", "status"],
    where: { formId: { in: formIds } },
    _count: { _all: true },
  })
  for (const row of rows) {
    const entry = countsMap.get(row.formId) ?? {
      confirmedCount: 0,
      waitlistCount: 0,
    }
    if (row.status === FormSubmissionStatus.WAITLISTED) {
      entry.waitlistCount += row._count._all
    } else {
      entry.confirmedCount += row._count._all
    }
    countsMap.set(row.formId, entry)
  }
  return countsMap
}

function serializeFormSummary(
  form: Prisma.ClubFormGetPayload<{ include: typeof formSummaryInclude }>,
  counts?: FormSubmissionCounts,
) {
  const confirmedCount = counts?.confirmedCount ?? form._count.submissions
  const waitlistCount = counts?.waitlistCount ?? 0
  const maxSubmissions = form.maxSubmissions ?? null
  const remainingSeats =
    maxSubmissions !== null ? Math.max(0, maxSubmissions - confirmedCount) : null
  const isFull = maxSubmissions !== null && confirmedCount >= maxSubmissions

  return {
    id: form.id,
    slug: form.slug,
    title: form.title,
    description: form.description,
    status: form.status,
    visibility: form.visibility,
    eventId: form.eventId,
    event: form.event
      ? {
          id: form.event.id,
          title: form.event.title,
          startsAt: form.event.startsAt.toISOString(),
          venueSummary: form.event.venueSummary,
          status: form.event.status,
        }
      : null,
    autoSyncCheckin: form.autoSyncCheckin,
    allowMultiple: form.allowMultiple,
    maxSubmissions,
    waitlistEnabled: form.waitlistEnabled,
    confirmedCount,
    waitlistCount,
    remainingSeats,
    isFull,
    closesAt: form.closesAt ? form.closesAt.toISOString() : null,
    confirmationMessage: form.confirmationMessage,
    createdBy: form.createdBy,
    fieldCount: form._count.fields,
    submissionCount: form._count.submissions,
    createdAt: form.createdAt.toISOString(),
    updatedAt: form.updatedAt.toISOString(),
  }
}

export async function listFormsWorkspace(actor: AuthUser) {
  const prisma = requirePrismaClient()
  const isManager = canManageForms(actor)

  const [forms, events] = await Promise.all([
    prisma.clubForm.findMany({
      where: isManager
        ? undefined
        : {
            status: FormStatus.PUBLISHED,
          },
      include: formSummaryInclude,
      orderBy: [{ updatedAt: "desc" }],
    }),
    isManager
      ? prisma.event.findMany({
          where: { status: { not: "CANCELLED" } },
          select: {
            id: true,
            title: true,
            startsAt: true,
            status: true,
          },
          orderBy: [{ startsAt: "desc" }],
          take: 40,
        })
      : Promise.resolve([]),
  ])

  const countsMap = await loadFormSubmissionCountsMap(forms.map((f) => f.id))

  return {
    canManage: isManager,
    forms: forms.map((form) => serializeFormSummary(form, countsMap.get(form.id))),
    events: events.map((ev) => ({
      id: ev.id,
      title: ev.title,
      startsAt: ev.startsAt.toISOString(),
      status: ev.status,
    })),
  }
}

export async function getFormDetail(params: {
  actor: AuthUser
  formId: string
}) {
  if (!canManageForms(params.actor)) {
    throw new HttpError(
      403,
      "Form builder and response management access required.",
    )
  }

  const prisma = requirePrismaClient()
  const form = await prisma.clubForm.findUnique({
    where: { id: params.formId },
    include: {
      ...formSummaryInclude,
      fields: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
      submissions: {
        include: {
          submittedBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 101,
      },
    },
  })

  if (!form) {
    throw new HttpError(404, "Form not found.")
  }

  const [countsMap, waitlistedOrder] = await Promise.all([
    loadFormSubmissionCountsMap([form.id]),
    prisma.clubFormSubmission.findMany({
      where: {
        formId: form.id,
        status: FormSubmissionStatus.WAITLISTED,
      },
      select: { id: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ])

  const waitlistPosMap = new Map<string, number>()
  waitlistedOrder.forEach((row, index) => {
    waitlistPosMap.set(row.id, index + 1)
  })

  const hasMoreSubmissions = form.submissions.length > 100
  const visibleSubmissions = hasMoreSubmissions
    ? form.submissions.slice(0, 100)
    : form.submissions
  const submissionsNextCursor = hasMoreSubmissions
    ? (visibleSubmissions[visibleSubmissions.length - 1]?.id ?? null)
    : null

  return {
    form: {
      ...serializeFormSummary(form, countsMap.get(form.id)),
      fields: form.fields.map((field) => ({
        id: field.id,
        key: field.key,
        label: field.label,
        helpText: field.helpText,
        fieldType: field.fieldType,
        required: field.required,
        placeholder: field.placeholder,
        options: field.options,
        checkinMapping: field.checkinMapping,
        sortOrder: field.sortOrder,
      })),
      submissions: visibleSubmissions.map((sub) => ({
        id: sub.id,
        submitterName: sub.submitterName,
        submitterEmail: sub.submitterEmail,
        submittedBy: sub.submittedBy,
        answers: sub.answers as Record<string, unknown>,
        status: sub.status,
        waitlistPosition:
          sub.status === FormSubmissionStatus.WAITLISTED
            ? (waitlistPosMap.get(sub.id) ?? null)
            : null,
        syncedCheckinId: sub.syncedCheckinId,
        passCode: sub.passCode,
        createdAt: sub.createdAt.toISOString(),
      })),
      submissionsNextCursor,
    },
  }
}

export async function listFormSubmissions(params: {
  actor: AuthUser
  formId: string
  limit?: number
  cursor?: string
}) {
  if (!canManageForms(params.actor)) {
    throw new HttpError(
      403,
      "Form builder and response management access required.",
    )
  }

  const prisma = requirePrismaClient()
  const form = await prisma.clubForm.findUnique({
    where: { id: params.formId },
    select: { id: true },
  })
  if (!form) {
    throw new HttpError(404, "Form not found.")
  }

  const take = Math.min(250, Math.max(1, params.limit ?? 100))
  const [rows, waitlistedOrder] = await Promise.all([
    prisma.clubFormSubmission.findMany({
      where: { formId: form.id },
      include: {
        submittedBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    }),
    prisma.clubFormSubmission.findMany({
      where: {
        formId: form.id,
        status: FormSubmissionStatus.WAITLISTED,
      },
      select: { id: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ])

  const waitlistPosMap = new Map<string, number>()
  waitlistedOrder.forEach((row, index) => {
    waitlistPosMap.set(row.id, index + 1)
  })

  const hasMore = rows.length > take
  const pageRows = hasMore ? rows.slice(0, take) : rows
  const nextCursor = hasMore ? pageRows[pageRows.length - 1]?.id ?? null : null

  return {
    submissions: pageRows.map((sub) => ({
      id: sub.id,
      submitterName: sub.submitterName,
      submitterEmail: sub.submitterEmail,
      submittedBy: sub.submittedBy,
      answers: sub.answers as Record<string, unknown>,
      status: sub.status,
      waitlistPosition:
        sub.status === FormSubmissionStatus.WAITLISTED
          ? (waitlistPosMap.get(sub.id) ?? null)
          : null,
      syncedCheckinId: sub.syncedCheckinId,
      passCode: sub.passCode,
      createdAt: sub.createdAt.toISOString(),
    })),
    nextCursor,
  }
}

export async function createForm(params: {
  actor: AuthUser
  input: z.infer<typeof upsertFormSchema>
}) {
  if (!canManageForms(params.actor)) {
    throw new HttpError(403, "Form management permission required.")
  }

  const prisma = requirePrismaClient()
  const [slug, eventId] = await Promise.all([
    resolveFormSlug({
      explicitSlug: params.input.slug,
      title: params.input.title,
    }),
    assertLinkedEventExists(params.input.eventId),
  ])
  const closesAt = parseOptionalCloseDate(params.input.closesAt)
  const fields = prepareFieldsForPersistence(params.input.fields)

  const created = await prisma.$transaction(async (tx) => {
    const saved = await tx.clubForm.create({
      data: {
        slug,
        title: params.input.title.trim(),
        description: normalizeOptionalString(params.input.description),
        status: params.input.status,
        visibility: params.input.visibility,
        eventId,
        autoSyncCheckin: eventId ? params.input.autoSyncCheckin : false,
        allowMultiple: params.input.allowMultiple,
        maxSubmissions: params.input.maxSubmissions ?? null,
        waitlistEnabled: Boolean(
          params.input.maxSubmissions && params.input.waitlistEnabled,
        ),
        closesAt,
        confirmationMessage: normalizeOptionalString(
          params.input.confirmationMessage,
        ),
        createdByUserId: params.actor.id,
        fields: {
          create: fields.map((f) => ({
            key: f.key,
            label: f.label,
            helpText: f.helpText,
            fieldType: f.fieldType,
            required: f.required,
            placeholder: f.placeholder,
            options: f.options,
            checkinMapping: f.checkinMapping,
            sortOrder: f.sortOrder,
          })),
        },
      },
      select: { id: true, slug: true, title: true },
    })

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "FORM_CREATED",
        metadata: {
          formId: saved.id,
          slug: saved.slug,
          title: saved.title,
          fieldCount: fields.length,
        },
      },
    })

    return saved
  })

  return getFormDetail({ actor: params.actor, formId: created.id })
}

export async function updateForm(params: {
  actor: AuthUser
  formId: string
  input: z.infer<typeof patchFormSchema>
}) {
  if (!canManageForms(params.actor)) {
    throw new HttpError(403, "Form management permission required.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.clubForm.findUnique({
    where: { id: params.formId },
    select: {
      id: true,
      title: true,
      slug: true,
      eventId: true,
      autoSyncCheckin: true,
      maxSubmissions: true,
      waitlistEnabled: true,
    },
  })
  if (!existing) {
    throw new HttpError(404, "Form not found.")
  }

  const nextTitle = params.input.title?.trim() ?? existing.title
  const nextSlug =
    params.input.slug !== undefined
      ? await resolveFormSlug({
          explicitSlug: params.input.slug,
          title: nextTitle,
          excludeFormId: existing.id,
        })
      : existing.slug

  const nextEventId =
    params.input.eventId !== undefined
      ? await assertLinkedEventExists(params.input.eventId)
      : existing.eventId

  const nextAutoSync =
    params.input.autoSyncCheckin ?? existing.autoSyncCheckin
  const nextMaxSubmissions =
    params.input.maxSubmissions !== undefined
      ? (params.input.maxSubmissions ?? null)
      : existing.maxSubmissions
  const nextWaitlistEnabled =
    nextMaxSubmissions !== null
      ? (params.input.waitlistEnabled ?? existing.waitlistEnabled)
      : false
  const preparedFields = params.input.fields
    ? prepareFieldsForPersistence(params.input.fields)
    : null
  const closesAt =
    params.input.closesAt !== undefined
      ? parseOptionalCloseDate(params.input.closesAt)
      : undefined

  await prisma.$transaction(async (tx) => {
    await tx.clubForm.update({
      where: { id: existing.id },
      data: {
        title: nextTitle,
        slug: nextSlug,
        ...(params.input.description !== undefined
          ? { description: normalizeOptionalString(params.input.description) }
          : {}),
        ...(params.input.status ? { status: params.input.status } : {}),
        ...(params.input.visibility
          ? { visibility: params.input.visibility }
          : {}),
        eventId: nextEventId,
        autoSyncCheckin: nextEventId ? nextAutoSync : false,
        ...(params.input.allowMultiple !== undefined
          ? { allowMultiple: params.input.allowMultiple }
          : {}),
        maxSubmissions: nextMaxSubmissions,
        waitlistEnabled: nextWaitlistEnabled,
        ...(closesAt !== undefined ? { closesAt } : {}),
        ...(params.input.confirmationMessage !== undefined
          ? {
              confirmationMessage: normalizeOptionalString(
                params.input.confirmationMessage,
              ),
            }
          : {}),
      },
    })

    if (preparedFields) {
      await tx.clubFormField.deleteMany({ where: { formId: existing.id } })
      await tx.clubFormField.createMany({
        data: preparedFields.map((f) => ({
          formId: existing.id,
          key: f.key,
          label: f.label,
          helpText: f.helpText,
          fieldType: f.fieldType,
          required: f.required,
          placeholder: f.placeholder,
          options: f.options,
          checkinMapping: f.checkinMapping,
          sortOrder: f.sortOrder,
        })),
      })
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "FORM_UPDATED",
        metadata: {
          formId: existing.id,
          slug: nextSlug,
          status: params.input.status ?? null,
        },
      },
    })
  })

  return getFormDetail({ actor: params.actor, formId: existing.id })
}

export async function deleteForm(params: {
  actor: AuthUser
  formId: string
}) {
  if (!canManageForms(params.actor)) {
    throw new HttpError(403, "Form management permission required.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.clubForm.findUnique({
    where: { id: params.formId },
    select: { id: true, title: true, slug: true },
  })
  if (!existing) {
    throw new HttpError(404, "Form not found.")
  }

  await prisma.$transaction(async (tx) => {
    await tx.clubForm.delete({ where: { id: existing.id } })
    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "FORM_DELETED",
        metadata: {
          formId: existing.id,
          slug: existing.slug,
          title: existing.title,
        },
      },
    })
  })

  return { deletedId: existing.id }
}

export async function syncFormSubmissionsToCheckins(params: {
  actor: AuthUser
  formId: string
}) {
  if (!canManageForms(params.actor)) {
    throw new HttpError(403, "Form management permission required.")
  }

  const prisma = requirePrismaClient()
  const form = await prisma.clubForm.findUnique({
    where: { id: params.formId },
    include: {
      fields: {
        orderBy: [{ sortOrder: "asc" }],
      },
      submissions: {
        where: {
          syncedCheckinId: null,
          status: FormSubmissionStatus.CONFIRMED,
        },
        include: {
          submittedBy: { select: { name: true, email: true, batch: true } },
        },
        orderBy: [{ createdAt: "asc" }],
      },
    },
  })

  if (!form) {
    throw new HttpError(404, "Form not found.")
  }
  if (!form.eventId) {
    throw new HttpError(
      400,
      "Link this form to an Event before syncing responses into Check-in.",
    )
  }

  const result = await prisma.$transaction(async (tx) => {
    let syncedCount = 0
    let alreadyLinkedCount = 0
    let skippedMissingIdentityCount = 0

    for (const sub of form.submissions) {
      const identity = extractCheckinIdentity({
        fields: form.fields,
        answers: (sub.answers ?? {}) as Record<string, unknown>,
        fallbackUser: sub.submittedBy,
      })
      const outcome = await syncOneSubmissionInTransaction(tx, {
        eventId: form.eventId!,
        submissionId: sub.id,
        identity,
        formTitle: form.title,
        actorUserId: params.actor.id,
      })

      if (outcome.status === "synced") syncedCount += 1
      else if (outcome.status === "already_linked") alreadyLinkedCount += 1
      else skippedMissingIdentityCount += 1
    }

    return { syncedCount, alreadyLinkedCount, skippedMissingIdentityCount }
  })

  return result
}

export async function buildFormSubmissionsCsv(params: {
  actor: AuthUser
  formId: string
}): Promise<{ filename: string; csv: string }> {
  if (!canManageForms(params.actor)) {
    throw new HttpError(403, "Form management permission required.")
  }

  const prisma = requirePrismaClient()
  const form = await prisma.clubForm.findUnique({
    where: { id: params.formId },
    include: {
      fields: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      submissions: {
        orderBy: [{ createdAt: "asc" }],
      },
    },
  })

  if (!form) {
    throw new HttpError(404, "Form not found.")
  }

  const headers = [
    "Submission ID",
    "Submitted At",
    "Submitter Name",
    "Submitter Email",
    "Registration Status",
    "Event Pass Code",
    ...form.fields.map((f) => f.label),
  ]

  const rows = form.submissions.map((sub) => {
    const answers = (sub.answers ?? {}) as Record<string, unknown>
    return [
      sub.id,
      sub.createdAt.toISOString(),
      sub.submitterName ?? "",
      sub.submitterEmail ?? "",
      sub.status,
      sub.passCode ?? "",
      ...form.fields.map((f) => answers[f.key] ?? ""),
    ]
  })

  return {
    filename: `${form.slug}-submissions.csv`,
    csv: buildCsvDocument(headers, rows),
  }
}

export async function promoteWaitlistedSubmission(params: {
  actor: AuthUser
  formId: string
  submissionId: string
}) {
  if (!canManageForms(params.actor)) {
    throw new HttpError(403, "Form management permission required.")
  }

  const prisma = requirePrismaClient()
  const result = await prisma.$transaction(async (tx) => {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "ClubForm" WHERE id = ${params.formId} FOR UPDATE`
    }
    const form = await tx.clubForm.findUnique({
      where: { id: params.formId },
      include: {
        fields: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      },
    })
    if (!form) {
      throw new HttpError(404, "Form not found.")
    }

    const submission = await tx.clubFormSubmission.findFirst({
      where: { id: params.submissionId, formId: form.id },
      include: {
        submittedBy: { select: { name: true, email: true, batch: true } },
      },
    })
    if (!submission) {
      throw new HttpError(404, "Form submission not found.")
    }
    if (submission.status !== FormSubmissionStatus.WAITLISTED) {
      throw new HttpError(409, "Submission is already confirmed.")
    }

    await tx.clubFormSubmission.update({
      where: { id: submission.id },
      data: { status: FormSubmissionStatus.CONFIRMED },
    })

    const identity = extractCheckinIdentity({
      fields: form.fields,
      answers: (submission.answers ?? {}) as Record<string, unknown>,
      fallbackUser: submission.submittedBy,
    })

    let passCode: string | null = submission.passCode
    if (form.autoSyncCheckin && form.eventId && !submission.syncedCheckinId) {
      const syncResult = await syncOneSubmissionInTransaction(tx, {
        eventId: form.eventId,
        submissionId: submission.id,
        identity,
        formTitle: form.title,
        actorUserId: params.actor.id,
      })
      passCode = syncResult.passCode
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "FORM_WAITLIST_PROMOTED",
        metadata: {
          formId: form.id,
          submissionId: submission.id,
          passCode,
          participantEmail:
            identity.participantEmail ?? submission.submitterEmail,
        },
      },
    })

    return {
      form,
      submission,
      identity,
      passCode,
    }
  })

  const recipientEmail =
    result.identity.participantEmail ?? result.submission.submitterEmail
  if (recipientEmail) {
    await sendAutomatedPassConfirmation({
      recipientName:
        result.identity.participantName ?? result.submission.submitterName,
      recipientEmail,
      eventId: result.form.eventId,
      formId: result.form.id,
      formTitle: result.form.title,
      passCode: result.passCode,
      triggerSource: "WAITLIST_PROMOTED",
    })
  }

  return getFormDetail({ actor: params.actor, formId: params.formId })
}

export async function getPublicFormBySlug(params: {
  slug: string
  actor?: AuthUser
}) {
  const prisma = requirePrismaClient()
  const cleanSlug = slugifyLabel(params.slug)
  const form = await prisma.clubForm.findUnique({
    where: { slug: cleanSlug },
    include: {
      event: {
        select: {
          id: true,
          title: true,
          startsAt: true,
          venueSummary: true,
        },
      },
      fields: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  })

  if (!form) {
    throw new HttpError(404, "Form not found.")
  }

  if (form.status !== FormStatus.PUBLISHED) {
    throw new HttpError(
      410,
      form.status === FormStatus.CLOSED
        ? "This form has been closed and is no longer accepting submissions."
        : "This form is not currently accepting public submissions.",
    )
  }

  if (form.closesAt && form.closesAt.getTime() <= Date.now()) {
    throw new HttpError(
      410,
      "The submission deadline for this form has passed.",
    )
  }

  if (form.visibility === FormVisibility.CLUB_ONLY && !params.actor) {
    throw new HttpError(
      401,
      "Sign in with your Algonauts account to view and submit this club-only form.",
    )
  }

  const countsMap = await loadFormSubmissionCountsMap([form.id])
  const counts = countsMap.get(form.id) ?? {
    confirmedCount: 0,
    waitlistCount: 0,
  }
  const maxSubmissions = form.maxSubmissions ?? null
  const isFull =
    maxSubmissions !== null && counts.confirmedCount >= maxSubmissions
  const remainingSeats =
    maxSubmissions !== null
      ? Math.max(0, maxSubmissions - counts.confirmedCount)
      : null

  if (isFull && !form.waitlistEnabled) {
    throw new HttpError(
      410,
      `Registration is full — all ${maxSubmissions} seats have been filled.`,
    )
  }

  return {
    form: {
      id: form.id,
      slug: form.slug,
      title: form.title,
      description: form.description,
      visibility: form.visibility,
      autoSyncCheckin: Boolean(form.eventId && form.autoSyncCheckin),
      allowMultiple: form.allowMultiple,
      maxSubmissions,
      waitlistEnabled: form.waitlistEnabled,
      confirmedCount: counts.confirmedCount,
      waitlistCount: counts.waitlistCount,
      remainingSeats,
      isFull,
      closesAt: form.closesAt ? form.closesAt.toISOString() : null,
      event: form.event
        ? {
            id: form.event.id,
            title: form.event.title,
            startsAt: form.event.startsAt.toISOString(),
            venueSummary: form.event.venueSummary,
          }
        : null,
      fields: form.fields.map((field) => ({
        id: field.id,
        key: field.key,
        label: field.label,
        helpText: field.helpText,
        fieldType: field.fieldType,
        required: field.required,
        placeholder: field.placeholder,
        options: field.options,
        checkinMapping: field.checkinMapping,
      })),
    },
    viewer: params.actor
      ? { name: params.actor.name, email: params.actor.email, batch: params.actor.batch }
      : null,
  }
}

export async function submitPublicForm(params: {
  slug: string
  actor?: AuthUser
  input: z.infer<typeof submitPublicFormSchema>
}) {
  const prisma = requirePrismaClient()
  const cleanSlug = slugifyLabel(params.slug)
  const form = await prisma.clubForm.findUnique({
    where: { slug: cleanSlug },
    include: {
      fields: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
    },
  })

  if (!form) {
    throw new HttpError(404, "Form not found.")
  }
  if (form.status !== FormStatus.PUBLISHED) {
    throw new HttpError(
      410,
      "This form is currently closed and not accepting responses.",
    )
  }
  if (form.closesAt && form.closesAt.getTime() <= Date.now()) {
    throw new HttpError(
      410,
      "The deadline for this form has passed.",
    )
  }
  if (form.visibility === FormVisibility.CLUB_ONLY && !params.actor) {
    throw new HttpError(
      401,
      "Please sign in with your Algonauts account before submitting.",
    )
  }

  const normalizedAnswers: Record<string, string | string[] | boolean | null> = {}
  for (const field of form.fields) {
    normalizedAnswers[field.key] = validateAndNormalizeFieldValue(
      field,
      params.input.answers[field.key],
    )
  }

  const identity = extractCheckinIdentity({
    fields: form.fields,
    answers: normalizedAnswers,
    fallbackUser: params.actor
      ? {
          name: params.actor.name,
          email: params.actor.email,
          batch: params.actor.batch,
        }
      : null,
  })

  const outcome = await prisma.$transaction(async (tx) => {
    // Serialize concurrent writes to the same form so capacity & unique guards stay atomic.
    if (
      typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function"
    ) {
      await tx.$executeRaw`SELECT id FROM "ClubForm" WHERE id = ${form.id} FOR UPDATE`
    }

    if (!form.allowMultiple && identity.participantEmail) {
      const duplicate = await tx.clubFormSubmission.findFirst({
        where: {
          formId: form.id,
          submitterEmail: identity.participantEmail,
        },
        select: { id: true, passCode: true, status: true },
      })
      if (duplicate) {
        // Never leak registration status or check-in passCode on unauthenticated/duplicate submits
        throw new HttpError(
          409,
          "A registration with this email has already been submitted for this form.",
        )
      }
    }

    let submissionStatus: FormSubmissionStatus = FormSubmissionStatus.CONFIRMED
    let waitlistPosition: number | null = null

    if (form.maxSubmissions !== null) {
      const confirmedCount = await tx.clubFormSubmission.count({
        where: {
          formId: form.id,
          status: FormSubmissionStatus.CONFIRMED,
        },
      })
      if (confirmedCount >= form.maxSubmissions) {
        if (!form.waitlistEnabled) {
          throw new HttpError(
            409,
            `Registration is full (${form.maxSubmissions}/${form.maxSubmissions} seats filled).`,
          )
        }
        submissionStatus = FormSubmissionStatus.WAITLISTED
        const currentWaitlist = await tx.clubFormSubmission.count({
          where: {
            formId: form.id,
            status: FormSubmissionStatus.WAITLISTED,
          },
        })
        waitlistPosition = currentWaitlist + 1
      }
    }

    const submission = await tx.clubFormSubmission.create({
      data: {
        formId: form.id,
        submittedByUserId: params.actor?.id ?? null,
        submitterName: identity.participantName,
        submitterEmail: identity.participantEmail,
        answers: normalizedAnswers,
        status: submissionStatus,
      },
    })

    let passCode: string | null = null
    let syncedCheckinId: string | null = null
    if (
      submissionStatus === FormSubmissionStatus.CONFIRMED &&
      form.autoSyncCheckin &&
      form.eventId
    ) {
      const syncResult = await syncOneSubmissionInTransaction(tx, {
        eventId: form.eventId,
        submissionId: submission.id,
        identity,
        formTitle: form.title,
        actorUserId: params.actor?.id ?? form.createdByUserId,
      })
      passCode = syncResult.passCode
      syncedCheckinId = syncResult.checkinId
    }

    return {
      submission,
      passCode,
      syncedCheckinId,
      status: submissionStatus,
      waitlistPosition,
    }
  })

  // Only send automated confirmation email to the signed-in actor's own verified address;
  // unauthenticated public submits must never act as an outbound email relay.
  const canEmailActor =
    Boolean(params.actor?.email) &&
    Boolean(identity.participantEmail) &&
    params.actor!.email.toLowerCase() === identity.participantEmail!.toLowerCase()

  if (canEmailActor && identity.participantEmail) {
    await sendAutomatedPassConfirmation({
      recipientName: identity.participantName,
      recipientEmail: identity.participantEmail,
      eventId: form.eventId,
      formId: form.id,
      formTitle: form.title,
      passCode: outcome.passCode,
      triggerSource: "FORM_SUBMIT",
      isWaitlisted: outcome.status === FormSubmissionStatus.WAITLISTED,
      waitlistPosition: outcome.waitlistPosition,
    })
  }

  return {
    submission: {
      id: outcome.submission.id,
      status: outcome.status,
      waitlistPosition: outcome.waitlistPosition,
      passCode: outcome.passCode,
      syncedCheckinId: outcome.syncedCheckinId,
      confirmationMessage:
        outcome.status === FormSubmissionStatus.WAITLISTED
          ? `Seats are currently filled. You have been placed on the waitlist at position #${outcome.waitlistPosition ?? 1}.`
          : (form.confirmationMessage ??
            (outcome.passCode
              ? `Your registration is confirmed. Present Event Pass ${outcome.passCode} at the desk.`
              : "Your response has been recorded.")),
      createdAt: outcome.submission.createdAt.toISOString(),
    },
  }
}
