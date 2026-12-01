import "dotenv/config"
import { disconnectDatabase, requirePrismaClient } from "../lib/prisma.js"
import type { PermissionKey } from "../modules/roles/permissions.js"

const STARTER_ROLES: {
  name: string
  slug: string
  description: string
  permissions: PermissionKey[]
}[] = [
  {
    name: "Instructor",
    slug: "instructor",
    description:
      "Faculty instructor with Academy contest scheduling and leaderboard insights (no student ops access).",
    permissions: ["academy:manage_contests"],
  },
  {
    name: "Academy Lead",
    slug: "academy-lead",
    description:
      "Student lead managing CP contests, Academy leaderboards, and Slack contest announcements.",
    permissions: ["academy:manage_contests", "slack:broadcast"],
  },
  {
    name: "Logistics In-charge",
    slug: "logistics-in-charge",
    description:
      "Leads club store room inventory, vendor procurement, team delegation, and event logistics.",
    permissions: [
      "logistics:manage",
      "team:manage_members",
      "tasks:manage",
      "docs:approve_lock",
      "meetings:schedule",
    ],
  },
]

async function main() {
  const prisma = requirePrismaClient()

  for (const starter of STARTER_ROLES) {
    const existing = await prisma.role.findUnique({
      where: { slug: starter.slug },
    })

    if (existing) {
      console.log(`[seed-roles] already exists: ${starter.name}`)
      continue
    }

    await prisma.role.create({
      data: {
        name: starter.name,
        slug: starter.slug,
        description: starter.description,
        permissions: {
          create: starter.permissions.map((permissionKey) => ({
            permissionKey,
          })),
        },
      },
    })
    console.log(`[seed-roles] created: ${starter.name}`)
  }
}

main()
  .catch((error) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[seed-roles] failed: ${message}`)
    process.exitCode = 1
  })
  .finally(async () => {
    await disconnectDatabase()
  })
