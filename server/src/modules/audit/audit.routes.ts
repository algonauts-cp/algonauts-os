import { type Request, type Response, Router } from "express"
import type { Prisma } from "../../generated/prisma/client.js"
import { requireAuth, requirePermission } from "../../middleware/require-auth.js"
import { requirePrismaClient } from "../../lib/prisma.js"

const CATEGORY_PREFIX_MAP: Record<string, string> = {
  auth: "AUTH_",
  members: "MEMBER",
  roles: "ROLE_",
  departments: "DEPARTMENT_",
  meetings: "MEETING_",
  academy: "ACADEMY_",
  logistics: "LOGISTICS_",
  events: "EVENT_",
  workflows: "WORKFLOW_",
  assets: "ASSET_",
  execution: "EXECUTION_",
  insights: "INSIGHT_",
  slack: "SLACK_",
}

export const auditRouter = Router()

auditRouter.use(requireAuth, requirePermission("audit:view"))

auditRouter.get("/", async (req: Request, res: Response, next) => {
  try {
    const rawLimit =
      typeof req.query["limit"] === "string" ? Number(req.query["limit"]) : 60
    const limit =
      Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 100
        ? rawLimit
        : 60

    const category =
      typeof req.query["category"] === "string"
        ? req.query["category"].toLowerCase()
        : "all"

    const search =
      typeof req.query["search"] === "string" ? req.query["search"].trim() : ""

    const where: Prisma.AuditLogWhereInput = {}
    if (category in CATEGORY_PREFIX_MAP) {
      where.action = { startsWith: CATEGORY_PREFIX_MAP[category] }
    }

    if (search.length > 0) {
      where.OR = [
        { action: { contains: search, mode: "insensitive" } },
        { actor: { name: { contains: search, mode: "insensitive" } } },
        { actor: { email: { contains: search, mode: "insensitive" } } },
        { target: { name: { contains: search, mode: "insensitive" } } },
        { target: { email: { contains: search, mode: "insensitive" } } },
      ]
    }

    const prisma = requirePrismaClient()
    const rows = await prisma.auditLog.findMany({
      where,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        actor: { select: { id: true, name: true, email: true } },
        target: { select: { id: true, name: true, email: true } },
      },
    })

    res.json({
      logs: rows.map((row) => ({
        id: row.id,
        action: row.action,
        actor: row.actor,
        target: row.target,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString(),
      })),
    })
  } catch (error) {
    next(error)
  }
})
