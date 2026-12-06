import crypto from "node:crypto"
import { env } from "../config/env.js"

const ALGORITHM = "aes-256-gcm"
const FORMAT_VERSION = "v1"

function getEncryptionKey(): Buffer {
  if (env.APP_ENCRYPTION_KEY) {
    return crypto.createHash("sha256").update(env.APP_ENCRYPTION_KEY).digest()
  }
  if (env.NODE_ENV === "production") {
    throw new Error("APP_ENCRYPTION_KEY is required in production.")
  }
  const devSeed = env.DATABASE_URL ?? "algonauts-os-dev-fallback-secret"
  return crypto.createHash("sha256").update(devSeed).digest()
}

function getHmacStateKey(): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      getEncryptionKey(),
      Buffer.alloc(0),
      Buffer.from("algonauts-signed-state-hmac-v1", "utf8"),
      32,
    ),
  )
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const authTag = cipher.getAuthTag()

  return [
    FORMAT_VERSION,
    iv.toString("hex"),
    authTag.toString("hex"),
    encrypted.toString("hex"),
  ].join(":")
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(":")
  if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) {
    throw new Error("Unsupported encrypted secret format.")
  }

  const [, ivHex, tagHex, dataHex] = parts
  const key = getEncryptionKey()
  const iv = Buffer.from(ivHex, "hex")
  const authTag = Buffer.from(tagHex, "hex")
  const ciphertext = Buffer.from(dataHex, "hex")

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(authTag)
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ])
  return decrypted.toString("utf8")
}

export function tryDecryptSecret(
  payload: string | null | undefined,
): string | null {
  if (!payload) {
    return null
  }
  try {
    return decryptSecret(payload)
  } catch {
    return null
  }
}

export function signSignedState(payload: Record<string, unknown>): string {
  const key = getHmacStateKey()
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")
  const signature = crypto
    .createHmac("sha256", key)
    .update(body)
    .digest("base64url")
  return `${body}.${signature}`
}

export function verifySignedState<T extends Record<string, unknown>>(
  token: string,
): T | null {
  const dotIndex = token.indexOf(".")
  if (dotIndex <= 0) {
    return null
  }
  const body = token.slice(0, dotIndex)
  const providedSig = token.slice(dotIndex + 1)
  if (!body || !providedSig) {
    return null
  }

  const key = getHmacStateKey()
  const expectedSig = crypto
    .createHmac("sha256", key)
    .update(body)
    .digest("base64url")

  const providedBuf = Buffer.from(providedSig, "utf8")
  const expectedBuf = Buffer.from(expectedSig, "utf8")
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as T
    return parsed
  } catch {
    return null
  }
}
