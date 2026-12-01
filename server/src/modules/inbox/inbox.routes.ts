import { type Request, type Response, Router } from "express"
import { handleRouteError } from "../../lib/route-helpers.js"
import { requireAuth } from "../../middleware/require-auth.js"
import { getActionInboxForUser } from "./inbox.service.js"

export const inboxRouter = Router()

inboxRouter.use(requireAuth)

inboxRouter.get("/", async (req: Request, res: Response, next) => {
  try {
    const inbox = await getActionInboxForUser(req.authUser!)
    res.json(inbox)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})
