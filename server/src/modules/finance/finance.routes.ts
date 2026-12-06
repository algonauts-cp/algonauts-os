import { type NextFunction, type Request, type Response, Router } from "express"
import {
  getParam,
  handleRouteError,
  sendCsvDownload,
} from "../../lib/route-helpers.js"
import {
  requireAnyPermission,
  requireAuth,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import {
  approveReimbursementClaim,
  createFinanceTransaction,
  createFinanceTransactionSchema,
  createMyReimbursementClaim,
  createReimbursementClaim,
  createReimbursementClaimSchema,
  deleteFinanceTransaction,
  deleteMyReimbursementClaim,
  deleteOwnReimbursementClaim,
  exportFinanceCsv,
  getFinanceWorkspace,
  getMemberReimbursementsPortal,
  reimburseClaimAndRecordExpense,
  rejectReimbursementClaim,
  reviewClaimSchema,
} from "./finance.service.js"

export const financeRouter = Router()

financeRouter.use(requireAuth)

financeRouter.get(
  "/my-claims",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await getMemberReimbursementsPortal(req.authUser!))
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.post(
  "/my-claims",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = createReimbursementClaimSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid reimbursement claim payload.",
      })
      return
    }
    try {
      const data = await createMyReimbursementClaim({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.delete(
  "/my-claims/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deleteMyReimbursementClaim({
        actor: req.authUser!,
        claimId: getParam(req, "id"),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.finance,
    "Finance workspace access required.",
  ),
)

financeRouter.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await getFinanceWorkspace(req.authUser!))
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

financeRouter.get(
  "/export.csv",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const type = req.query["type"] === "claims" ? "claims" : "transactions"
      const { filename, csv } = await exportFinanceCsv({
        actor: req.authUser!,
        type,
      })
      sendCsvDownload(res, filename, csv)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.post(
  "/transactions",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = createFinanceTransactionSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid transaction payload.",
      })
      return
    }
    try {
      const data = await createFinanceTransaction({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.delete(
  "/transactions/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deleteFinanceTransaction({
        actor: req.authUser!,
        transactionId: getParam(req, "id"),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.post(
  "/claims",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = createReimbursementClaimSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid reimbursement claim payload.",
      })
      return
    }
    try {
      const data = await createReimbursementClaim({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.delete(
  "/claims/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deleteOwnReimbursementClaim({
        actor: req.authUser!,
        claimId: getParam(req, "id"),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.post(
  "/claims/:id/approve",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = reviewClaimSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid review payload.",
      })
      return
    }
    try {
      const data = await approveReimbursementClaim({
        actor: req.authUser!,
        claimId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.post(
  "/claims/:id/reimburse",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = reviewClaimSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid payout payload.",
      })
      return
    }
    try {
      const data = await reimburseClaimAndRecordExpense({
        actor: req.authUser!,
        claimId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

financeRouter.post(
  "/claims/:id/reject",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = reviewClaimSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid rejection payload.",
      })
      return
    }
    try {
      const data = await rejectReimbursementClaim({
        actor: req.authUser!,
        claimId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
