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
