import { type AuthUser, type BaseRole } from "@/lib/api"

export const WORKSPACE_PERMISSIONS = {
  members: ["view:members", "members:manage"],
  departments: ["view:departments", "team:manage_members"],
  meetings: ["view:meetings", "meetings:schedule"],
  events: [
    "view:events",
    "events:create",
    "events:manage_roles",
    "tasks:manage",
    "docs:approve_lock",
  ],
  forms: ["view:forms", "forms:manage", "events:create"],
  logistics: ["view:logistics", "logistics:manage"],
  finance: ["view:finance", "finance:manage"],
  slack: ["view:slack", "slack:broadcast"],
  mail: ["view:mail", "mail:send"],
  insights: ["view:insights"],
} as const

export type RestrictedWorkspaceKey = keyof typeof WORKSPACE_PERMISSIONS

export function canAccessWorkspace(
  user: AuthUser,
  workspace: RestrictedWorkspaceKey,
): boolean {
  if (user.isAdmin) {
    return true
  }
  const allowed: readonly string[] = WORKSPACE_PERMISSIONS[workspace]
  return allowed.some((perm) => user.permissions.includes(perm))
}

const PING_PERMISSIONS = [
  "team:manage_members",
  "academy:manage_contests",
  "events:create",
  "events:manage_roles",
  "forms:manage",
  "tasks:manage",
  "docs:approve_lock",
  "logistics:manage",
  "meetings:schedule",
  "slack:broadcast",
  "mail:send",
  "finance:manage",
]

export function canSendSlackPing(user: AuthUser): boolean {
  return (
    user.isAdmin ||
    PING_PERMISSIONS.some((perm) => user.permissions.includes(perm))
  )
}

export function formatRoleLabel(role: BaseRole): string {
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

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return "A"
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase()
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}
