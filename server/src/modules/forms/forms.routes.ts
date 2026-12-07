import { type NextFunction, type Request, type Response, Router } from "express"
import {
  getParam,
  handleRouteError,
  sendCsvDownload,
} from "../../lib/route-helpers.js"
import {
  optionalAuth,
  requireAnyPermission,
  requireAuth,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import { publishRealtimeEvent } from "../realtime/realtime.service.js"
import {
  buildFormSubmissionsCsv,
  createForm,
  deleteForm,
  getFormDetail,
  getPublicFormBySlug,
  listFormSubmissions,
  listFormsWorkspace,
  patchFormSchema,
  promoteWaitlistedSubmission,
  submitPublicForm,
  submitPublicFormSchema,
  syncFormSubmissionsToCheckins,
  updateForm,
  upsertFormSchema,
} from "./forms.service.js"

export const formsRouter = Router()

formsRouter.get(
  "/public/:slug",
  optionalAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await getPublicFormBySlug({
        slug: getParam(req, "slug"),
        actor: req.authUser,
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.post(
  "/public/:slug/submit",
  optionalAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = submitPublicFormSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid form submission payload.",
      })
      return
    }

    try {
      const data = await submitPublicForm({
        slug: getParam(req, "slug"),
        actor: req.authUser,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.use(requireAuth)
formsRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.forms,
    "Forms workspace access required.",
  ),
)

formsRouter.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await listFormsWorkspace(req.authUser!)
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

formsRouter.get(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await getFormDetail({
        actor: req.authUser!,
        formId: getParam(req, "id"),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.post(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = upsertFormSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid form payload.",
      })
      return
    }

    try {
      const data = await createForm({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.patch(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = patchFormSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid form update payload.",
      })
      return
    }

    try {
      const data = await updateForm({
        actor: req.authUser!,
        formId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.delete(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deleteForm({
        actor: req.authUser!,
        formId: getParam(req, "id"),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.get(
  "/:id/submissions",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawLimit =
        typeof req.query["limit"] === "string"
          ? Number(req.query["limit"])
          : undefined
      const limit =
        rawLimit !== undefined &&
        Number.isInteger(rawLimit) &&
        rawLimit >= 1 &&
        rawLimit <= 250
          ? rawLimit
          : undefined
      const cursor =
        typeof req.query["cursor"] === "string" &&
        req.query["cursor"].trim().length > 0
          ? req.query["cursor"].trim()
          : undefined

      const data = await listFormSubmissions({
        actor: req.authUser!,
        formId: getParam(req, "id"),
        ...(limit !== undefined ? { limit } : {}),
        ...(cursor ? { cursor } : {}),
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.post(
  "/:id/sync-checkins",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await syncFormSubmissionsToCheckins({
        actor: req.authUser!,
        formId: getParam(req, "id"),
      })
      publishRealtimeEvent({
        channel: "forms",
        type: "form:updated",
        payload: { formId: getParam(req, "id") },
        requiredPermission: "forms:manage",
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.post(
  "/:id/submissions/:submissionId/promote",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await promoteWaitlistedSubmission({
        actor: req.authUser!,
        formId: getParam(req, "id"),
        submissionId: getParam(req, "submissionId"),
      })
      publishRealtimeEvent({
        channel: "forms",
        type: "form:updated",
        payload: { formId: getParam(req, "id") },
        requiredPermission: "forms:manage",
      })
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

formsRouter.get(
  "/:id/export.csv",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { filename, csv } = await buildFormSubmissionsCsv({
        actor: req.authUser!,
        formId: getParam(req, "id"),
      })
      sendCsvDownload(res, filename, csv)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
