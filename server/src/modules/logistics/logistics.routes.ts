import { type Request, type Response, Router } from "express"
import { getParam, handleRouteError, sendCsvDownload } from "../../lib/route-helpers.js"
import {
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import {
  approveProcurementRequest,
  cancelProcurementRequest,
  createCheckoutSchema,
  createInventoryCheckout,
  createInventoryItem,
  createInventoryItemSchema,
  createProcurementRequest,
  createProcurementSchema,
  createVendor,
  createVendorSchema,
  exportLogisticsCsv,
  fulfillProcurementRequest,
  fulfillProcurementSchema,
  listInventoryCheckouts,
  listInventoryItems,
  listLogisticsOptions,
  listProcurements,
  listVendors,
  resolveCheckoutSchema,
  resolveInventoryCheckout,
  updateInventoryItem,
  updateInventoryItemSchema,
  updateProcurementRequest,
  updateProcurementSchema,
  updateVendor,
  updateVendorSchema,
} from "./logistics.service.js"

export const logisticsRouter = Router()

logisticsRouter.use(requireAuth)
logisticsRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.logistics,
    "Store & Vendors workspace access required.",
  ),
)

logisticsRouter.get("/export.csv", async (req: Request, res: Response, next) => {
  try {
    const rawType =
      typeof req.query["type"] === "string" ? req.query["type"] : "inventory"
    const type =
      rawType === "checkouts" || rawType === "procurements"
        ? rawType
        : "inventory"

    const { filename, csv } = await exportLogisticsCsv({
      actor: req.authUser!,
      type,
      search:
        typeof req.query["search"] === "string" ? req.query["search"] : undefined,
      category:
        typeof req.query["category"] === "string"
          ? req.query["category"]
          : undefined,
      status:
        typeof req.query["status"] === "string" ? req.query["status"] : undefined,
      mineOnly: req.query["mineOnly"] === "true",
      lowStockOnly: req.query["lowStockOnly"] === "true",
    })
    sendCsvDownload(res, filename, csv)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

logisticsRouter.get("/inventory", async (req: Request, res: Response, next) => {
  try {
    const search =
      typeof req.query["search"] === "string" ? req.query["search"] : undefined
    const category =
      typeof req.query["category"] === "string"
        ? req.query["category"]
        : undefined
    const includeArchived = req.query["includeArchived"] === "true"
    const lowStockOnly = req.query["lowStockOnly"] === "true"

    const data = await listInventoryItems({
      search,
      category,
      includeArchived,
      lowStockOnly,
    })
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

logisticsRouter.post(
  "/inventory",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = createInventoryItemSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid inventory item payload.",
      })
      return
    }

    try {
      const result = await createInventoryItem({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.patch(
  "/inventory/:id",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = updateInventoryItemSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid inventory update payload.",
      })
      return
    }

    try {
      const result = await updateInventoryItem({
        actor: req.authUser!,
        itemId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.get("/checkouts", async (req: Request, res: Response, next) => {
  try {
    const status =
      typeof req.query["status"] === "string" ? req.query["status"] : undefined
    const mineOnly = req.query["mine"] === "true"
    const data = await listInventoryCheckouts({
      actor: req.authUser!,
      status,
      mineOnly,
    })
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

logisticsRouter.post(
  "/checkouts",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = createCheckoutSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid checkout payload.",
      })
      return
    }

    try {
      const result = await createInventoryCheckout({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.post(
  "/checkouts/:id/resolve",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = resolveCheckoutSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid return resolution payload.",
      })
      return
    }

    try {
      const result = await resolveInventoryCheckout({
        actor: req.authUser!,
        checkoutId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.get(
  "/options",
  requireAnyPermission(WORKSPACE_PERMISSIONS.logistics),
  async (_req: Request, res: Response, next) => {
    try {
      const data = await listLogisticsOptions()
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.get(
  "/vendors",
  requireAnyPermission(WORKSPACE_PERMISSIONS.logistics),
  async (req: Request, res: Response, next) => {
    try {
      const search =
        typeof req.query["search"] === "string"
          ? req.query["search"]
          : undefined
      const category =
        typeof req.query["category"] === "string"
          ? req.query["category"]
          : undefined
      const includeInactive = req.query["includeInactive"] === "true"

      const data = await listVendors({ search, category, includeInactive })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.post(
  "/vendors",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = createVendorSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid vendor payload.",
      })
      return
    }

    try {
      const result = await createVendor({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.patch(
  "/vendors/:id",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = updateVendorSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid vendor update payload.",
      })
      return
    }

    try {
      const result = await updateVendor({
        actor: req.authUser!,
        vendorId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.get(
  "/procurements",
  requireAnyPermission(WORKSPACE_PERMISSIONS.logistics),
  async (req: Request, res: Response, next) => {
    try {
      const status =
        typeof req.query["status"] === "string"
          ? req.query["status"]
          : undefined
      const search =
        typeof req.query["search"] === "string"
          ? req.query["search"]
          : undefined

      const data = await listProcurements({ status, search })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.post(
  "/procurements",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = createProcurementSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid procurement payload.",
      })
      return
    }

    try {
      const result = await createProcurementRequest({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.patch(
  "/procurements/:id",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = updateProcurementSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid procurement update payload.",
      })
      return
    }

    try {
      const result = await updateProcurementRequest({
        actor: req.authUser!,
        procurementId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.post(
  "/procurements/:id/approve",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    try {
      const result = await approveProcurementRequest({
        actor: req.authUser!,
        procurementId: getParam(req, "id"),
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.post(
  "/procurements/:id/fulfill",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    const parsed = fulfillProcurementSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid procurement fulfillment payload.",
      })
      return
    }

    try {
      const result = await fulfillProcurementRequest({
        actor: req.authUser!,
        procurementId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

logisticsRouter.post(
  "/procurements/:id/cancel",
  requirePermission("logistics:manage"),
  async (req: Request, res: Response, next) => {
    try {
      const result = await cancelProcurementRequest({
        actor: req.authUser!,
        procurementId: getParam(req, "id"),
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
