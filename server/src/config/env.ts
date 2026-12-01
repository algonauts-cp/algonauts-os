import "dotenv/config"
import { z } from "zod"

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CLIENT_ORIGIN: z.string().url().default("http://localhost:5173"),
    DATABASE_URL: z.string().trim().min(1).optional(),
    DIRECT_URL: z.string().trim().min(1).optional(),
    GOOGLE_CLIENT_ID: z.string().trim().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().trim().min(1).optional(),
    GOOGLE_OAUTH_REDIRECT_URI: z.string().url().optional(),
    GMAIL_OAUTH_REDIRECT_URI: z.string().url().optional(),
    GOOGLE_CALENDAR_CLUB_EMAIL: z
      .string()
      .trim()
      .email()
      .default("algonautscp@gmail.com")
      .transform((email) => email.toLowerCase()),
    ALLOWED_GOOGLE_DOMAIN: z
      .string()
      .trim()
      .min(1)
      .default("adypu.edu.in")
      .transform((domain) => domain.replace(/^@+/, "").toLowerCase()),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    APP_ENCRYPTION_KEY: z.string().trim().min(16).optional(),
    CRON_SECRET: z.string().trim().min(12).optional(),
    GEMINI_API_KEY: z.string().trim().min(1).optional(),
    GEMINI_MODEL: z.string().trim().min(1).default("gemini-2.5-flash"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.DATABASE_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in production",
      })
    }
    if (data.NODE_ENV === "production" && !data.GOOGLE_CLIENT_ID) {
      ctx.addIssue({
        code: "custom",
        path: ["GOOGLE_CLIENT_ID"],
        message: "GOOGLE_CLIENT_ID is required in production",
      })
    }
    if (data.NODE_ENV === "production" && !data.APP_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["APP_ENCRYPTION_KEY"],
        message: "APP_ENCRYPTION_KEY (16+ chars) is required in production",
      })
    }
  })

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ")
  throw new Error(`Invalid environment configuration: ${details}`)
}

export const env = parsed.data
