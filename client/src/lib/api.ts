export type BaseRole = "SUPER_ADMIN" | "MEMBER"
export type DepartmentMemberRole = "IN_CHARGE" | "JUNIOR"
export type SlackWorkspaceKind = "CLUB" | "YEAR_BATCH"
export type SlackDispatchKind = "BROADCAST" | "DIRECT_PING" | "AUDIT_ALERT"
export type SlackDispatchStatus = "SENT" | "FAILED"
export type MeetingAudienceKind = "CLUB_WIDE" | "DEPARTMENT" | "CUSTOM"
export type MeetingStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED"
export type MeetingRsvpStatus = "INVITED" | "GOING" | "MAYBE" | "DECLINED"
export type GoogleCalendarStatus =
  | "LOCAL_ONLY"
  | "SYNCED"
  | "SYNC_FAILED"
  | "CANCELLED"
export type ContestPlatform =
  | "CODEFORCES"
  | "VJUDGE"
  | "LEETCODE"
  | "ATCODER"
  | "CODECHEF"
  | "OTHER"
export type ContestStatus = "UPCOMING" | "LIVE" | "COMPLETED" | "CANCELLED"
export type ContestParticipationSource = "MANUAL" | "CODEFORCES_SYNC"
export type InventoryCategory =
  | "AUDIO_VIDEO"
  | "CABLES_ADAPTERS"
  | "PRINT_SIGNAGE"
  | "STATIONERY"
  | "SWAG_PRIZES"
  | "HARDWARE_MISC"
export type InventoryItemKind = "REUSABLE_ASSET" | "CONSUMABLE"
export type AssetCondition = "NEW" | "GOOD" | "FAIR" | "DAMAGED" | "RETIRED"
export type CheckoutStatus =
  | "CHECKED_OUT"
  | "RETURNED"
  | "CONSUMED"
  | "DAMAGED_OR_LOST"
export type VendorCategory =
  | "PRINTING"
  | "MERCHANDISE"
  | "HARDWARE"
  | "STATIONERY"
  | "REFRESHMENTS"
  | "AV_RENTAL"
  | "OTHER"
export type ProcurementStatus =
  | "PLANNED"
  | "APPROVED"
  | "PURCHASED"
  | "SUBSTITUTED"
  | "CANCELLED"
export type EventCategory =
  | "CONTEST"
  | "WORKSHOP"
  | "HACKATHON"
  | "ORIENTATION"
  | "GENERAL"
export type EventStatus =
  | "DRAFT"
  | "PLANNING"
  | "READY"
  | "LIVE"
  | "COMPLETED"
  | "CANCELLED"
export type EventTempRole =
  | "EVENT_LEAD"
  | "STAGE_COORDINATOR"
  | "ROOM_IN_CHARGE"
  | "REGISTRATION_DESK"
  | "TECH_SUPPORT"
  | "PROBLEM_SETTER"
  | "JUDGE"
  | "LOGISTICS_RUNNER"
  | "PHOTOGRAPHY_MEDIA"
  | "VOLUNTEER"
export type RoomZoneKind =
  | "REGISTRATION"
  | "MAIN_STAGE"
  | "CONTEST_LAB"
  | "WORKSHOP_ROOM"
  | "HELP_DESK"
  | "HOLDING_STORAGE"
  | "REFRESHMENTS"
  | "OTHER"
export type RoomAllocationStatus =
  | "PLANNED"
  | "READY"
  | "ACTIVE"
  | "FULL"
  | "CLOSED"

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

export interface MemberSlackIdentitySummary {
  id: string
  workspaceId: string
  workspaceName: string
  workspaceKind: SlackWorkspaceKind
  slackUserId: string
  slackHandle: string | null
  canDm: boolean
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
  atcoderHandle?: string | null
  githubHandle: string | null
  linkedinUrl: string | null
  lastLoginAt: string | null
  roles: AssignedRoleSummary[]
  permissions: string[]
  departments: UserDepartmentSummary[]
  slackIdentities: MemberSlackIdentitySummary[]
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
  atcoderHandle?: string | null
  githubHandle: string | null
  linkedinUrl: string | null
  lastLoginAt: string | null
  createdAt: string
  roles: AssignedRoleSummary[]
  departments: UserDepartmentSummary[]
  slackIdentities: MemberSlackIdentitySummary[]
}

export interface DirectoryResponse {
  members: MemberRecord[]
  nextCursor?: string | null
  stats: {
    activeCount: number
    inactiveCount: number
    adminCount: number
  }
  filters: {
    graduationYears: number[]
    batches: string[]
    members: Array<{
      id: string
      name: string
      email: string
      graduationYear: number | null
      batch: string | null
      departmentIds: string[]
    }>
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
  canDmSlack: boolean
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

export interface SlackChannelRecord {
  id: string
  workspaceId: string
  name: string
  slackChannelId: string | null
  hasWebhook: boolean
  purpose: string | null
  isAuditChannel: boolean
  isActive: boolean
}

export interface SlackWorkspaceRecord {
  id: string
  slug: string
  name: string
  kind: SlackWorkspaceKind
  slackTeamId: string | null
  hasBotToken: boolean
  isActive: boolean
  identityCount: number
  channels: SlackChannelRecord[]
  createdAt: string
}

export interface RemoteSlackChannel {
  id: string
  name: string
  isPrivate: boolean
  isMember: boolean
}

export interface SlackSyncSummary {
  usersScanned: number
  workspacesScanned: number
  linkedCount: number
  errors: { workspace: string; email: string; error: string }[]
}

export interface SlackBroadcastResult {
  sentCount: number
  failedCount: number
  results: {
    channelId: string
    channelName: string
    workspaceName: string
    status: "sent" | "failed"
    error?: string
  }[]
}

export interface SlackDispatchLogRecord {
  id: string
  kind: SlackDispatchKind
  status: SlackDispatchStatus
  title: string
  messagePreview: string
  errorMessage: string | null
  actor: { id: string; name: string; email: string } | null
  target: { id: string; name: string; email: string } | null
  workspace: { id: string; name: string; kind: SlackWorkspaceKind } | null
  channel: { id: string; name: string } | null
  createdAt: string
}

export interface SlackTemplateRecord {
  id: string
  slug: string
  name: string
  title: string
  message: string
  linkUrl: string | null
  isBuiltIn: boolean
  createdBy: { id: string; name: string } | null
  updatedAt: string | null
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

let unauthorizedHandler: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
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
    if (
      response.status === 401 &&
      !path.startsWith("/api/auth/") &&
      !path.startsWith("/api/forms/public/")
    ) {
      unauthorizedHandler?.()
    }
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
  const response = await fetch("/api/health/system", {
    cache: "no-store",
    signal,
    credentials: "include",
    headers: { Accept: "application/json" },
  })
  const payload = (await response.json().catch(() => null)) as
    | (Partial<HealthResponse> & { error?: string })
    | null
  if (!response.ok && response.status !== 503) {
    if (response.status === 401) {
      unauthorizedHandler?.()
    }
    throw new ApiError(
      response.status,
      typeof payload?.error === "string"
        ? payload.error
        : `Health check failed (${response.status})`,
    )
  }
  if (!payload || typeof payload.status !== "string" || !payload.database) {
    throw new ApiError(
      response.status,
      `Unexpected health response (${response.status})`,
    )
  }
  return payload as HealthResponse
}

export async function listMembers(
  params: {
    search?: string
    graduationYear?: string
    baseRole?: string
    status?: string
    limit?: number
    cursor?: string | null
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
  if (params.limit) {
    query.set("limit", String(params.limit))
  }
  if (params.cursor) {
    query.set("cursor", params.cursor)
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
  atcoderHandle?: string | null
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
  params: {
    category?: string
    search?: string
    limit?: number
    cursor?: string | null
  },
  signal?: AbortSignal,
): Promise<{ logs: AuditLogRecord[]; nextCursor?: string | null }> {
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
  if (params.cursor) {
    query.set("cursor", params.cursor)
  }
  const qs = query.toString()
  return apiFetch<{ logs: AuditLogRecord[]; nextCursor?: string | null }>(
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

export async function listSlackWorkspaces(
  signal?: AbortSignal,
): Promise<{ workspaces: SlackWorkspaceRecord[] }> {
  return apiFetch<{ workspaces: SlackWorkspaceRecord[] }>(
    "/api/slack/workspaces",
    { signal },
  )
}

export async function createSlackWorkspace(input: {
  name: string
  kind: SlackWorkspaceKind
  botToken: string | null
}): Promise<SlackWorkspaceRecord> {
  const data = await apiFetch<{ workspace: SlackWorkspaceRecord }>(
    "/api/slack/workspaces",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
  return data.workspace
}

export async function updateSlackWorkspace(
  id: string,
  input: {
    name?: string
    kind?: SlackWorkspaceKind
    botToken?: string | null
    isActive?: boolean
  },
): Promise<SlackWorkspaceRecord> {
  const data = await apiFetch<{ workspace: SlackWorkspaceRecord }>(
    `/api/slack/workspaces/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
  return data.workspace
}

export async function deleteSlackWorkspace(id: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/api/slack/workspaces/${id}`, {
    method: "DELETE",
  })
}

export async function discoverRemoteSlackChannels(
  workspaceId: string,
): Promise<{ channels: RemoteSlackChannel[] }> {
  return apiFetch<{ channels: RemoteSlackChannel[] }>(
    `/api/slack/workspaces/${workspaceId}/remote-channels`,
  )
}

export async function upsertSlackChannel(
  workspaceId: string,
  input: {
    name: string
    slackChannelId?: string | null
    webhookUrl?: string | null
    purpose?: string | null
    isAuditChannel?: boolean
    isActive?: boolean
  },
): Promise<SlackChannelRecord> {
  const data = await apiFetch<{ channel: SlackChannelRecord }>(
    `/api/slack/workspaces/${workspaceId}/channels`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
  return data.channel
}

export async function deleteSlackChannel(channelId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/api/slack/channels/${channelId}`, {
    method: "DELETE",
  })
}

export async function syncSlackIdentities(
  userId?: string,
): Promise<SlackSyncSummary> {
  return apiFetch<SlackSyncSummary>("/api/slack/sync-identities", {
    method: "POST",
    body: JSON.stringify(userId ? { userId } : {}),
  })
}

export async function upsertManualSlackIdentity(
  userId: string,
  input: { workspaceId: string; slackUserId: string; slackHandle?: string | null },
): Promise<void> {
  await apiFetch(`/api/members/${userId}/slack-identity`, {
    method: "PUT",
    body: JSON.stringify(input),
  })
}

export interface SlackPingTargetMember {
  id: string
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
  slackIdentities: MemberSlackIdentitySummary[]
}

export async function listSlackPingTargets(
  signal?: AbortSignal,
): Promise<{ targets: SlackPingTargetMember[] }> {
  return apiFetch<{ targets: SlackPingTargetMember[] }>(
    "/api/slack/ping-targets",
    { signal },
  )
}

export async function sendDirectSlackPing(input: {
  targetUserId: string
  workspaceId?: string | null
  message: string
  linkUrl?: string | null
}): Promise<{ workspaceName: string; targetName: string; slackUserId: string }> {
  return apiFetch("/api/slack/ping", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function broadcastToSlackChannels(input: {
  channelIds: string[]
  title: string
  message: string
  linkUrl?: string | null
}): Promise<SlackBroadcastResult> {
  return apiFetch<SlackBroadcastResult>("/api/slack/broadcast", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function listSlackDispatchLogs(
  limit = 50,
  signal?: AbortSignal,
): Promise<{ logs: SlackDispatchLogRecord[] }> {
  return apiFetch<{ logs: SlackDispatchLogRecord[] }>(
    `/api/slack/logs?limit=${limit}`,
    { signal },
  )
}

export async function listSlackTemplates(
  signal?: AbortSignal,
): Promise<{ templates: SlackTemplateRecord[] }> {
  return apiFetch<{ templates: SlackTemplateRecord[] }>("/api/slack/templates", {
    signal,
  })
}

export async function createSlackTemplate(input: {
  name: string
  title: string
  message: string
  linkUrl?: string | null
}): Promise<{ templates: SlackTemplateRecord[] }> {
  return apiFetch<{ templates: SlackTemplateRecord[] }>("/api/slack/templates", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function deleteSlackTemplate(
  templateId: string,
): Promise<{ templates: SlackTemplateRecord[] }> {
  return apiFetch<{ templates: SlackTemplateRecord[] }>(
    `/api/slack/templates/${templateId}`,
    {
      method: "DELETE",
    },
  )
}

export interface GoogleCalendarIntegrationStatus {
  oauthConfigured: boolean
  redirectUri: string
  clubEmailHint: string
  cronConfigured: boolean
  connected: boolean
  connection: {
    id: string
    accountEmail: string
    accountName: string | null
    calendarId: string
    scopes: string | null
    connectedBy: { id: string; name: string; email: string } | null
    lastSyncedAt: string | null
    lastError: string | null
    updatedAt: string
  } | null
}

export interface GoogleCalendarSummary {
  id: string
  summary: string
  primary: boolean
  timeZone: string | null
}

export interface MeetingAttendeeRecord {
  userId: string
  name: string
  email: string
  avatarUrl: string | null
  graduationYear: number | null
  batch: string | null
  rsvpStatus: MeetingRsvpStatus
  attended: boolean
  respondedAt: string | null
}

export interface MeetingRecord {
  id: string
  title: string
  description: string | null
  agenda: string | null
  status: MeetingStatus
  audienceKind: MeetingAudienceKind
  departmentId: string | null
  department: { id: string; slug: string; name: string } | null
  startsAt: string
  endsAt: string
  timezone: string
  location: string | null
  meetUrl: string | null
  googleCalendarEventId: string | null
  googleCalendarHtmlLink: string | null
  googleCalendarId: string | null
  googleSyncStatus: GoogleCalendarStatus
  googleSyncError: string | null
  reminderChannelIds: string[]
  reminder24hSentAt: string | null
  reminder1hSentAt: string | null
  notesSummary: string | null
  createdBy: { id: string; name: string; email: string } | null
  createdAt: string
  updatedAt: string
  myRsvp: MeetingRsvpStatus | null
  counts: {
    total: number
    invited: number
    going: number
    maybe: number
    declined: number
    attended: number
  }
  attendees: MeetingAttendeeRecord[]
}

export interface MeetingSchedulerOptions {
  departments: Array<{ id: string; slug: string; name: string }>
  members: Array<{
    id: string
    name: string
    email: string
    graduationYear: number | null
    batch: string | null
  }>
  slackChannels: Array<{
    id: string
    name: string
    purpose: string | null
    workspaceId: string
    workspaceName: string
    workspaceKind: SlackWorkspaceKind
  }>
}

export interface MeetingMutationResult {
  meeting: MeetingRecord
  syncWarning: string | null
}

export interface MeetingReminderDispatchResult {
  checkedAt: string
  processedCount: number
  processed: Array<{
    meetingId: string
    title: string
    window: "1h" | "24h"
    sentCount: number
    failedCount: number
  }>
}

export async function getGoogleCalendarStatus(
  signal?: AbortSignal,
): Promise<GoogleCalendarIntegrationStatus> {
  return apiFetch<GoogleCalendarIntegrationStatus>(
    "/api/meetings/google/status",
    { signal },
  )
}

export async function getGoogleCalendarAuthUrl(): Promise<{
  authUrl: string
  redirectUri: string
}> {
  return apiFetch<{ authUrl: string; redirectUri: string }>(
    "/api/meetings/google/auth-url",
  )
}

export async function listGoogleCalendars(): Promise<{
  selectedCalendarId: string
  calendars: GoogleCalendarSummary[]
}> {
  return apiFetch("/api/meetings/google/calendars")
}

export async function selectGoogleCalendar(
  calendarId: string,
): Promise<GoogleCalendarIntegrationStatus> {
  return apiFetch<GoogleCalendarIntegrationStatus>(
    "/api/meetings/google/calendar",
    {
      method: "PATCH",
      body: JSON.stringify({ calendarId }),
    },
  )
}

export async function disconnectGoogleCalendar(): Promise<void> {
  await apiFetch<{ ok: boolean }>("/api/meetings/google/connection", {
    method: "DELETE",
  })
}

export async function getMeetingSchedulerOptions(
  signal?: AbortSignal,
): Promise<MeetingSchedulerOptions> {
  return apiFetch<MeetingSchedulerOptions>("/api/meetings/options", { signal })
}

export async function listMeetings(
  filter: "upcoming" | "past" | "all" = "upcoming",
  signal?: AbortSignal,
): Promise<{ meetings: MeetingRecord[] }> {
  return apiFetch<{ meetings: MeetingRecord[] }>(
    `/api/meetings?filter=${filter}`,
    { signal },
  )
}

export async function createMeeting(input: {
  title: string
  description?: string | null
  agenda?: string | null
  audienceKind: MeetingAudienceKind
  departmentId?: string | null
  attendeeIds?: string[]
  startsAt: string
  endsAt: string
  timezone: string
  location?: string | null
  meetUrl?: string | null
  syncToGoogle?: boolean
  sendGoogleInvites?: boolean
  openMeetAccess?: boolean
  reminderChannelIds?: string[]
}): Promise<MeetingMutationResult> {
  return apiFetch<MeetingMutationResult>("/api/meetings", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateMeeting(
  meetingId: string,
  input: {
    title?: string
    description?: string | null
    agenda?: string | null
    notesSummary?: string | null
    status?: "SCHEDULED" | "COMPLETED"
    audienceKind?: MeetingAudienceKind
    departmentId?: string | null
    attendeeIds?: string[]
    startsAt?: string
    endsAt?: string
    timezone?: string
    location?: string | null
    meetUrl?: string | null
    syncToGoogle?: boolean
    sendGoogleInvites?: boolean
    openMeetAccess?: boolean
    reminderChannelIds?: string[]
  },
): Promise<MeetingMutationResult> {
  return apiFetch<MeetingMutationResult>(`/api/meetings/${meetingId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function cancelMeeting(
  meetingId: string,
): Promise<MeetingMutationResult> {
  return apiFetch<MeetingMutationResult>(`/api/meetings/${meetingId}/cancel`, {
    method: "POST",
  })
}

export async function deleteMeeting(
  meetingId: string,
): Promise<{ deletedId: string; title: string; syncWarning: string | null }> {
  return apiFetch<{
    deletedId: string
    title: string
    syncWarning: string | null
  }>(`/api/meetings/${meetingId}`, {
    method: "DELETE",
  })
}

export async function clearMeetingHistory(): Promise<{
  deletedCount: number
  syncWarning: string | null
}> {
  return apiFetch<{ deletedCount: number; syncWarning: string | null }>(
    "/api/meetings/history",
    {
      method: "DELETE",
    },
  )
}

export async function syncMeetingToGoogle(
  meetingId: string,
  sendGoogleInvites = true,
  openMeetAccess = true,
): Promise<MeetingMutationResult> {
  return apiFetch<MeetingMutationResult>(
    `/api/meetings/${meetingId}/sync-google`,
    {
      method: "POST",
      body: JSON.stringify({ sendGoogleInvites, openMeetAccess }),
    },
  )
}

export async function rsvpToMeeting(
  meetingId: string,
  rsvpStatus: "GOING" | "MAYBE" | "DECLINED",
): Promise<{ meeting: MeetingRecord }> {
  return apiFetch<{ meeting: MeetingRecord }>(`/api/meetings/${meetingId}/rsvp`, {
    method: "POST",
    body: JSON.stringify({ rsvpStatus }),
  })
}

export async function updateMeetingAttendance(
  meetingId: string,
  updates: Array<{ userId: string; attended: boolean }>,
): Promise<{ meeting: MeetingRecord }> {
  return apiFetch<{ meeting: MeetingRecord }>(
    `/api/meetings/${meetingId}/attendance`,
    {
      method: "PUT",
      body: JSON.stringify({ updates }),
    },
  )
}

export async function announceMeetingOnSlack(
  meetingId: string,
  input: { channelIds: string[]; customNote?: string | null },
): Promise<SlackBroadcastResult> {
  return apiFetch<SlackBroadcastResult>(
    `/api/meetings/${meetingId}/announce`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function dispatchDueMeetingReminders(): Promise<MeetingReminderDispatchResult> {
  return apiFetch<MeetingReminderDispatchResult>(
    "/api/meetings/reminders/dispatch",
    {
      method: "POST",
    },
  )
}

export interface CodeforcesProfileStats {
  rating: number | null
  maxRating: number | null
  rankTitle: string | null
  maxRankTitle: string | null
  ratingDelta30d: number
  problemsSolvedTotal: number
  problemsSolved7d: number
  problemsSolved30d: number
  recentRatedContests: number
  lastOnlineAt: string | null
  lastSubmissionAt: string | null
  ratingsSyncedAt: string | null
  activitySyncedAt: string | null
  syncError: string | null
}

export interface LeaderboardEntry {
  userId: string
  name: string
  email: string
  avatarUrl: string | null
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  clubContestsParticipated: number
  masteredTopicsCount?: number
  activeTopicsCount?: number
  cfProfile: CodeforcesProfileStats | null
}

export interface YearGrowthRow {
  graduationYear: number | null
  memberCount: number
  linkedCount: number
  ratedCount: number
  avgRating: number | null
  maxRating: number | null
  totalSolved30d: number
}

export interface AcademyLeaderboardResponse {
  leaderboard: LeaderboardEntry[]
  summary: {
    totalActiveMembers: number
    linkedHandlesCount: number
    syncedRatingsCount: number
    ratedMembersCount: number
    avgRating: number | null
    highestRating: number | null
    totalSolved7d: number
    totalSolved30d: number
    lastGlobalRatingsSyncAt: string | null
    lastActivitySyncAt: string | null
    cronConfigured: boolean
  }
  yearBreakdown: YearGrowthRow[]
  availableYears: number[]
  availableBatches: string[]
}

export interface ContestParticipationRecord {
  userId: string
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  participated: boolean
  problemsSolved: number
  upsolvedCount: number
  rank: number | null
  ratingDelta: number | null
  source: ContestParticipationSource
}

export type ContestProblemSolveState = "UNSOLVED" | "SOLVED_LIVE" | "UPSOLVED"

export interface AcademyContestProblemRecord {
  id: string
  indexLabel: string
  title: string
  rating: number | null
  cfContestId: number | null
  cfProblemIndex: string | null
  problemUrl: string | null
  tags: string[]
  skillNode: { id: string; slug: string; title: string; tier: number } | null
  liveSolvedCount: number
  upsolvedCount: number
  viewerState: ContestProblemSolveState
}

export interface AcademyContestRecord {
  id: string
  title: string
  platform: ContestPlatform
  externalContestId: string | null
  contestUrl: string | null
  editorialUrl: string | null
  divisionOrTrack: string | null
  description: string | null
  startsAt: string
  endsAt: string
  timezone: string
  status: ContestStatus
  targetYears: number[]
  problemCount: number | null
  createdBy: { id: string; name: string; email: string } | null
  lastCfSyncAt: string | null
  lastCfSyncError: string | null
  createdAt: string
  updatedAt: string
  myParticipation: {
    participated: boolean
    problemsSolved: number
    upsolvedCount: number
    rank: number | null
    ratingDelta: number | null
    source: ContestParticipationSource
  } | null
  counts: {
    recordedRows: number
    participatedCount: number
    totalProblemsSolved: number
    totalUpsolved: number
  }
  problems?: AcademyContestProblemRecord[]
  participations: ContestParticipationRecord[]
}

export interface AcademyOptionsResponse {
  members: Array<{
    id: string
    name: string
    email: string
    graduationYear: number | null
    batch: string | null
    cfHandle: string | null
  }>
  availableYears: number[]
  slackChannels: Array<{
    id: string
    name: string
    workspaceId: string
    workspaceName: string
    workspaceKind: SlackWorkspaceKind
  }>
  skillNodes?: Array<{
    id: string
    title: string
    category: string
    tier: number
  }>
}

export interface CoordinatorBottleneckRadarResponse {
  stalledTopics: Array<{
    nodeId: string
    title: string
    category: string
    tier: number
    stalledCount: number
    sampleMembers: Array<{
      userId: string
      name: string
      status: string
      daysStuck: number
    }>
  }>
  upsolveLagContests: Array<{
    contestId: string
    title: string
    startsAt: string
    participantCount: number
    avgSolveRatePct: number
    bottleneckProblems: Array<{
      problemId: string
      indexLabel: string
      title: string
      rating: number | null
      solvedOrUpsolvedCount: number
      solveRatePct: number
      skillNodeId: string | null
      skillNodeTitle: string | null
    }>
  }>
}

export async function getAcademyLeaderboard(
  params?: {
    graduationYear?: number | null
    batch?: string | null
    sort?: string
    search?: string
    unratedOnly?: boolean
  },
  signal?: AbortSignal,
): Promise<AcademyLeaderboardResponse> {
  const qs = new URLSearchParams()
  if (params?.graduationYear !== undefined && params.graduationYear !== null) {
    qs.set("graduationYear", String(params.graduationYear))
  }
  if (params?.batch) {
    qs.set("batch", params.batch)
  }
  if (params?.sort) {
    qs.set("sort", params.sort)
  }
  if (params?.search?.trim()) {
    qs.set("search", params.search.trim())
  }
  if (params?.unratedOnly) {
    qs.set("unratedOnly", "true")
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return apiFetch<AcademyLeaderboardResponse>(
    `/api/academy/leaderboard${suffix}`,
    { signal },
  )
}

export async function syncSelfCodeforces(): Promise<{
  profile: CodeforcesProfileStats & { handle: string }
}> {
  return apiFetch("/api/academy/codeforces/sync-self", { method: "POST" })
}

export async function syncCodeforcesRatings(): Promise<{
  totalHandles: number
  syncedCount: number
  errorCount: number
  errors: Array<{ userId: string; handle: string; error: string }>
}> {
  return apiFetch("/api/academy/codeforces/sync-ratings", { method: "POST" })
}

export async function syncCodeforcesActivityBatch(input?: {
  graduationYear?: number | null
  userId?: string | null
  limit?: number
}): Promise<{
  attemptedCount: number
  syncedCount: number
  errorCount: number
}> {
  return apiFetch("/api/academy/codeforces/sync-activity", {
    method: "POST",
    body: JSON.stringify(input ?? {}),
  })
}

export async function getAcademyOptions(
  signal?: AbortSignal,
): Promise<AcademyOptionsResponse> {
  return apiFetch<AcademyOptionsResponse>("/api/academy/options", { signal })
}

export async function listAcademyContests(
  filter: "all" | "upcoming" | "completed" = "all",
  signal?: AbortSignal,
): Promise<{ contests: AcademyContestRecord[] }> {
  return apiFetch<{ contests: AcademyContestRecord[] }>(
    `/api/academy/contests?filter=${filter}`,
    { signal },
  )
}

export async function createAcademyContest(input: {
  title: string
  platform: ContestPlatform
  externalContestId?: string | null
  contestUrl?: string | null
  editorialUrl?: string | null
  divisionOrTrack?: string | null
  description?: string | null
  startsAt: string
  endsAt: string
  timezone: string
  status?: "UPCOMING" | "LIVE" | "COMPLETED"
  targetYears?: number[]
  problemCount?: number | null
}): Promise<{ contest: AcademyContestRecord }> {
  return apiFetch("/api/academy/contests", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateAcademyContest(
  contestId: string,
  input: {
    title?: string
    platform?: ContestPlatform
    externalContestId?: string | null
    contestUrl?: string | null
    editorialUrl?: string | null
    divisionOrTrack?: string | null
    description?: string | null
    startsAt?: string
    endsAt?: string
    timezone?: string
    status?: ContestStatus
    targetYears?: number[]
    problemCount?: number | null
  },
): Promise<{ contest: AcademyContestRecord }> {
  return apiFetch(`/api/academy/contests/${contestId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function deleteAcademyContest(
  contestId: string,
): Promise<{ deleted: boolean; id: string; title: string }> {
  return apiFetch(`/api/academy/contests/${contestId}`, {
    method: "DELETE",
  })
}

export async function upsertContestParticipations(
  contestId: string,
  updates: Array<{
    userId: string
    participated: boolean
    problemsSolved: number
    upsolvedCount: number
    rank?: number | null
    ratingDelta?: number | null
  }>,
): Promise<{ contest: AcademyContestRecord }> {
  return apiFetch(`/api/academy/contests/${contestId}/participation`, {
    method: "PUT",
    body: JSON.stringify({ updates }),
  })
}

export async function syncContestCodeforcesStandings(
  contestId: string,
): Promise<{
  contest: AcademyContestRecord
  matchedMembersCount: number
  handleErrors: Array<{ handle: string; error: string }>
}> {
  return apiFetch(`/api/academy/contests/${contestId}/sync-codeforces`, {
    method: "POST",
  })
}

export async function announceContestOnSlack(
  contestId: string,
  input: {
    channelIds: string[]
    customNote?: string | null
    includeTopPerformers?: boolean
  },
): Promise<SlackBroadcastResult> {
  return apiFetch(`/api/academy/contests/${contestId}/announce`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function verifyMyContestUpsolves(contestId: string): Promise<{
  contest: AcademyContestRecord
  newlyUpsolvedCount: number
  creditedSkillProblems: number
}> {
  return apiFetch(`/api/academy/contests/${contestId}/verify-upsolve`, {
    method: "POST",
  })
}

export async function tagContestProblemSkillNode(
  contestId: string,
  problemId: string,
  input: { skillNodeId: string | null; addToWorkbook?: boolean },
): Promise<{ contest: AcademyContestRecord }> {
  return apiFetch(`/api/academy/contests/${contestId}/problems/${problemId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function addManualContestProblem(
  contestId: string,
  input: {
    indexLabel: string
    title: string
    rating?: number | null
    problemUrl?: string | null
    skillNodeId?: string | null
    tags?: string[]
  },
): Promise<{ contest: AcademyContestRecord }> {
  return apiFetch(`/api/academy/contests/${contestId}/problems`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function getCoordinatorBottleneckRadar(
  signal?: AbortSignal,
): Promise<CoordinatorBottleneckRadarResponse> {
  return apiFetch<CoordinatorBottleneckRadarResponse>(
    "/api/academy/insights/bottlenecks",
    { signal },
  )
}

export interface InventoryItemRecord {
  id: string
  sku: string | null
  name: string
  category: InventoryCategory
  kind: InventoryItemKind
  totalQty: number
  availableQty: number
  checkedOutQty: number
  activeCheckoutCount: number
  minThreshold: number
  isLowStock: boolean
  condition: AssetCondition
  storageLocation: string | null
  unitLabel: string
  notes: string | null
  isActive: boolean
  createdBy: { id: string; name: string; email: string } | null
  createdAt: string
  updatedAt: string
}

export interface InventoryCheckoutRecord {
  id: string
  item: {
    id: string
    name: string
    sku: string | null
    category: InventoryCategory
    kind: InventoryItemKind
    unitLabel: string
    storageLocation: string | null
  }
  custodian: {
    id: string
    name: string
    email: string
    graduationYear: number | null
    batch: string | null
    canDmSlack: boolean
  }
  issuedBy: { id: string; name: string; email: string } | null
  returnedBy: { id: string; name: string; email: string } | null
  quantity: number
  status: CheckoutStatus
  purpose: string | null
  dueAt: string | null
  isOverdue: boolean
  checkedOutAt: string
  returnedAt: string | null
  returnCondition: AssetCondition | null
  notes: string | null
}

export interface VendorRecord {
  id: string
  name: string
  category: VendorCategory
  contactPerson: string | null
  contactChannel: string | null
  email: string | null
  address: string | null
  paymentTerms: string | null
  leadTimeDays: number | null
  isPreferred: boolean
  isActive: boolean
  notes: string | null
  plannedOrderCount: number
  actualOrderCount: number
  createdAt: string
  updatedAt: string
}

export interface ProcurementRecord {
  id: string
  title: string
  eventLabel: string | null
  status: ProcurementStatus
  plannedItemName: string
  plannedQty: number
  unitLabel: string
  estimatedCostInr: number | null
  plannedVendor: { id: string; name: string; category: VendorCategory } | null
  isSubstituted: boolean
  actualItemName: string | null
  actualQty: number | null
  actualCostInr: number | null
  actualVendor: { id: string; name: string; category: VendorCategory } | null
  substitutionReason: string | null
  inventoryItem: {
    id: string
    name: string
    sku: string | null
    unitLabel: string
  } | null
  restockedToInventory: boolean
  receiptUrl: string | null
  neededBy: string | null
  purchasedAt: string | null
  notes: string | null
  requestedBy: { id: string; name: string; email: string } | null
  approvedBy: { id: string; name: string; email: string } | null
  purchasedBy: { id: string; name: string; email: string } | null
  createdAt: string
  updatedAt: string
}

export interface ProcurementListResponse {
  procurements: ProcurementRecord[]
  summary: {
    plannedCount: number
    approvedCount: number
    purchasedCount: number
    substitutedCount: number
    totalEstimatedInr: number
    totalActualSpendInr: number
  }
}

export interface LogisticsOptionsResponse {
  members: Array<{
    id: string
    name: string
    email: string
    graduationYear: number | null
    batch: string | null
  }>
  vendors: Array<{
    id: string
    name: string
    category: VendorCategory
    isPreferred: boolean
  }>
  inventoryItems: Array<{
    id: string
    name: string
    sku: string | null
    kind: InventoryItemKind
    availableQty: number
    unitLabel: string
  }>
}

export async function listInventoryItems(
  params?: {
    search?: string
    category?: string
    includeArchived?: boolean
    lowStockOnly?: boolean
  },
  signal?: AbortSignal,
): Promise<{ items: InventoryItemRecord[] }> {
  const qs = new URLSearchParams()
  if (params?.search?.trim()) qs.set("search", params.search.trim())
  if (params?.category && params.category !== "ALL") {
    qs.set("category", params.category)
  }
  if (params?.includeArchived) qs.set("includeArchived", "true")
  if (params?.lowStockOnly) qs.set("lowStockOnly", "true")
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return apiFetch<{ items: InventoryItemRecord[] }>(
    `/api/logistics/inventory${suffix}`,
    { signal },
  )
}

export async function createInventoryItem(input: {
  sku?: string | null
  name: string
  category: InventoryCategory
  kind: InventoryItemKind
  totalQty: number
  minThreshold: number
  condition: AssetCondition
  storageLocation?: string | null
  unitLabel: string
  notes?: string | null
}): Promise<{ item: InventoryItemRecord }> {
  return apiFetch("/api/logistics/inventory", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateInventoryItem(
  itemId: string,
  input: {
    sku?: string | null
    name?: string
    category?: InventoryCategory
    kind?: InventoryItemKind
    totalQty?: number
    minThreshold?: number
    condition?: AssetCondition
    storageLocation?: string | null
    unitLabel?: string
    notes?: string | null
    isActive?: boolean
  },
): Promise<{ item: InventoryItemRecord }> {
  return apiFetch(`/api/logistics/inventory/${itemId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function listInventoryCheckouts(
  params?: { status?: string; mine?: boolean },
  signal?: AbortSignal,
): Promise<{ checkouts: InventoryCheckoutRecord[] }> {
  const qs = new URLSearchParams()
  if (params?.status && params.status !== "ALL") qs.set("status", params.status)
  if (params?.mine) qs.set("mine", "true")
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return apiFetch<{ checkouts: InventoryCheckoutRecord[] }>(
    `/api/logistics/checkouts${suffix}`,
    { signal },
  )
}

export async function createInventoryCheckout(input: {
  itemId: string
  custodianUserId: string
  quantity: number
  purpose?: string | null
  dueAt?: string | null
  markConsumed?: boolean
  notes?: string | null
}): Promise<{ checkout: InventoryCheckoutRecord }> {
  return apiFetch("/api/logistics/checkouts", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function resolveInventoryCheckout(
  checkoutId: string,
  input: {
    resolution: "RETURNED" | "DAMAGED_OR_LOST"
    returnCondition?: AssetCondition | null
    notes?: string | null
  },
): Promise<{ checkout: InventoryCheckoutRecord }> {
  return apiFetch(`/api/logistics/checkouts/${checkoutId}/resolve`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function getLogisticsOptions(
  signal?: AbortSignal,
): Promise<LogisticsOptionsResponse> {
  return apiFetch<LogisticsOptionsResponse>("/api/logistics/options", {
    signal,
  })
}

export async function listVendors(
  params?: { search?: string; category?: string; includeInactive?: boolean },
  signal?: AbortSignal,
): Promise<{ vendors: VendorRecord[] }> {
  const qs = new URLSearchParams()
  if (params?.search?.trim()) qs.set("search", params.search.trim())
  if (params?.category && params.category !== "ALL") {
    qs.set("category", params.category)
  }
  if (params?.includeInactive) qs.set("includeInactive", "true")
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return apiFetch<{ vendors: VendorRecord[] }>(
    `/api/logistics/vendors${suffix}`,
    { signal },
  )
}

export async function createVendor(input: {
  name: string
  category: VendorCategory
  contactPerson?: string | null
  contactChannel?: string | null
  email?: string | null
  address?: string | null
  paymentTerms?: string | null
  leadTimeDays?: number | null
  isPreferred?: boolean
  notes?: string | null
}): Promise<{ vendor: VendorRecord }> {
  return apiFetch("/api/logistics/vendors", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateVendor(
  vendorId: string,
  input: {
    name?: string
    category?: VendorCategory
    contactPerson?: string | null
    contactChannel?: string | null
    email?: string | null
    address?: string | null
    paymentTerms?: string | null
    leadTimeDays?: number | null
    isPreferred?: boolean
    isActive?: boolean
    notes?: string | null
  },
): Promise<{ vendor: VendorRecord }> {
  return apiFetch(`/api/logistics/vendors/${vendorId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function listProcurements(
  params?: { status?: string; search?: string },
  signal?: AbortSignal,
): Promise<ProcurementListResponse> {
  const qs = new URLSearchParams()
  if (params?.status && params.status !== "ALL") qs.set("status", params.status)
  if (params?.search?.trim()) qs.set("search", params.search.trim())
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return apiFetch<ProcurementListResponse>(
    `/api/logistics/procurements${suffix}`,
    { signal },
  )
}

export async function createProcurementRequest(input: {
  title: string
  eventLabel?: string | null
  plannedItemName: string
  plannedQty: number
  unitLabel: string
  estimatedCostInr?: number | null
  plannedVendorId?: string | null
  inventoryItemId?: string | null
  neededBy?: string | null
  notes?: string | null
}): Promise<{ procurement: ProcurementRecord }> {
  return apiFetch("/api/logistics/procurements", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateProcurementRequest(
  procurementId: string,
  input: {
    title?: string
    eventLabel?: string | null
    plannedItemName?: string
    plannedQty?: number
    unitLabel?: string
    estimatedCostInr?: number | null
    plannedVendorId?: string | null
    inventoryItemId?: string | null
    receiptUrl?: string | null
    neededBy?: string | null
    notes?: string | null
  },
): Promise<{ procurement: ProcurementRecord }> {
  return apiFetch(`/api/logistics/procurements/${procurementId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function approveProcurementRequest(
  procurementId: string,
): Promise<{ procurement: ProcurementRecord }> {
  return apiFetch(`/api/logistics/procurements/${procurementId}/approve`, {
    method: "POST",
  })
}

export async function fulfillProcurementRequest(
  procurementId: string,
  input: {
    isSubstituted: boolean
    actualItemName?: string | null
    actualQty: number
    actualCostInr?: number | null
    actualVendorId?: string | null
    substitutionReason?: string | null
    inventoryItemId?: string | null
    restockInventory?: boolean
    receiptUrl?: string | null
    notes?: string | null
  },
): Promise<{ procurement: ProcurementRecord }> {
  return apiFetch(`/api/logistics/procurements/${procurementId}/fulfill`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function cancelProcurementRequest(
  procurementId: string,
): Promise<{ procurement: ProcurementRecord }> {
  return apiFetch(`/api/logistics/procurements/${procurementId}/cancel`, {
    method: "POST",
  })
}

export interface EventRoomRecord {
  id: string
  roomCode: string
  name: string
  building: string | null
  floorLabel: string
  zoneKind: RoomZoneKind
  capacity: number
  allocatedCount: number
  gridRow: number
  gridCol: number
  facilities: string[]
  notes: string | null
  status: RoomAllocationStatus
  assignedCrewCount: number
}

export interface EventRosterMemberRecord {
  id: string
  userId: string
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
  canDmSlack: boolean
  isEventLead: boolean
  temporaryRole: EventTempRole
  roleLabel: string | null
  assignedRoom: {
    id: string
    roomCode: string
    name: string
    floorLabel: string
  } | null
  createdAt: string
}

export interface EventRecord {
  id: string
  slug: string
  title: string
  category: EventCategory
  status: EventStatus
  description: string | null
  venueSummary: string | null
  startsAt: string
  endsAt: string
  timezone: string
  expectedParticipants: number | null
  lead: { id: string; name: string; email: string } | null
  createdBy: { id: string; name: string; email: string } | null
  createdAt: string
  updatedAt: string
  capabilities: {
    isLeadOfEvent: boolean
    canManageWorkspace: boolean
    canManageRoles: boolean
    canDelegateRoster: boolean
    canManageTasks: boolean
    canApproveAssets: boolean
    canManageLogistics: boolean
  }
  stats: {
    roomCount: number
    totalRoomCapacity: number
    totalAllocatedSeats: number
    rosterCount: number
    leadCount: number
    taskCount: number
    assetCount: number
    logisticsCount: number
    checkinCount: number
    incidentCount: number
  }
  rooms: EventRoomRecord[]
  roster: EventRosterMemberRecord[]
}

export interface EventCandidateMember {
  id: string
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
}

export interface MemberEventPassRecord {
  id: string
  eventId: string
  passCode: string
  participantName: string
  participantEmail: string
  status: CheckinStatus
  checkedInAt: string | null
  assignedRoom: {
    id: string
    roomCode: string
    name: string
    building: string | null
    floorLabel: string
  } | null
  event: {
    id: string
    slug: string
    title: string
    category: EventCategory
    status: EventStatus
    startsAt: string
    endsAt: string
    timezone: string
    venueSummary: string | null
  }
}

export interface MemberWaitlistEntry {
  submissionId: string
  formId: string
  formSlug: string
  formTitle: string
  eventId: string | null
  waitlistPosition: number
  createdAt: string
  event: {
    id: string
    slug: string
    title: string
    category: EventCategory
    status: EventStatus
    startsAt: string
    endsAt: string
    timezone: string
    venueSummary: string | null
  } | null
}

export interface MemberPortalEventCard {
  id: string
  slug: string
  title: string
  category: EventCategory
  status: EventStatus
  description: string | null
  venueSummary: string | null
  startsAt: string
  endsAt: string
  timezone: string
  expectedParticipants: number | null
  registeredCount: number
  leadName: string | null
  registrationForm: {
    id: string
    slug: string
    title: string
    visibility: FormVisibility
    autoSyncCheckin: boolean
    maxSubmissions: number | null
    waitlistEnabled: boolean
    confirmedCount: number
    waitlistCount: number
    remainingSeats: number | null
    isFull: boolean
    closesAt: string | null
  } | null
  myPass: {
    id: string
    passCode: string
    status: CheckinStatus
    assignedRoom: {
      id: string
      roomCode: string
      name: string
      building: string | null
      floorLabel: string
    } | null
    checkedInAt: string | null
  } | null
  myWaitlist: {
    submissionId: string
    waitlistPosition: number
    formSlug: string
  } | null
}

export interface MemberEventsPortalResponse {
  events: MemberPortalEventCard[]
  passes: MemberEventPassRecord[]
  waitlistEntries: MemberWaitlistEntry[]
}

export async function getMemberEventsPortal(
  signal?: AbortSignal,
): Promise<MemberEventsPortalResponse> {
  return apiFetch<MemberEventsPortalResponse>("/api/events/portal", {
    signal,
  })
}

export async function listEvents(
  filter: "active" | "completed" | "all" = "active",
  signal?: AbortSignal,
): Promise<{ events: EventRecord[] }> {
  return apiFetch<{ events: EventRecord[] }>(`/api/events?filter=${filter}`, {
    signal,
  })
}

export async function listEventCandidates(
  signal?: AbortSignal,
): Promise<{ members: EventCandidateMember[] }> {
  return apiFetch<{ members: EventCandidateMember[] }>("/api/events/candidates", {
    signal,
  })
}

export async function createEvent(input: {
  title: string
  category: EventCategory
  status: "DRAFT" | "PLANNING" | "READY" | "LIVE"
  description?: string | null
  venueSummary?: string | null
  startsAt: string
  endsAt: string
  timezone: string
  expectedParticipants?: number | null
  leadUserId?: string | null
}): Promise<{ event: EventRecord }> {
  return apiFetch("/api/events", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateEvent(
  eventId: string,
  input: {
    title?: string
    category?: EventCategory
    status?: EventStatus
    description?: string | null
    venueSummary?: string | null
    startsAt?: string
    endsAt?: string
    timezone?: string
    expectedParticipants?: number | null
    leadUserId?: string | null
  },
): Promise<{ event: EventRecord }> {
  return apiFetch(`/api/events/${eventId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function deleteEvent(
  eventId: string,
): Promise<{ deletedId: string; title: string }> {
  return apiFetch(`/api/events/${eventId}`, {
    method: "DELETE",
  })
}

export async function createEventRoom(
  eventId: string,
  input: {
    roomCode: string
    name: string
    building?: string | null
    floorLabel: string
    zoneKind: RoomZoneKind
    capacity: number
    allocatedCount: number
    gridRow: number
    gridCol: number
    facilities: string[]
    notes?: string | null
    status: RoomAllocationStatus
  },
): Promise<{ event: EventRecord }> {
  return apiFetch(`/api/events/${eventId}/rooms`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateEventRoom(
  eventId: string,
  roomId: string,
  input: {
    roomCode?: string
    name?: string
    building?: string | null
    floorLabel?: string
    zoneKind?: RoomZoneKind
    capacity?: number
    allocatedCount?: number
    gridRow?: number
    gridCol?: number
    facilities?: string[]
    notes?: string | null
    status?: RoomAllocationStatus
  },
): Promise<{ event: EventRecord }> {
  return apiFetch(`/api/events/${eventId}/rooms/${roomId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function deleteEventRoom(
  eventId: string,
  roomId: string,
): Promise<{ event: EventRecord }> {
  return apiFetch(`/api/events/${eventId}/rooms/${roomId}`, {
    method: "DELETE",
  })
}

export async function addEventRosterMember(
  eventId: string,
  input: {
    userId: string
    isEventLead?: boolean
    temporaryRole: EventTempRole
    roleLabel?: string | null
    assignedRoomId?: string | null
  },
): Promise<{ event: EventRecord }> {
  return apiFetch(`/api/events/${eventId}/roster`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateEventRosterMember(
  eventId: string,
  userId: string,
  input: {
    isEventLead?: boolean
    temporaryRole?: EventTempRole
    roleLabel?: string | null
    assignedRoomId?: string | null
  },
): Promise<{ event: EventRecord }> {
  return apiFetch(`/api/events/${eventId}/roster/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function removeEventRosterMember(
  eventId: string,
  userId: string,
): Promise<{ event: EventRecord }> {
  return apiFetch(`/api/events/${eventId}/roster/${userId}`, {
    method: "DELETE",
  })
}

export async function seedCampusEventRooms(
  eventId: string,
  input: {
    floors?: Array<"Third Floor" | "Fourth Floor" | "Fifth Floor">
    roomCodes?: string[]
    includeSupportRooms?: boolean
  },
): Promise<{ event: EventRecord; addedCount: number }> {
  return apiFetch(`/api/events/${eventId}/rooms/seed-campus`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export type WorkflowPhase =
  | "PRE_EVENT"
  | "DAY_BEFORE"
  | "EVENT_DAY"
  | "POST_EVENT"

export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"

export type WorkflowTaskStatus =
  | "BACKLOG"
  | "READY"
  | "IN_PROGRESS"
  | "IN_REVIEW"
  | "VERIFIED"
  | "BLOCKED"

export type EventAssetType =
  | "POSTER_DESIGN"
  | "BANNER_PRINT"
  | "PROBLEM_SET"
  | "EDITORIAL_SOLUTIONS"
  | "RULEBOOK"
  | "SLIDE_DECK"
  | "RUNBOOK"
  | "FORM_LINK"
  | "OTHER"

export type AssetStage =
  | "DRAFT"
  | "STAGING"
  | "REVIEW"
  | "PRINT_READY"
  | "LOCKED"

export interface WorkflowTaskNodeSummary {
  id: string
  title: string
  status: WorkflowTaskStatus
}

export interface WorkflowTaskRecord {
  id: string
  eventId: string
  title: string
  description: string | null
  phase: WorkflowPhase
  priority: TaskPriority
  status: WorkflowTaskStatus
  dagLayer: number
  owner: { id: string; name: string; email: string } | null
  backupOwner: { id: string; name: string; email: string } | null
  department: { id: string; name: string; slug: string } | null
  room: { id: string; roomCode: string; name: string; floorLabel: string } | null
  dueAt: string | null
  estimatedMinutes: number | null
  verificationNote: string | null
  verifiedBy: { id: string; name: string; email: string } | null
  verifiedAt: string | null
  linkedAssetCount: number
  prerequisites: WorkflowTaskNodeSummary[]
  dependents: WorkflowTaskNodeSummary[]
  blockingPrerequisites: WorkflowTaskNodeSummary[]
  isBlockedByDependencies: boolean
  createdAt: string
  updatedAt: string
}

export interface WorkflowDependencyEdge {
  id: string
  taskId: string
  dependsOnTaskId: string
}

export interface EventAssetRecord {
  id: string
  eventId: string
  title: string
  assetType: EventAssetType
  stage: AssetStage
  versionLabel: string
  stagingUrl: string | null
  finalUrl: string | null
  specs: string | null
  notes: string | null
  linkedTask: { id: string; title: string; status: WorkflowTaskStatus } | null
  inventoryItem: { id: string; name: string; sku: string | null } | null
  owner: { id: string; name: string; email: string } | null
  approvedBy: { id: string; name: string; email: string } | null
  approvedAt: string | null
  lockedBy: { id: string; name: string; email: string } | null
  lockedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface EventWorkflowWorkspace {
  eventId: string
  eventTitle: string
  permissions: {
    isEventLead: boolean
    canManageTasks: boolean
    canManageAssets: boolean
    canApproveAssets: boolean
  }
  summary: {
    totalTasks: number
    verifiedCount: number
    readyCount: number
    blockedCount: number
    inProgressCount: number
    criticalCount: number
    assetCount: number
    printReadyCount: number
    lockedCount: number
  }
  tasks: WorkflowTaskRecord[]
  dependencies: WorkflowDependencyEdge[]
  assets: EventAssetRecord[]
  options: {
    departments: Array<{ id: string; name: string; slug: string }>
    rooms: Array<{ id: string; roomCode: string; name: string; floorLabel: string }>
    members: EventCandidateMember[]
    inventoryItems: Array<{
      id: string
      name: string
      sku: string | null
      availableQty: number
    }>
  }
}

export interface MyWorkflowTaskRecord {
  id: string
  title: string
  phase: WorkflowPhase
  priority: TaskPriority
  status: WorkflowTaskStatus
  roleInTask: "OWNER" | "BACKUP"
  dueAt: string | null
  event: {
    id: string
    title: string
    status: EventStatus
    startsAt: string
  }
  room: { id: string; roomCode: string; name: string } | null
  isBlockedByDependencies: boolean
  blockingCount: number
}

export async function listMyWorkflowTasks(
  signal?: AbortSignal,
): Promise<{ tasks: MyWorkflowTaskRecord[] }> {
  return apiFetch<{ tasks: MyWorkflowTaskRecord[] }>("/api/workflows/my-tasks", {
    signal,
  })
}

export async function getEventWorkflowWorkspace(
  eventId: string,
  signal?: AbortSignal,
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(`/api/workflows/events/${eventId}`, {
    signal,
  })
}

export async function seedWorkflowPlaybook(
  eventId: string,
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/seed-playbook`,
    { method: "POST" },
  )
}

export async function createWorkflowTask(
  eventId: string,
  input: {
    title: string
    description?: string | null
    phase: WorkflowPhase
    priority: TaskPriority
    status: WorkflowTaskStatus
    ownerUserId?: string | null
    backupUserId?: string | null
    departmentId?: string | null
    roomId?: string | null
    dueAt?: string | null
    estimatedMinutes?: number | null
    verificationNote?: string | null
    dependsOnTaskIds?: string[]
  },
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/tasks`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function updateWorkflowTask(
  eventId: string,
  taskId: string,
  input: {
    title?: string
    description?: string | null
    phase?: WorkflowPhase
    priority?: TaskPriority
    status?: WorkflowTaskStatus
    ownerUserId?: string | null
    backupUserId?: string | null
    departmentId?: string | null
    roomId?: string | null
    dueAt?: string | null
    estimatedMinutes?: number | null
    verificationNote?: string | null
  },
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/tasks/${taskId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
}

export async function deleteWorkflowTask(
  eventId: string,
  taskId: string,
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/tasks/${taskId}`,
    { method: "DELETE" },
  )
}

export async function addWorkflowDependency(
  eventId: string,
  input: { taskId: string; dependsOnTaskId: string },
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/dependencies`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function removeWorkflowDependency(
  eventId: string,
  dependencyId: string,
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/dependencies/${dependencyId}`,
    { method: "DELETE" },
  )
}

export async function createEventAsset(
  eventId: string,
  input: {
    title: string
    assetType: EventAssetType
    stage?: AssetStage
    versionLabel?: string
    stagingUrl?: string | null
    finalUrl?: string | null
    specs?: string | null
    notes?: string | null
    linkedTaskId?: string | null
    inventoryItemId?: string | null
    ownerUserId?: string | null
  },
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/assets`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function updateEventAsset(
  eventId: string,
  assetId: string,
  input: {
    title?: string
    assetType?: EventAssetType
    stage?: AssetStage
    versionLabel?: string
    stagingUrl?: string | null
    finalUrl?: string | null
    specs?: string | null
    notes?: string | null
    linkedTaskId?: string | null
    inventoryItemId?: string | null
    ownerUserId?: string | null
  },
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/assets/${assetId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
}

export async function deleteEventAsset(
  eventId: string,
  assetId: string,
): Promise<EventWorkflowWorkspace> {
  return apiFetch<EventWorkflowWorkspace>(
    `/api/workflows/events/${eventId}/assets/${assetId}`,
    { method: "DELETE" },
  )
}

export type CheckinStatus = "REGISTERED" | "CHECKED_IN" | "NO_SHOW"

export type RunsheetStatus =
  | "UPCOMING"
  | "ACTIVE"
  | "COMPLETED"
  | "DELAYED"
  | "SKIPPED"

export type IncidentSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"

export type IncidentCategory =
  | "TECH_AV"
  | "NETWORK_JUDGE"
  | "FACILITY_SEATING"
  | "LOGISTICS_SUPPLIES"
  | "PARTICIPANT_DISCIPLINE"
  | "OTHER"

export type IncidentStatus = "OPEN" | "INVESTIGATING" | "RESOLVED"

export interface ExecutionReadinessCheck {
  key: string
  label: string
  passed: boolean
  detail: string
}

export interface ExecutionRoomSlot {
  id: string
  roomCode: string
  name: string
  floorLabel: string
  zoneKind: RoomZoneKind
  capacity: number
  allocatedCount: number
  status: RoomAllocationStatus
}

export interface EventCheckinRecord {
  id: string
  passCode: string
  participantName: string
  participantEmail: string
  rollNumber: string | null
  batch: string | null
  teamOrHandle: string | null
  status: CheckinStatus
  assignedRoom: {
    id: string
    roomCode: string
    name: string
    floorLabel: string
  } | null
  checkedInAt: string | null
  checkedInBy: { id: string; name: string; email: string } | null
  notes: string | null
  createdAt: string
}

export interface EventRunsheetItemRecord {
  id: string
  title: string
  description: string | null
  scheduledAt: string
  durationMinutes: number
  room: { id: string; roomCode: string; name: string; floorLabel: string } | null
  owner: { id: string; name: string; email: string } | null
  status: RunsheetStatus
  actualStartedAt: string | null
  actualCompletedAt: string | null
  delayMinutes: number
  notes: string | null
}

export interface EventIncidentRecord {
  id: string
  title: string
  description: string | null
  severity: IncidentSeverity
  category: IncidentCategory
  status: IncidentStatus
  room: { id: string; roomCode: string; name: string; floorLabel: string } | null
  reportedBy: { id: string; name: string; email: string } | null
  assignedTo: { id: string; name: string; email: string } | null
  resolutionNote: string | null
  resolvedBy: { id: string; name: string; email: string } | null
  resolvedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface EventExecutionWorkspace {
  eventId: string
  eventTitle: string
  eventStatus: EventStatus
  startsAt: string
  endsAt: string
  timezone: string
  permissions: {
    isEventLead: boolean
    canManageExecution: boolean
    canOperateCheckin: boolean
    canReportIncident: boolean
    canResolveIncident: boolean
  }
  summary: {
    totalCheckins: number
    registeredCount: number
    checkedInCount: number
    noShowCount: number
    totalCapacity: number
    totalOccupiedSeats: number
    runsheetCompleted: number
    runsheetTotal: number
    openIncidentsCount: number
    criticalIncidentsCount: number
    readinessScorePct: number
  }
  readinessChecks: ExecutionReadinessCheck[]
  rooms: ExecutionRoomSlot[]
  checkins: EventCheckinRecord[]
  runsheet: EventRunsheetItemRecord[]
  incidents: EventIncidentRecord[]
  options: {
    members: EventCandidateMember[]
  }
}

export async function getEventExecutionWorkspace(
  eventId: string,
  signal?: AbortSignal,
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}`,
    { signal },
  )
}

export async function registerEventParticipant(
  eventId: string,
  input: {
    participantName: string
    participantEmail: string
    rollNumber?: string | null
    batch?: string | null
    teamOrHandle?: string | null
    status?: CheckinStatus
    assignedRoomId?: string | null
    autoAssignRoom?: boolean
    notes?: string | null
  },
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/checkins`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function importEventCheckinsCsv(
  eventId: string,
  csvText: string,
): Promise<{
  importedCount: number
  skippedCount: number
  workspace: EventExecutionWorkspace
}> {
  return apiFetch(`/api/execution/events/${eventId}/checkins/import-csv`, {
    method: "POST",
    body: JSON.stringify({ csvText }),
  })
}

export async function updateEventCheckin(
  eventId: string,
  checkinId: string,
  input: {
    status?: CheckinStatus
    assignedRoomId?: string | null
    autoAssignRoom?: boolean
    teamOrHandle?: string | null
    rollNumber?: string | null
    notes?: string | null
  },
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/checkins/${checkinId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
}

export async function deleteEventCheckin(
  eventId: string,
  checkinId: string,
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/checkins/${checkinId}`,
    { method: "DELETE" },
  )
}

export async function seedRunsheetTemplate(
  eventId: string,
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/runsheet/seed`,
    { method: "POST" },
  )
}

export async function createRunsheetItem(
  eventId: string,
  input: {
    title: string
    description?: string | null
    scheduledAt: string
    durationMinutes?: number
    roomId?: string | null
    ownerUserId?: string | null
    notes?: string | null
  },
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/runsheet`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function updateRunsheetItem(
  eventId: string,
  itemId: string,
  input: {
    title?: string
    description?: string | null
    scheduledAt?: string
    durationMinutes?: number
    roomId?: string | null
    ownerUserId?: string | null
    status?: RunsheetStatus
    delayMinutes?: number
    notes?: string | null
  },
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/runsheet/${itemId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
}

export async function deleteRunsheetItem(
  eventId: string,
  itemId: string,
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/runsheet/${itemId}`,
    { method: "DELETE" },
  )
}

export async function reportEventIncident(
  eventId: string,
  input: {
    title: string
    description?: string | null
    severity: IncidentSeverity
    category: IncidentCategory
    roomId?: string | null
    assignedToUserId?: string | null
    escalateToSlack?: boolean
  },
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/incidents`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function updateEventIncident(
  eventId: string,
  incidentId: string,
  input: {
    status?: IncidentStatus
    severity?: IncidentSeverity
    assignedToUserId?: string | null
    resolutionNote?: string | null
  },
): Promise<EventExecutionWorkspace> {
  return apiFetch<EventExecutionWorkspace>(
    `/api/execution/events/${eventId}/incidents/${incidentId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
}

export type InsightScope =
  | "CLUB_PULSE"
  | "EVENT_RETROSPECTIVE"
  | "ACADEMY_COACHING"
  | "STORE_FORECAST"
  | "MEMBER_COACHING"
  | "CUSTOM"

export type CustomInsightContextKey =
  | "CLUB"
  | "EVENTS"
  | "ACADEMY"
  | "STORE_FINANCE"
  | "MEMBER_CP"

export interface MemberCrossPlatformTelemetry {
  fetchedAt: string
  codeforces: {
    platform: "codeforces"
    handle: string
    status: "ok" | "error" | "not_linked"
    error?: string
    rating: number | null
    maxRating: number | null
    rankTitle: string | null
    problemsSolvedTotal: number
    problemsSolved7d: number
    problemsSolved30d: number
    ratingBuckets: {
      upTo1100: number
      r1200to1400: number
      r1500to1700: number
      r1800Plus: number
    }
    verdictBreakdown: {
      ok: number
      wrongAnswer: number
      timeLimit: number
      runtimeOrOther: number
    }
    topTags: Array<{ tag: string; solved: number }>
    weakCoreTags: string[]
    avgSolvedRating: number | null
  }
  leetcode: {
    platform: "leetcode"
    handle: string
    status: "ok" | "error" | "not_linked"
    error?: string
    totalSolved: number
    easySolved: number
    mediumSolved: number
    hardSolved: number
    acceptanceRatePct: number | null
    contestRating: number | null
    contestsAttended: number
    topTags: Array<{ tag: string; solved: number; level: string }>
    weakAdvancedTags: string[]
    topLanguages: Array<{ language: string; solved: number }>
  }
  codechef: {
    platform: "codechef"
    handle: string
    status: "ok" | "error" | "not_linked"
    error?: string
    rating: number | null
    maxRating: number | null
    stars: number | null
    division: string | null
    globalRank: number | null
    totalSolved: number | null
  }
  github: {
    platform: "github"
    handle: string
    status: "ok" | "error" | "not_linked"
    error?: string
    publicRepos: number
    followers: number
    topLanguages: string[]
    recentRepos: Array<{ name: string; language: string | null; stars: number }>
  }
}

export type InsightEngineMode = "LOCAL_SYNTHESIS" | "GEMINI_ENHANCED"

export interface AiProviderConfig {
  enabled: boolean
  modelName: string
  hasStoredKey: boolean
  hasEnvKey: boolean
  activeSource: "stored" | "env" | "none"
  updatedBy: { id: string; name: string; email: string } | null
  updatedAt: string | null
  canConfigure: boolean
  canGenerate: boolean
  canDeleteReports: boolean
  allowedScopes: InsightScope[]
}

export interface AiInsightRisk {
  severity: "LOW" | "MEDIUM" | "HIGH"
  area: string
  message: string
}

export interface AiInsightRecommendation {
  ownerHint: string
  action: string
  impact: string
}

export interface AiInsightReportRecord {
  id: string
  scope: InsightScope
  customScopeLabel: string | null
  engineMode: InsightEngineMode
  modelUsed: string | null
  title: string
  summary: string
  highlights: string[]
  risks: AiInsightRisk[]
  recommendations: AiInsightRecommendation[]
  metricsSnapshot: Record<string, unknown>
  fallbackReason: string | null
  event: { id: string; title: string; status: EventStatus } | null
  targetUser: { id: string; name: string; email: string } | null
  createdBy: { id: string; name: string; email: string } | null
  createdAt: string
}

export interface InsightMemberSelection {
  id: string
  name: string
  email: string
  graduationYear: number | null
  batch: string | null
  cfHandle: string | null
  leetcodeHandle: string | null
  codechefHandle: string | null
  githubHandle: string | null
}

export interface AiInsightsWorkspace {
  providerConfig: AiProviderConfig
  eventsForSelection: Array<{
    id: string
    title: string
    status: EventStatus
    startsAt: string
  }>
  membersForSelection: InsightMemberSelection[]
  reports: AiInsightReportRecord[]
}

export async function getInsightsWorkspace(
  signal?: AbortSignal,
): Promise<AiInsightsWorkspace> {
  return apiFetch<AiInsightsWorkspace>("/api/insights", { signal })
}

export async function updateAiProviderSettings(input: {
  enabled?: boolean
  modelName?: string
  apiKey?: string
  clearStoredKey?: boolean
}): Promise<AiInsightsWorkspace> {
  return apiFetch<AiInsightsWorkspace>("/api/insights/settings", {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function generateInsightReport(input: {
  scope: InsightScope
  eventId?: string | null
  targetUserId?: string | null
  customScopeLabel?: string | null
  customContexts?: CustomInsightContextKey[]
  focusQuestion?: string | null
  preferLocalOnly?: boolean
}): Promise<AiInsightsWorkspace> {
  return apiFetch<AiInsightsWorkspace>("/api/insights/generate", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function deleteInsightReport(
  reportId: string,
): Promise<AiInsightsWorkspace> {
  return apiFetch<AiInsightsWorkspace>(`/api/insights/${reportId}`, {
    method: "DELETE",
  })
}

export type InboxItemKind =
  | "TASK_ASSIGNED"
  | "INCIDENT_OPEN"
  | "CHECKOUT_OVERDUE"
  | "STORE_OVERDUE_ALERT"
  | "FINANCE_CLAIMS_PENDING"
  | "MEETING_RSVP"
  | "SLACK_PING_RECEIVED"

export interface ActionInboxItem {
  id: string
  kind: InboxItemKind
  severity: "HIGH" | "MEDIUM" | "LOW"
  title: string
  subtitle: string
  timestamp: string
  route: {
    tab:
      | "overview"
      | "events"
      | "logistics"
      | "finance"
      | "meetings"
      | "slack"
      | "academy"
    eventId?: string
    subtab?: "floor-map" | "workflow" | "assets" | "roster" | "execution"
  }
}

export interface ActionInboxResponse {
  totalCount: number
  highPriorityCount: number
  items: ActionInboxItem[]
}

export async function getActionInbox(
  signal?: AbortSignal,
): Promise<ActionInboxResponse> {
  return apiFetch<ActionInboxResponse>("/api/inbox", { signal })
}

export type FormStatus = "DRAFT" | "PUBLISHED" | "CLOSED" | "ARCHIVED"
export type FormVisibility = "PUBLIC" | "CLUB_ONLY"
export type FormFieldType =
  | "SHORT_TEXT"
  | "LONG_TEXT"
  | "EMAIL"
  | "PHONE"
  | "NUMBER"
  | "SELECT"
  | "MULTI_SELECT"
  | "CHECKBOX"
  | "URL"

export type CheckinFieldMapping =
  | "PARTICIPANT_NAME"
  | "PARTICIPANT_EMAIL"
  | "ROLL_NUMBER"
  | "BATCH"
  | "TEAM_OR_HANDLE"
  | "NOTES"

export interface FormFieldInput {
  key?: string
  label: string
  helpText?: string | null
  fieldType: FormFieldType
  required: boolean
  placeholder?: string | null
  options: string[]
  checkinMapping?: CheckinFieldMapping | null
}

export interface FormFieldRecord {
  id: string
  key: string
  label: string
  helpText: string | null
  fieldType: FormFieldType
  required: boolean
  placeholder: string | null
  options: string[]
  checkinMapping: CheckinFieldMapping | null
  sortOrder: number
}

export type FormSubmissionStatus = "CONFIRMED" | "WAITLISTED"

export interface FormSummaryRecord {
  id: string
  slug: string
  title: string
  description: string | null
  status: FormStatus
  visibility: FormVisibility
  eventId: string | null
  event: {
    id: string
    title: string
    startsAt: string
    venueSummary: string | null
    status: EventStatus
  } | null
  autoSyncCheckin: boolean
  allowMultiple: boolean
  maxSubmissions: number | null
  waitlistEnabled: boolean
  confirmedCount: number
  waitlistCount: number
  remainingSeats: number | null
  isFull: boolean
  closesAt: string | null
  confirmationMessage: string | null
  createdBy: { id: string; name: string; email: string } | null
  fieldCount: number
  submissionCount: number
  createdAt: string
  updatedAt: string
}

export interface FormSubmissionRecord {
  id: string
  submitterName: string | null
  submitterEmail: string | null
  submittedBy: { id: string; name: string; email: string } | null
  answers: Record<string, unknown>
  status: FormSubmissionStatus
  waitlistPosition: number | null
  syncedCheckinId: string | null
  passCode: string | null
  createdAt: string
}

export interface FormDetailRecord extends FormSummaryRecord {
  fields: FormFieldRecord[]
  submissions: FormSubmissionRecord[]
  submissionsNextCursor?: string | null
}

export interface FormsWorkspaceResponse {
  canManage: boolean
  forms: FormSummaryRecord[]
  events: Array<{
    id: string
    title: string
    startsAt: string
    status: EventStatus
  }>
}

export interface PublicFormResponse {
  form: {
    id: string
    slug: string
    title: string
    description: string | null
    visibility: FormVisibility
    autoSyncCheckin: boolean
    allowMultiple: boolean
    maxSubmissions: number | null
    waitlistEnabled: boolean
    confirmedCount: number
    waitlistCount: number
    remainingSeats: number | null
    isFull: boolean
    closesAt: string | null
    event: {
      id: string
      title: string
      startsAt: string
      venueSummary: string | null
    } | null
    fields: Array<Omit<FormFieldRecord, "sortOrder">>
  }
  viewer: {
    name: string
    email: string
    batch: string | null
  } | null
}

export interface PublicFormSubmitResponse {
  submission: {
    id: string
    status: FormSubmissionStatus
    waitlistPosition: number | null
    passCode: string | null
    syncedCheckinId: string | null
    confirmationMessage: string
    createdAt: string
  }
}

export async function listFormsWorkspace(
  signal?: AbortSignal,
): Promise<FormsWorkspaceResponse> {
  return apiFetch<FormsWorkspaceResponse>("/api/forms", { signal })
}

export async function getFormDetail(
  formId: string,
  signal?: AbortSignal,
): Promise<{ form: FormDetailRecord }> {
  return apiFetch<{ form: FormDetailRecord }>(`/api/forms/${formId}`, {
    signal,
  })
}

export async function createForm(input: {
  title: string
  slug?: string | null
  description?: string | null
  status: FormStatus
  visibility: FormVisibility
  eventId?: string | null
  autoSyncCheckin: boolean
  allowMultiple: boolean
  maxSubmissions?: number | null
  waitlistEnabled?: boolean
  closesAt?: string | null
  confirmationMessage?: string | null
  fields: FormFieldInput[]
}): Promise<{ form: FormDetailRecord }> {
  return apiFetch<{ form: FormDetailRecord }>("/api/forms", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateForm(
  formId: string,
  input: {
    title?: string
    slug?: string | null
    description?: string | null
    status?: FormStatus
    visibility?: FormVisibility
    eventId?: string | null
    autoSyncCheckin?: boolean
    allowMultiple?: boolean
    maxSubmissions?: number | null
    waitlistEnabled?: boolean
    closesAt?: string | null
    confirmationMessage?: string | null
    fields?: FormFieldInput[]
  },
): Promise<{ form: FormDetailRecord }> {
  return apiFetch<{ form: FormDetailRecord }>(`/api/forms/${formId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function deleteForm(
  formId: string,
): Promise<{ deletedId: string }> {
  return apiFetch<{ deletedId: string }>(`/api/forms/${formId}`, {
    method: "DELETE",
  })
}

export async function syncFormCheckins(formId: string): Promise<{
  syncedCount: number
  alreadyLinkedCount: number
  skippedMissingIdentityCount: number
}> {
  return apiFetch(`/api/forms/${formId}/sync-checkins`, {
    method: "POST",
  })
}

export async function listFormSubmissions(
  formId: string,
  params?: { limit?: number; cursor?: string; signal?: AbortSignal },
): Promise<{
  submissions: FormSubmissionRecord[]
  nextCursor: string | null
}> {
  const qs = new URLSearchParams()
  if (params?.limit !== undefined) qs.set("limit", String(params.limit))
  if (params?.cursor) qs.set("cursor", params.cursor)
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return apiFetch<{
    submissions: FormSubmissionRecord[]
    nextCursor: string | null
  }>(`/api/forms/${formId}/submissions${suffix}`, {
    ...(params?.signal ? { signal: params.signal } : {}),
  })
}

export async function promoteWaitlistedSubmission(
  formId: string,
  submissionId: string,
): Promise<{ form: FormDetailRecord }> {
  return apiFetch<{ form: FormDetailRecord }>(
    `/api/forms/${formId}/submissions/${submissionId}/promote`,
    { method: "POST" },
  )
}

export async function downloadCsvEndpoint(
  url: string,
  filenameHint: string,
): Promise<void> {
  const response = await fetch(url, {
    credentials: "include",
  })
  if (!response.ok) {
    if (response.status === 401) {
      unauthorizedHandler?.()
    }
    const payload: unknown = await response.json().catch(() => null)
    const message =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : `CSV export failed (${response.status})`
    throw new ApiError(response.status, message)
  }

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = objectUrl
  link.download = filenameHint.endsWith(".csv")
    ? filenameHint
    : `${filenameHint}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(objectUrl)
}

export async function downloadFormSubmissionsCsv(
  formId: string,
  filenameHint: string,
): Promise<void> {
  return downloadCsvEndpoint(`/api/forms/${formId}/export.csv`, filenameHint)
}

export async function getPublicForm(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicFormResponse> {
  return apiFetch<PublicFormResponse>(`/api/forms/public/${slug}`, { signal })
}

export async function submitPublicForm(
  slug: string,
  answers: Record<string, unknown>,
): Promise<PublicFormSubmitResponse> {
  return apiFetch<PublicFormSubmitResponse>(`/api/forms/public/${slug}/submit`, {
    method: "POST",
    body: JSON.stringify({ answers }),
  })
}

export type MailProviderType = "DRY_RUN" | "GMAIL_OAUTH" | "BREVO" | "RESEND"
export type MailDispatchKind = "BLAST" | "TRANSACTIONAL" | "TEST"
export type MailDispatchStatus = "SENT" | "DRY_RUN" | "FAILED"
export type MailAudienceScope =
  | "ALL_ACTIVE_MEMBERS"
  | "DEPARTMENT"
  | "EVENT_CHECKINS"
  | "FORM_SUBMITTERS"
  | "CUSTOM_EMAILS"

export interface MailAudienceFilterInput {
  scope: MailAudienceScope
  graduationYear?: number | null
  batch?: string | null
  departmentId?: string | null
  eventId?: string | null
  checkinStatus?: "ALL" | "REGISTERED" | "CHECKED_IN"
  formId?: string | null
  customEmailsText?: string | null
}

export interface MailTemplateRecord {
  id: string
  slug: string
  name: string
  subject: string
  bodyMarkdown: string
  isBuiltIn: boolean
  createdBy: { id: string; name: string } | null
  updatedAt: string | null
}

export interface MailDispatchLogRecord {
  id: string
  kind: MailDispatchKind
  status: MailDispatchStatus
  provider: MailProviderType
  subject: string
  audienceSummary: string
  recipientCount: number
  sentCount: number
  failedCount: number
  errorMessage: string | null
  actor: { id: string; name: string; email: string } | null
  createdAt: string
}

export interface MailWorkspaceResponse {
  settings: {
    provider: MailProviderType
    senderName: string
    senderEmail: string
    replyToEmail: string | null
    hasApiKey: boolean
    gmailConnected: boolean
    gmailAccountEmail: string | null
    autoSendFormPasses: boolean
    oauthConfigured: boolean
    gmailRedirectUri: string
    clubEmailHint: string
    updatedBy: { id: string; name: string; email: string } | null
    updatedAt: string
  }
  templates: MailTemplateRecord[]
  logs: MailDispatchLogRecord[]
  options: {
    departments: Array<{ id: string; name: string; slug: string }>
    events: Array<{
      id: string
      title: string
      startsAt: string
      status: EventStatus
    }>
    forms: Array<{
      id: string
      title: string
      slug: string
      submissionCount: number
    }>
    graduationYears: number[]
    batches: string[]
    members: Array<{
      id: string
      name: string
      email: string
      graduationYear: number | null
      batch: string | null
      departmentIds: string[]
    }>
  }
}

export interface MailAudiencePreviewResponse {
  totalCount: number
  audienceSummary: string
  sample: Array<{ email: string; name: string | null; passCode: string | null }>
}

export interface MailSendResult {
  logId: string
  status: MailDispatchStatus
  provider: MailProviderType
  recipientCount: number
  sentCount: number
  failedCount: number
  errorMessage: string | null
}

export async function getMailWorkspace(
  signal?: AbortSignal,
): Promise<MailWorkspaceResponse> {
  return apiFetch<MailWorkspaceResponse>("/api/mail", { signal })
}

export async function updateMailSettings(input: {
  provider?: MailProviderType
  senderName?: string
  senderEmail?: string
  replyToEmail?: string | null
  apiKey?: string | null
  autoSendFormPasses?: boolean
}): Promise<MailWorkspaceResponse> {
  return apiFetch<MailWorkspaceResponse>("/api/mail/settings", {
    method: "PATCH",
    body: JSON.stringify(input),
  })
}

export async function startGmailOAuth(): Promise<{
  authUrl: string
  redirectUri: string
}> {
  return apiFetch("/api/mail/google/connect", { method: "POST" })
}

export async function disconnectGmailOAuth(): Promise<MailWorkspaceResponse> {
  return apiFetch<MailWorkspaceResponse>("/api/mail/google/disconnect", {
    method: "POST",
  })
}

export async function previewMailAudience(
  input: MailAudienceFilterInput,
): Promise<MailAudiencePreviewResponse> {
  return apiFetch<MailAudiencePreviewResponse>("/api/mail/preview-audience", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function sendMailBlast(input: {
  audience: MailAudienceFilterInput
  subject: string
  bodyMarkdown: string
  linkUrl?: string | null
}): Promise<MailSendResult> {
  return apiFetch<MailSendResult>("/api/mail/send", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function sendTestMail(input: {
  toEmail: string
  subject: string
  bodyMarkdown: string
  linkUrl?: string | null
}): Promise<MailSendResult> {
  return apiFetch<MailSendResult>("/api/mail/test", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function createMailTemplate(input: {
  name: string
  subject: string
  bodyMarkdown: string
}): Promise<MailWorkspaceResponse> {
  return apiFetch<MailWorkspaceResponse>("/api/mail/templates", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function deleteMailTemplate(
  templateId: string,
): Promise<MailWorkspaceResponse> {
  return apiFetch<MailWorkspaceResponse>(`/api/mail/templates/${templateId}`, {
    method: "DELETE",
  })
}

export interface ScanCheckinResponse {
  alreadyCheckedIn: boolean
  checkin: {
    id: string
    passCode: string
    participantName: string
    participantEmail: string
    assignedRoom: {
      id: string
      roomCode: string
      name: string
      floorLabel: string
    } | null
  }
  workspace: EventExecutionWorkspace
}

export function buildEventPassQrPayload(
  eventId: string,
  passCode: string,
): string {
  if (typeof window === "undefined") {
    return passCode
  }
  const url = new URL(window.location.origin)
  url.searchParams.set("tab", "events")
  url.searchParams.set("eventId", eventId)
  url.searchParams.set("subtab", "execution")
  url.searchParams.set("scan", passCode)
  return url.toString()
}

export async function scanEventParticipantPass(
  eventId: string,
  input: {
    code: string
    assignedRoomId?: string | null
    autoAssignRoom?: boolean
  },
): Promise<ScanCheckinResponse> {
  return apiFetch<ScanCheckinResponse>(
    `/api/execution/events/${eventId}/checkins/scan`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function downloadEventCheckinsCsv(
  eventId: string,
  eventTitle: string,
): Promise<void> {
  const slug =
    eventTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || eventId
  return downloadCsvEndpoint(
    `/api/execution/events/${eventId}/checkins/export.csv`,
    `${slug}-attendance.csv`,
  )
}

export async function downloadAcademyLeaderboardCsv(params: {
  graduationYear?: number | null
  batch?: string | null
  sort?: string
  search?: string
  unratedOnly?: boolean
}): Promise<void> {
  const qs = new URLSearchParams()
  if (params.graduationYear) qs.set("graduationYear", String(params.graduationYear))
  if (params.batch?.trim()) qs.set("batch", params.batch.trim())
  if (params.sort) qs.set("sort", params.sort)
  if (params.search?.trim()) qs.set("search", params.search.trim())
  if (params.unratedOnly) qs.set("unratedOnly", "true")
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return downloadCsvEndpoint(
    `/api/academy/export.csv${suffix}`,
    "algonauts-academy-leaderboard.csv",
  )
}

export async function downloadLogisticsCsv(params: {
  type: "inventory" | "checkouts" | "procurements"
  search?: string
  category?: string
  status?: string
  mineOnly?: boolean
  lowStockOnly?: boolean
}): Promise<void> {
  const qs = new URLSearchParams({ type: params.type })
  if (params.search?.trim()) qs.set("search", params.search.trim())
  if (params.category && params.category !== "ALL") {
    qs.set("category", params.category)
  }
  if (params.status && params.status !== "ALL") {
    qs.set("status", params.status)
  }
  if (params.mineOnly) qs.set("mineOnly", "true")
  if (params.lowStockOnly) qs.set("lowStockOnly", "true")
  return downloadCsvEndpoint(
    `/api/logistics/export.csv?${qs.toString()}`,
    `algonauts-store-${params.type}.csv`,
  )
}

export async function downloadAuditLogsCsv(params: {
  category?: string
  search?: string
}): Promise<void> {
  const qs = new URLSearchParams()
  if (params.category && params.category !== "all") {
    qs.set("category", params.category)
  }
  if (params.search?.trim()) qs.set("search", params.search.trim())
  const suffix = qs.toString() ? `?${qs.toString()}` : ""
  return downloadCsvEndpoint(
    `/api/audit-logs/export.csv${suffix}`,
    "algonauts-audit-logs.csv",
  )
}

export type FinanceEntryKind = "INCOME" | "EXPENSE"
export type FinanceCategory =
  | "SPONSORSHIP"
  | "COLLEGE_ALLOCATION"
  | "REGISTRATION_FEE"
  | "EVENT_SUPPLIES"
  | "PRINTING"
  | "MERCHANDISE"
  | "PRIZES"
  | "SOFTWARE_INFRA"
  | "TRAVEL"
  | "REFRESHMENTS"
  | "OTHER"

export type ReimbursementStatus =
  | "SUBMITTED"
  | "APPROVED"
  | "REIMBURSED"
  | "REJECTED"

export interface FinanceTransactionRecord {
  id: string
  kind: FinanceEntryKind
  category: FinanceCategory
  title: string
  amountInr: number
  occurredAt: string
  sponsorOrCounterparty: string | null
  referenceCode: string | null
  receiptUrl: string | null
  notes: string | null
  event: { id: string; title: string } | null
  recordedBy: { id: string; name: string } | null
  createdAt: string
}

export interface ReimbursementClaimRecord {
  id: string
  claimCode: string
  title: string
  category: FinanceCategory
  amountInr: number
  incurredAt: string
  upiOrPaymentHint: string | null
  receiptUrl: string | null
  notes: string | null
  status: ReimbursementStatus
  claimant: { id: string; name: string; email: string }
  event: { id: string; title: string } | null
  procurement: { id: string; title: string; plannedItemName: string } | null
  reviewedBy: { id: string; name: string } | null
  reviewedAt: string | null
  reviewNote: string | null
  reimbursedAt: string | null
  paymentReference: string | null
  linkedLedgerTxId: string | null
  createdAt: string
}

export interface FinanceWorkspaceResponse {
  canManage: boolean
  summary: {
    totalIncomeInr: number
    totalExpenseInr: number
    netBalanceInr: number
    submittedCount: number
    submittedAmountInr: number
    approvedUnpaidCount: number
    approvedUnpaidInr: number
    myPendingInr: number
    myReimbursedInr: number
  }
  eventBreakdown: Array<{
    eventId: string
    eventTitle: string
    incomeInr: number
    expenseInr: number
    pendingClaimsInr: number
    netInr: number
  }>
  transactions: FinanceTransactionRecord[]
  claims: ReimbursementClaimRecord[]
  options: {
    events: Array<{
      id: string
      title: string
      startsAt: string
      status: EventStatus
    }>
    procurements: Array<{
      id: string
      title: string
      itemName: string
      costInr: number | null
    }>
  }
}

export interface MemberReimbursementsPortalResponse {
  summary: {
    totalCount: number
    submittedCount: number
    submittedAmountInr: number
    approvedCount: number
    approvedAmountInr: number
    reimbursedCount: number
    reimbursedAmountInr: number
    rejectedCount: number
  }
  claims: ReimbursementClaimRecord[]
  events: Array<{
    id: string
    title: string
    startsAt: string
    status: EventStatus
  }>
}

export async function getMyReimbursementsPortal(
  signal?: AbortSignal,
): Promise<MemberReimbursementsPortalResponse> {
  return apiFetch<MemberReimbursementsPortalResponse>("/api/finance/my-claims", {
    signal,
  })
}

export async function createMyReimbursementClaim(input: {
  title: string
  category: FinanceCategory
  amountInr: number
  incurredAt?: string | null
  upiOrPaymentHint?: string | null
  receiptUrl?: string | null
  notes?: string | null
  eventId?: string | null
}): Promise<MemberReimbursementsPortalResponse> {
  return apiFetch<MemberReimbursementsPortalResponse>("/api/finance/my-claims", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function withdrawMyReimbursementClaim(
  claimId: string,
): Promise<MemberReimbursementsPortalResponse> {
  return apiFetch<MemberReimbursementsPortalResponse>(
    `/api/finance/my-claims/${claimId}`,
    { method: "DELETE" },
  )
}

export async function getFinanceWorkspace(
  signal?: AbortSignal,
): Promise<FinanceWorkspaceResponse> {
  return apiFetch<FinanceWorkspaceResponse>("/api/finance", { signal })
}

export async function createFinanceTransaction(input: {
  kind: FinanceEntryKind
  category: FinanceCategory
  title: string
  amountInr: number
  occurredAt?: string | null
  sponsorOrCounterparty?: string | null
  referenceCode?: string | null
  receiptUrl?: string | null
  notes?: string | null
  eventId?: string | null
}): Promise<FinanceWorkspaceResponse> {
  return apiFetch<FinanceWorkspaceResponse>("/api/finance/transactions", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function deleteFinanceTransaction(
  transactionId: string,
): Promise<FinanceWorkspaceResponse> {
  return apiFetch<FinanceWorkspaceResponse>(
    `/api/finance/transactions/${transactionId}`,
    { method: "DELETE" },
  )
}

export async function createReimbursementClaim(input: {
  title: string
  category: FinanceCategory
  amountInr: number
  incurredAt?: string | null
  upiOrPaymentHint?: string | null
  receiptUrl?: string | null
  notes?: string | null
  eventId?: string | null
  procurementId?: string | null
}): Promise<FinanceWorkspaceResponse> {
  return apiFetch<FinanceWorkspaceResponse>("/api/finance/claims", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function withdrawReimbursementClaim(
  claimId: string,
): Promise<FinanceWorkspaceResponse> {
  return apiFetch<FinanceWorkspaceResponse>(`/api/finance/claims/${claimId}`, {
    method: "DELETE",
  })
}

export async function approveReimbursementClaim(
  claimId: string,
  input?: { reviewNote?: string | null },
): Promise<FinanceWorkspaceResponse> {
  return apiFetch<FinanceWorkspaceResponse>(
    `/api/finance/claims/${claimId}/approve`,
    {
      method: "POST",
      body: JSON.stringify(input ?? {}),
    },
  )
}

export async function reimburseClaimPayout(
  claimId: string,
  input?: { reviewNote?: string | null; paymentReference?: string | null },
): Promise<FinanceWorkspaceResponse> {
  return apiFetch<FinanceWorkspaceResponse>(
    `/api/finance/claims/${claimId}/reimburse`,
    {
      method: "POST",
      body: JSON.stringify(input ?? {}),
    },
  )
}

export async function rejectReimbursementClaim(
  claimId: string,
  input?: { reviewNote?: string | null },
): Promise<FinanceWorkspaceResponse> {
  return apiFetch<FinanceWorkspaceResponse>(
    `/api/finance/claims/${claimId}/reject`,
    {
      method: "POST",
      body: JSON.stringify(input ?? {}),
    },
  )
}

export async function downloadFinanceCsv(
  type: "transactions" | "claims",
): Promise<void> {
  return downloadCsvEndpoint(
    `/api/finance/export.csv?type=${type}`,
    type === "claims"
      ? "algonauts-reimbursement-claims.csv"
      : "algonauts-finance-ledger.csv",
  )
}

export type EventLogisticsStatus =
  | "NEEDED"
  | "ORDERED"
  | "READY"
  | "PACKED"
  | "DEPLOYED"

export interface EventLogisticsItemRecord {
  id: string
  eventId: string
  itemName: string
  category: string
  requiredQty: number
  securedQty: number
  unitLabel: string
  status: EventLogisticsStatus
  estimatedUnitCostInr: number | null
  totalEstimatedCostInr: number | null
  assignedRoom: {
    id: string
    roomCode: string
    name: string
    floorLabel: string
  } | null
  assignee: {
    id: string
    name: string
    email: string
  } | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface EventLogisticsWorkspace {
  eventId: string
  eventSlug: string
  eventTitle: string
  canManage: boolean
  summary: {
    totalItems: number
    totalRequiredQty: number
    totalSecuredQty: number
    readyOrDeployedCount: number
    deficitCount: number
    totalEstimatedCostInr: number
  }
  items: EventLogisticsItemRecord[]
}

export interface EventLogisticsCsvPreviewRow {
  rowNumber: number
  itemName: string
  category: string
  requiredQty: number
  securedQty: number
  unitLabel: string
  status: EventLogisticsStatus
  estimatedUnitCostInr: number | null
  roomCode: string | null
  assignedRoomId: string | null
  notes: string | null
  valid: boolean
  reason?: string
}

export interface EventLogisticsCsvPreviewResult {
  summary: {
    totalRows: number
    validCount: number
    invalidCount: number
  }
  rows: EventLogisticsCsvPreviewRow[]
}

export interface EventLogisticsItemInput {
  itemName: string
  category: string
  requiredQty: number
  securedQty: number
  unitLabel: string
  status: EventLogisticsStatus
  estimatedUnitCostInr?: number | null
  assignedRoomId?: string | null
  assigneeUserId?: string | null
  notes?: string | null
}

export async function getEventLogisticsWorkspace(
  eventId: string,
  signal?: AbortSignal,
): Promise<EventLogisticsWorkspace> {
  return apiFetch<EventLogisticsWorkspace>(
    `/api/events/${eventId}/logistics`,
    { signal },
  )
}

export async function createEventLogisticsItem(
  eventId: string,
  input: EventLogisticsItemInput,
): Promise<EventLogisticsWorkspace> {
  return apiFetch<EventLogisticsWorkspace>(`/api/events/${eventId}/logistics`, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateEventLogisticsItem(
  eventId: string,
  itemId: string,
  input: Partial<EventLogisticsItemInput>,
): Promise<EventLogisticsWorkspace> {
  return apiFetch<EventLogisticsWorkspace>(
    `/api/events/${eventId}/logistics/${itemId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
}

export async function deleteEventLogisticsItem(
  eventId: string,
  itemId: string,
): Promise<EventLogisticsWorkspace> {
  return apiFetch<EventLogisticsWorkspace>(
    `/api/events/${eventId}/logistics/${itemId}`,
    {
      method: "DELETE",
    },
  )
}

export async function previewEventLogisticsCsv(
  eventId: string,
  csvText: string,
): Promise<EventLogisticsCsvPreviewResult> {
  return apiFetch<EventLogisticsCsvPreviewResult>(
    `/api/events/${eventId}/logistics/import/preview`,
    {
      method: "POST",
      body: JSON.stringify({ csvText }),
    },
  )
}

export async function commitEventLogisticsCsv(
  eventId: string,
  csvText: string,
): Promise<{
  createdCount: number
  skippedCount: number
  workspace: EventLogisticsWorkspace
}> {
  return apiFetch<{
    createdCount: number
    skippedCount: number
    workspace: EventLogisticsWorkspace
  }>(`/api/events/${eventId}/logistics/import/commit`, {
    method: "POST",
    body: JSON.stringify({ csvText }),
  })
}

export async function downloadEventLogisticsCsv(
  eventId: string,
  eventTitle: string,
): Promise<void> {
  const slug =
    eventTitle
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || eventId
  return downloadCsvEndpoint(
    `/api/events/${eventId}/logistics/export.csv`,
    `${slug}-logistics.csv`,
  )
}

export type AiFormKey =
  | "meeting"
  | "meeting_summary"
  | "meeting_announce"
  | "event"
  | "event_room"
  | "event_roster_role"
  | "event_logistics"
  | "execution_checkin"
  | "execution_runsheet"
  | "execution_incident"
  | "workflow_task"
  | "workflow_asset"
  | "academy_contest"
  | "academy_announce"
  | "skill_node"
  | "skill_skip_test"
  | "inventory_item"
  | "inventory_checkout"
  | "vendor"
  | "procurement"
  | "procurement_fulfill"
  | "finance_claim"
  | "finance_transaction"
  | "finance_review"
  | "form_builder"
  | "mail_compose"
  | "mail_custom_emails"
  | "mail_template"
  | "slack_channel"
  | "slack_broadcast"
  | "slack_template"
  | "slack_ping"
  | "member_profile"
  | "department"
  | "role"
  | "insight_custom"
  | "csv_import"

export interface AiAutofillResponse {
  formKey: AiFormKey
  engineMode: "LOCAL_SYNTHESIS" | "GEMINI_ENHANCED"
  modelUsed: string
  fallbackReason: string | null
  fields: Record<string, unknown>
}

export async function autofillFormWithAi(input: {
  formKey: AiFormKey
  prompt?: string
  currentValues?: Record<string, unknown>
  context?: Record<string, unknown>
  preferLocalOnly?: boolean
}): Promise<AiAutofillResponse> {
  return apiFetch<AiAutofillResponse>("/api/ai/autofill", {
    method: "POST",
    body: JSON.stringify({
      formKey: input.formKey,
      prompt: input.prompt ?? "",
      currentValues: input.currentValues ?? {},
      context: input.context ?? {},
      preferLocalOnly: input.preferLocalOnly ?? false,
    }),
  })
}

export type CertificateKind =
  | "PARTICIPATION"
  | "MERIT_WINNER"
  | "ORGANIZER_ROLE"
  | "SKILL_TRACK"

export type CertificateStatus = "VALID" | "REVOKED"

export interface CertificateRecord {
  id: string
  certCode: string
  kind: CertificateKind
  status: CertificateStatus
  recipientName: string
  recipientEmail: string | null
  userId: string | null
  title: string
  roleTitle: string
  skillTrackKey?: string | null
  skillTrackLabel?: string | null
  signatoryName: string | null
  signatoryTitle: string | null
  notes: string | null
  issuedAt: string
  issuedBy: { id: string; name: string } | null
  revokedAt: string | null
  revokedReason: string | null
  event: {
    id: string
    title: string
    startsAt: string
    venueSummary: string | null
  } | null
  contest: {
    id: string
    title: string
    platform: string
    startsAt: string
  } | null
}

export interface EventCertificatesWorkspaceResponse {
  event: {
    id: string
    title: string
    startsAt: string
    venueSummary: string | null
  }
  eligibleCheckins: Array<{
    id: string
    passCode: string
    participantName: string
    participantEmail: string
    rollNumber: string | null
    batch: string | null
    teamOrHandle: string | null
    alreadyIssued: boolean
  }>
  certificates: CertificateRecord[]
  issuedCount?: number
  skippedDuplicates?: number
}

export interface ContestCertificatesWorkspaceResponse {
  contest: {
    id: string
    title: string
    platform: string
    startsAt: string
  }
  eligibleParticipations: Array<{
    userId: string
    name: string
    email: string
    cfHandle: string | null
    rank: number | null
    problemsSolved: number
    alreadyIssued: boolean
  }>
  certificates: CertificateRecord[]
  issuedCount?: number
  skippedDuplicates?: number
}

export async function verifyPublicCertificate(
  certCode: string,
  signal?: AbortSignal,
): Promise<{ certificate: CertificateRecord }> {
  return apiFetch<{ certificate: CertificateRecord }>(
    `/api/certificates/verify/${encodeURIComponent(certCode)}`,
    { signal },
  )
}

export async function listMyCertificates(
  signal?: AbortSignal,
): Promise<{ certificates: CertificateRecord[] }> {
  return apiFetch<{ certificates: CertificateRecord[] }>("/api/certificates/mine", {
    signal,
  })
}

export async function getEventCertificatesWorkspace(
  eventId: string,
  signal?: AbortSignal,
): Promise<EventCertificatesWorkspaceResponse> {
  return apiFetch<EventCertificatesWorkspaceResponse>(
    `/api/certificates/event/${eventId}`,
    { signal },
  )
}

export async function issueEventCertificates(
  eventId: string,
  input: {
    title?: string
    roleTitle: string
    kind: CertificateKind
    signatoryName?: string | null
    signatoryTitle?: string | null
    notes?: string | null
    checkinIds?: string[]
    includeAllCheckedIn?: boolean
    customRecipients?: Array<{
      name: string
      email: string
      roleTitle?: string
      kind?: CertificateKind
    }>
    sendEmail?: boolean
  },
): Promise<EventCertificatesWorkspaceResponse> {
  return apiFetch<EventCertificatesWorkspaceResponse>(
    `/api/certificates/event/${eventId}/issue`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function getContestCertificatesWorkspace(
  contestId: string,
  signal?: AbortSignal,
): Promise<ContestCertificatesWorkspaceResponse> {
  return apiFetch<ContestCertificatesWorkspaceResponse>(
    `/api/certificates/contest/${contestId}`,
    { signal },
  )
}

export async function issueContestCertificates(
  contestId: string,
  input: {
    title?: string
    defaultRoleTitle: string
    kind: CertificateKind
    signatoryName?: string | null
    signatoryTitle?: string | null
    notes?: string | null
    participantUserIds?: string[]
    topRanksCount?: number | null
    customRecipients?: Array<{
      name: string
      email: string
      roleTitle?: string
      kind?: CertificateKind
    }>
    sendEmail?: boolean
  },
): Promise<ContestCertificatesWorkspaceResponse> {
  return apiFetch<ContestCertificatesWorkspaceResponse>(
    `/api/certificates/contest/${contestId}/issue`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function revokeCertificate(
  certificateId: string,
  reason: string,
): Promise<{ certificate: CertificateRecord }> {
  return apiFetch<{ certificate: CertificateRecord }>(
    `/api/certificates/${certificateId}/revoke`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  )
}

export type SkillProblemPlatform =
  | "CODEFORCES"
  | "LEETCODE"
  | "CSES"
  | "ATCODER"
  | "OTHER"

export type SkillNodeProgressStatus =
  | "LOCKED"
  | "UNLOCKED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "SKIPPED_BY_TEST"

export interface SkillTreeResource {
  title: string
  url: string
  kind: "article" | "video" | "reference"
}

export interface SkillTreeProblemRecord {
  id: string
  title: string
  platform: SkillProblemPlatform
  externalId: string
  url: string
  difficulty: string | null
  difficultyTag?: "WARMUP" | "CORE" | "STRETCH" | string | null
  hintMarkdown?: string | null
  required: boolean
  solved: boolean
  source: string | null
  submissionUrl: string | null
  verifiedAt: string | null
}

export interface SkillTreeNodeRecord {
  id: string
  slug: string
  title: string
  category: string
  summary: string | null
  guideMarkdown: string | null
  tier: number
  posX: number
  posY: number
  minRequiredCount: number | null
  requiredTarget: number
  solvedCount: number
  isPublished: boolean
  resources: SkillTreeResource[]
  status: SkillNodeProgressStatus
  prerequisiteIds: string[]
  blockingPrerequisiteIds: string[]
  unlocksNodeIds: string[]
  completedAt: string | null
  skippedAt: string | null
  peerStats?: {
    masteredCount: number
    activeCount: number
  }
  problems: SkillTreeProblemRecord[]
  skipTest?: {
    questionCount: number
    challengeCount: number
    available: boolean
    durationMinutes: number
    activeAttempt: {
      id: string
      startedAt: string
      expiresAt: string
    } | null
    cooldownUntil: string | null
    lastAttemptStatus: "ACTIVE" | "PASSED" | "FAILED" | null
  }
}

export interface SkillTreeEdgeRecord {
  id: string
  fromNodeId: string
  toNodeId: string
}

export interface SkillTrackMilestoneRecord {
  trackKey: string
  label: string
  kind: "CATEGORY" | "TIER"
  completedNodes: number
  totalNodes: number
  eligible: boolean
  certificate: {
    id: string
    certCode: string
    issuedAt: string
  } | null
}

export interface FocusRecommendationRecord {
  id: string
  kind: "LINK_CF" | "TOPIC_ALMOST_DONE" | "CONTEST_UPSOLVE" | "FAST_TRACK_TIER1"
  title: string
  description: string
  ctaLabel: string
  topicId?: string
  contestId?: string
}

export interface AcademySkillTreeResponse {
  summary: {
    totalNodes: number
    masteredCount: number
    completedCount: number
    skippedCount: number
    inProgressCount: number
    unlockedCount: number
    lockedCount: number
    solvedProblemsTotal: number
    completionPct: number
  }
  canEditCurriculum: boolean
  viewerHandles: {
    cfHandle: string | null
    leetcodeHandle: string | null
    codechefHandle?: string | null
    atcoderHandle?: string | null
    githubHandle?: string | null
  }
  judgeSync?: {
    cfLastSyncedAt: string | null
  }
  recommendations?: FocusRecommendationRecord[]
  milestones?: SkillTrackMilestoneRecord[]
  nodes: SkillTreeNodeRecord[]
  edges: SkillTreeEdgeRecord[]
  verification?: {
    verifiedCount: number
    verifiedTitles: string[]
    message: string
  }
  sweep?: {
    verifiedCount: number
    newlyMasteredTitles: string[]
    message: string
  }
  placement?: {
    verifiedMaxRating: number
    skippedTitles: string[]
  }
}

export async function getAcademySkillTree(
  signal?: AbortSignal,
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>("/api/academy/skill-tree", {
    signal,
  })
}

export async function claimSkillTrackCertificate(trackKey: string): Promise<{
  certificate: CertificateRecord
  alreadyIssued: boolean
}> {
  return apiFetch("/api/certificates/skill-track/claim", {
    method: "POST",
    body: JSON.stringify({ trackKey }),
  })
}

export async function toggleSkillProblemCompletion(
  problemId: string,
  input: { completed?: boolean; submissionUrl?: string | null },
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    `/api/academy/skill-tree/problems/${problemId}/toggle`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  )
}

export async function verifySkillNodeProblems(
  nodeId: string,
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    `/api/academy/skill-tree/nodes/${nodeId}/verify`,
    {
      method: "POST",
    },
  )
}

export async function unlockSkillNode(
  nodeId: string,
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    `/api/academy/skill-tree/nodes/${nodeId}/unlock`,
    {
      method: "POST",
    },
  )
}

export async function syncSkillTreeFromCfHistory(): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    "/api/academy/skill-tree/sync-cf-history",
    {
      method: "POST",
    },
  )
}

export async function fastTrackFoundationsPlacement(): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    "/api/academy/skill-tree/placement",
    {
      method: "POST",
    },
  )
}

export interface SkillProblemDraftInput {
  id?: string
  title: string
  platform: SkillProblemPlatform
  externalId: string
  url?: string | null
  difficulty?: string | null
  difficultyTag?: "WARMUP" | "CORE" | "STRETCH" | null
  hintMarkdown?: string | null
  required?: boolean
}

export interface CreateSkillNodeInput {
  title: string
  slug?: string
  category?: string
  summary?: string | null
  guideMarkdown?: string | null
  tier?: number
  posX?: number
  posY?: number
  minRequiredCount?: number | null
  isPublished?: boolean
  resources?: SkillTreeResource[]
  prerequisiteIds?: string[]
  problems?: SkillProblemDraftInput[]
}

export type UpdateSkillNodeInput = Partial<Omit<CreateSkillNodeInput, "prerequisiteIds">>

export async function createSkillNode(
  input: CreateSkillNodeInput,
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>("/api/academy/skill-tree/nodes", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function updateSkillNode(
  nodeId: string,
  input: UpdateSkillNodeInput,
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    `/api/academy/skill-tree/nodes/${nodeId}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  )
}

export async function deleteSkillNode(
  nodeId: string,
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    `/api/academy/skill-tree/nodes/${nodeId}`,
    {
      method: "DELETE",
    },
  )
}

export async function createSkillEdge(input: {
  fromNodeId: string
  toNodeId: string
}): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>("/api/academy/skill-tree/edges", {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function deleteSkillEdge(
  edgeId: string,
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    `/api/academy/skill-tree/edges/${edgeId}`,
    {
      method: "DELETE",
    },
  )
}

export async function saveSkillTreeLayout(
  positions: Array<{
    nodeId: string
    posX: number
    posY: number
    tier?: number
  }>,
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>("/api/academy/skill-tree/layout", {
    method: "PATCH",
    body: JSON.stringify({ positions }),
  })
}

export async function resetSkillTreeToDefaults(
  mode: "MERGE_MISSING" | "REPLACE_ALL" = "MERGE_MISSING",
): Promise<AcademySkillTreeResponse> {
  return apiFetch<AcademySkillTreeResponse>(
    "/api/academy/skill-tree/reset-defaults",
    {
      method: "POST",
      body: JSON.stringify({ mode }),
    },
  )
}

export interface SkipTestEditorQuestion {
  id?: string
  prompt: string
  options: string[]
  correctIndex: number
  explanation?: string
}

export interface SkipTestEditorChallenge {
  id?: string
  title: string
  externalId: string
  url?: string
  difficulty?: string
}

export interface SkipTestEditorConfigResponse {
  node: { id: string; title: string; slug: string }
  questions: SkipTestEditorQuestion[]
  challenges: SkipTestEditorChallenge[]
}

export interface MemberSkipTestStateResponse {
  node: {
    id: string
    title: string
    category: string
    summary: string | null
  }
  durationMinutes: number
  cfHandle: string | null
  questionPoolCount: number
  challengePoolCount: number
  available: boolean
  cooldownUntil: string | null
  activeAttempt: {
    id: string
    startedAt: string
    expiresAt: string
    durationMinutes: number
    challenge: {
      externalId: string
      title: string
      url: string
    }
    questions: Array<{
      id: string
      prompt: string
      options: string[]
    }>
    requiredMcqScore: number
  } | null
  lastAttempt: {
    id: string
    status: "ACTIVE" | "PASSED" | "FAILED"
    mcqScore: number
    mcqTotal: number
    cfVerified: boolean
    failureReason: string | null
    submittedAt: string | null
    cooldownUntil: string | null
  } | null
}

export interface CheckSkipTestCfResponse {
  cfVerified: boolean
  olderSolveDetected: boolean
  challengeExternalId: string
  startedAtSec: number
  latestSubmissionSec: number | null
  message: string
}

export interface SubmitSkipTestResponse {
  passed: boolean
  attempt: {
    id: string
    status: "ACTIVE" | "PASSED" | "FAILED"
    mcqScore: number
    mcqTotal: number
    requiredMcqScore: number
    cfVerified: boolean
    failureReason: string | null
    submittedAt: string
    cooldownUntil: string | null
  }
  review: Array<{
    questionId: string
    prompt: string
    options: string[]
    selectedIndex: number | null
    correctIndex: number
    isCorrect: boolean
    explanation: string
  }>
  tree: AcademySkillTreeResponse
}

export async function getSkipTestConfig(
  nodeId: string,
  signal?: AbortSignal,
): Promise<SkipTestEditorConfigResponse> {
  return apiFetch<SkipTestEditorConfigResponse>(
    `/api/academy/skill-tree/nodes/${nodeId}/skip-config`,
    { signal },
  )
}

export async function saveSkipTestConfig(
  nodeId: string,
  input: {
    questions: SkipTestEditorQuestion[]
    challenges: SkipTestEditorChallenge[]
  },
): Promise<SkipTestEditorConfigResponse> {
  return apiFetch<SkipTestEditorConfigResponse>(
    `/api/academy/skill-tree/nodes/${nodeId}/skip-config`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
  )
}

export async function getMemberSkipTestState(
  nodeId: string,
  signal?: AbortSignal,
): Promise<MemberSkipTestStateResponse> {
  return apiFetch<MemberSkipTestStateResponse>(
    `/api/academy/skill-tree/nodes/${nodeId}/skip-test`,
    { signal },
  )
}

export async function startMemberSkipTest(
  nodeId: string,
): Promise<MemberSkipTestStateResponse> {
  return apiFetch<MemberSkipTestStateResponse>(
    `/api/academy/skill-tree/nodes/${nodeId}/skip-test/start`,
    {
      method: "POST",
    },
  )
}

export async function checkSkipTestCodeforces(
  attemptId: string,
): Promise<CheckSkipTestCfResponse> {
  return apiFetch<CheckSkipTestCfResponse>(
    `/api/academy/skill-tree/skip-attempts/${attemptId}/check-cf`,
    {
      method: "POST",
    },
  )
}

export async function submitMemberSkipTest(
  attemptId: string,
  answers: Array<{ questionId: string; selectedIndex: number }>,
): Promise<SubmitSkipTestResponse> {
  return apiFetch<SubmitSkipTestResponse>(
    `/api/academy/skill-tree/skip-attempts/${attemptId}/submit`,
    {
      method: "POST",
      body: JSON.stringify({ answers }),
    },
  )
}
