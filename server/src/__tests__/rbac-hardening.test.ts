import type http from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { BaseRole } from "../generated/prisma/client.js"
import type { AuthUser } from "../modules/auth/auth.service.js"
import {
  actorCanAccessWorkspace,
  PERMISSION_CATALOG,
  resolveEffectivePermissions,
} from "../modules/roles/permissions.js"

const testState = vi.hoisted(() => ({
  sessions: new Map<string, AuthUser>(),
  inventoryItems: [] as unknown[],
  aiSetting: null as {
    id: string
    enabled: boolean
    modelName: string
    apiKeyEnc: string | null
    updatedBy: { id: string; name: string; email: string } | null
    updatedAt: Date
  } | null,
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
      event: {
        findMany: vi.fn(async () => []),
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
  const isAdmin =
    overrides.isAdmin ??
    (baseRole === BaseRole.SUPER_ADMIN ||
      baseRole === BaseRole.PRESIDENT ||
      baseRole === BaseRole.COORDINATOR)
  const permissions =
    overrides.permissions ??
    resolveEffectivePermissions(baseRole, [])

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
    testState.aiSetting = null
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
      makeUser({ id: "u-c", baseRole: BaseRole.COORDINATOR }),
    )
    testState.sessions.set(
      "tok-pres",
      makeUser({ id: "u-p", baseRole: BaseRole.PRESIDENT }),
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
        baseRole: BaseRole.PRESIDENT,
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

  it("allows only SUPER_ADMIN to create roles granting members:manage and roles:manage", async () => {
    testState.sessions.set(
      "tok-coord",
      makeUser({ id: "u-coord", baseRole: BaseRole.COORDINATOR }),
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

    const coordAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-coord",
      body: {
        name: "Vice President",
        permissions: ["members:manage", "roles:manage", "view:members"],
      },
    })
    expect(coordAttempt.status).toBe(403)

    const superAttempt = await apiRequest("/api/roles", {
      method: "POST",
      token: "tok-super",
      body: {
        name: "Vice President",
        permissions: ["members:manage", "roles:manage", "view:members"],
      },
    })
    expect(superAttempt.status).toBe(201)
    expect(superAttempt.data?.["role"]).toMatchObject({
      name: "Vice President",
      permissions: expect.arrayContaining([
        "members:manage",
        "roles:manage",
        "view:members",
      ]),
    })

    const vpEscalateBaseRole = await apiRequest("/api/members", {
      method: "POST",
      token: "tok-vp",
      body: {
        name: "Escalation Attempt",
        email: "escalate@adypu.edu.in",
        baseRole: "PRESIDENT",
      },
    })
    expect(vpEscalateBaseRole.status).toBe(403)
  })
})
