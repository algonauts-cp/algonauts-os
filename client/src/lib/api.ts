export type BaseRole = "SUPER_ADMIN" | "PRESIDENT" | "COORDINATOR" | "MEMBER"
export type DepartmentMemberRole = "IN_CHARGE" | "JUNIOR"

export interface AssignedRoleSummary {
  id: string
  slug: string
  name: string
}

export interface UserDepartmentSummary {
  id: string
  slug: string
  name: string
  role: DepartmentMemberRole
}

export interface PermissionDefinition {
  key: string
  label: string
  category: string
  description: string
  adminOnly: boolean
  isSensitive: boolean
}

export interface RoleRecord {
  id: string
  slug: string
  name: string
  description: string | null
  permissions: string[]
  memberCount: number
  createdAt: string
  updatedAt: string
}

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
  roles: AssignedRoleSummary[]
  permissions: string[]
  departments: UserDepartmentSummary[]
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
  roles: AssignedRoleSummary[]
  departments: UserDepartmentSummary[]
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

export interface RolesResponse {
  roles: RoleRecord[]
  permissionCatalog: PermissionDefinition[]
}

export interface AuditLogRecord {
  id: string
  action: string
  actor: { id: string; name: string; email: string } | null
  target: { id: string; name: string; email: string } | null
  metadata: Record<string, unknown> | null
  createdAt: string
}

export interface DepartmentMemberRecord {
  id: string
  userId: string
  name: string
  email: string
  avatarUrl: string | null
  baseRole: BaseRole
  graduationYear: number | null
  batch: string | null
  role: DepartmentMemberRole
  addedAt: string
}

export interface DepartmentRecord {
  id: string
  slug: string
  name: string
  description: string | null
  slackChannelHint: string | null
  isActive: boolean
  canManageMembers: boolean
  inChargeCount: number
  juniorCount: number
  members: DepartmentMemberRecord[]
  createdAt: string
  updatedAt: string
}

export interface DepartmentCandidate {
  id: string
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
  baseRole: BaseRole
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

export async function assignMemberRoles(
  id: string,
  roleIds: string[],
): Promise<AssignedRoleSummary[]> {
  const data = await apiFetch<{ roles: AssignedRoleSummary[] }>(
    `/api/members/${id}/roles`,
    {
      method: "PUT",
      body: JSON.stringify({ roleIds }),
    },
  )
  return data.roles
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

export async function listRoles(signal?: AbortSignal): Promise<RolesResponse> {
  return apiFetch<RolesResponse>("/api/roles", { signal })
}

export async function createRole(input: {
  name: string
  description: string | null
  permissions: string[]
}): Promise<RoleRecord> {
  const data = await apiFetch<{ role: RoleRecord }>("/api/roles", {
    method: "POST",
    body: JSON.stringify(input),
  })
  return data.role
}

export async function updateRole(
  id: string,
  input: {
    name?: string
    description?: string | null
    permissions?: string[]
  },
): Promise<RoleRecord> {
  const data = await apiFetch<{ role: RoleRecord }>(`/api/roles/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
  return data.role
}

export async function deleteRole(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/api/roles/${id}`, {
    method: "DELETE",
  })
}

export async function listAuditLogs(
  params: { category?: string; search?: string; limit?: number },
  signal?: AbortSignal,
): Promise<{ logs: AuditLogRecord[] }> {
  const query = new URLSearchParams()
  if (params.category && params.category !== "all") {
    query.set("category", params.category)
  }
  if (params.search?.trim()) {
    query.set("search", params.search.trim())
  }
  if (params.limit) {
    query.set("limit", String(params.limit))
  }
  const qs = query.toString()
  return apiFetch<{ logs: AuditLogRecord[] }>(
    `/api/audit-logs${qs ? `?${qs}` : ""}`,
    { signal },
  )
}

export async function listDepartments(
  signal?: AbortSignal,
): Promise<{ departments: DepartmentRecord[] }> {
  return apiFetch<{ departments: DepartmentRecord[] }>("/api/departments", {
    signal,
  })
}

export async function listDepartmentCandidates(
  departmentId: string,
  signal?: AbortSignal,
): Promise<{ candidates: DepartmentCandidate[] }> {
  return apiFetch<{ candidates: DepartmentCandidate[] }>(
    `/api/departments/${departmentId}/candidates`,
    { signal },
  )
}

export async function createDepartment(input: {
  name: string
  description: string | null
  slackChannelHint: string | null
}): Promise<DepartmentRecord> {
  const data = await apiFetch<{ department: DepartmentRecord }>(
    "/api/departments",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
  return data.department
}

export async function updateDepartment(
  id: string,
  input: {
    name?: string
    description?: string | null
    slackChannelHint?: string | null
    isActive?: boolean
  },
): Promise<DepartmentRecord> {
  const data = await apiFetch<{ department: DepartmentRecord }>(
    `/api/departments/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
  return data.department
}

export async function addDepartmentMember(
  departmentId: string,
  input: { userId: string; role: DepartmentMemberRole },
): Promise<DepartmentRecord> {
  const data = await apiFetch<{ department: DepartmentRecord }>(
    `/api/departments/${departmentId}/members`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
  return data.department
}

export async function updateDepartmentMemberRole(
  departmentId: string,
  userId: string,
  role: DepartmentMemberRole,
): Promise<DepartmentRecord> {
  const data = await apiFetch<{ department: DepartmentRecord }>(
    `/api/departments/${departmentId}/members/${userId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ role }),
    },
  )
  return data.department
}

export async function removeDepartmentMember(
  departmentId: string,
  userId: string,
): Promise<DepartmentRecord> {
  const data = await apiFetch<{ department: DepartmentRecord }>(
    `/api/departments/${departmentId}/members/${userId}`,
    {
      method: "DELETE",
    },
  )
  return data.department
}
