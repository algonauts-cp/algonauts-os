import crypto from "node:crypto"
import { OAuth2Client } from "google-auth-library"
import { env } from "../config/env.js"
import { signSignedState, verifySignedState } from "./crypto.js"
import { HttpError } from "./http-error.js"

const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
const GOOGLE_TIMEOUT_MS = 12_000
const consumedOAuthNonces = new Map<string, number>()

function sweepExpiredOAuthNonces(nowMs: number) {
  if (consumedOAuthNonces.size < 100) return
  for (const [nonce, exp] of consumedOAuthNonces.entries()) {
    if (exp <= nowMs) {
      consumedOAuthNonces.delete(nonce)
    }
  }
  if (consumedOAuthNonces.size > 1000) {
    const oldest = Array.from(consumedOAuthNonces.keys()).slice(0, 500)
    for (const k of oldest) consumedOAuthNonces.delete(k)
  }
}

interface SignedGoogleOAuthState extends Record<string, unknown> {
  purpose: string
  actorUserId: string
  nonce: string
  exp: number
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
}

export async function fetchGoogleWithTimeout(
  url: string,
  init: RequestInit,
): Promise<globalThis.Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), GOOGLE_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

export function createGoogleOAuthClient(redirectUri: string): OAuth2Client {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new HttpError(
      400,
      "Google OAuth requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server/.env.",
    )
  }
  return new OAuth2Client(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, redirectUri)
}

export function createSignedGoogleOAuthUrl(params: {
  actorUserId: string
  purpose: string
  redirectUri: string
  scopes: string[]
  loginHint?: string
}): string {
  const client = createGoogleOAuthClient(params.redirectUri)
  const state = signSignedState({
    purpose: params.purpose,
    actorUserId: params.actorUserId,
    nonce: crypto.randomUUID(),
    exp: Date.now() + 10 * 60_000,
  })

  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: true,
    ...(params.loginHint ? { login_hint: params.loginHint } : {}),
    scope: params.scopes,
    state,
  })
}

export function getSignedGoogleOAuthPurpose(token: string): string | null {
  const parsed = verifySignedState<SignedGoogleOAuthState>(token)
  if (
    !parsed ||
    typeof parsed.purpose !== "string" ||
    typeof parsed.exp !== "number" ||
    parsed.exp <= Date.now()
  ) {
    return null
  }
  return parsed.purpose
}

export function verifySignedGoogleOAuthState(
  token: string,
  expectedPurpose: string,
): { actorUserId: string } | null {
  const parsed = verifySignedState<SignedGoogleOAuthState>(token)
  const nowMs = Date.now()
  if (
    !parsed ||
    parsed.purpose !== expectedPurpose ||
    typeof parsed.actorUserId !== "string" ||
    !parsed.actorUserId ||
    typeof parsed.nonce !== "string" ||
    !parsed.nonce ||
    typeof parsed.exp !== "number" ||
    parsed.exp <= nowMs
  ) {
    return null
  }
  sweepExpiredOAuthNonces(nowMs)
  if (consumedOAuthNonces.has(parsed.nonce)) {
    return null
  }
  consumedOAuthNonces.set(parsed.nonce, parsed.exp)
  return { actorUserId: parsed.actorUserId }
}

export async function exchangeGoogleCodeForProfile(params: {
  code: string
  redirectUri: string
}): Promise<{
  email: string
  name: string | null
  refreshToken: string | null
  accessToken: string | null
  accessTokenExpiresAt: Date | null
  scope: string | null
}> {
  const client = createGoogleOAuthClient(params.redirectUri)
  const { tokens } = await client
    .getToken(params.code)
    .catch((error: unknown) => {
      const detail =
        error instanceof Error ? error.message : "OAuth code exchange failed."
      throw new HttpError(
        400,
        `Google OAuth authorization failed (${detail}). Reconnect and verify your redirect URI matches Google Cloud Console.`,
      )
    })
  const accessToken = tokens.access_token ?? null

  if (!accessToken) {
    throw new HttpError(400, "Google OAuth did not return an access token.")
  }

  const profileRes = await fetchGoogleWithTimeout(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!profileRes.ok) {
    throw new HttpError(
      502,
      `Failed to fetch Google account profile (${profileRes.status}).`,
    )
  }

  const profile = (await profileRes.json()) as {
    email?: string
    name?: string
    email_verified?: boolean
  }

  if (!profile.email || !profile.email_verified) {
    throw new HttpError(
      400,
      "Connected Google account does not have a verified email.",
    )
  }

  return {
    email: profile.email.trim().toLowerCase(),
    name: profile.name?.trim() || null,
    refreshToken: tokens.refresh_token ?? null,
    accessToken,
    accessTokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
    scope: tokens.scope ?? null,
  }
}

export async function refreshGoogleOAuthAccessToken(params: {
  redirectUri: string
  refreshToken: string
  accessToken: string | null
  accessTokenExpiresAt: Date | null
}): Promise<{
  accessToken: string
  accessTokenExpiresAt: Date | null
  refreshed: boolean
}> {
  const nowPlusBuffer = Date.now() + 90_000
  if (
    params.accessToken &&
    params.accessTokenExpiresAt &&
    params.accessTokenExpiresAt.getTime() > nowPlusBuffer
  ) {
    return {
      accessToken: params.accessToken,
      accessTokenExpiresAt: params.accessTokenExpiresAt,
      refreshed: false,
    }
  }

  const client = createGoogleOAuthClient(params.redirectUri)
  client.setCredentials({ refresh_token: params.refreshToken })
  const tokenResult = await client.getAccessToken().catch((error: unknown) => {
    const detail =
      error instanceof Error ? error.message : "token refresh rejected"
    throw new HttpError(
      409,
      `Google OAuth session expired or was revoked (${detail}). Disconnect and reconnect your club Google account.`,
    )
  })
  const freshToken = tokenResult.token ?? null
  if (!freshToken) {
    throw new HttpError(
      409,
      "Could not refresh Google access token. Disconnect and reconnect your club Google account.",
    )
  }

  const expiryMs = client.credentials.expiry_date
  return {
    accessToken: freshToken,
    accessTokenExpiresAt:
      typeof expiryMs === "number"
        ? new Date(expiryMs)
        : new Date(Date.now() + 50 * 60_000),
    refreshed: true,
  }
}
