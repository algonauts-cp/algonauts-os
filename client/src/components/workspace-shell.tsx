import { useState } from "react"
import {
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react"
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
import { type AuthUser, type BaseRole } from "@/lib/api"

function formatRoleLabel(role: BaseRole): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "Super Admin"
    case "PRESIDENT":
      return "President"
    case "COORDINATOR":
      return "Coordinator"
    case "MEMBER":
      return "Member"
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return "A"
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase()
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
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
  onLogout,
}: {
  user: AuthUser
  onLogout: () => Promise<void>
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)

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
          <button
            type="button"
            className={`flex w-full items-center gap-2.5 rounded-lg bg-sidebar-accent px-2.5 py-2 text-sm font-medium text-sidebar-accent-foreground ${
              sidebarCollapsed ? "justify-center" : ""
            }`}
          >
            <LayoutDashboard className="size-4 shrink-0" />
            {!sidebarCollapsed && <span>Overview</span>}
          </button>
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
              <span className="text-sm font-medium">Overview</span>
            </div>

            <div className="flex items-center gap-2.5">
              <Badge variant="outline" className="hidden sm:inline-flex font-mono">
                {roleLabel}
              </Badge>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 sm:p-8">
          <div className="mx-auto max-w-5xl space-y-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                  Authenticated Session
                </p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                  Welcome back, {firstName}
                </h1>
              </div>

              <div className="flex items-center gap-2">
                <Badge
                  variant={user.isAdmin ? "default" : "secondary"}
                  className="font-mono"
                >
                  {user.isAdmin ? "Admin Access" : "Member Access"}
                </Badge>
                <Badge variant="outline" className="font-mono">
                  {roleLabel}
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="border-b border-border/70 pb-4">
                  <CardTitle className="flex items-center gap-2 text-sm font-medium">
                    <UserCheck className="size-4 text-muted-foreground" />
                    Account & Access
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Verified Google identity bound to your provisioned club
                    record.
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
                  <div className="flex items-center justify-between px-4 py-3 text-sm">
                    <span className="text-muted-foreground">Privileges</span>
                    <span className="flex items-center gap-1.5 font-mono text-xs">
                      <ShieldCheck className="size-3.5 text-muted-foreground" />
                      {user.isAdmin ? "Full club admin" : "Standard member"}
                    </span>
                  </div>
                  {user.allowPersonalEmail && (
                    <div className="flex items-center justify-between px-4 py-3 text-sm">
                      <span className="text-muted-foreground">
                        Domain Policy
                      </span>
                      <Badge variant="secondary" className="font-mono text-xs">
                        Creator override
                      </Badge>
                    </div>
                  )}
                  <div className="flex items-center justify-between px-4 py-3 text-sm">
                    <span className="text-muted-foreground">Last Sign-In</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatDateTime(user.lastLoginAt)}
                    </span>
                  </div>
                </CardContent>
              </Card>

              <SystemHealthCard />
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
