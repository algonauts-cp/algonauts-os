import "dotenv/config"
import { z } from "zod"

const emptyAsUndefined = (val: unknown) =>
  typeof val === "string" && val.trim() === "" ? undefined : val

const defaultClientOrigin = () =>
  emptyAsUndefined(process.env["RENDER_EXTERNAL_URL"]) ?? "http://localhost:5173"

const optionalTrimmed = (min = 1) =>
  z.preprocess(emptyAsUndefined, z.string().trim().min(min).optional())

const optionalUrl = () =>
  z.preprocess(emptyAsUndefined, z.string().trim().url().optional())

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CLIENT_ORIGIN: z.preprocess(
      (val) => emptyAsUndefined(val) ?? defaultClientOrigin(),
      z.string().trim().url(),
    ),
    DATABASE_URL: optionalTrimmed(1),
    DIRECT_URL: optionalTrimmed(1),
    GOOGLE_CLIENT_ID: optionalTrimmed(1),
    GOOGLE_CLIENT_SECRET: optionalTrimmed(1),
    GOOGLE_OAUTH_REDIRECT_URI: optionalUrl(),
    GMAIL_OAUTH_REDIRECT_URI: optionalUrl(),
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
    APP_ENCRYPTION_KEY: optionalTrimmed(16),
    CRON_SECRET: optionalTrimmed(12),
    GEMINI_API_KEY: optionalTrimmed(1),
    GEMINI_MODEL: z.preprocess(
      emptyAsUndefined,
      z.string().trim().min(1).default("gemini-2.5-flash"),
    ),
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
