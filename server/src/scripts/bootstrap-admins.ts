import "dotenv/config"
import { z } from "zod"
import { env } from "../config/env.js"
import { BaseRole } from "../generated/prisma/enums.js"
import { disconnectDatabase, requirePrismaClient } from "../lib/prisma.js"

const bootstrapSchema = z.object({
  emails: z.array(z.string().trim().toLowerCase().email()).min(1),
  names: z.array(z.string().trim().min(1)).min(1),
})

function parseCsvList(raw: string | undefined): string[] {
  if (!raw) {
    return []
  }
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

async function main() {
  const rawEmails = parseCsvList(process.env["BOOTSTRAP_ADMIN_EMAILS"])
  const rawNames = parseCsvList(process.env["BOOTSTRAP_ADMIN_NAMES"])

  const parsed = bootstrapSchema.safeParse({
    emails: rawEmails,
    names: rawNames,
  })

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
      .join("; ")
    throw new Error(
      `Invalid bootstrap configuration (${details}). Check BOOTSTRAP_ADMIN_EMAILS and BOOTSTRAP_ADMIN_NAMES in server/.env.`,
    )
  }

  const { emails, names } = parsed.data
  if (emails.length !== names.length) {
    throw new Error(
      `BOOTSTRAP_ADMIN_EMAILS (${emails.length}) and BOOTSTRAP_ADMIN_NAMES (${names.length}) must have the same number of entries.`,
    )
  }

  const prisma = requirePrismaClient()
  const collegeSuffix = `@${env.ALLOWED_GOOGLE_DOMAIN}`

  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < emails.length; i += 1) {
      const email = emails[i]
      const name = names[i]
      const allowPersonalEmail = !email.endsWith(collegeSuffix)

      const user = await tx.user.upsert({
        where: { email },
        create: {
          name,
          email,
          baseRole: BaseRole.SUPER_ADMIN,
          allowPersonalEmail,
          isActive: true,
        },
        update: {
          name,
          baseRole: BaseRole.SUPER_ADMIN,
          allowPersonalEmail,
          isActive: true,
        },
      })

      await tx.auditLog.create({
        data: {
          targetUserId: user.id,
          action: "AUTH_BOOTSTRAP_SUPER_ADMIN",
          metadata: {
            email: user.email,
            baseRole: user.baseRole,
            allowPersonalEmail: user.allowPersonalEmail,
          },
        },
      })

      console.log(
        `[bootstrap] provisioned ${user.baseRole}: ${user.email} (personalEmailOverride=${user.allowPersonalEmail})`,
      )
    }
  })
}

main()
  .catch((error) => {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[bootstrap] failed: ${message}`)
    process.exitCode = 1
  })
  .finally(async () => {
    await disconnectDatabase()
  })
