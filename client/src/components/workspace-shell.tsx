import { lazy, Suspense, useEffect, useState } from "react"
import {
  Building2,
  Calendar,
  ClipboardList,
  Code2,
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
  Receipt,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  UserCheck,
  UserCog,
  Users,
  Award,
  X,
} from "lucide-react"
import { ActionInboxMenu } from "@/components/action-inbox-menu"
import { AlgonautsLogo } from "@/components/algonauts-logo"
import {
  CommandPalette,
  type CommandRouteItem,
} from "@/components/command-palette"
import { ErrorBoundary } from "@/components/error-boundary"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  BentoStatCard,
  LivePulseDot,
  PageHeader,
} from "@/components/ui/page-header"
import {
  type ActionInboxItem,
  type AuthUser,
  type MemberRecord,
} from "@/lib/api"
import {
  canAccessWorkspace,
  canSendSlackPing,
  formatRoleLabel,
  getInitials,
} from "@/lib/roles"

const AuditLogsView = lazy(() =>
  import("@/components/audit-logs-view").then((m) => ({
    default: m.AuditLogsView,
  })),
)
const DepartmentsView = lazy(() =>
  import("@/components/departments-view").then((m) => ({
    default: m.DepartmentsView,
  })),
)
const EventsView = lazy(() =>
  import("@/components/events-view").then((m) => ({ default: m.EventsView })),
)
const FinanceView = lazy(() =>
  import("@/components/finance-view").then((m) => ({
    default: m.FinanceView,
  })),
)
const FormsView = lazy(() =>
  import("@/components/forms-view").then((m) => ({ default: m.FormsView })),
)
const InsightsView = lazy(() =>
  import("@/components/insights-view").then((m) => ({
    default: m.InsightsView,
  })),
)
const LogisticsView = lazy(() =>
  import("@/components/logistics-view").then((m) => ({
    default: m.LogisticsView,
  })),
)
const MailerView = lazy(() =>
  import("@/components/mailer-view").then((m) => ({ default: m.MailerView })),
)
const MeetingsView = lazy(() =>
  import("@/components/meetings-view").then((m) => ({
    default: m.MeetingsView,
  })),
)
const MemberEventsView = lazy(() =>
  import("@/components/member-events-view").then((m) => ({
    default: m.MemberEventsView,
  })),
)
const MemberPassesOverviewCard = lazy(() =>
  import("@/components/member-events-view").then((m) => ({
    default: m.MemberPassesOverviewCard,
  })),
)
const MyCertificatesView = lazy(() =>
  import("@/components/my-certificates-view").then((m) => ({
    default: m.MyCertificatesView,
  })),
)
const MyReimbursementsView = lazy(() =>
  import("@/components/my-reimbursements-view").then((m) => ({
    default: m.MyReimbursementsView,
  })),
)
const MembersView = lazy(() =>
  import("@/components/members-view").then((m) => ({
    default: m.MembersView,
  })),
)
const MyWorkflowTasksCard = lazy(() =>
  import("@/components/my-workflow-tasks-card").then((m) => ({
    default: m.MyWorkflowTasksCard,
  })),
)
const ProfileView = lazy(() =>
  import("@/components/profile-view").then((m) => ({
    default: m.ProfileView,
  })),
)
const RolesView = lazy(() =>
  import("@/components/roles-view").then((m) => ({ default: m.RolesView })),
)
const SlackView = lazy(() =>
  import("@/components/slack-view").then((m) => ({ default: m.SlackView })),
)
const SystemHealthCard = lazy(() =>
  import("@/components/system-health-card").then((m) => ({
    default: m.SystemHealthCard,
  })),
)

function ModuleLoadingFallback({
  label = "Loading workspace module...",
}: {
  label?: string
}) {
  return (
    <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-border/60 bg-card/40 font-mono text-xs text-muted-foreground">
      {label}
    </div>
  )
}

type WorkspaceTab =
  | "overview"
  | "member-events"
  | "my-certificates"
  | "my-claims"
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
  | "logistics"
  | "workflow"
  | "assets"
  | "roster"
  | "execution"

const VALID_TABS: readonly WorkspaceTab[] = [
  "overview",
  "member-events",
  "my-certificates",
  "my-claims",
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
  "logistics",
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
  group: "Core" | "Operations"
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
  onOpenAcademyPortal,
  onLogout,
}: {
  user: AuthUser
  onUserSynced: (member: MemberRecord) => void
  onRefreshCurrentUser: () => Promise<void>
  onOpenAcademyPortal: () => void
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
  const [commandOpen, setCommandOpen] = useState(false)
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

  useEffect(() => {
    if (!mobileMenuOpen) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [mobileMenuOpen])

  useEffect(() => {
    const onPopState = () => {
      const next = readInitialRouteState()
      setActiveTab(next.tab)
      setEventsRoute((prev) => {
        if (prev.eventId === next.eventId && prev.subtab === next.subtab) {
          return prev
        }
        return {
          eventId: next.eventId,
          subtab: next.subtab,
          seq: prev.seq + 1,
        }
      })
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

  const navigateToTab = (tab: WorkspaceTab) => {
    if (tab === "academy") {
      onOpenAcademyPortal()
      return
    }
    setActiveTab(tab)
    if (typeof window !== "undefined") {
      const nextUrl = buildSearchUrl({
        tab,
        eventId: tab === "events" ? eventsRoute.eventId : null,
        subtab: tab === "events" ? eventsRoute.subtab : null,
      })
      const currentUrl = window.location.search || window.location.pathname
      if (currentUrl !== nextUrl) {
        window.history.pushState({}, "", nextUrl)
      }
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
        const nextUrl = buildSearchUrl({
          tab: "events",
          eventId: nextEventId,
          subtab: nextSubtab,
        })
        const currentUrl = window.location.search || window.location.pathname
        if (currentUrl !== nextUrl) {
          window.history.pushState({}, "", nextUrl)
        }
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
  const canViewSlack =
    canAccessWorkspace(user, "slack") || canSendSlackPing(user)
  const canAccessMailer = canAccessWorkspace(user, "mail")
  const canViewInsights = canAccessWorkspace(user, "insights")
  const canManageRoles =
    user.isAdmin || user.permissions.includes("roles:manage")
  const canViewAudit = user.isAdmin || user.permissions.includes("audit:view")

  const navItems: NavItem[] = [
    {
      id: "overview",
      label: "Overview",
      group: "Core",
      icon: LayoutDashboard,
      visible: true,
    },
    {
      id: "member-events",
      label: "Events & Passes",
      group: "Core",
      icon: Ticket,
      visible: true,
    },
    {
      id: "my-certificates",
      label: "Certificates",
      group: "Core",
      icon: Award,
      visible: true,
    },
    {
      id: "my-claims",
      label: "Reimbursements",
      group: "Core",
      icon: Receipt,
      visible: true,
    },
    {
      id: "academy",
      label: "Academy",
      group: "Core",
      icon: Trophy,
      visible: true,
    },
    {
      id: "meetings",
      label: "Meetings",
      group: "Core",
      icon: Calendar,
      visible: canViewMeetings,
    },
    {
      id: "insights",
      label: "AI Insights",
      group: "Core",
      icon: Sparkles,
      visible: canViewInsights,
    },
    {
      id: "profile",
      label: "My Profile",
      group: "Core",
      icon: UserCog,
      visible: true,
    },
    {
      id: "members",
      label: "Members",
      group: "Operations",
      icon: Users,
      visible: canViewMembers,
    },
    {
      id: "departments",
      label: "Departments",
      group: "Operations",
      icon: Building2,
      visible: canViewDepartments,
    },
    {
      id: "events",
      label: "Events",
      group: "Operations",
      icon: Layers,
      visible: canViewEvents,
    },
    {
      id: "forms",
      label: "Forms",
      group: "Operations",
      icon: ClipboardList,
      visible: canViewForms,
    },
    {
      id: "logistics",
      label: "Store & Vendors",
      group: "Operations",
      icon: Package,
      visible: canViewLogistics,
    },
    {
      id: "finance",
      label: "Finance",
      group: "Operations",
      icon: IndianRupee,
      visible: canViewFinance,
    },
    {
      id: "slack",
      label: "Slack Hub",
      group: "Operations",
      icon: Hash,
      visible: canViewSlack,
    },
    {
      id: "mail",
      label: "Club Mailer",
      group: "Operations",
      icon: Mail,
      visible: canAccessMailer,
    },
    {
      id: "roles",
      label: "Roles & Permissions",
      group: "Operations",
      icon: ShieldCheck,
      visible: canManageRoles,
    },
    {
      id: "audit",
      label: "Audit Log",
      group: "Operations",
      icon: ScrollText,
      visible: canViewAudit,
    },
  ]

  const visibleNavItems = navItems.filter((item) => item.visible)
  const coreNavItems = visibleNavItems.filter((item) => item.group === "Core")
  const operationsNavItems = visibleNavItems.filter(
    (item) => item.group === "Operations",
  )

  const commandItems: CommandRouteItem[] = visibleNavItems.map((item) => ({
    id: item.id,
    label: item.label,
    group: item.group,
    icon: item.icon,
  }))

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

  const linkedHandleCount = [
    user.cfHandle,
    user.leetcodeHandle,
    user.codechefHandle,
    user.githubHandle,
    user.linkedinUrl,
  ].filter(Boolean).length

  const renderNavSection = ({
    label,
    items,
    collapsed,
  }: {
    label: string
    items: NavItem[]
    collapsed: boolean
  }) => {
    if (items.length === 0) {
      return null
    }

    return (
      <div className="space-y-1">
        {!collapsed && (
          <p className="px-2.5 pb-1 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground/80">
            {label}
          </p>
        )}
        <div className="space-y-0.5">
          {items.map((item) => {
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
                title={collapsed ? item.label : undefined}
                className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-all ${
                  isActive
                    ? "border border-border/80 bg-sidebar-accent font-medium text-sidebar-accent-foreground shadow-xs dark:border-white/[0.1]"
                    : "border border-transparent text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                } ${collapsed ? "justify-center" : ""}`}
              >
                <Icon
                  className={`size-4 shrink-0 transition-colors ${
                    isActive
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-muted-foreground group-hover:text-sidebar-foreground"
                  }`}
                />
                {!collapsed && (
                  <span className="flex flex-1 items-center justify-between gap-2 truncate">
                    <span className="truncate">{item.label}</span>
                    {item.id === "academy" && (
                      <span className="rounded border border-border/80 bg-background/70 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
                        PORTAL
                      </span>
                    )}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const renderSidebarContent = ({
    collapsed,
    showMobileClose = false,
  }: {
    collapsed: boolean
    showMobileClose?: boolean
  }) => (
    <div className="flex h-full flex-col justify-between bg-sidebar text-sidebar-foreground">
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className={`flex h-14 shrink-0 items-center border-b border-sidebar-border px-3 ${
            collapsed ? "justify-center" : "justify-between"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlgonautsLogo size="sm" />
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight">
                  Algonauts OS
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={
                sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              className="hidden md:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="size-4" />
              ) : (
                <PanelLeftClose className="size-4" />
              )}
            </Button>

            {showMobileClose && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="md:hidden"
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto p-3">
          {renderNavSection({
            label: "Core",
            items: coreNavItems,
            collapsed,
          })}
          {renderNavSection({
            label: "Operations",
            items: operationsNavItems,
            collapsed,
          })}
        </nav>
      </div>

      <div className="shrink-0 space-y-2.5 border-t border-sidebar-border p-3">
        <div
          className={`flex items-center gap-2.5 rounded-lg border border-sidebar-border/80 bg-card/60 p-2 ${
            collapsed ? "justify-center" : ""
          }`}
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

          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium">{user.name}</p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">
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
          className={`w-full gap-1.5 font-mono text-xs ${collapsed ? "px-0" : ""}`}
          title="Sign out"
        >
          <LogOut className="size-3.5 shrink-0" />
          {!collapsed && (
            <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
          )}
        </Button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside
        className={`print-hidden hidden shrink-0 border-r border-sidebar-border transition-[width] duration-150 md:block ${
          sidebarCollapsed ? "w-16" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen">
          {renderSidebarContent({ collapsed: sidebarCollapsed })}
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="print-hidden fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-sidebar-border bg-sidebar">
            {renderSidebarContent({
              collapsed: false,
              showMobileClose: true,
            })}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print-hidden sticky top-0 z-10 border-b border-border/80 bg-background/85 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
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
              <AlgonautsLogo size="xs" className="md:hidden" />
              <span className="truncate font-mono text-xs text-muted-foreground">
                Algonauts OS
              </span>
              <span className="text-border">/</span>
              <span className="truncate text-sm font-medium">
                {activeNavLabel}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCommandOpen(true)}
                className="hidden h-8 gap-2 px-2.5 text-xs text-muted-foreground sm:inline-flex"
              >
                <Search className="size-3.5" />
                <span>Jump to...</span>
                <kbd className="rounded border border-border bg-muted/60 px-1 py-0.2 font-mono text-[10px]">
                  ⌘K
                </kbd>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => setCommandOpen(true)}
                aria-label="Open quick jump command palette"
                className="sm:hidden"
              >
                <Search className="size-3.5" />
              </Button>

              <ActionInboxMenu onNavigate={navigateFromInbox} />

              <Badge
                variant={user.isAdmin ? "emerald" : "outline"}
                className="hidden sm:inline-flex gap-1.5 font-mono text-[11px]"
              >
                {user.isAdmin && <LivePulseDot />}
                <span>{roleLabel}</span>
              </Badge>

              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8">
          <div className="mx-auto max-w-6xl">
            {effectiveTab === "overview" && (
              <div className="space-y-6">
                <PageHeader
                  eyebrow="Authenticated Session"
                  liveDot
                  meta="NST-ADYPU WORKSPACE"
                  title={`Welcome back, ${firstName}`}
                  description="Role-scoped operational telemetry, competitive programming readiness, and assigned deliverables."
                  actions={
                    <>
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
                        onClick={() => navigateToTab("member-events")}
                      >
                        Events &amp; Passes
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigateToTab("my-certificates")}
                      >
                        Certificates
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigateToTab("my-claims")}
                      >
                        Reimbursements
                      </Button>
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
                        size="sm"
                        onClick={() => navigateToTab("profile")}
                      >
                        Edit Handles
                      </Button>
                    </>
                  }
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <BentoStatCard
                    label="Base Clearance"
                    sublabel="Primary RBAC tier"
                    value={roleLabel}
                    badge={user.isAdmin ? "Admin" : "Scoped"}
                    badgeVariant={user.isAdmin ? "emerald" : "outline"}
                    icon={<ShieldCheck className="size-4" />}
                    footer={
                      user.isAdmin
                        ? "Full club admin privileges"
                        : `${user.permissions.length} granted permission(s)`
                    }
                  />
                  <BentoStatCard
                    label="Custom Roles"
                    sublabel="Delegated access sets"
                    value={user.roles.length}
                    badge={user.roles[0]?.name ?? "Base only"}
                    badgeVariant={user.roles.length > 0 ? "indigo" : "outline"}
                    icon={<Layers className="size-4" />}
                    footer={
                      user.roles.length > 0
                        ? user.roles.map((r) => r.name).join(" · ")
                        : "Standard base role tier"
                    }
                  />
                  <BentoStatCard
                    label="Department Wings"
                    sublabel="Assigned club teams"
                    value={user.departments.length}
                    badge={
                      user.departments.some((d) => d.role === "IN_CHARGE")
                        ? "In-charge"
                        : user.departments.length > 0
                          ? "Member"
                          : "None"
                    }
                    badgeVariant={
                      user.departments.length > 0 ? "emerald" : "outline"
                    }
                    icon={<Building2 className="size-4" />}
                    footer={
                      user.departments.length > 0
                        ? user.departments.map((d) => d.name).join(" · ")
                        : "No squad assignment yet"
                    }
                  />
                  <BentoStatCard
                    label="Linked Handles"
                    sublabel="Coding & dev profiles"
                    value={`${linkedHandleCount} / 5`}
                    badge={linkedHandleCount > 0 ? "Synced" : "Setup"}
                    badgeVariant={linkedHandleCount > 0 ? "emerald" : "amber"}
                    icon={<Code2 className="size-4" />}
                    footer="CF · LeetCode · CodeChef · GitHub"
                  />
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
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="flex items-center gap-2 text-sm font-medium">
                          <UserCheck className="size-4 text-emerald-500" />
                          Account &amp; Access Credentials
                        </CardTitle>
                        <Badge
                          variant="emerald"
                          className="font-mono text-[10px]"
                        >
                          ACTIVE SESSION
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        Verified Google identity, assigned roles, and effective
                        permissions.
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="divide-y divide-border/70 px-0">
                      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                        <span className="text-muted-foreground">Name</span>
                        <span className="font-medium">{user.name}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                        <span className="text-muted-foreground">Email</span>
                        <span className="truncate font-mono text-xs">
                          {user.email}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                        <span className="text-muted-foreground">Base Role</span>
                        <Badge
                          variant={user.isAdmin ? "emerald" : "outline"}
                          className="font-mono text-[11px]"
                        >
                          {roleLabel}
                        </Badge>
                      </div>
                      <div className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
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
                      <div className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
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
                      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                        <span className="text-muted-foreground">
                          Privileges
                        </span>
                        <span className="flex items-center gap-1.5 font-mono text-xs">
                          <ShieldCheck className="size-3.5 text-emerald-500" />
                          {user.isAdmin
                            ? "Full club admin"
                            : `${user.permissions.length} granted permission(s)`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                        <span className="text-muted-foreground">
                          Last Sign-In
                        </span>
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          {formatDateTime(user.lastLoginAt)}
                        </span>
                      </div>
                    </CardContent>

                    <CardFooter className="justify-between py-3 font-mono text-[11px] text-muted-foreground">
                      <span>Verified institutional directory</span>
                      <span>session active</span>
                    </CardFooter>
                  </Card>

                  {isSuperAdmin && (
                    <ErrorBoundary compact>
                      <Suspense
                        fallback={
                          <ModuleLoadingFallback label="Loading system health..." />
                        }
                      >
                        <SystemHealthCard />
                      </Suspense>
                    </ErrorBoundary>
                  )}
                </div>

                <ErrorBoundary compact>
                  <Suspense fallback={null}>
                    <MemberPassesOverviewCard
                      onOpenEventsPortal={() => navigateToTab("member-events")}
                    />
                  </Suspense>
                </ErrorBoundary>

                {canViewEvents && (
                  <ErrorBoundary compact>
                    <Suspense fallback={null}>
                      <MyWorkflowTasksCard
                        onOpenEvents={() => navigateToTab("events")}
                      />
                    </Suspense>
                  </ErrorBoundary>
                )}
              </div>
            )}

            {effectiveTab !== "overview" && (
              <ErrorBoundary compact>
                <Suspense fallback={<ModuleLoadingFallback />}>
                  {effectiveTab === "member-events" && <MemberEventsView />}

                  {effectiveTab === "my-certificates" && <MyCertificatesView />}

                  {effectiveTab === "my-claims" && <MyReimbursementsView />}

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
                    <MailerView
                      actor={user}
                      initialBanner={initialRoute.banner}
                    />
                  )}

                  {effectiveTab === "insights" && canViewInsights && (
                    <InsightsView />
                  )}

                  {effectiveTab === "roles" && canManageRoles && (
                    <RolesView
                      actor={user}
                      onRolesChanged={onRefreshCurrentUser}
                    />
                  )}

                  {effectiveTab === "audit" && canViewAudit && (
                    <AuditLogsView />
                  )}

                  {effectiveTab === "profile" && (
                    <ProfileView user={user} onProfileUpdated={onUserSynced} />
                  )}
                </Suspense>
              </ErrorBoundary>
            )}
          </div>
        </main>
      </div>

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        items={commandItems}
        activeId={effectiveTab}
        onSelectTab={(id) => navigateToTab(id as WorkspaceTab)}
      />
    </div>
  )
}
