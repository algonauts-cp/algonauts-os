import { env } from "../../config/env.js"
import { tryDecryptSecret } from "../../lib/crypto.js"
import { requirePrismaClient } from "../../lib/prisma.js"

export interface ResolvedGeminiProvider {
  enabled: boolean
  modelName: string
  hasStoredKey: boolean
  hasEnvKey: boolean
  activeSource: "stored" | "env" | "none"
  activeApiKey: string | null
  updatedBy: { id: string; name: string; email: string } | null
  updatedAt: string | null
}

/**
 * Resolves the active Gemini API configuration from encrypted DB storage
 * with transparent fallback to environment variables.
 */
export async function resolveActiveGeminiProvider(): Promise<ResolvedGeminiProvider> {
  const prisma = requirePrismaClient()
  const stored = await prisma.aiProviderSetting.findUnique({
    where: { id: "default" },
    include: {
      updatedBy: { select: { id: true, name: true, email: true } },
    },
  })

  const enabled = stored ? stored.enabled : true
  const modelName = stored?.modelName ?? env.GEMINI_MODEL
  const envKey = env.GEMINI_API_KEY?.trim() || null
  const hasStoredKey = Boolean(stored?.apiKeyEnc)
  const hasEnvKey = Boolean(envKey)

  let activeApiKey: string | null = null
  let activeSource: "stored" | "env" | "none" = "none"

  if (enabled) {
    if (stored?.apiKeyEnc) {
      activeApiKey = tryDecryptSecret(stored.apiKeyEnc)
      if (activeApiKey) {
        activeSource = "stored"
      }
    }
    if (!activeApiKey && envKey) {
      activeApiKey = envKey
      activeSource = "env"
    }
  }

  return {
    enabled,
    modelName,
    hasStoredKey,
    hasEnvKey,
    activeSource,
    activeApiKey,
    updatedBy: stored?.updatedBy ?? null,
    updatedAt: stored ? stored.updatedAt.toISOString() : null,
  }
}
