import { type Request, type Response, Router } from "express"
import {
  authorizeCronOrPermission,
  getParam,
  handleRouteError,
  sendCsvDownload,
} from "../../lib/route-helpers.js"
import {
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import {
  announceContestOnSlack,
  announceContestSchema,
  createAcademyContest,
  createContestSchema,
  exportAcademyLeaderboardCsv,
  getAcademyLeaderboard,
  listAcademyContests,
  listAcademyOptions,
  runCodeforcesCronSync,
  syncActivitySchema,
  syncCodeforcesActivityBatch,
  syncCodeforcesRatings,
  syncContestFromCodeforces,
  syncSelfCodeforcesStats,
  updateAcademyContest,
  updateContestSchema,
  upsertContestParticipations,
  upsertParticipationSchema,
} from "./academy.service.js"
import {
  getAcademySkillTree,
  toggleProblemSchema,
  toggleSkillProblemCompletion,
  verifySkillNodeProblems,
} from "./skill-tree.service.js"

export const academyRouter = Router()

academyRouter.post(
  "/codeforces/sync-cron",
  async (req: Request, res: Response, next) => {
    try {
      const auth = await authorizeCronOrPermission(
        req,
        res,
        "academy:manage_contests",
      )
      if (!auth.authorized) {
        return
      }
      const result = await runCodeforcesCronSync(auth.actor)
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.use(requireAuth)

academyRouter.get("/leaderboard", async (req: Request, res: Response, next) => {
  try {
    const rawYear =
      typeof req.query["graduationYear"] === "string"
        ? Number(req.query["graduationYear"])
        : null
    const graduationYear =
      rawYear !== null && Number.isInteger(rawYear) ? rawYear : null
    const batch =
      typeof req.query["batch"] === "string" && req.query["batch"].trim()
        ? req.query["batch"].trim()
        : null
    const sort =
      typeof req.query["sort"] === "string" ? req.query["sort"] : "rating"
    const search =
      typeof req.query["search"] === "string" ? req.query["search"] : ""

    const data = await getAcademyLeaderboard({
      graduationYear,
      batch,
      sort,
      search,
    })
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

academyRouter.get("/export.csv", async (req: Request, res: Response, next) => {
  try {
    const rawYear =
      typeof req.query["graduationYear"] === "string"
        ? Number(req.query["graduationYear"])
        : null
    const graduationYear =
      rawYear !== null && Number.isInteger(rawYear) ? rawYear : null
    const batch =
      typeof req.query["batch"] === "string" && req.query["batch"].trim()
        ? req.query["batch"].trim()
        : null
    const sort =
      typeof req.query["sort"] === "string" ? req.query["sort"] : "rating"
    const search =
      typeof req.query["search"] === "string" ? req.query["search"] : ""

    const { filename, csv } = await exportAcademyLeaderboardCsv({
      graduationYear,
      batch,
      sort,
      search,
    })
    sendCsvDownload(res, filename, csv)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

academyRouter.post(
  "/codeforces/sync-self",
  async (req: Request, res: Response, next) => {
    try {
      const result = await syncSelfCodeforcesStats(req.authUser!)
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/codeforces/sync-ratings",
  requirePermission("academy:manage_contests"),
  async (req: Request, res: Response, next) => {
    try {
      const result = await syncCodeforcesRatings({ actor: req.authUser! })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/codeforces/sync-activity",
  requirePermission("academy:manage_contests"),
  async (req: Request, res: Response, next) => {
    const parsed = syncActivitySchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid Codeforces sync request.",
      })
      return
    }

    try {
      const result = await syncCodeforcesActivityBatch({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.get(
  "/options",
  requirePermission("academy:manage_contests"),
  async (_req: Request, res: Response, next) => {
    try {
      const data = await listAcademyOptions()
      res.json(data)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.get("/contests", async (req: Request, res: Response, next) => {
  try {
    const filter =
      typeof req.query["filter"] === "string" ? req.query["filter"] : "all"
    const data = await listAcademyContests({
      actor: req.authUser!,
      filter,
    })
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

academyRouter.post(
  "/contests",
  requirePermission("academy:manage_contests"),
  async (req: Request, res: Response, next) => {
    const parsed = createContestSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid contest payload.",
      })
      return
    }

    try {
      const result = await createAcademyContest({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.patch(
  "/contests/:id",
  requirePermission("academy:manage_contests"),
  async (req: Request, res: Response, next) => {
    const parsed = updateContestSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid contest update payload.",
      })
      return
    }

    try {
      const result = await updateAcademyContest({
        actor: req.authUser!,
        contestId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.put(
  "/contests/:id/participation",
  requirePermission("academy:manage_contests"),
  async (req: Request, res: Response, next) => {
    const parsed = upsertParticipationSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid participation payload.",
      })
      return
    }

    try {
      const result = await upsertContestParticipations({
        actor: req.authUser!,
        contestId: getParam(req, "id"),
        updates: parsed.data.updates,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/contests/:id/sync-codeforces",
  requirePermission("academy:manage_contests"),
  async (req: Request, res: Response, next) => {
    try {
      const result = await syncContestFromCodeforces({
        actor: req.authUser!,
        contestId: getParam(req, "id"),
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/contests/:id/announce",
  requirePermission("academy:manage_contests"),
  async (req: Request, res: Response, next) => {
    const parsed = announceContestSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid announcement payload.",
      })
      return
    }

    try {
      const result = await announceContestOnSlack({
        actor: req.authUser!,
        contestId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.get("/skill-tree", async (req: Request, res: Response, next) => {
  try {
    res.json(await getAcademySkillTree(req.authUser!))
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

academyRouter.post(
  "/skill-tree/problems/:problemId/toggle",
  async (req: Request, res: Response, next) => {
    const parsed = toggleProblemSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid problem toggle payload.",
      })
      return
    }
    try {
      res.json(
        await toggleSkillProblemCompletion({
          actor: req.authUser!,
          problemId: getParam(req, "problemId"),
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/nodes/:nodeId/verify",
  async (req: Request, res: Response, next) => {
    try {
      res.json(
        await verifySkillNodeProblems({
          actor: req.authUser!,
          nodeId: getParam(req, "nodeId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
