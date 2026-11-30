export type BaseRole = "SUPER_ADMIN" | "PRESIDENT" | "COORDINATOR" | "MEMBER"

export interface AuthUser {
  id: string
  name: string
  email: string
  avatarUrl: string | null
  baseRole: BaseRole
  isAdmin: boolean
  allowPersonalEmail: boolean
  isActive: boolean
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  leetcodeHandle: string | null
  codechefHandle: string | null
  githubHandle: string | null
  linkedinUrl: string | null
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

export interface MemberRecord {
  id: string
  name: string
  email: string
  avatarUrl: string | null
  baseRole: BaseRole
  isAdmin: boolean
  isActive: boolean
  allowPersonalEmail: boolean
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  leetcodeHandle: string | null
  codechefHandle: string | null
  githubHandle: string | null
  linkedinUrl: string | null
  lastLoginAt: string | null
  createdAt: string
}

export interface DirectoryResponse {
  members: MemberRecord[]
  stats: {
    activeCount: number
    inactiveCount: number
    adminCount: number
  }
  filters: {
    graduationYears: number[]
    batches: string[]
  }
}

export interface CsvPreviewRow {
  rowNumber: number
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  baseRole: BaseRole
  status: "valid" | "duplicate_existing" | "invalid"
  reason?: string
}

export interface CsvPreviewResult {
  rows: CsvPreviewRow[]
  summary: {
    total: number
    valid: number
    duplicateExisting: number
    invalid: number
  }
}

export interface CsvCommitResult {
  createdCount: number
  skippedCount: number
  invalidCount: number
  createdMembers: MemberRecord[]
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

export async function listMembers(
  params: {
    search?: string
    graduationYear?: string
    baseRole?: string
    status?: string
  },
  signal?: AbortSignal,
): Promise<DirectoryResponse> {
  const query = new URLSearchParams()
  if (params.search?.trim()) {
    query.set("search", params.search.trim())
  }
  if (params.graduationYear && params.graduationYear !== "all") {
    query.set("graduationYear", params.graduationYear)
  }
  if (params.baseRole && params.baseRole !== "all") {
    query.set("baseRole", params.baseRole)
  }
  if (params.status && params.status !== "active") {
    query.set("status", params.status)
  }
  const qs = query.toString()
  return apiFetch<DirectoryResponse>(`/api/members${qs ? `?${qs}` : ""}`, {
    signal,
  })
}

export async function updateSelfProfile(input: {
  cfHandle: string | null
  leetcodeHandle: string | null
  codechefHandle: string | null
  githubHandle: string | null
  linkedinUrl: string | null
}): Promise<MemberRecord> {
  const data = await apiFetch<{ member: MemberRecord }>("/api/members/me", {
    method: "PATCH",
    body: JSON.stringify(input),
  })
  return data.member
}

export async function createMember(input: {
  name: string
  email: string
  baseRole: BaseRole
  allowPersonalEmail?: boolean
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
}): Promise<MemberRecord> {
  const data = await apiFetch<{ member: MemberRecord }>("/api/members", {
    method: "POST",
    body: JSON.stringify(input),
  })
  return data.member
}

export async function updateMember(
  id: string,
  input: {
    name?: string
    baseRole?: BaseRole
    allowPersonalEmail?: boolean
    graduationYear?: number | null
    batch?: string | null
    cfHandle?: string | null
    leetcodeHandle?: string | null
    codechefHandle?: string | null
    githubHandle?: string | null
    linkedinUrl?: string | null
  },
): Promise<MemberRecord> {
  const data = await apiFetch<{ member: MemberRecord }>(`/api/members/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
  return data.member
}

export async function updateMemberStatus(
  id: string,
  isActive: boolean,
): Promise<MemberRecord> {
  const data = await apiFetch<{ member: MemberRecord }>(
    `/api/members/${id}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    },
  )
  return data.member
}

export async function previewMemberCsvImport(
  csvText: string,
): Promise<CsvPreviewResult> {
  return apiFetch<CsvPreviewResult>("/api/members/import/preview", {
    method: "POST",
    body: JSON.stringify({ csvText }),
  })
}

export async function commitMemberCsvImport(
  csvText: string,
): Promise<CsvCommitResult> {
  return apiFetch<CsvCommitResult>("/api/members/import/commit", {
    method: "POST",
    body: JSON.stringify({ csvText }),
  })
}
