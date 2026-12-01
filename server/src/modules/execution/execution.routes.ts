import { type Request, type Response, Router } from "express"
import type { z } from "zod"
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
  createRunsheetItem,
  createRunsheetItemSchema,
  deleteEventCheckin,
  deleteRunsheetItem,
  exportEventCheckinsCsv,
  getEventExecutionWorkspace,
  importCheckinsCsvSchema,
  importEventCheckinsCsv,
  registerEventParticipant,
  registerParticipantSchema,
  reportEventIncident,
  reportIncidentSchema,
  scanCheckinSchema,
  scanEventParticipantPass,
  seedRunsheetTemplate,
  updateCheckinSchema,
  updateEventCheckin,
  updateEventIncident,
  updateIncidentSchema,
  updateRunsheetItem,
  updateRunsheetItemSchema,
} from "./execution.service.js"

function parseOr400<T>(
  schema: z.ZodType<T>,
  body: unknown,
  res: Response,
  fallbackMessage: string,
): T | null {
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? fallbackMessage,
    })
    return null
  }
  return parsed.data
}

export const executionRouter = Router()

executionRouter.use(requireAuth)
executionRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.events,
    "Events execution console access required.",
  ),
)

executionRouter.get(
  "/events/:eventId",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await getEventExecutionWorkspace({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.post(
  "/events/:eventId/checkins",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      registerParticipantSchema,
      req.body,
      res,
      "Invalid participant registration payload.",
    )
    if (!input) return

    try {
      const workspace = await registerEventParticipant({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        input,
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.post(
  "/events/:eventId/checkins/import-csv",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      importCheckinsCsvSchema,
      req.body,
      res,
      "CSV content is required.",
    )
    if (!input) return

    try {
      const result = await importEventCheckinsCsv({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        csvText: input.csvText,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.post(
  "/events/:eventId/checkins/scan",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      scanCheckinSchema,
      req.body,
      res,
      "Pass code or scan payload is required.",
    )
    if (!input) return

    try {
      const result = await scanEventParticipantPass({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        input,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.get(
  "/events/:eventId/checkins/export.csv",
  async (req: Request, res: Response, next) => {
    try {
      const { filename, csv } = await exportEventCheckinsCsv({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
      })
      sendCsvDownload(res, filename, csv)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.patch(
  "/events/:eventId/checkins/:checkinId",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      updateCheckinSchema,
      req.body,
      res,
      "Invalid check-in update payload.",
    )
    if (!input) return

    try {
      const workspace = await updateEventCheckin({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        checkinId: getParam(req, "checkinId"),
        input,
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.delete(
  "/events/:eventId/checkins/:checkinId",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await deleteEventCheckin({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        checkinId: getParam(req, "checkinId"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.post(
  "/events/:eventId/runsheet/seed",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await seedRunsheetTemplate({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.post(
  "/events/:eventId/runsheet",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      createRunsheetItemSchema,
      req.body,
      res,
      "Invalid runsheet item payload.",
    )
    if (!input) return

    try {
      const workspace = await createRunsheetItem({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        input,
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.patch(
  "/events/:eventId/runsheet/:itemId",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      updateRunsheetItemSchema,
      req.body,
      res,
      "Invalid runsheet update payload.",
    )
    if (!input) return

    try {
      const workspace = await updateRunsheetItem({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        itemId: getParam(req, "itemId"),
        input,
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.delete(
  "/events/:eventId/runsheet/:itemId",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await deleteRunsheetItem({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        itemId: getParam(req, "itemId"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.post(
  "/events/:eventId/incidents",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      reportIncidentSchema,
      req.body,
      res,
      "Invalid incident report payload.",
    )
    if (!input) return

    try {
      const workspace = await reportEventIncident({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        input,
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

executionRouter.patch(
  "/events/:eventId/incidents/:incidentId",
  async (req: Request, res: Response, next) => {
    const input = parseOr400(
      updateIncidentSchema,
      req.body,
      res,
      "Invalid incident update payload.",
    )
    if (!input) return

    try {
      const workspace = await updateEventIncident({
        actor: req.authUser!,
        eventId: getParam(req, "eventId"),
        incidentId: getParam(req, "incidentId"),
        input,
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
