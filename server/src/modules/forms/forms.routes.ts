import { type NextFunction, type Request, type Response, Router } from "express"
import { HttpError } from "../../lib/http-error.js"
import { optionalAuth, requireAuth } from "../../middleware/require-auth.js"
import {
  buildFormSubmissionsCsv,
  createForm,
  deleteForm,
  getFormDetail,
  getPublicFormBySlug,
  listFormsWorkspace,
  patchFormSchema,
  submitPublicForm,
  submitPublicFormSchema,
  syncFormSubmissionsToCheckins,
  updateForm,
  upsertFormSchema,
} from "./forms.service.js"

function handleRouteError(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ error: error.message })
    return
  }
  next(error)
}

function getParam(req: Request, key: string): string {
  const raw = req.params[key]
  return typeof raw === "string" ? raw : ""
}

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

formsRouter.post(
  "/:id/sync-checkins",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await syncFormSubmissionsToCheckins({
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
  "/:id/export.csv",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { filename, csv } = await buildFormSubmissionsCsv({
        actor: req.authUser!,
        formId: getParam(req, "id"),
      })
      res.setHeader("Content-Type", "text/csv; charset=utf-8")
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filename.replaceAll('"', "")}"`,
      )
      res.send(csv)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
