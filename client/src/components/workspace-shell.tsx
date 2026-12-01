import { useEffect, useState } from "react"
import {
  Building2,
  Calendar,
  ClipboardList,
  Hash,
  IndianRupee,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
  UserCog,
  Users,
  X,
} from "lucide-react"
import { ActionInboxMenu } from "@/components/action-inbox-menu"
import { AcademyView } from "@/components/academy-view"
import { AuditLogsView } from "@/components/audit-logs-view"
import { DepartmentsView } from "@/components/departments-view"
import { EventsView } from "@/components/events-view"
import { FinanceView } from "@/components/finance-view"
import { FormsView } from "@/components/forms-view"
import { InsightsView } from "@/components/insights-view"
import { LogisticsView } from "@/components/logistics-view"
import { MailerView } from "@/components/mailer-view"
import { MeetingsView } from "@/components/meetings-view"
import { MembersView } from "@/components/members-view"
import { MyWorkflowTasksCard } from "@/components/my-workflow-tasks-card"
import { ProfileView } from "@/components/profile-view"
import { RolesView } from "@/components/roles-view"
import { SlackView } from "@/components/slack-view"
import { SystemHealthCard } from "@/components/system-health-card"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  type ActionInboxItem,
  type AuthUser,
  type MemberRecord,
} from "@/lib/api"
import { canAccessWorkspace, formatRoleLabel, getInitials } from "@/lib/roles"

type WorkspaceTab =
  | "overview"
  | "members"
  | "departments"
  | "meetings"
  | "academy"
  | "events"
  | "forms"
  | "logistics"
  | "finance"
  | "slack"
  | "mail"
  | "insights"
  | "roles"
  | "audit"
  | "profile"

type EventSubTab =
  | "floor-map"
  | "workflow"
  | "assets"
  | "roster"
  | "execution"

const VALID_TABS: readonly WorkspaceTab[] = [
  "overview",
  "members",
  "departments",
  "meetings",
  "academy",
  "events",
  "forms",
  "logistics",
  "finance",
  "slack",
  "mail",
  "insights",
  "roles",
  "audit",
  "profile",
]

const VALID_EVENT_SUBTABS: readonly EventSubTab[] = [
  "floor-map",
  "workflow",
  "assets",
  "roster",
  "execution",
]

interface InitialRouteState {
  tab: WorkspaceTab
  eventId: string | null
  subtab: EventSubTab
  hadOAuthParams: boolean
  banner: { type: "success" | "error"; message: string } | null
}

function buildSearchUrl(params: {
  tab: WorkspaceTab
  eventId?: string | null
  subtab?: EventSubTab | null
}): string {
  const qs = new URLSearchParams()
  if (params.tab !== "overview") {
    qs.set("tab", params.tab)
  }
  if (params.tab === "events") {
    if (params.eventId) {
      qs.set("eventId", params.eventId)
    }
    if (params.subtab && params.subtab !== "floor-map") {
      qs.set("subtab", params.subtab)
    }
  }
  const encoded = qs.toString()
  return encoded ? `?${encoded}` : window.location.pathname
}

function readInitialRouteState(): InitialRouteState {
  if (typeof window === "undefined") {
    return {
      tab: "overview",
      eventId: null,
      subtab: "floor-map",
      hadOAuthParams: false,
      banner: null,
    }
  }
  const params = new URLSearchParams(window.location.search)
  const rawTab = params.get("tab")
  const rawEventId = params.get("eventId")?.trim() || null
  const rawSubtab = params.get("subtab")
  const googleSync = params.get("googleSync")
  const gmailSync = params.get("gmailSync")
  const account = params.get("account")
  const reason = params.get("reason")

  const tab = VALID_TABS.includes(rawTab as WorkspaceTab)
    ? (rawTab as WorkspaceTab)
    : "overview"
  const subtab = VALID_EVENT_SUBTABS.includes(rawSubtab as EventSubTab)
    ? (rawSubtab as EventSubTab)
    : "floor-map"

  let banner: InitialRouteState["banner"] = null
  if (googleSync === "connected") {
    banner = {
      type: "success",
      message: account
        ? `Connected Google Calendar as ${account}.`
        : "Connected club Google Calendar.",
    }
  } else if (googleSync === "error") {
    banner = {
      type: "error",
      message: reason
        ? `Google Calendar connection error: ${reason}`
        : "Google Calendar connection failed.",
    }
  } else if (gmailSync === "connected") {
    banner = {
      type: "success",
      message: account
        ? `Connected Gmail delivery account as ${account}.`
        : "Connected Gmail delivery account.",
    }
  } else if (gmailSync === "error") {
    banner = {
      type: "error",
      message: reason
        ? `Gmail connection error: ${reason}`
        : "Gmail connection failed.",
    }
  }

  return {
    tab,
    eventId: rawEventId,
    subtab,
    hadOAuthParams: Boolean(googleSync || gmailSync || account || reason),
    banner,
  }
}

interface NavItem {
  id: WorkspaceTab
  label: string
  icon: typeof LayoutDashboard
  visible: boolean
}

function formatDateTime(iso: string | null): string {
  if (!iso) {
    return "First session"
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return iso
  }
  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

export function WorkspaceShell({
  user,
  onUserSynced,
  onRefreshCurrentUser,
  onLogout,
}: {
  user: AuthUser
  onUserSynced: (member: MemberRecord) => void
  onRefreshCurrentUser: () => Promise<void>
  onLogout: () => Promise<void>
}) {
  const [initialRoute] = useState<InitialRouteState>(readInitialRouteState)
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialRoute.tab)
  const [eventsRoute, setEventsRoute] = useState<{
    eventId: string | null
    subtab: EventSubTab
    seq: number
  }>({
    eventId: initialRoute.eventId,
    subtab: initialRoute.subtab,
    seq: 0,
  })
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  useEffect(() => {
    if (initialRoute.hadOAuthParams && typeof window !== "undefined") {
      window.history.replaceState(
        {},
        "",
        buildSearchUrl({
          tab: initialRoute.tab,
          eventId: initialRoute.eventId,
          subtab: initialRoute.subtab,
        }),
      )
    }
  }, [initialRoute])

  const navigateToTab = (tab: WorkspaceTab) => {
    setActiveTab(tab)
    if (typeof window !== "undefined") {
      window.history.replaceState(
        {},
        "",
        buildSearchUrl({
          tab,
          eventId: tab === "events" ? eventsRoute.eventId : null,
          subtab: tab === "events" ? eventsRoute.subtab : null,
        }),
      )
    }
  }

  const navigateFromInbox = (route: ActionInboxItem["route"]) => {
    if (route.tab === "events") {
      const nextSubtab = route.subtab ?? "floor-map"
      const nextEventId = route.eventId ?? null
      setEventsRoute((prev) => ({
        eventId: nextEventId,
        subtab: nextSubtab,
        seq: prev.seq + 1,
      }))
      setActiveTab("events")
      if (typeof window !== "undefined") {
        window.history.replaceState(
          {},
          "",
          buildSearchUrl({
            tab: "events",
            eventId: nextEventId,
            subtab: nextSubtab,
          }),
        )
      }
      return
    }
    navigateToTab(route.tab)
  }

  const isSuperAdmin = user.baseRole === "SUPER_ADMIN"
  const canViewMembers = canAccessWorkspace(user, "members")
  const canViewDepartments = canAccessWorkspace(user, "departments")
  const canViewMeetings = canAccessWorkspace(user, "meetings")
  const canViewEvents = canAccessWorkspace(user, "events")
  const canViewForms = canAccessWorkspace(user, "forms")
  const canViewLogistics = canAccessWorkspace(user, "logistics")
  const canViewFinance = canAccessWorkspace(user, "finance")
  const canViewSlack = canAccessWorkspace(user, "slack")
  const canAccessMailer = canAccessWorkspace(user, "mail")
  const canViewInsights = canAccessWorkspace(user, "insights")
  const canManageRoles =
    user.isAdmin || user.permissions.includes("roles:manage")
  const canViewAudit = user.isAdmin || user.permissions.includes("audit:view")

  const navItems: NavItem[] = [
    {
      id: "overview",
      label: "Overview",
      icon: LayoutDashboard,
      visible: true,
    },
    {
      id: "members",
      label: "Members",
      icon: Users,
      visible: canViewMembers,
    },
    {
      id: "departments",
      label: "Departments",
      icon: Building2,
      visible: canViewDepartments,
    },
    {
      id: "meetings",
      label: "Meetings",
      icon: Calendar,
      visible: canViewMeetings,
    },
    {
      id: "academy",
      label: "Academy",
      icon: Trophy,
      visible: true,
    },
    {
      id: "events",
      label: "Events",
      icon: Layers,
      visible: canViewEvents,
    },
    {
      id: "forms",
      label: "Forms",
      icon: ClipboardList,
      visible: canViewForms,
    },
    {
      id: "logistics",
      label: "Store & Vendors",
      icon: Package,
      visible: canViewLogistics,
    },
    {
      id: "finance",
      label: "Finance",
      icon: IndianRupee,
      visible: canViewFinance,
    },
    {
      id: "slack",
      label: "Slack Hub",
      icon: Hash,
      visible: canViewSlack,
    },
    {
      id: "mail",
      label: "Club Mailer",
      icon: Mail,
      visible: canAccessMailer,
    },
    {
      id: "insights",
      label: "AI Insights",
      icon: Sparkles,
      visible: canViewInsights,
    },
    {
      id: "roles",
      label: "Roles & Permissions",
      icon: ShieldCheck,
      visible: canManageRoles,
    },
    {
      id: "audit",
      label: "Audit Log",
      icon: ScrollText,
      visible: canViewAudit,
    },
    { id: "profile", label: "My Profile", icon: UserCog, visible: true },
  ]

  const visibleNavItems = navItems.filter((item) => item.visible)
  const effectiveTab: WorkspaceTab = visibleNavItems.some(
    (item) => item.id === activeTab,
  )
    ? activeTab
    : "overview"

  const handleSignOut = async () => {
    setIsLoggingOut(true)
    try {
      await onLogout()
    } finally {
      setIsLoggingOut(false)
    }
  }

  const firstName = user.name.trim().split(/\s+/)[0] || user.name
  const roleLabel = formatRoleLabel(user.baseRole)
  const activeNavLabel =
    visibleNavItems.find((item) => item.id === effectiveTab)?.label ?? "Overview"

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-sidebar text-sidebar-foreground">
      <div className="space-y-4 p-3">
        <div
          className={`flex h-9 items-center ${sidebarCollapsed ? "justify-center" : "justify-between px-1.5"}`}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-foreground text-background text-xs font-semibold tracking-tight">
              A
            </div>
            {!sidebarCollapsed && (
              <span className="text-sm font-semibold tracking-tight">
                Algonauts OS
              </span>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden md:inline-flex"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="size-4" />
            ) : (
              <PanelLeftClose className="size-4" />
            )}
          </Button>
        </div>

        <nav className="space-y-1">
          {!sidebarCollapsed && (
            <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              Workspace
            </p>
          )}
          {visibleNavItems.map((item) => {
            const Icon = item.icon
            const isActive = effectiveTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigateToTab(item.id)
                  setMobileMenuOpen(false)
                }}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                  isActive
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                } ${sidebarCollapsed ? "justify-center" : ""}`}
              >
                <Icon className="size-4 shrink-0" />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            )
          })}
        </nav>
      </div>

      <div className="border-t border-sidebar-border p-3 space-y-2.5">
        <div
          className={`flex items-center gap-2.5 ${sidebarCollapsed ? "justify-center" : ""}`}
        >
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="size-8 shrink-0 rounded-full border border-border object-cover"
            />
          ) : (
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium">
              {getInitials(user.name)}
            </div>
          )}

          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium">{user.name}</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {user.email}
              </p>
            </div>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isLoggingOut}
          onClick={() => void handleSignOut()}
          className={`w-full gap-1.5 font-mono text-xs ${sidebarCollapsed ? "px-0" : ""}`}
          title="Sign out"
        >
          <LogOut className="size-3.5 shrink-0" />
          {!sidebarCollapsed && (
            <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
          )}
        </Button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <aside
        className={`hidden md:block shrink-0 border-r border-sidebar-border transition-[width] duration-150 ${
          sidebarCollapsed ? "w-16" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-background/80 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-sidebar-border bg-sidebar">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-2.5 top-3"
            >
              <X className="size-4" />
            </Button>
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 border-b border-border/80 bg-background/95 backdrop-blur-xs">
          <div className="flex h-14 items-center justify-between px-4 sm:px-6">
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="md:hidden"
              >
                <Menu className="size-4" />
              </Button>
              <span className="font-mono text-xs text-muted-foreground">
                Algonauts OS
              </span>
              <span className="text-border">/</span>
              <span className="text-sm font-medium">{activeNavLabel}</span>
            </div>

            <div className="flex items-center gap-2.5">
              <ActionInboxMenu onNavigate={navigateFromInbox} />
              <Badge
                variant="outline"
                className="hidden sm:inline-flex font-mono"
              >
                {roleLabel}
              </Badge>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 sm:p-8">
          <div className="mx-auto max-w-6xl">
            {effectiveTab === "overview" && (
              <div className="space-y-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                      Authenticated Session
                    </p>
                    <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                      Welcome back, {firstName}
                    </h1>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canViewMembers && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigateToTab("members")}
                      >
                        Open Directory
                      </Button>
                    )}
                    {canViewMeetings && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigateToTab("meetings")}
                      >
                        Meetings
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigateToTab("academy")}
                    >
                      Academy
                    </Button>
                    {canManageRoles && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigateToTab("roles")}
                      >
                        Manage Roles
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigateToTab("profile")}
                    >
                      Edit Handles
                    </Button>
                  </div>
                </div>

                <div
                  className={
                    isSuperAdmin
                      ? "grid grid-cols-1 gap-6 lg:grid-cols-2"
                      : "grid grid-cols-1 gap-6"
                  }
                >
                  <Card>
                    <CardHeader className="border-b border-border/70 pb-4">
                      <CardTitle className="flex items-center gap-2 text-sm font-medium">
                        <UserCheck className="size-4 text-muted-foreground" />
                        Account & Access
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Verified Google identity, assigned roles, and effective
                        permissions.
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="divide-y divide-border/70 px-0">
                      <div className="flex items-center justify-between px-4 py-3 text-sm">
                        <span className="text-muted-foreground">Name</span>
                        <span className="font-medium">{user.name}</span>
                      </div>
                      <div className="flex items-center justify-between px-4 py-3 text-sm">
                        <span className="text-muted-foreground">Email</span>
                        <span className="font-mono text-xs">{user.email}</span>
                      </div>
                      <div className="flex items-center justify-between px-4 py-3 text-sm">
                        <span className="text-muted-foreground">Base Role</span>
                        <Badge variant="outline" className="font-mono">
                          {roleLabel}
                        </Badge>
                      </div>
                      <div className="flex items-start justify-between gap-2 px-4 py-3 text-sm">
                        <span className="text-muted-foreground">
                          Custom Roles
                        </span>
                        <div className="flex flex-wrap justify-end gap-1">
                          {user.roles.length === 0 ? (
                            <span className="font-mono text-xs text-muted-foreground">
                              None assigned
                            </span>
                          ) : (
                            user.roles.map((role) => (
                              <Badge
                                key={role.id}
                                variant="secondary"
                                className="font-mono text-[11px]"
                              >
                                {role.name}
                              </Badge>
                            ))
                          )}
                        </div>
                      </div>
                      <div className="flex items-start justify-between gap-2 px-4 py-3 text-sm">
                        <span className="text-muted-foreground">
                          Departments
                        </span>
                        <div className="flex flex-wrap justify-end gap-1">
                          {user.departments.length === 0 ? (
                            <span className="font-mono text-xs text-muted-foreground">
                              None assigned
                            </span>
                          ) : (
                            user.departments.map((dept) => (
                              <Badge
                                key={dept.id}
                                variant="outline"
                                className="font-mono text-[11px]"
                              >
                                {dept.name} ·{" "}
                                {dept.role === "IN_CHARGE"
                                  ? "In-charge"
                                  : "Junior"}
                              </Badge>
                            ))
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between px-4 py-3 text-sm">
                        <span className="text-muted-foreground">
                          Privileges
                        </span>
                        <span className="flex items-center gap-1.5 font-mono text-xs">
                          <ShieldCheck className="size-3.5 text-muted-foreground" />
                          {user.isAdmin
                            ? "Full club admin"
                            : `${user.permissions.length} granted permission(s)`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between px-4 py-3 text-sm">
                        <span className="text-muted-foreground">
                          Last Sign-In
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {formatDateTime(user.lastLoginAt)}
                        </span>
                      </div>
                    </CardContent>
                  </Card>

                  {isSuperAdmin && <SystemHealthCard />}
                </div>

                {canViewEvents && (
                  <MyWorkflowTasksCard
                    onOpenEvents={() => navigateToTab("events")}
                  />
                )}
              </div>
            )}

            {effectiveTab === "members" && canViewMembers && (
              <MembersView
                actor={user}
                onActorSynced={onUserSynced}
                onActorRolesUpdated={onRefreshCurrentUser}
              />
            )}

            {effectiveTab === "departments" && canViewDepartments && (
              <DepartmentsView
                actor={user}
                onDepartmentsChanged={onRefreshCurrentUser}
              />
            )}

            {effectiveTab === "meetings" && canViewMeetings && (
              <MeetingsView
                actor={user}
                initialBanner={initialRoute.banner}
              />
            )}

            {effectiveTab === "academy" && <AcademyView actor={user} />}

            {effectiveTab === "events" && canViewEvents && (
              <EventsView
                key={`events-${eventsRoute.seq}`}
                actor={user}
                initialEventId={eventsRoute.eventId}
                initialDetailTab={eventsRoute.subtab}
                onSelectionSync={(evId, subtab) => {
                  setEventsRoute((prev) => ({
                    ...prev,
                    eventId: evId,
                    subtab,
                  }))
                  if (typeof window !== "undefined") {
                    window.history.replaceState(
                      {},
                      "",
                      buildSearchUrl({
                        tab: "events",
                        eventId: evId,
                        subtab,
                      }),
                    )
                  }
                }}
              />
            )}

            {effectiveTab === "forms" && canViewForms && (
              <FormsView actor={user} />
            )}

            {effectiveTab === "logistics" && canViewLogistics && (
              <LogisticsView actor={user} />
            )}

            {effectiveTab === "finance" && canViewFinance && (
              <FinanceView actor={user} />
            )}

            {effectiveTab === "slack" && canViewSlack && (
              <SlackView actor={user} />
            )}

            {effectiveTab === "mail" && canAccessMailer && (
              <MailerView actor={user} initialBanner={initialRoute.banner} />
            )}

            {effectiveTab === "insights" && canViewInsights && <InsightsView />}

            {effectiveTab === "roles" && canManageRoles && (
              <RolesView
                actor={user}
                onRolesChanged={onRefreshCurrentUser}
              />
            )}

            {effectiveTab === "audit" && canViewAudit && <AuditLogsView />}

            {effectiveTab === "profile" && (
              <ProfileView user={user} onProfileUpdated={onUserSynced} />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
