import type http from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { BaseRole, EventLogisticsStatus } from "../generated/prisma/client.js"
import type { AuthUser } from "../modules/auth/auth.service.js"
import {
  actorCanAccessWorkspace,
  ALL_PERMISSION_KEYS,
  hasFullLeadershipPermissions,
  PERMISSION_CATALOG,
  resolveEffectivePermissions,
} from "../modules/roles/permissions.js"

const testState = vi.hoisted(() => ({
  sessions: new Map<string, AuthUser>(),
  inventoryItems: [] as unknown[],
  eventLogisticsItems: [] as Array<{
    id: string
    eventId: string
    itemName: string
    category: string
    requiredQty: number
    securedQty: number
    unitLabel: string
    status: string
    estimatedUnitCostInr: number | null
    assignedRoomId: string | null
    assigneeUserId: string | null
    notes: string | null
    createdByUserId: string | null
    assignedRoom: {
      id: string
      roomCode: string
      name: string
      floorLabel: string
    } | null
    assignee: { id: string; name: string; email: string } | null
    createdAt: Date
    updatedAt: Date
  }>,
  aiSetting: null as {
    id: string
    enabled: boolean
    modelName: string
    apiKeyEnc: string | null
    updatedBy: { id: string; name: string; email: string } | null
    updatedAt: Date
  } | null,
  mailSetting: null as {
    id: string
    provider: string
    senderName: string
    senderEmail: string
    replyToEmail: string | null
    apiKeyEnc: string | null
    gmailAccountEmail: string | null
    gmailRefreshTokenEnc: string | null
    gmailAccessTokenEnc: string | null
    gmailAccessTokenExpiresAt: Date | null
    autoSendFormPasses: boolean
    updatedAt: Date
  } | null,
  slackTemplates: [] as Array<{
    id: string
    slug: string
    name: string
    title: string
    message: string
    linkUrl: string | null
    createdByUserId: string | null
    createdBy: { id: string; name: string } | null
    createdAt: Date
    updatedAt: Date
  }>,
}))

vi.mock("../config/env.js", () => ({
  env: {
    NODE_ENV: "test",
    PORT: 4000,
    CLIENT_ORIGIN: "http://localhost:5173",
    DATABASE_URL: undefined,
    DIRECT_URL: undefined,
    GOOGLE_CLIENT_ID: undefined,
    GOOGLE_CLIENT_SECRET: undefined,
    GOOGLE_OAUTH_REDIRECT_URI: undefined,
    GMAIL_OAUTH_REDIRECT_URI: undefined,
    GOOGLE_CALENDAR_CLUB_EMAIL: "algonautscp@gmail.com",
    ALLOWED_GOOGLE_DOMAIN: "adypu.edu.in",
    SESSION_TTL_DAYS: 7,
    APP_ENCRYPTION_KEY: "test-encryption-key-0123456789ab",
    CRON_SECRET: undefined,
    GEMINI_API_KEY: "test-env-gemini-key",
    GEMINI_MODEL: "gemini-2.5-flash",
  },
}))

vi.mock("../lib/prisma.js", () => ({
  checkDatabaseHealth: vi.fn(async () => ({
    status: "connected",
    latencyMs: 4,
  })),
  disconnectDatabase: vi.fn(async () => undefined),
  requirePrismaClient: vi.fn(() => {
    const db = {
      aiProviderSetting: {
        findUnique: vi.fn(async () => testState.aiSetting),
        upsert: vi.fn(async (args: { create: Record<string, unknown> }) => ({
          id: "default",
          enabled: Boolean(args.create["enabled"]),
          modelName: String(args.create["modelName"] ?? "gemini-2.5-flash"),
          apiKeyEnc: (args.create["apiKeyEnc"] as string | null) ?? null,
          updatedBy: null,
          updatedAt: new Date(),
        })),
      },
      aiInsightReport: {
        findMany: vi.fn(async () => []),
      },
      mailTemplate: {
        findMany: vi.fn(async () => []),
      },
      mailDispatchLog: {
        findMany: vi.fn(async () => []),
      },
      department: {
        findMany: vi.fn(async () => []),
      },
      clubForm: {
        findMany: vi.fn(async () => []),
      },
      user: {
        findMany: vi.fn(async () => []),
      },
      slackTemplate: {
        findMany: vi.fn(async () => testState.slackTemplates),
        findUnique: vi.fn(
          async ({ where }: { where: { id?: string; slug?: string } }) =>
            testState.slackTemplates.find(
              (t) =>
                (where.id && t.id === where.id) ||
                (where.slug && t.slug === where.slug),
            ) ?? null,
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: `st-${testState.slackTemplates.length + 1}`,
            slug: String(data["slug"]),
            name: String(data["name"]),
            title: String(data["title"]),
            message: String(data["message"]),
            linkUrl: (data["linkUrl"] as string | null) ?? null,
            createdByUserId:
              (data["createdByUserId"] as string | null) ?? null,
            createdBy: { id: "u-slack", name: "Slack Lead" },
            createdAt: new Date(),
            updatedAt: new Date(),
          }
          testState.slackTemplates.push(created)
          return created
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          testState.slackTemplates = testState.slackTemplates.filter(
            (t) => t.id !== where.id,
          )
          return { id: where.id }
        }),
      },
      mailProviderSetting: {
        upsert: vi.fn(async () =>
          testState.mailSetting ?? {
            id: "default",
            provider: "DRY_RUN",
            senderName: "Algonauts Programming Club",
            senderEmail: "algonautscp@gmail.com",
            replyToEmail: null,
            apiKeyEnc: null,
            gmailAccountEmail: null,
            gmailRefreshTokenEnc: null,
            gmailAccessTokenEnc: null,
            gmailAccessTokenExpiresAt: null,
            autoSendFormPasses: true,
            updatedAt: new Date(),
          },
        ),
      },
      event: {
        findMany: vi.fn(async () => []),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          where.id === "evt-1"
            ? {
                id: "evt-1",
                slug: "algonauts-hackathon",
                title: "Algonauts Hackathon",
                leadUserId: null,
                roster: [],
                rooms: [
                  {
                    id: "room-301",
                    roomCode: "301",
                    name: "Lab 301",
                    floorLabel: "Third Floor",
                  },
                ],
              }
            : null,
        ),
      },
      eventLogisticsItem: {
        findMany: vi.fn(async ({ where }: { where: { eventId: string } }) =>
          testState.eventLogisticsItems.filter(
            (i) => i.eventId === where.eventId,
          ),
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created = {
            id: `eli-${testState.eventLogisticsItems.length + 1}`,
            eventId: String(data["eventId"]),
            itemName: String(data["itemName"]),
            category: String(data["category"] ?? "General"),
            requiredQty: Number(data["requiredQty"] ?? 1),
            securedQty: Number(data["securedQty"] ?? 0),
            unitLabel: String(data["unitLabel"] ?? "pcs"),
            status: String(data["status"] ?? EventLogisticsStatus.NEEDED),
            estimatedUnitCostInr:
              (data["estimatedUnitCostInr"] as number | null) ?? null,
            assignedRoomId: (data["assignedRoomId"] as string | null) ?? null,
            assigneeUserId: (data["assigneeUserId"] as string | null) ?? null,
            notes: (data["notes"] as string | null) ?? null,
            createdByUserId:
              (data["createdByUserId"] as string | null) ?? null,
            assignedRoom:
              data["assignedRoomId"] === "room-301"
                ? {
                    id: "room-301",
                    roomCode: "301",
                    name: "Lab 301",
                    floorLabel: "Third Floor",
                  }
                : null,
            assignee: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          }
          testState.eventLogisticsItems.push(created)
          return created
        }),
        createMany: vi.fn(
          async ({
            data,
          }: {
            data: Array<Record<string, unknown>>
          }) => {
            for (const row of data) {
              testState.eventLogisticsItems.push({
                id: `eli-${testState.eventLogisticsItems.length + 1}`,
                eventId: String(row["eventId"]),
                itemName: String(row["itemName"]),
                category: String(row["category"] ?? "General"),
                requiredQty: Number(row["requiredQty"] ?? 1),
                securedQty: Number(row["securedQty"] ?? 0),
                unitLabel: String(row["unitLabel"] ?? "pcs"),
                status: String(row["status"] ?? EventLogisticsStatus.NEEDED),
                estimatedUnitCostInr:
                  (row["estimatedUnitCostInr"] as number | null) ?? null,
                assignedRoomId:
                  (row["assignedRoomId"] as string | null) ?? null,
                assigneeUserId:
                  (row["assigneeUserId"] as string | null) ?? null,
                notes: (row["notes"] as string | null) ?? null,
                createdByUserId:
                  (row["createdByUserId"] as string | null) ?? null,
                assignedRoom:
                  row["assignedRoomId"] === "room-301"
                    ? {
                        id: "room-301",
                        roomCode: "301",
                        name: "Lab 301",
                        floorLabel: "Third Floor",
                      }
                    : null,
                assignee: null,
                createdAt: new Date(),
                updatedAt: new Date(),
              })
            }
            return { count: data.length }
          },
        ),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          testState.eventLogisticsItems.find((i) => i.id === where.id) ?? null,
        ),
      },
      inventoryItem: {
        findMany: vi.fn(async () => testState.inventoryItems),
      },
      role: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(
          async (args: {
            data: {
              name: string
              slug: string
              description: string | null
              permissions: { create: Array<{ permissionKey: string }> }
            }
          }) => ({
            id: "role-vp-1",
            name: args.data.name,
            slug: args.data.slug,
            description: args.data.description,
            permissions: args.data.permissions.create,
            _count: { userRoles: 0 },
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        ),
      },
      auditLog: {
        create: vi.fn(async () => ({ id: "audit-1" })),
      },
      $transaction: vi.fn(async (input: unknown) => {
        if (typeof input === "function") {
          return (input as (tx: typeof db) => Promise<unknown>)(db)
        }
        return Promise.all(input as Promise<unknown>[])
      }),
    }
    return db
  }),
}))

vi.mock("../modules/auth/auth.service.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../modules/auth/auth.service.js")>()
  return {
    ...actual,
    getSessionContext: vi.fn(async (rawToken: string) => {
      const user = testState.sessions.get(rawToken)
      if (!user) return null
      return { sessionId: `sess-${user.id}`, user }
    }),
  }
})

import { createApp } from "../app.js"
import { SESSION_COOKIE_NAME } from "../modules/auth/auth.service.js"

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  const baseRole = overrides.baseRole ?? BaseRole.MEMBER
  const permissions =
    overrides.permissions ??
    resolveEffectivePermissions(baseRole, [])
  const isAdmin =
    overrides.isAdmin ??
    (baseRole === BaseRole.SUPER_ADMIN ||
      hasFullLeadershipPermissions(permissions))

  return {
    id: overrides.id ?? "user-1",
    email: overrides.email ?? "member@adypu.edu.in",
    name: overrides.name ?? "Club Member",
    avatarUrl: null,
    baseRole,
    isAdmin,
    allowPersonalEmail: false,
    isActive: true,
    graduationYear: 2028,
    batch: "A",
    cfHandle: null,
    leetcodeHandle: null,
    codechefHandle: null,
    githubHandle: null,
    linkedinUrl: null,
    lastLoginAt: null,
    roles: overrides.roles ?? [],
    departments: overrides.departments ?? [],
    slackIdentities: overrides.slackIdentities ?? [],
    permissions,
  }
}

describe("Workspace RBAC & Hardening", () => {
  let server: http.Server
  let baseUrl: string

  beforeAll(async () => {
    const app = createApp()
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve())
    })
    const addr = server.address() as AddressInfo
    baseUrl = `http://127.0.0.1:${addr.port}`
  })

  afterAll(async () => {
    server.closeAllConnections?.()
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()))
    })
  })

  beforeEach(() => {
    testState.sessions.clear()
    testState.eventLogisticsItems = []
    testState.slackTemplates = []
    testState.aiSetting = null
    testState.mailSetting = null
  })

  async function apiRequest(
    path: string,
    options: { method?: string; token?: string; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {}
    if (options.token) {
      headers["Cookie"] = `${SESSION_COOKIE_NAME}=${options.token}`
    }
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json"
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    })
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null
    return { status: res.status, data }
  }

  it("exposes Workspace Access permissions including Meetings and AI Insights", () => {
    const workspaceKeys = PERMISSION_CATALOG.filter(
      (p) => p.category === "Workspace Access",
    ).map((p) => p.key)

    expect(workspaceKeys).toEqual(
      expect.arrayContaining([
        "view:members",
        "view:departments",
        "view:meetings",
        "view:events",
        "view:forms",
        "view:logistics",
        "view:finance",
        "view:slack",
        "view:mail",
        "view:insights",
      ]),
    )

    for (const def of PERMISSION_CATALOG.filter(
      (p) => p.category === "Workspace Access",
    )) {
      expect(def.adminOnly).toBe(false)
    }
  })

  it("denies restricted workspaces for plain MEMBER by default and preserves Super Admin delegated permissions", () => {
    const plainMember = makeUser({ baseRole: BaseRole.MEMBER })
    expect(actorCanAccessWorkspace(plainMember, "members")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "departments")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "meetings")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "events")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "forms")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "logistics")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "finance")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "slack")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "mail")).toBe(false)
    expect(actorCanAccessWorkspace(plainMember, "insights")).toBe(false)

    const vicePresident = makeUser({
      baseRole: BaseRole.MEMBER,
      permissions: resolveEffectivePermissions(BaseRole.MEMBER, [
        "view:logistics",
        "view:meetings",
        "view:insights",
        "members:manage",
        "roles:manage",
      ]),
    })
    expect(actorCanAccessWorkspace(vicePresident, "logistics")).toBe(true)
    expect(actorCanAccessWorkspace(vicePresident, "meetings")).toBe(true)
    expect(actorCanAccessWorkspace(vicePresident, "insights")).toBe(true)
    expect(vicePresident.permissions).toEqual(
      expect.arrayContaining(["members:manage", "roles:manage"]),
    )
    expect(actorCanAccessWorkspace(vicePresident, "forms")).toBe(false)
    expect(actorCanAccessWorkspace(vicePresident, "finance")).toBe(false)
  })

  it("restricts system health telemetry strictly to SUPER_ADMIN", async () => {
    const publicHealth = await apiRequest("/api/health")
    expect(publicHealth.status).toBe(200)
    expect(publicHealth.data).toEqual({ status: "ok" })

    const unauthSystem = await apiRequest("/api/health/system")
    expect(unauthSystem.status).toBe(401)

    testState.sessions.set(
      "tok-member",
      makeUser({ id: "u-m", baseRole: BaseRole.MEMBER }),
    )
    testState.sessions.set(
      "tok-coord",
      makeUser({
        id: "u-c",
        baseRole: BaseRole.MEMBER,
        permissions: [...ALL_PERMISSION_KEYS],
        roles: [
          {
            id: "role-coord",
            slug: "coordinator",
            name: "Coordinator",
          },
        ],
      }),
    )
    testState.sessions.set(
      "tok-pres",
      makeUser({
        id: "u-p",
        baseRole: BaseRole.MEMBER,
        permissions: [...ALL_PERMISSION_KEYS],
        roles: [
          {
            id: "role-pres",
            slug: "president",
            name: "President",
          },
        ],
      }),
    )
    testState.sessions.set(
      "tok-super",
      makeUser({ id: "u-s", baseRole: BaseRole.SUPER_ADMIN }),
    )

    expect(
      (await apiRequest("/api/health/system", { token: "tok-member" })).status,
    ).toBe(403)
    expect(
      (await apiRequest("/api/health/system", { token: "tok-coord" })).status,
    ).toBe(403)
    expect(
      (await apiRequest("/api/health/system", { token: "tok-pres" })).status,
    ).toBe(403)

    const superRes = await apiRequest("/api/health/system", {
      token: "tok-super",
    })
    expect(superRes.status).toBe(200)
    expect(superRes.data).toMatchObject({
      status: "ok",
      service: "algonauts-os-server",
      database: { status: "connected" },
    })
  })

  it("blocks plain MEMBER across all restricted workspace APIs including Meetings & AI Insights with 403", async () => {
    testState.sessions.set(
      "tok-plain",
      makeUser({ id: "u-plain", baseRole: BaseRole.MEMBER }),
    )

    const blockedEndpoints = [
      "/api/members",
      "/api/departments",
      "/api/meetings",
      "/api/events",
      "/api/workflows/my-tasks",
      "/api/execution/events/evt-1",
      "/api/forms",
      "/api/logistics/inventory",
      "/api/logistics/vendors",
      "/api/logistics/procurements",
      "/api/finance",
      "/api/slack/workspaces",
      "/api/mail",
      "/api/insights",
      "/api/audit-logs",
    ]

    for (const endpoint of blockedEndpoints) {
      const res = await apiRequest(endpoint, { token: "tok-plain" })
      expect(res.status, `Expected 403 on ${endpoint}`).toBe(403)
    }
  })

  it("allows view:logistics on store GET routes while blocking write mutations and other workspaces", async () => {
    testState.sessions.set(
      "tok-store-viewer",
      makeUser({
        id: "u-store-viewer",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:logistics"],
      }),
    )

    const readRes = await apiRequest("/api/logistics/inventory", {
      token: "tok-store-viewer",
    })
    expect(readRes.status).toBe(200)

    const writeRes = await apiRequest("/api/logistics/inventory", {
      method: "POST",
      token: "tok-store-viewer",
      body: { name: "HDMI Cable", quantityTotal: 5 },
    })
    expect(writeRes.status).toBe(403)

    const financeRes = await apiRequest("/api/finance", {
      token: "tok-store-viewer",
    })
    expect(financeRes.status).toBe(403)
  })

  it("supports admin AI key settings with env fallback while hiding config controls from non-admins", async () => {
    testState.sessions.set(
      "tok-insights-viewer",
      makeUser({
        id: "u-insights-viewer",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:insights"],
      }),
    )
    testState.sessions.set(
      "tok-admin",
      makeUser({
        id: "u-admin",
        baseRole: BaseRole.SUPER_ADMIN,
      }),
    )

    const viewerRes = await apiRequest("/api/insights", {
      token: "tok-insights-viewer",
    })
    expect(viewerRes.status).toBe(200)
    const viewerCfg = viewerRes.data?.["providerConfig"] as Record<
      string,
      unknown
    >
    expect(viewerCfg).toMatchObject({
      canConfigure: false,
      hasStoredKey: false,
      hasEnvKey: false,
      canGenerate: true,
      canDeleteReports: false,
      allowedScopes: ["ACADEMY_COACHING"],
    })

    const viewerSettingsRes = await apiRequest("/api/insights/settings", {
      method: "PATCH",
      token: "tok-insights-viewer",
      body: { enabled: false },
    })
    expect(viewerSettingsRes.status).toBe(403)

    const restrictedInsight = await apiRequest("/api/insights/generate", {
      method: "POST",
      token: "tok-insights-viewer",
      body: { scope: "STORE_FORECAST" },
    })
    expect(restrictedInsight.status).toBe(403)

    const adminSettingsRes = await apiRequest("/api/insights/settings", {
      method: "PATCH",
      token: "tok-admin",
      body: { enabled: true, modelName: "gemini-2.5-flash" },
    })
    expect(adminSettingsRes.status).toBe(200)
    const adminCfg = adminSettingsRes.data?.["providerConfig"] as Record<
      string,
      unknown
    >
    expect(adminCfg).toMatchObject({
      canConfigure: true,
      canDeleteReports: true,
    })
  })

  it("allows only SUPER_ADMIN to grant members:manage/roles:manage and rejects removed leadership base roles", async () => {
    testState.sessions.set(
      "tok-standard-mgr",
      makeUser({
        id: "u-mgr",
        baseRole: BaseRole.MEMBER,
        permissions: ["roles:manage", "view:members"],
      }),
    )
    testState.sessions.set(
      "tok-untrusted-member",
      makeUser({ id: "u-untrusted", baseRole: BaseRole.MEMBER }),
    )
    testState.sessions.set(
      "tok-super",
      makeUser({ id: "u-super", baseRole: BaseRole.SUPER_ADMIN }),
    )
    testState.sessions.set(
      "tok-vp",
      makeUser({
        id: "u-vp",
        baseRole: BaseRole.MEMBER,
        permissions: ["members:manage", "roles:manage", "view:members"],
      }),
    )

    const nonSuperAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-standard-mgr",
      body: {
        name: "Delegated Officer",
        permissions: ["members:manage", "roles:manage", "view:members"],
      },
    })
    expect(nonSuperAttempt.status).toBe(403)

    const untrustedAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-untrusted-member",
      body: {
        name: "Unauthorized Role",
        permissions: ["view:members"],
      },
    })
    expect(untrustedAttempt.status).toBe(403)

    const superAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-super",
      body: {
        name: "Operations Lead",
        permissions: ["members:manage", "roles:manage", "view:members"],
      },
    })
    expect(superAttempt.status).toBe(201)
    expect(superAttempt.data?.["role"]).toMatchObject({
      name: "Operations Lead",
      permissions: expect.arrayContaining([
        "members:manage",
        "roles:manage",
        "view:members",
      ]),
    })

    const removedRoleAttempt = await apiRequest("/api/members", {
      method: "POST",
      token: "tok-super",
      body: {
        name: "Removed Role Attempt",
        email: "removedrole@adypu.edu.in",
        baseRole: "PRESIDENT",
      },
    })
    expect(removedRoleAttempt.status).toBe(400)

    const vpEscalateBaseRole = await apiRequest("/api/members", {
      method: "POST",
      token: "tok-vp",
      body: {
        name: "Escalation Attempt",
        email: "escalate@adypu.edu.in",
        baseRole: "SUPER_ADMIN",
      },
    })
    expect(vpEscalateBaseRole.status).toBe(403)
  })

  it("grants President custom leadership role full workspace access while preserving SUPER_ADMIN boundaries", async () => {
    testState.sessions.set(
      "tok-president-role",
      makeUser({
        id: "u-pres-custom",
        baseRole: BaseRole.MEMBER,
        permissions: [...ALL_PERMISSION_KEYS],
        roles: [
          {
            id: "role-pres",
            slug: "president",
            name: "President",
          },
        ],
      }),
    )

    const insightsRes = await apiRequest("/api/insights", {
      token: "tok-president-role",
    })
    expect(insightsRes.status).toBe(200)
    expect(insightsRes.data?.["providerConfig"]).toMatchObject({
      canConfigure: true,
      canDeleteReports: true,
    })

    const logisticsRes = await apiRequest("/api/events/evt-1/logistics", {
      token: "tok-president-role",
    })
    expect(logisticsRes.status).toBe(200)
    expect(logisticsRes.data?.["canManage"]).toBe(true)

    const systemRes = await apiRequest("/api/health/system", {
      token: "tok-president-role",
    })
    expect(systemRes.status).toBe(403)

    const roleGrantAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-president-role",
      body: {
        name: "Shadow Admin",
        permissions: ["roles:manage", "view:members"],
      },
    })
    expect(roleGrantAttempt.status).toBe(403)
  })

  it("enforces RBAC on event-specific logistics CRUD, CSV preview/commit, and CSV export", async () => {
    testState.sessions.set(
      "tok-evt-viewer",
      makeUser({
        id: "u-evt-viewer",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:events"],
      }),
    )
    testState.sessions.set(
      "tok-log-head",
      makeUser({
        id: "u-log-head",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:events", "view:logistics", "logistics:manage"],
      }),
    )

    const viewerRead = await apiRequest("/api/events/evt-1/logistics", {
      token: "tok-evt-viewer",
    })
    expect(viewerRead.status).toBe(200)
    expect(viewerRead.data?.["canManage"]).toBe(false)

    const viewerWrite = await apiRequest("/api/events/evt-1/logistics", {
      method: "POST",
      token: "tok-evt-viewer",
      body: {
        itemName: "Unauthorized Mic",
        category: "AV & Sound",
        requiredQty: 2,
      },
    })
    expect(viewerWrite.status).toBe(403)

    const createRes = await apiRequest("/api/events/evt-1/logistics", {
      method: "POST",
      token: "tok-log-head",
      body: {
        itemName: "HDMI Cables",
        category: "Cables & Power",
        requiredQty: 10,
        securedQty: 4,
        unitLabel: "pcs",
        status: "ORDERED",
        estimatedUnitCostInr: 350,
        assignedRoomId: "room-301",
      },
    })
    expect(createRes.status).toBe(201)
    expect(createRes.data?.["summary"]).toMatchObject({
      totalItems: 1,
      totalRequiredQty: 10,
      totalSecuredQty: 4,
      totalEstimatedCostInr: 3500,
    })

    const previewRes = await apiRequest(
      "/api/events/evt-1/logistics/import/preview",
      {
        method: "POST",
        token: "tok-log-head",
        body: {
          csvText: [
            "itemName,category,requiredQty,securedQty,unitLabel,status,roomCode",
            "Extension Cord,Cables & Power,6,6,pcs,READY,301",
            ",General,0,0,pcs,BAD_STATUS,",
          ].join("\n"),
        },
      },
    )
    expect(previewRes.status).toBe(200)
    expect(previewRes.data?.["summary"]).toEqual({
      totalRows: 2,
      validCount: 1,
      invalidCount: 1,
    })

    const commitRes = await apiRequest(
      "/api/events/evt-1/logistics/import/commit",
      {
        method: "POST",
        token: "tok-log-head",
        body: {
          csvText: [
            "itemName,category,requiredQty,securedQty,unitLabel,status,roomCode",
            "Extension Cord,Cables & Power,6,6,pcs,READY,301",
          ].join("\n"),
        },
      },
    )
    expect(commitRes.status).toBe(201)
    expect(commitRes.data?.["createdCount"]).toBe(1)

    const csvRes = await fetch(
      `${baseUrl}/api/events/evt-1/logistics/export.csv`,
      {
        headers: {
          Cookie: `${SESSION_COOKIE_NAME}=tok-evt-viewer`,
        },
      },
    )
    expect(csvRes.status).toBe(200)
    const csvText = await csvRes.text()
    expect(csvText).toContain("itemName,category,requiredQty,securedQty")
    expect(csvText).toContain("HDMI Cables")
    expect(csvText).toContain("Extension Cord")
  })

  it("returns actionable 409 instead of 500 when stored Gmail OAuth tokens cannot be decrypted", async () => {
    testState.sessions.set(
      "tok-mailer-admin",
      makeUser({ id: "u-mail-admin", baseRole: BaseRole.SUPER_ADMIN }),
    )
    testState.mailSetting = {
      id: "default",
      provider: "GMAIL_OAUTH",
      senderName: "Algonauts Programming Club",
      senderEmail: "algonautscp@gmail.com",
      replyToEmail: null,
      apiKeyEnc: null,
      gmailAccountEmail: "algonautscp@gmail.com",
      gmailRefreshTokenEnc: "v1:00112233445566778899aabb:00112233445566778899aabbccddeeff:deadbeef",
      gmailAccessTokenEnc: "v1:00112233445566778899aabb:00112233445566778899aabbccddeeff:deadbeef",
      gmailAccessTokenExpiresAt: new Date(Date.now() + 60_000),
      autoSendFormPasses: true,
      updatedAt: new Date(),
    }

    const res = await apiRequest("/api/mail/test", {
      method: "POST",
      token: "tok-mailer-admin",
      body: {
        toEmail: "algonautscp@gmail.com",
        subject: "Test",
        bodyMarkdown: "Hello team",
      },
    })
    expect(res.status).toBe(409)
    expect(String(res.data?.["error"] ?? "")).toContain("Disconnect Gmail")
  })

  it("exposes starter mail templates and supports Slack templates CRUD with RBAC", async () => {
    testState.sessions.set(
      "tok-mail-view",
      makeUser({
        id: "u-mail-view",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:mail"],
      }),
    )
    testState.sessions.set(
      "tok-slack-view",
      makeUser({
        id: "u-slack-view",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:slack"],
      }),
    )
    testState.sessions.set(
      "tok-slack-broadcaster",
      makeUser({
        id: "u-slack-bc",
        baseRole: BaseRole.MEMBER,
        permissions: ["view:slack", "slack:broadcast"],
      }),
    )

    const mailRes = await apiRequest("/api/mail", { token: "tok-mail-view" })
    expect(mailRes.status).toBe(200)
    const mailTemplates = mailRes.data?.["templates"] as Array<{ id: string }>
    expect(mailTemplates.length).toBeGreaterThanOrEqual(10)
    expect(mailTemplates.some((t) => t.id === "builtin:platform-onboarding")).toBe(
      true,
    )

    const slackViewRes = await apiRequest("/api/slack/templates", {
      token: "tok-slack-view",
    })
    expect(slackViewRes.status).toBe(200)
    const initialSlackTemplates = slackViewRes.data?.["templates"] as Array<{
      id: string
    }>
    expect(initialSlackTemplates.length).toBeGreaterThanOrEqual(9)
    expect(
      initialSlackTemplates.some((t) => t.id === "builtin:slack-onboarding"),
    ).toBe(true)

    const viewerCreate = await apiRequest("/api/slack/templates", {
      method: "POST",
      token: "tok-slack-view",
      body: {
        name: "Unauthorized",
        title: "Nope",
        message: "Should fail",
      },
    })
    expect(viewerCreate.status).toBe(403)

    const createdRes = await apiRequest("/api/slack/templates", {
      method: "POST",
      token: "tok-slack-broadcaster",
      body: {
        name: "Hackathon Kickoff",
        title: "🚀 Hackathon Opening Ceremony",
        message: "Report to the Auditorium by 9:30 AM!",
        linkUrl: "https://algonauts-os.onrender.com",
      },
    })
    expect(createdRes.status).toBe(201)
    const updatedList = createdRes.data?.["templates"] as Array<{
      id: string
      isBuiltIn: boolean
      name: string
    }>
    const customTpl = updatedList.find((t) => !t.isBuiltIn)
    expect(customTpl?.name).toBe("Hackathon Kickoff")

    const delBuiltin = await apiRequest(
      "/api/slack/templates/builtin:slack-onboarding",
      {
        method: "DELETE",
        token: "tok-slack-broadcaster",
      },
    )
    expect(delBuiltin.status).toBe(400)

    const delCustom = await apiRequest(`/api/slack/templates/${customTpl!.id}`, {
      method: "DELETE",
      token: "tok-slack-broadcaster",
    })
    expect(delCustom.status).toBe(200)
  })
})
