import { type Request, type Response, Router } from "express"
import type { Prisma } from "../../generated/prisma/client.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import { sendCsvDownload } from "../../lib/route-helpers.js"
import { requireAuth, requirePermission } from "../../middleware/require-auth.js"
import { buildCsvDocument } from "../members/csv.js"

const CATEGORY_PREFIX_MAP: Record<string, string> = {
  auth: "AUTH_",
  members: "MEMBER",
  roles: "ROLE_",
  departments: "DEPARTMENT_",
  meetings: "MEETING_",
  academy: "ACADEMY_",
  logistics: "LOGISTICS_",
  events: "EVENT_",
  forms: "FORM_",
  mail: "MAIL_",
  finance: "FINANCE_",
  workflows: "WORKFLOW_",
  assets: "ASSET_",
  execution: "EXECUTION_",
  insights: "INSIGHT_",
  slack: "SLACK_",
}

function buildAuditWhereClause(
  query: Request["query"],
): Prisma.AuditLogWhereInput {
  const category =
    typeof query["category"] === "string"
      ? query["category"].toLowerCase()
      : "all"

  const search = typeof query["search"] === "string" ? query["search"].trim() : ""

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
  return where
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
    const cursor =
      typeof req.query["cursor"] === "string" && req.query["cursor"].trim().length > 0
        ? req.query["cursor"].trim()
        : undefined

    const prisma = requirePrismaClient()
    const rows = await prisma.auditLog.findMany({
      where: buildAuditWhereClause(req.query),
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: {
        actor: { select: { id: true, name: true, email: true } },
        target: { select: { id: true, name: true, email: true } },
      },
    })

    const hasMore = rows.length > limit
    const pageRows = hasMore ? rows.slice(0, limit) : rows
    const nextCursor = hasMore ? pageRows[pageRows.length - 1]?.id ?? null : null

    res.json({
      logs: pageRows.map((row) => ({
        id: row.id,
        action: row.action,
        actor: row.actor,
        target: row.target,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor,
    })
  } catch (error) {
    next(error)
  }
})

auditRouter.get("/export.csv", async (req: Request, res: Response, next) => {
  try {
    const prisma = requirePrismaClient()
    const rows = await prisma.auditLog.findMany({
      where: buildAuditWhereClause(req.query),
      take: 1000,
      orderBy: { createdAt: "desc" },
      include: {
        actor: { select: { name: true, email: true } },
        target: { select: { name: true, email: true } },
      },
    })

    const csv = buildCsvDocument(
      [
        "Timestamp",
        "Action",
        "Actor Name",
        "Actor Email",
        "Target Name",
        "Target Email",
        "Metadata JSON",
      ],
      rows.map((row) => [
        row.createdAt.toISOString(),
        row.action,
        row.actor?.name ?? "System",
        row.actor?.email ?? "",
        row.target?.name ?? "",
        row.target?.email ?? "",
        row.metadata ? JSON.stringify(row.metadata) : "",
      ]),
    )
    sendCsvDownload(res, "algonauts-audit-logs.csv", csv)
  } catch (error) {
    next(error)
  }
})
