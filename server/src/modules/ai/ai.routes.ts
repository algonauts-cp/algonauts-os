import { Router, type NextFunction, type Request, type Response } from "express"
import { createUserRateLimiter, handleRouteError } from "../../lib/route-helpers.js"
import { requireAuth } from "../../middleware/require-auth.js"
import { aiAutofillSchema, autofillFormWithAi } from "./ai.service.js"

const aiAutofillLimiter = createUserRateLimiter({
  prefix: "ai-autofill",
  windowMs: 15 * 60 * 1000,
  limit: 35,
  message: "Too many AI autofill requests. Wait a moment and retry.",
})

export const aiRouter = Router()

aiRouter.use(requireAuth)

aiRouter.post(
  "/autofill",
  aiAutofillLimiter,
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
      handleRouteError(error, res, next)
    }
  },
)
