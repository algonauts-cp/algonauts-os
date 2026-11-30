export type BaseRole = "SUPER_ADMIN" | "PRESIDENT" | "COORDINATOR" | "MEMBER"

export interface AuthUser {
  id: string
  name: string
  email: string
  avatarUrl: string | null
  baseRole: BaseRole
  isAdmin: boolean
  allowPersonalEmail: boolean
  lastLoginAt: string | null
}

export interface AuthConfig {
  googleClientId: string | null
  allowedDomain: string
}

export interface HealthResponse {
  status: "ok" | "degraded"
  service: string
  environment: string
  timestamp: string
  database: {
    status: "connected" | "not_configured" | "error"
    latencyMs?: number
    message?: string
  }
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
    ...options,
  })

  const payload: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : `Request failed (${response.status})`
    throw new ApiError(response.status, message)
  }

  return payload as T
}

export async function getAuthConfig(signal?: AbortSignal): Promise<AuthConfig> {
  const config = await apiFetch<AuthConfig>("/api/auth/config", { signal })
  const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as
    | string
    | undefined
  return {
    googleClientId: config.googleClientId || envClientId?.trim() || null,
    allowedDomain: config.allowedDomain,
  }
}

export async function getCurrentUser(
  signal?: AbortSignal,
): Promise<AuthUser | null> {
  try {
    const data = await apiFetch<{ user: AuthUser }>("/api/auth/me", { signal })
    return data.user
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null
    }
    throw error
  }
}

export async function loginWithGoogle(idToken: string): Promise<AuthUser> {
  const data = await apiFetch<{ user: AuthUser }>("/api/auth/google", {
    method: "POST",
    body: JSON.stringify({ idToken }),
  })
  return data.user
}

export async function logout(): Promise<void> {
  await apiFetch<{ ok: boolean }>("/api/auth/logout", {
    method: "POST",
  })
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/api/health", {
    signal,
    credentials: "include",
    headers: { Accept: "application/json" },
  })
  const payload = (await response.json()) as HealthResponse
  if (!payload || typeof payload.status !== "string" || !payload.database) {
    throw new ApiError(
      response.status,
      `Unexpected health response (${response.status})`,
    )
  }
  return payload
}
