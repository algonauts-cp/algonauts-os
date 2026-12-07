import { type Request, type Response, Router } from "express"
import {
  authorizeCronOrPermission,
  createUserRateLimiter,
  getParam,
  handleRouteError,
  sendCsvDownload,
} from "../../lib/route-helpers.js"

const academyCfTriggerLimiter = createUserRateLimiter({
  prefix: "academy-cf-sync",
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: "Too many Codeforces verification/sync requests. Wait a moment and retry.",
})
import {
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import { publishRealtimeEvent } from "../realtime/realtime.service.js"
import {
  addManualContestProblem,
  addManualContestProblemSchema,
  announceContestOnSlack,
  announceContestSchema,
  createAcademyContest,
  createContestSchema,
  deleteAcademyContest,
  exportAcademyLeaderboardCsv,
  getAcademyLeaderboard,
  getCoordinatorBottleneckRadar,
  listAcademyContests,
  listAcademyOptions,
  runCodeforcesCronSync,
  syncActivitySchema,
  syncCodeforcesActivityBatch,
  syncCodeforcesRatings,
  syncContestFromCodeforces,
  syncSelfCodeforcesStats,
  tagContestProblemSchema,
  tagContestProblemSkillNode,
  updateAcademyContest,
  updateContestSchema,
  upsertContestParticipations,
  upsertParticipationSchema,
  verifyMyContestUpsolves,
} from "./academy.service.js"
import {
  checkSkipTestCodeforcesProgress,
  getSkipConfigForEditor,
  getSkipTestStateForMember,
  saveSkipConfigForEditor,
  saveSkipConfigSchema,
  startSkipTest,
  submitSkipTest,
  submitSkipTestSchema,
} from "./skill-skip.service.js"
import {
  fastTrackFoundationsPlacement,
  getAcademySkillTree,
  syncSkillTreeFromCfHistory,
  toggleProblemSchema,
  toggleSkillProblemCompletion,
  unlockSkillNode,
  verifySkillNodeProblems,
} from "./skill-tree.service.js"
import {
  createSkillEdge,
  createSkillEdgeSchema,
  createSkillNode,
  createSkillNodeSchema,
  deleteSkillEdge,
  deleteSkillNode,
  resetSkillTreeSchema,
  resetSkillTreeToDefaults,
  saveSkillTreeLayout,
  saveSkillTreeLayoutSchema,
  updateSkillNode,
  updateSkillNodeSchema,
} from "./skill-tree-editor.service.js"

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
    const unratedOnly = req.query["unratedOnly"] === "true"

    const data = await getAcademyLeaderboard({
      graduationYear,
      batch,
      sort,
      search,
      unratedOnly,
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
    const unratedOnly = req.query["unratedOnly"] === "true"

    const { filename, csv } = await exportAcademyLeaderboardCsv({
      graduationYear,
      batch,
      sort,
      search,
      unratedOnly,
    })
    sendCsvDownload(res, filename, csv)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

academyRouter.post(
  "/codeforces/sync-self",
  academyCfTriggerLimiter,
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
      publishRealtimeEvent({ channel: "academy", type: "leaderboard:updated" })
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

academyRouter.delete(
  "/contests/:id",
  requirePermission("academy:manage_contests"),
  async (req: Request, res: Response, next) => {
    try {
      const result = await deleteAcademyContest({
        actor: req.authUser!,
        contestId: getParam(req, "id"),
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
      publishRealtimeEvent({
        channel: "academy",
        type: "contest:updated",
        payload: { contestId: getParam(req, "id") },
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/contests/:id/verify-upsolve",
  academyCfTriggerLimiter,
  async (req: Request, res: Response, next) => {
    try {
      const result = await verifyMyContestUpsolves({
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
  "/contests/:id/problems",
  requireAnyPermission(["academy:manage_contests", "academy:manage_curriculum"]),
  async (req: Request, res: Response, next) => {
    const parsed = addManualContestProblemSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid contest problem payload.",
      })
      return
    }
    try {
      const result = await addManualContestProblem({
        actor: req.authUser!,
        contestId: getParam(req, "id"),
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.patch(
  "/contests/:id/problems/:problemId",
  requireAnyPermission(["academy:manage_contests", "academy:manage_curriculum"]),
  async (req: Request, res: Response, next) => {
    const parsed = tagContestProblemSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid topic tag payload.",
      })
      return
    }
    try {
      const result = await tagContestProblemSkillNode({
        actor: req.authUser!,
        contestId: getParam(req, "id"),
        problemId: getParam(req, "problemId"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.get(
  "/insights/bottlenecks",
  requireAnyPermission(["academy:manage_contests", "academy:manage_curriculum"]),
  async (req: Request, res: Response, next) => {
    try {
      res.json(await getCoordinatorBottleneckRadar(req.authUser!))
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
  "/skill-tree/nodes/:nodeId/unlock",
  async (req: Request, res: Response, next) => {
    try {
      res.json(
        await unlockSkillNode({
          actor: req.authUser!,
          nodeId: getParam(req, "nodeId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/sync-cf-history",
  academyCfTriggerLimiter,
  async (req: Request, res: Response, next) => {
    try {
      res.json(await syncSkillTreeFromCfHistory(req.authUser!))
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/placement",
  academyCfTriggerLimiter,
  async (req: Request, res: Response, next) => {
    try {
      res.json(await fastTrackFoundationsPlacement(req.authUser!))
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/nodes/:nodeId/verify",
  academyCfTriggerLimiter,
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

const requireCurriculumManage = requireAnyPermission(
  ["academy:manage_curriculum", "academy:manage_contests"],
  "Curriculum management permission required.",
)

academyRouter.post(
  "/skill-tree/nodes",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    const parsed = createSkillNodeSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid topic node payload.",
      })
      return
    }
    try {
      res.status(201).json(
        await createSkillNode({
          actor: req.authUser!,
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.patch(
  "/skill-tree/nodes/:nodeId",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    const parsed = updateSkillNodeSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid topic update payload.",
      })
      return
    }
    try {
      res.json(
        await updateSkillNode({
          actor: req.authUser!,
          nodeId: getParam(req, "nodeId"),
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.delete(
  "/skill-tree/nodes/:nodeId",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    try {
      res.json(
        await deleteSkillNode({
          actor: req.authUser!,
          nodeId: getParam(req, "nodeId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/edges",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    const parsed = createSkillEdgeSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid prerequisite link payload.",
      })
      return
    }
    try {
      res.status(201).json(
        await createSkillEdge({
          actor: req.authUser!,
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.delete(
  "/skill-tree/edges/:edgeId",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    try {
      res.json(
        await deleteSkillEdge({
          actor: req.authUser!,
          edgeId: getParam(req, "edgeId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.patch(
  "/skill-tree/layout",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    const parsed = saveSkillTreeLayoutSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid graph layout payload.",
      })
      return
    }
    try {
      res.json(
        await saveSkillTreeLayout({
          actor: req.authUser!,
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/reset-defaults",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    const parsed = resetSkillTreeSchema.safeParse(req.body ?? {})
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid reset mode payload.",
      })
      return
    }
    try {
      res.json(
        await resetSkillTreeToDefaults({
          actor: req.authUser!,
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.get(
  "/skill-tree/nodes/:nodeId/skip-config",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    try {
      res.json(
        await getSkipConfigForEditor({
          actor: req.authUser!,
          nodeId: getParam(req, "nodeId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.put(
  "/skill-tree/nodes/:nodeId/skip-config",
  requireCurriculumManage,
  async (req: Request, res: Response, next) => {
    const parsed = saveSkipConfigSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ??
          "Invalid skip test authoring payload.",
      })
      return
    }
    try {
      res.json(
        await saveSkipConfigForEditor({
          actor: req.authUser!,
          nodeId: getParam(req, "nodeId"),
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.get(
  "/skill-tree/nodes/:nodeId/skip-test",
  async (req: Request, res: Response, next) => {
    try {
      res.json(
        await getSkipTestStateForMember({
          actor: req.authUser!,
          nodeId: getParam(req, "nodeId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/nodes/:nodeId/skip-test/start",
  async (req: Request, res: Response, next) => {
    try {
      res.status(201).json(
        await startSkipTest({
          actor: req.authUser!,
          nodeId: getParam(req, "nodeId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/skip-attempts/:attemptId/check-cf",
  academyCfTriggerLimiter,
  async (req: Request, res: Response, next) => {
    try {
      res.json(
        await checkSkipTestCodeforcesProgress({
          actor: req.authUser!,
          attemptId: getParam(req, "attemptId"),
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

academyRouter.post(
  "/skill-tree/skip-attempts/:attemptId/submit",
  async (req: Request, res: Response, next) => {
    const parsed = submitSkipTestSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid skip test answers.",
      })
      return
    }
    try {
      res.json(
        await submitSkipTest({
          actor: req.authUser!,
          attemptId: getParam(req, "attemptId"),
          input: parsed.data,
        }),
      )
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
