import { type Request, type Response, Router } from "express"
import { getParam, handleRouteError, sendCsvDownload } from "../../lib/route-helpers.js"
import {
  requireAdmin,
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "../../middleware/require-auth.js"
import { WORKSPACE_PERMISSIONS } from "../roles/permissions.js"
import {
  commitEventLogisticsCsv,
  createEventLogisticsItem,
  createEventLogisticsSchema,
  deleteEventLogisticsItem,
  exportEventLogisticsCsv,
  getEventLogisticsWorkspace,
  logisticsCsvSchema,
  previewEventLogisticsCsv,
  updateEventLogisticsItem,
  updateEventLogisticsSchema,
} from "./event-logistics.service.js"
import {
  addEventRosterMember,
  addRosterMemberSchema,
  createEvent,
  createEventRoom,
  createEventSchema,
  deleteEvent,
  deleteEventRoom,
  getMemberEventsPortal,
  listEventCandidates,
  listEvents,
  removeEventRosterMember,
  seedCampusEventRooms,
  seedCampusFloorSchema,
  updateEvent,
  updateEventRoom,
  updateEventRosterMember,
  updateEventSchema,
  updateRosterMemberSchema,
  upsertRoomSchema,
} from "./events.service.js"

export const eventsRouter = Router()

eventsRouter.use(requireAuth)

eventsRouter.get("/portal", async (req: Request, res: Response, next) => {
  try {
    const data = await getMemberEventsPortal(req.authUser!)
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

eventsRouter.use(
  requireAnyPermission(
    WORKSPACE_PERMISSIONS.events,
    "Events workspace access required.",
  ),
)

eventsRouter.get("/", async (req: Request, res: Response, next) => {
  try {
    const filter =
      typeof req.query["filter"] === "string" ? req.query["filter"] : "active"
    const data = await listEvents({ actor: req.authUser!, filter })
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

eventsRouter.get("/candidates", async (req: Request, res: Response, next) => {
  const actor = req.authUser!
  const allowed =
    actor.isAdmin ||
    actor.permissions.includes("events:create") ||
    actor.permissions.includes("team:manage_members") ||
    actor.permissions.includes("events:manage_roles")
  if (!allowed) {
    res.status(403).json({
      error: "Event management or team delegation permission required.",
    })
    return
  }

  try {
    const data = await listEventCandidates()
    res.json(data)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

eventsRouter.post(
  "/",
  requirePermission("events:create"),
  async (req: Request, res: Response, next) => {
    const parsed = createEventSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid event payload.",
      })
      return
    }

    try {
      const result = await createEvent({
        actor: req.authUser!,
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.patch(
  "/:id",
  requirePermission("events:create"),
  async (req: Request, res: Response, next) => {
    const parsed = updateEventSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid event update payload.",
      })
      return
    }

    try {
      const result = await updateEvent({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.delete(
  "/:id",
  requireAdmin,
  async (req: Request, res: Response, next) => {
    try {
      const result = await deleteEvent({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.post(
  "/:id/rooms/seed-campus",
  requirePermission("events:create"),
  async (req: Request, res: Response, next) => {
    const parsed = seedCampusFloorSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid campus floor selection.",
      })
      return
    }

    try {
      const result = await seedCampusEventRooms({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.post(
  "/:id/rooms",
  requirePermission("events:create"),
  async (req: Request, res: Response, next) => {
    const parsed = upsertRoomSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid room payload.",
      })
      return
    }

    try {
      const result = await createEventRoom({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        input: parsed.data,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.patch(
  "/:id/rooms/:roomId",
  requirePermission("events:create"),
  async (req: Request, res: Response, next) => {
    const parsed = upsertRoomSchema.partial().safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid room update payload.",
      })
      return
    }

    try {
      const result = await updateEventRoom({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        roomId: getParam(req, "roomId"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.delete(
  "/:id/rooms/:roomId",
  requirePermission("events:create"),
  async (req: Request, res: Response, next) => {
    try {
      const result = await deleteEventRoom({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        roomId: getParam(req, "roomId"),
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.post("/:id/roster", async (req: Request, res: Response, next) => {
  const parsed = addRosterMemberSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({
      error:
        parsed.error.issues[0]?.message ?? "Invalid event roster payload.",
    })
    return
  }

  try {
    const result = await addEventRosterMember({
      actor: req.authUser!,
      eventId: getParam(req, "id"),
      input: parsed.data,
    })
    res.status(201).json(result)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

eventsRouter.patch(
  "/:id/roster/:userId",
  async (req: Request, res: Response, next) => {
    const parsed = updateRosterMemberSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid role update payload.",
      })
      return
    }

    try {
      const result = await updateEventRosterMember({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        userId: getParam(req, "userId"),
        input: parsed.data,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.delete(
  "/:id/roster/:userId",
  async (req: Request, res: Response, next) => {
    try {
      const result = await removeEventRosterMember({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        userId: getParam(req, "userId"),
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.get("/:id/logistics", async (req: Request, res: Response, next) => {
  try {
    const workspace = await getEventLogisticsWorkspace({
      actor: req.authUser!,
      eventId: getParam(req, "id"),
    })
    res.json(workspace)
  } catch (error) {
    handleRouteError(error, res, next)
  }
})

eventsRouter.post(
  "/:id/logistics",
  async (req: Request, res: Response, next) => {
    const parsed = createEventLogisticsSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid event logistics item.",
      })
      return
    }
    try {
      const workspace = await createEventLogisticsItem({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        input: parsed.data,
      })
      res.status(201).json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.patch(
  "/:id/logistics/:itemId",
  async (req: Request, res: Response, next) => {
    const parsed = updateEventLogisticsSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error:
          parsed.error.issues[0]?.message ?? "Invalid logistics update payload.",
      })
      return
    }
    try {
      const workspace = await updateEventLogisticsItem({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        itemId: getParam(req, "itemId"),
        input: parsed.data,
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.delete(
  "/:id/logistics/:itemId",
  async (req: Request, res: Response, next) => {
    try {
      const workspace = await deleteEventLogisticsItem({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        itemId: getParam(req, "itemId"),
      })
      res.json(workspace)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.post(
  "/:id/logistics/import/preview",
  async (req: Request, res: Response, next) => {
    const parsed = logisticsCsvSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "CSV content is required.",
      })
      return
    }
    try {
      const result = await previewEventLogisticsCsv({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        csvText: parsed.data.csvText,
      })
      res.json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.post(
  "/:id/logistics/import/commit",
  async (req: Request, res: Response, next) => {
    const parsed = logisticsCsvSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "CSV content is required.",
      })
      return
    }
    try {
      const result = await commitEventLogisticsCsv({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
        csvText: parsed.data.csvText,
      })
      res.status(201).json(result)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)

eventsRouter.get(
  "/:id/logistics/export.csv",
  async (req: Request, res: Response, next) => {
    try {
      const { filename, csv } = await exportEventLogisticsCsv({
        actor: req.authUser!,
        eventId: getParam(req, "id"),
      })
      sendCsvDownload(res, filename, csv)
    } catch (error) {
      handleRouteError(error, res, next)
    }
  },
)
