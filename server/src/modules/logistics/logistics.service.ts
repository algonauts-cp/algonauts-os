import { z } from "zod"
import {
  AssetCondition,
  CheckoutStatus,
  InventoryCategory,
  InventoryItemKind,
  type Prisma,
  ProcurementStatus,
  VendorCategory,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import type { AuthUser } from "../auth/auth.service.js"
import { buildCsvDocument } from "../members/csv.js"

const optionalUrlSchema = z
  .string()
  .trim()
  .max(400)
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
    "Enter a valid http:// or https:// URL.",
  )
  .optional()
  .nullable()

export const createInventoryItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .max(40)
    .transform((s) => s.toUpperCase())
    .optional()
    .nullable(),
  name: z.string().trim().min(2, "Item name is required.").max(120),
  category: z
    .enum([
      InventoryCategory.AUDIO_VIDEO,
      InventoryCategory.CABLES_ADAPTERS,
      InventoryCategory.PRINT_SIGNAGE,
      InventoryCategory.STATIONERY,
      InventoryCategory.SWAG_PRIZES,
      InventoryCategory.HARDWARE_MISC,
    ])
    .default(InventoryCategory.HARDWARE_MISC),
  kind: z
    .enum([InventoryItemKind.REUSABLE_ASSET, InventoryItemKind.CONSUMABLE])
    .default(InventoryItemKind.REUSABLE_ASSET),
  totalQty: z.number().int().min(0).max(100000),
  minThreshold: z.number().int().min(0).max(10000).default(0),
  condition: z
    .enum([
      AssetCondition.NEW,
      AssetCondition.GOOD,
      AssetCondition.FAIR,
      AssetCondition.DAMAGED,
      AssetCondition.RETIRED,
    ])
    .default(AssetCondition.GOOD),
  storageLocation: z.string().trim().max(120).optional().nullable(),
  unitLabel: z.string().trim().min(1).max(24).default("pcs"),
  notes: z.string().trim().max(1000).optional().nullable(),
})

export const updateInventoryItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .max(40)
    .transform((s) => s.toUpperCase())
    .optional()
    .nullable(),
  name: z.string().trim().min(2).max(120).optional(),
  category: z
    .enum([
      InventoryCategory.AUDIO_VIDEO,
      InventoryCategory.CABLES_ADAPTERS,
      InventoryCategory.PRINT_SIGNAGE,
      InventoryCategory.STATIONERY,
      InventoryCategory.SWAG_PRIZES,
      InventoryCategory.HARDWARE_MISC,
    ])
    .optional(),
  kind: z
    .enum([InventoryItemKind.REUSABLE_ASSET, InventoryItemKind.CONSUMABLE])
    .optional(),
  totalQty: z.number().int().min(0).max(100000).optional(),
  minThreshold: z.number().int().min(0).max(10000).optional(),
  condition: z
    .enum([
      AssetCondition.NEW,
      AssetCondition.GOOD,
      AssetCondition.FAIR,
      AssetCondition.DAMAGED,
      AssetCondition.RETIRED,
    ])
    .optional(),
  storageLocation: z.string().trim().max(120).optional().nullable(),
  unitLabel: z.string().trim().min(1).max(24).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  isActive: z.boolean().optional(),
})

export const createCheckoutSchema = z.object({
  itemId: z.string().trim().min(1, "Select an inventory item."),
  custodianUserId: z.string().trim().min(1, "Select a member custodian."),
  quantity: z.number().int().min(1).max(10000),
  purpose: z.string().trim().max(240).optional().nullable(),
  dueAt: z.string().trim().optional().nullable(),
  markConsumed: z.boolean().optional().default(false),
  notes: z.string().trim().max(600).optional().nullable(),
})

export const resolveCheckoutSchema = z.object({
  resolution: z.enum([
    CheckoutStatus.RETURNED,
    CheckoutStatus.DAMAGED_OR_LOST,
  ]),
  returnCondition: z
    .enum([
      AssetCondition.NEW,
      AssetCondition.GOOD,
      AssetCondition.FAIR,
      AssetCondition.DAMAGED,
      AssetCondition.RETIRED,
    ])
    .optional()
    .nullable(),
  notes: z.string().trim().max(600).optional().nullable(),
})

export const createVendorSchema = z.object({
  name: z.string().trim().min(2, "Vendor name is required.").max(120),
  category: z
    .enum([
      VendorCategory.PRINTING,
      VendorCategory.MERCHANDISE,
      VendorCategory.HARDWARE,
      VendorCategory.STATIONERY,
      VendorCategory.REFRESHMENTS,
      VendorCategory.AV_RENTAL,
      VendorCategory.OTHER,
    ])
    .default(VendorCategory.OTHER),
  contactPerson: z.string().trim().max(100).optional().nullable(),
  contactChannel: z.string().trim().max(120).optional().nullable(),
  email: z.string().trim().email("Enter a valid email.").optional().nullable().or(z.literal("")),
  address: z.string().trim().max(240).optional().nullable(),
  paymentTerms: z.string().trim().max(160).optional().nullable(),
  leadTimeDays: z.number().int().min(0).max(90).optional().nullable(),
  isPreferred: z.boolean().optional().default(true),
  notes: z.string().trim().max(1000).optional().nullable(),
})

export const updateVendorSchema = createVendorSchema.partial().extend({
  isActive: z.boolean().optional(),
})

export const createProcurementSchema = z.object({
  title: z.string().trim().min(2, "Request title is required.").max(140),
  eventLabel: z.string().trim().max(100).optional().nullable(),
  plannedItemName: z
    .string()
    .trim()
    .min(2, "Planned item name is required.")
    .max(140),
  plannedQty: z.number().int().min(1).max(100000),
  unitLabel: z.string().trim().min(1).max(24).default("pcs"),
  estimatedCostInr: z.number().int().min(0).max(10000000).optional().nullable(),
  plannedVendorId: z.string().trim().optional().nullable(),
  inventoryItemId: z.string().trim().optional().nullable(),
  neededBy: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
})

export const updateProcurementSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  eventLabel: z.string().trim().max(100).optional().nullable(),
  plannedItemName: z.string().trim().min(2).max(140).optional(),
  plannedQty: z.number().int().min(1).max(100000).optional(),
  unitLabel: z.string().trim().min(1).max(24).optional(),
  estimatedCostInr: z.number().int().min(0).max(10000000).optional().nullable(),
  plannedVendorId: z.string().trim().optional().nullable(),
  inventoryItemId: z.string().trim().optional().nullable(),
  receiptUrl: optionalUrlSchema,
  neededBy: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
})

export const fulfillProcurementSchema = z.object({
  isSubstituted: z.boolean().default(false),
  actualItemName: z.string().trim().max(140).optional().nullable(),
  actualQty: z.number().int().min(1).max(100000),
  actualCostInr: z.number().int().min(0).max(10000000).optional().nullable(),
  actualVendorId: z.string().trim().optional().nullable(),
  substitutionReason: z.string().trim().max(600).optional().nullable(),
  inventoryItemId: z.string().trim().optional().nullable(),
  restockInventory: z.boolean().optional().default(false),
  receiptUrl: optionalUrlSchema,
  notes: z.string().trim().max(1000).optional().nullable(),
})

function parseOptionalDate(raw?: string | null): Date | null {
  if (!raw?.trim()) {
    return null
  }
  const date = new Date(raw.trim())
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "Enter a valid date/time value.")
  }
  return date
}

export async function listInventoryItems(params?: {
  search?: string
  category?: string
  includeArchived?: boolean
  lowStockOnly?: boolean
}) {
  const prisma = requirePrismaClient()
  const rows = await prisma.inventoryItem.findMany({
    where: {
      ...(!params?.includeArchived ? { isActive: true } : {}),
      ...(params?.category && params.category !== "ALL"
        ? { category: params.category as InventoryCategory }
        : {}),
      ...(params?.search?.trim()
        ? {
            OR: [
              { name: { contains: params.search.trim(), mode: "insensitive" } },
              { sku: { contains: params.search.trim(), mode: "insensitive" } },
              {
                storageLocation: {
                  contains: params.search.trim(),
                  mode: "insensitive",
                },
              },
            ],
          }
        : {}),
    },
    include: {
      checkouts: {
        where: { status: CheckoutStatus.CHECKED_OUT },
        select: { id: true, quantity: true },
      },
      createdBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ isActive: "desc" }, { category: "asc" }, { name: "asc" }],
  })

  const formatted = rows
    .map((item) => {
      const checkedOutQty = item.checkouts.reduce(
        (sum, c) => sum + c.quantity,
        0,
      )
      const isLowStock = item.isActive && item.availableQty <= item.minThreshold
      return {
        id: item.id,
        sku: item.sku,
        name: item.name,
        category: item.category,
        kind: item.kind,
        totalQty: item.totalQty,
        availableQty: item.availableQty,
        checkedOutQty,
        activeCheckoutCount: item.checkouts.length,
        minThreshold: item.minThreshold,
        isLowStock,
        condition: item.condition,
        storageLocation: item.storageLocation,
        unitLabel: item.unitLabel,
        notes: item.notes,
        isActive: item.isActive,
        createdBy: item.createdBy,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      }
    })
    .filter((item) => (!params?.lowStockOnly ? true : item.isLowStock))

  return {
    items: formatted,
  }
}

export async function createInventoryItem(params: {
  actor: AuthUser
  input: z.infer<typeof createInventoryItemSchema>
}) {
  const prisma = requirePrismaClient()
  const sku = params.input.sku?.trim() || null
  if (sku) {
    const existing = await prisma.inventoryItem.findUnique({ where: { sku } })
    if (existing) {
      throw new HttpError(409, `SKU "${sku}" is already used by ${existing.name}.`)
    }
  }

  const created = await prisma.inventoryItem.create({
    data: {
      sku,
      name: params.input.name,
      category: params.input.category,
      kind: params.input.kind,
      totalQty: params.input.totalQty,
      availableQty: params.input.totalQty,
      minThreshold: params.input.minThreshold,
      condition: params.input.condition,
      storageLocation: params.input.storageLocation?.trim() || null,
      unitLabel: params.input.unitLabel,
      notes: params.input.notes?.trim() || null,
      createdByUserId: params.actor.id,
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "LOGISTICS_ITEM_CREATED",
      metadata: {
        itemId: created.id,
        name: created.name,
        totalQty: created.totalQty,
        kind: created.kind,
      },
    },
  })

  return { item: created }
}

export async function updateInventoryItem(params: {
  actor: AuthUser
  itemId: string
  input: z.infer<typeof updateInventoryItemSchema>
}) {
  const prisma = requirePrismaClient()

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.inventoryItem.findUnique({
      where: { id: params.itemId },
      include: {
        checkouts: {
          where: { status: CheckoutStatus.CHECKED_OUT },
          select: { quantity: true },
        },
      },
    })

    if (!existing) {
      throw new HttpError(404, "Inventory item not found.")
    }

    const activeCheckedOutQty = existing.checkouts.reduce(
      (sum, row) => sum + row.quantity,
      0,
    )

    if (params.input.isActive === false && activeCheckedOutQty > 0) {
      throw new HttpError(
        400,
        `Cannot archive "${existing.name}" while ${activeCheckedOutQty} unit(s) remain checked out.`,
      )
    }

    const nextSku =
      params.input.sku !== undefined
        ? params.input.sku?.trim() || null
        : existing.sku
    if (nextSku && nextSku !== existing.sku) {
      const conflict = await tx.inventoryItem.findUnique({
        where: { sku: nextSku },
      })
      if (conflict && conflict.id !== existing.id) {
        throw new HttpError(409, `SKU "${nextSku}" is already in use.`)
      }
    }

    const nextTotalQty =
      params.input.totalQty !== undefined
        ? params.input.totalQty
        : existing.totalQty
    if (nextTotalQty < activeCheckedOutQty) {
      throw new HttpError(
        400,
        `Total quantity cannot be less than currently checked-out quantity (${activeCheckedOutQty}).`,
      )
    }
    const nextAvailableQty = nextTotalQty - activeCheckedOutQty

    return tx.inventoryItem.update({
      where: { id: existing.id },
      data: {
        sku: nextSku,
        ...(params.input.name !== undefined ? { name: params.input.name } : {}),
        ...(params.input.category !== undefined
          ? { category: params.input.category }
          : {}),
        ...(params.input.kind !== undefined ? { kind: params.input.kind } : {}),
        totalQty: nextTotalQty,
        availableQty: nextAvailableQty,
        ...(params.input.minThreshold !== undefined
          ? { minThreshold: params.input.minThreshold }
          : {}),
        ...(params.input.condition !== undefined
          ? { condition: params.input.condition }
          : {}),
        ...(params.input.storageLocation !== undefined
          ? { storageLocation: params.input.storageLocation?.trim() || null }
          : {}),
        ...(params.input.unitLabel !== undefined
          ? { unitLabel: params.input.unitLabel }
          : {}),
        ...(params.input.notes !== undefined
          ? { notes: params.input.notes?.trim() || null }
          : {}),
        ...(params.input.isActive !== undefined
          ? { isActive: params.input.isActive }
          : {}),
      },
    })
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "LOGISTICS_ITEM_UPDATED",
      metadata: {
        itemId: updated.id,
        name: updated.name,
        totalQty: updated.totalQty,
        availableQty: updated.availableQty,
        isActive: updated.isActive,
      },
    },
  })

  return { item: updated }
}

const checkoutInclude = {
  item: {
    select: {
      id: true,
      name: true,
      sku: true,
      category: true,
      kind: true,
      unitLabel: true,
      storageLocation: true,
    },
  },
  custodian: {
    select: {
      id: true,
      name: true,
      email: true,
      graduationYear: true,
      batch: true,
      slackIdentities: {
        where: { workspace: { isActive: true, botTokenEnc: { not: null } } },
        select: { id: true },
      },
    },
  },
  issuedBy: { select: { id: true, name: true, email: true } },
  returnedBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.InventoryCheckoutInclude

type CheckoutWithRelations = Prisma.InventoryCheckoutGetPayload<{
  include: typeof checkoutInclude
}>

function formatCheckoutRecord(row: CheckoutWithRelations) {
  const now = Date.now()
  const isOverdue =
    row.status === CheckoutStatus.CHECKED_OUT &&
    row.dueAt !== null &&
    row.dueAt.getTime() < now

  return {
    id: row.id,
    item: row.item,
    custodian: {
      id: row.custodian.id,
      name: row.custodian.name,
      email: row.custodian.email,
      graduationYear: row.custodian.graduationYear,
      batch: row.custodian.batch,
      canDmSlack: row.custodian.slackIdentities.length > 0,
    },
    issuedBy: row.issuedBy,
    returnedBy: row.returnedBy,
    quantity: row.quantity,
    status: row.status,
    purpose: row.purpose,
    dueAt: row.dueAt ? row.dueAt.toISOString() : null,
    isOverdue,
    checkedOutAt: row.checkedOutAt.toISOString(),
    returnedAt: row.returnedAt ? row.returnedAt.toISOString() : null,
    returnCondition: row.returnCondition,
    notes: row.notes,
  }
}

export async function listInventoryCheckouts(params: {
  actor: AuthUser
  status?: string
  mineOnly?: boolean
}) {
  const prisma = requirePrismaClient()
  const rows = await prisma.inventoryCheckout.findMany({
    where: {
      ...(params.status && params.status !== "ALL"
        ? { status: params.status as CheckoutStatus }
        : {}),
      ...(params.mineOnly ? { custodianUserId: params.actor.id } : {}),
    },
    include: checkoutInclude,
    orderBy: [{ status: "asc" }, { dueAt: "asc" }, { checkedOutAt: "desc" }],
    take: 150,
  })

  return {
    checkouts: rows.map(formatCheckoutRecord),
  }
}

export async function createInventoryCheckout(params: {
  actor: AuthUser
  input: z.infer<typeof createCheckoutSchema>
}) {
  const prisma = requirePrismaClient()
  const dueAt = parseOptionalDate(params.input.dueAt)

  const custodian = await prisma.user.findUnique({
    where: { id: params.input.custodianUserId },
    select: { id: true, name: true, isActive: true },
  })
  if (!custodian || !custodian.isActive) {
    throw new HttpError(404, "Selected custodian member not found or inactive.")
  }

  const checkout = await prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.findUnique({
      where: { id: params.input.itemId },
    })
    if (!item || !item.isActive) {
      throw new HttpError(404, "Inventory item not found or archived.")
    }

    const consumeMode =
      params.input.markConsumed && item.kind === InventoryItemKind.CONSUMABLE

    const decremented = await tx.inventoryItem.updateMany({
      where: {
        id: item.id,
        availableQty: { gte: params.input.quantity },
        ...(consumeMode ? { totalQty: { gte: params.input.quantity } } : {}),
      },
      data: {
        availableQty: { decrement: params.input.quantity },
        ...(consumeMode
          ? { totalQty: { decrement: params.input.quantity } }
          : {}),
      },
    })

    if (decremented.count === 0) {
      throw new HttpError(
        400,
        `Insufficient stock: only ${item.availableQty} ${item.unitLabel} available for "${item.name}".`,
      )
    }

    return tx.inventoryCheckout.create({
      data: {
        itemId: item.id,
        custodianUserId: custodian.id,
        issuedByUserId: params.actor.id,
        quantity: params.input.quantity,
        status: consumeMode
          ? CheckoutStatus.CONSUMED
          : CheckoutStatus.CHECKED_OUT,
        purpose: params.input.purpose?.trim() || null,
        dueAt: consumeMode ? null : dueAt,
        returnedAt: consumeMode ? new Date() : null,
        notes: params.input.notes?.trim() || null,
      },
      include: checkoutInclude,
    })
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      targetUserId: custodian.id,
      action: "LOGISTICS_ITEM_CHECKED_OUT",
      metadata: {
        checkoutId: checkout.id,
        itemId: checkout.item.id,
        itemName: checkout.item.name,
        quantity: checkout.quantity,
        status: checkout.status,
      },
    },
  })

  return { checkout: formatCheckoutRecord(checkout) }
}

export async function resolveInventoryCheckout(params: {
  actor: AuthUser
  checkoutId: string
  input: z.infer<typeof resolveCheckoutSchema>
}) {
  const prisma = requirePrismaClient()

  const resolved = await prisma.$transaction(async (tx) => {
    if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === "function") {
      await tx.$executeRaw`SELECT id FROM "InventoryCheckout" WHERE id = ${params.checkoutId} FOR UPDATE`
    }
    const existing = await tx.inventoryCheckout.findUnique({
      where: { id: params.checkoutId },
      include: { item: true },
    })

    if (!existing) {
      throw new HttpError(404, "Checkout record not found.")
    }
    if (existing.status !== CheckoutStatus.CHECKED_OUT) {
      throw new HttpError(
        400,
        `Checkout is already marked ${existing.status}.`,
      )
    }

    const updatedStatus = await tx.inventoryCheckout.updateMany({
      where: { id: existing.id, status: CheckoutStatus.CHECKED_OUT },
      data: {
        status: params.input.resolution,
        returnedByUserId: params.actor.id,
        returnedAt: new Date(),
        returnCondition: params.input.returnCondition ?? null,
        ...(params.input.notes !== undefined
          ? { notes: params.input.notes?.trim() || existing.notes }
          : {}),
      },
    })
    if (updatedStatus.count !== 1) {
      throw new HttpError(
        409,
        "Checkout was already resolved concurrently. Refresh and retry.",
      )
    }

    if (params.input.resolution === CheckoutStatus.RETURNED) {
      await tx.inventoryItem.update({
        where: { id: existing.itemId },
        data: {
          availableQty: { increment: existing.quantity },
          ...(params.input.returnCondition
            ? { condition: params.input.returnCondition }
            : {}),
        },
      })
    } else {
      const decremented = await tx.inventoryItem.updateMany({
        where: {
          id: existing.itemId,
          totalQty: { gte: existing.quantity },
        },
        data: {
          totalQty: { decrement: existing.quantity },
        },
      })
      if (decremented.count !== 1) {
        throw new HttpError(
          409,
          "Insufficient total inventory quantity to write off lost or damaged units.",
        )
      }
    }

    const row = await tx.inventoryCheckout.findUnique({
      where: { id: existing.id },
      include: checkoutInclude,
    })
    if (!row) {
      throw new HttpError(404, "Checkout record disappeared.")
    }
    return row
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      targetUserId: resolved.custodian.id,
      action: "LOGISTICS_ITEM_RETURNED",
      metadata: {
        checkoutId: resolved.id,
        itemName: resolved.item.name,
        quantity: resolved.quantity,
        resolution: resolved.status,
      },
    },
  })

  return { checkout: formatCheckoutRecord(resolved) }
}

export async function listVendors(params?: {
  search?: string
  category?: string
  includeInactive?: boolean
}) {
  const prisma = requirePrismaClient()
  const rows = await prisma.vendor.findMany({
    where: {
      ...(!params?.includeInactive ? { isActive: true } : {}),
      ...(params?.category && params.category !== "ALL"
        ? { category: params.category as VendorCategory }
        : {}),
      ...(params?.search?.trim()
        ? {
            OR: [
              { name: { contains: params.search.trim(), mode: "insensitive" } },
              {
                contactPerson: {
                  contains: params.search.trim(),
                  mode: "insensitive",
                },
              },
              {
                address: { contains: params.search.trim(), mode: "insensitive" },
              },
            ],
          }
        : {}),
    },
    include: {
      _count: {
        select: {
          plannedProcurements: true,
          actualProcurements: true,
        },
      },
    },
    orderBy: [{ isActive: "desc" }, { isPreferred: "desc" }, { name: "asc" }],
  })

  return {
    vendors: rows.map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      category: vendor.category,
      contactPerson: vendor.contactPerson,
      contactChannel: vendor.contactChannel,
      email: vendor.email,
      address: vendor.address,
      paymentTerms: vendor.paymentTerms,
      leadTimeDays: vendor.leadTimeDays,
      isPreferred: vendor.isPreferred,
      isActive: vendor.isActive,
      notes: vendor.notes,
      plannedOrderCount: vendor._count.plannedProcurements,
      actualOrderCount: vendor._count.actualProcurements,
      createdAt: vendor.createdAt.toISOString(),
      updatedAt: vendor.updatedAt.toISOString(),
    })),
  }
}

export async function createVendor(params: {
  actor: AuthUser
  input: z.infer<typeof createVendorSchema>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.vendor.findFirst({
    where: { name: { equals: params.input.name, mode: "insensitive" } },
  })
  if (existing) {
    throw new HttpError(409, `Vendor "${params.input.name}" already exists.`)
  }

  const created = await prisma.vendor.create({
    data: {
      name: params.input.name,
      category: params.input.category,
      contactPerson: params.input.contactPerson?.trim() || null,
      contactChannel: params.input.contactChannel?.trim() || null,
      email: params.input.email?.trim() || null,
      address: params.input.address?.trim() || null,
      paymentTerms: params.input.paymentTerms?.trim() || null,
      leadTimeDays: params.input.leadTimeDays ?? null,
      isPreferred: params.input.isPreferred,
      notes: params.input.notes?.trim() || null,
      createdByUserId: params.actor.id,
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "LOGISTICS_VENDOR_CREATED",
      metadata: {
        vendorId: created.id,
        name: created.name,
        category: created.category,
      },
    },
  })

  return { vendor: created }
}

export async function updateVendor(params: {
  actor: AuthUser
  vendorId: string
  input: z.infer<typeof updateVendorSchema>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.vendor.findUnique({
    where: { id: params.vendorId },
  })
  if (!existing) {
    throw new HttpError(404, "Vendor not found.")
  }

  if (
    params.input.name &&
    params.input.name.toLowerCase() !== existing.name.toLowerCase()
  ) {
    const conflict = await prisma.vendor.findFirst({
      where: { name: { equals: params.input.name, mode: "insensitive" } },
    })
    if (conflict && conflict.id !== existing.id) {
      throw new HttpError(409, `Vendor "${params.input.name}" already exists.`)
    }
  }

  const updated = await prisma.vendor.update({
    where: { id: existing.id },
    data: {
      ...(params.input.name !== undefined ? { name: params.input.name } : {}),
      ...(params.input.category !== undefined
        ? { category: params.input.category }
        : {}),
      ...(params.input.contactPerson !== undefined
        ? { contactPerson: params.input.contactPerson?.trim() || null }
        : {}),
      ...(params.input.contactChannel !== undefined
        ? { contactChannel: params.input.contactChannel?.trim() || null }
        : {}),
      ...(params.input.email !== undefined
        ? { email: params.input.email?.trim() || null }
        : {}),
      ...(params.input.address !== undefined
        ? { address: params.input.address?.trim() || null }
        : {}),
      ...(params.input.paymentTerms !== undefined
        ? { paymentTerms: params.input.paymentTerms?.trim() || null }
        : {}),
      ...(params.input.leadTimeDays !== undefined
        ? { leadTimeDays: params.input.leadTimeDays }
        : {}),
      ...(params.input.isPreferred !== undefined
        ? { isPreferred: params.input.isPreferred }
        : {}),
      ...(params.input.isActive !== undefined
        ? { isActive: params.input.isActive }
        : {}),
      ...(params.input.notes !== undefined
        ? { notes: params.input.notes?.trim() || null }
        : {}),
    },
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "LOGISTICS_VENDOR_UPDATED",
      metadata: {
        vendorId: updated.id,
        name: updated.name,
        isActive: updated.isActive,
      },
    },
  })

  return { vendor: updated }
}

const procurementInclude = {
  plannedVendor: {
    select: { id: true, name: true, category: true },
  },
  actualVendor: {
    select: { id: true, name: true, category: true },
  },
  inventoryItem: {
    select: { id: true, name: true, sku: true, unitLabel: true },
  },
  requestedBy: { select: { id: true, name: true, email: true } },
  approvedBy: { select: { id: true, name: true, email: true } },
  purchasedBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.ProcurementRequestInclude

type ProcurementWithRelations = Prisma.ProcurementRequestGetPayload<{
  include: typeof procurementInclude
}>

function formatProcurementRecord(row: ProcurementWithRelations) {
  return {
    id: row.id,
    title: row.title,
    eventLabel: row.eventLabel,
    status: row.status,
    plannedItemName: row.plannedItemName,
    plannedQty: row.plannedQty,
    unitLabel: row.unitLabel,
    estimatedCostInr: row.estimatedCostInr,
    plannedVendor: row.plannedVendor,
    isSubstituted: row.isSubstituted,
    actualItemName: row.actualItemName,
    actualQty: row.actualQty,
    actualCostInr: row.actualCostInr,
    actualVendor: row.actualVendor,
    substitutionReason: row.substitutionReason,
    inventoryItem: row.inventoryItem,
    restockedToInventory: row.restockedToInventory,
    receiptUrl: row.receiptUrl,
    neededBy: row.neededBy ? row.neededBy.toISOString() : null,
    purchasedAt: row.purchasedAt ? row.purchasedAt.toISOString() : null,
    notes: row.notes,
    requestedBy: row.requestedBy,
    approvedBy: row.approvedBy,
    purchasedBy: row.purchasedBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function listProcurements(params?: {
  status?: string
  search?: string
}) {
  const prisma = requirePrismaClient()
  const whereClause: Prisma.ProcurementRequestWhereInput = {
    ...(params?.status && params.status !== "ALL"
      ? { status: params.status as ProcurementStatus }
      : {}),
    ...(params?.search?.trim()
      ? {
          OR: [
            { title: { contains: params.search.trim(), mode: "insensitive" } },
            {
              plannedItemName: {
                contains: params.search.trim(),
                mode: "insensitive",
              },
            },
            {
              actualItemName: {
                contains: params.search.trim(),
                mode: "insensitive",
              },
            },
            {
              eventLabel: {
                contains: params.search.trim(),
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
  }

  const [rows, grouped] = await Promise.all([
    prisma.procurementRequest.findMany({
      where: whereClause,
      include: procurementInclude,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 150,
    }),
    prisma.procurementRequest.groupBy({
      by: ["status"],
      where: whereClause,
      _count: { _all: true },
      _sum: { estimatedCostInr: true, actualCostInr: true },
    }),
  ])

  let plannedCount = 0
  let approvedCount = 0
  let purchasedCount = 0
  let substitutedCount = 0
  let totalEstimatedInr = 0
  let totalActualSpendInr = 0

  for (const grp of grouped) {
    if (grp.status === ProcurementStatus.PLANNED) plannedCount = grp._count._all
    if (grp.status === ProcurementStatus.APPROVED) approvedCount = grp._count._all
    if (grp.status === ProcurementStatus.PURCHASED) purchasedCount = grp._count._all
    if (grp.status === ProcurementStatus.SUBSTITUTED) {
      substitutedCount = grp._count._all
    }
    if (grp.status !== ProcurementStatus.CANCELLED) {
      totalEstimatedInr += grp._sum.estimatedCostInr ?? 0
    }
    totalActualSpendInr += grp._sum.actualCostInr ?? 0
  }

  return {
    procurements: rows.map(formatProcurementRecord),
    summary: {
      plannedCount,
      approvedCount,
      purchasedCount,
      substitutedCount,
      totalEstimatedInr,
      totalActualSpendInr,
    },
  }
}

async function validateVendorAndItemLinks(params: {
  vendorId?: string | null
  inventoryItemId?: string | null
}) {
  const prisma = requirePrismaClient()
  if (params.vendorId) {
    const vendor = await prisma.vendor.findUnique({
      where: { id: params.vendorId },
      select: { id: true, isActive: true },
    })
    if (!vendor || !vendor.isActive) {
      throw new HttpError(404, "Selected vendor not found or inactive.")
    }
  }
  if (params.inventoryItemId) {
    const item = await prisma.inventoryItem.findUnique({
      where: { id: params.inventoryItemId },
      select: { id: true, isActive: true },
    })
    if (!item || !item.isActive) {
      throw new HttpError(404, "Linked inventory item not found or archived.")
    }
  }
}

export async function createProcurementRequest(params: {
  actor: AuthUser
  input: z.infer<typeof createProcurementSchema>
}) {
  const prisma = requirePrismaClient()
  const neededBy = parseOptionalDate(params.input.neededBy)
  const plannedVendorId = params.input.plannedVendorId?.trim() || null
  const inventoryItemId = params.input.inventoryItemId?.trim() || null

  await validateVendorAndItemLinks({ vendorId: plannedVendorId, inventoryItemId })

  const created = await prisma.procurementRequest.create({
    data: {
      title: params.input.title,
      eventLabel: params.input.eventLabel?.trim() || null,
      status: ProcurementStatus.PLANNED,
      plannedItemName: params.input.plannedItemName,
      plannedQty: params.input.plannedQty,
      unitLabel: params.input.unitLabel,
      estimatedCostInr: params.input.estimatedCostInr ?? null,
      plannedVendorId,
      inventoryItemId,
      neededBy,
      notes: params.input.notes?.trim() || null,
      requestedByUserId: params.actor.id,
    },
    include: procurementInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "LOGISTICS_PROCUREMENT_CREATED",
      metadata: {
        procurementId: created.id,
        title: created.title,
        plannedItemName: created.plannedItemName,
        plannedQty: created.plannedQty,
      },
    },
  })

  return { procurement: formatProcurementRecord(created) }
}

export async function updateProcurementRequest(params: {
  actor: AuthUser
  procurementId: string
  input: z.infer<typeof updateProcurementSchema>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.procurementRequest.findUnique({
    where: { id: params.procurementId },
  })
  if (!existing) {
    throw new HttpError(404, "Procurement request not found.")
  }

  const isCompleted =
    existing.status === ProcurementStatus.PURCHASED ||
    existing.status === ProcurementStatus.SUBSTITUTED ||
    existing.status === ProcurementStatus.CANCELLED

  if (
    isCompleted &&
    (params.input.plannedItemName !== undefined ||
      params.input.plannedQty !== undefined ||
      params.input.estimatedCostInr !== undefined)
  ) {
    throw new HttpError(
      400,
      "Planned fields cannot be altered after purchase or cancellation.",
    )
  }

  const nextVendorId =
    params.input.plannedVendorId !== undefined
      ? params.input.plannedVendorId?.trim() || null
      : undefined
  const nextInventoryId =
    params.input.inventoryItemId !== undefined
      ? params.input.inventoryItemId?.trim() || null
      : undefined

  await validateVendorAndItemLinks({
    vendorId: nextVendorId,
    inventoryItemId: nextInventoryId,
  })

  const updated = await prisma.procurementRequest.update({
    where: { id: existing.id },
    data: {
      ...(params.input.title !== undefined ? { title: params.input.title } : {}),
      ...(params.input.eventLabel !== undefined
        ? { eventLabel: params.input.eventLabel?.trim() || null }
        : {}),
      ...(params.input.plannedItemName !== undefined
        ? { plannedItemName: params.input.plannedItemName }
        : {}),
      ...(params.input.plannedQty !== undefined
        ? { plannedQty: params.input.plannedQty }
        : {}),
      ...(params.input.unitLabel !== undefined
        ? { unitLabel: params.input.unitLabel }
        : {}),
      ...(params.input.estimatedCostInr !== undefined
        ? { estimatedCostInr: params.input.estimatedCostInr }
        : {}),
      ...(nextVendorId !== undefined ? { plannedVendorId: nextVendorId } : {}),
      ...(nextInventoryId !== undefined
        ? { inventoryItemId: nextInventoryId }
        : {}),
      ...(params.input.receiptUrl !== undefined
        ? { receiptUrl: params.input.receiptUrl?.trim() || null }
        : {}),
      ...(params.input.neededBy !== undefined
        ? { neededBy: parseOptionalDate(params.input.neededBy) }
        : {}),
      ...(params.input.notes !== undefined
        ? { notes: params.input.notes?.trim() || null }
        : {}),
    },
    include: procurementInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "LOGISTICS_PROCUREMENT_UPDATED",
      metadata: {
        procurementId: updated.id,
        title: updated.title,
      },
    },
  })

  return { procurement: formatProcurementRecord(updated) }
}

export async function approveProcurementRequest(params: {
  actor: AuthUser
  procurementId: string
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.procurementRequest.findUnique({
    where: { id: params.procurementId },
  })
  if (!existing) {
    throw new HttpError(404, "Procurement request not found.")
  }
  if (existing.status !== ProcurementStatus.PLANNED) {
    throw new HttpError(
      400,
      `Only PLANNED requests can be approved (currently ${existing.status}).`,
    )
  }

  const updated = await prisma.procurementRequest.update({
    where: { id: existing.id },
    data: {
      status: ProcurementStatus.APPROVED,
      approvedByUserId: params.actor.id,
    },
    include: procurementInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "LOGISTICS_PROCUREMENT_UPDATED",
      metadata: {
        procurementId: updated.id,
        title: updated.title,
        status: updated.status,
      },
    },
  })

  return { procurement: formatProcurementRecord(updated) }
}

export async function fulfillProcurementRequest(params: {
  actor: AuthUser
  procurementId: string
  input: z.infer<typeof fulfillProcurementSchema>
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.procurementRequest.findUnique({
    where: { id: params.procurementId },
  })
  if (!existing) {
    throw new HttpError(404, "Procurement request not found.")
  }
  if (
    existing.status !== ProcurementStatus.PLANNED &&
    existing.status !== ProcurementStatus.APPROVED
  ) {
    throw new HttpError(
      400,
      `Only planned or approved procurements can be fulfilled (currently ${existing.status}).`,
    )
  }

  const actualVendorId =
    params.input.actualVendorId?.trim() || existing.plannedVendorId
  const targetInventoryId =
    params.input.inventoryItemId?.trim() || existing.inventoryItemId

  await validateVendorAndItemLinks({
    vendorId: actualVendorId,
    inventoryItemId: targetInventoryId,
  })

  const actualItemName =
    params.input.actualItemName?.trim() || existing.plannedItemName
  const substituted =
    params.input.isSubstituted ||
    actualItemName.toLowerCase() !== existing.plannedItemName.toLowerCase() ||
    (Boolean(existing.plannedVendorId) &&
      actualVendorId !== existing.plannedVendorId)

  if (substituted && !(params.input.substitutionReason?.trim() ?? "").length) {
    throw new HttpError(
      400,
      "Provide a substitution reason whenever item or vendor differs from plan.",
    )
  }

  const shouldRestock = Boolean(params.input.restockInventory && targetInventoryId)

  const updated = await prisma.$transaction(async (tx) => {
    const nextStatus = substituted
      ? ProcurementStatus.SUBSTITUTED
      : ProcurementStatus.PURCHASED

    const transition = await tx.procurementRequest.updateMany({
      where: {
        id: existing.id,
        status: {
          in: [ProcurementStatus.PLANNED, ProcurementStatus.APPROVED],
        },
      },
      data: {
        status: nextStatus,
        isSubstituted: substituted,
        actualItemName,
        actualQty: params.input.actualQty,
        actualCostInr: params.input.actualCostInr ?? null,
        actualVendorId: actualVendorId ?? null,
        substitutionReason: substituted
          ? params.input.substitutionReason?.trim() || null
          : null,
        inventoryItemId: targetInventoryId ?? null,
        restockedToInventory: shouldRestock,
        receiptUrl: params.input.receiptUrl?.trim() || existing.receiptUrl,
        purchasedAt: new Date(),
        purchasedByUserId: params.actor.id,
        ...(params.input.notes !== undefined
          ? { notes: params.input.notes?.trim() || existing.notes }
          : {}),
      },
    })
    if (transition.count !== 1) {
      throw new HttpError(
        409,
        "Procurement request was already fulfilled or updated concurrently.",
      )
    }

    if (shouldRestock && targetInventoryId) {
      await tx.inventoryItem.update({
        where: { id: targetInventoryId },
        data: {
          totalQty: { increment: params.input.actualQty },
          availableQty: { increment: params.input.actualQty },
        },
      })
    }

    const row = await tx.procurementRequest.findUnique({
      where: { id: existing.id },
      include: procurementInclude,
    })
    if (!row) {
      throw new HttpError(404, "Procurement request disappeared.")
    }
    return row
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: substituted
        ? "LOGISTICS_PROCUREMENT_SUBSTITUTED"
        : "LOGISTICS_PROCUREMENT_FULFILLED",
      metadata: {
        procurementId: updated.id,
        plannedItemName: updated.plannedItemName,
        actualItemName: updated.actualItemName,
        actualQty: updated.actualQty,
        actualCostInr: updated.actualCostInr,
        restockedToInventory: updated.restockedToInventory,
      },
    },
  })

  return { procurement: formatProcurementRecord(updated) }
}

export async function cancelProcurementRequest(params: {
  actor: AuthUser
  procurementId: string
}) {
  const prisma = requirePrismaClient()
  const existing = await prisma.procurementRequest.findUnique({
    where: { id: params.procurementId },
  })
  if (!existing) {
    throw new HttpError(404, "Procurement request not found.")
  }
  if (
    existing.status === ProcurementStatus.PURCHASED ||
    existing.status === ProcurementStatus.SUBSTITUTED ||
    existing.status === ProcurementStatus.CANCELLED
  ) {
    throw new HttpError(
      400,
      `Cannot cancel procurement in status ${existing.status}.`,
    )
  }

  const updated = await prisma.procurementRequest.update({
    where: { id: existing.id },
    data: { status: ProcurementStatus.CANCELLED },
    include: procurementInclude,
  })

  await prisma.auditLog.create({
    data: {
      actorUserId: params.actor.id,
      action: "LOGISTICS_PROCUREMENT_CANCELLED",
      metadata: {
        procurementId: updated.id,
        title: updated.title,
      },
    },
  })

  return { procurement: formatProcurementRecord(updated) }
}

export async function listLogisticsOptions() {
  const prisma = requirePrismaClient()
  const [members, vendors, inventoryItems] = await Promise.all([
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
    prisma.vendor.findMany({
      where: { isActive: true },
      select: { id: true, name: true, category: true, isPreferred: true },
      orderBy: [{ isPreferred: "desc" }, { name: "asc" }],
    }),
    prisma.inventoryItem.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        sku: true,
        kind: true,
        availableQty: true,
        unitLabel: true,
      },
      orderBy: { name: "asc" },
    }),
  ])

  return { members, vendors, inventoryItems }
}

export async function exportLogisticsCsv(params: {
  actor: AuthUser
  type: "inventory" | "checkouts" | "procurements"
  search?: string
  category?: string
  status?: string
  mineOnly?: boolean
  lowStockOnly?: boolean
}): Promise<{ filename: string; csv: string }> {
  if (params.type === "procurements") {
    const canManage =
      params.actor.isAdmin || params.actor.permissions.includes("logistics:manage")
    if (!canManage) {
      throw new HttpError(
        403,
        "Store management permission required to export procurements.",
      )
    }
    const { procurements } = await listProcurements({
      status: params.status,
      search: params.search,
    })
    return {
      filename: "algonauts-store-procurements.csv",
      csv: buildCsvDocument(
        [
          "Title",
          "Event",
          "Status",
          "Planned Item",
          "Planned Qty",
          "Unit",
          "Estimated Cost (INR)",
          "Actual Item",
          "Actual Qty",
          "Actual Cost (INR)",
          "Actual Vendor",
          "Substitution Reason",
          "Created At",
        ],
        procurements.map((p) => [
          p.title,
          p.eventLabel ?? "",
          p.status,
          p.plannedItemName,
          p.plannedQty,
          p.unitLabel,
          p.estimatedCostInr ?? "",
          p.actualItemName ?? "",
          p.actualQty ?? "",
          p.actualCostInr ?? "",
          p.actualVendor?.name ?? p.plannedVendor?.name ?? "",
          p.substitutionReason ?? "",
          p.createdAt,
        ]),
      ),
    }
  }

  if (params.type === "checkouts") {
    const { checkouts } = await listInventoryCheckouts({
      actor: params.actor,
      status: params.status,
      mineOnly: params.mineOnly,
    })
    return {
      filename: "algonauts-store-checkouts.csv",
      csv: buildCsvDocument(
        [
          "Item",
          "SKU",
          "Quantity",
          "Custodian",
          "Custodian Email",
          "Purpose",
          "Status",
          "Overdue",
          "Checked Out At",
          "Due At",
          "Returned At",
        ],
        checkouts.map((c) => [
          c.item.name,
          c.item.sku ?? "",
          c.quantity,
          c.custodian.name,
          c.custodian.email,
          c.purpose ?? "",
          c.status,
          c.isOverdue ? "Yes" : "No",
          c.checkedOutAt,
          c.dueAt ?? "",
          c.returnedAt ?? "",
        ]),
      ),
    }
  }

  const { items } = await listInventoryItems({
    search: params.search,
    category: params.category,
    lowStockOnly: params.lowStockOnly,
  })
  return {
    filename: "algonauts-store-inventory.csv",
    csv: buildCsvDocument(
      [
        "Name",
        "SKU",
        "Category",
        "Kind",
        "Condition",
        "Available Qty",
        "Total Qty",
        "Checked Out Qty",
        "Min Threshold",
        "Low Stock",
        "Storage Location",
      ],
      items.map((item) => [
        item.name,
        item.sku ?? "",
        item.category,
        item.kind,
        item.condition,
        item.availableQty,
        item.totalQty,
        item.checkedOutQty,
        item.minThreshold,
        item.isLowStock ? "Yes" : "No",
        item.storageLocation ?? "",
      ]),
    ),
  }
}
