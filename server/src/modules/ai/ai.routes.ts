import { Router, type NextFunction, type Request, type Response } from "express"
import { HttpError } from "../../lib/http-error.js"
import { requireAuth } from "../../middleware/require-auth.js"
import { aiAutofillSchema, autofillFormWithAi } from "./ai.service.js"

export const aiRouter = Router()

aiRouter.use(requireAuth)

aiRouter.post(
  "/autofill",
  async (req: Request, res: Response, next: NextFunction) => {
    const parsed = aiAutofillSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid AI autofill payload.",
      })
      return
    }

    try {
      const result = await autofillFormWithAi(parsed.data)
      res.json(result)
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message })
        return
      }
      next(error)
    }
  },
)
