import { BaseRole } from "../../generated/prisma/enums.js"

export const PERMISSION_CATALOG = [
  {
    key: "members:manage",
    label: "Manage Members",
    category: "Administration",
    description:
      "Provision, edit, CSV bulk-import, and deactivate club member accounts.",
    adminOnly: true,
    isSensitive: true,
  },
  {
    key: "roles:manage",
    label: "Manage Roles & Permissions",
    category: "Administration",
    description:
      "Create, edit, delete custom roles and assign or revoke member roles.",
    adminOnly: true,
    isSensitive: true,
  },
  {
    key: "team:manage_members",
    label: "Scoped Team Delegation",
    category: "Delegation",
    description:
      "Immediately add or remove active members within own department or event.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "academy:manage_contests",
    label: "Manage Academy Contests & Insights",
    category: "Academy",
    description:
      "Schedule contests and view Codeforces leaderboards and growth analytics.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "events:create",
    label: "Create & Manage Events",
    category: "Events",
    description:
      "Create event workspaces, room allocation maps, and lifecycle states.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "forms:manage",
    label: "Create & Manage Forms",
    category: "Events",
    description:
      "Build event registration and club forms, publish public links, and sync check-ins.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "events:manage_roles",
    label: "Assign Temporary Event Roles",
    category: "Events",
    description:
      "Assign per-event operational roles inside events they lead.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "tasks:manage",
    label: "Manage Workflows & Tasks",
    category: "Operations",
    description:
      "Create task dependency graphs, assign owners/backups, and verify tasks.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "docs:approve_lock",
    label: "Approve & Lock Event Assets",
    category: "Operations",
    description:
      "Promote Drive staging files to print-ready final and lock event rules.",
    adminOnly: false,
    isSensitive: true,
  },
  {
    key: "logistics:manage",
    label: "Manage Store Room & Vendors",
    category: "Logistics",
    description:
      "Manage reusable club assets, checkout custody, procurement, and vendors.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "meetings:schedule",
    label: "Schedule Meetings & Google Meet",
    category: "Communication",
    description:
      "Create club meetings with auto-generated Google Meet links and reminders.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "slack:broadcast",
    label: "Broadcast Across Slack Workspaces",
    category: "Communication",
    description:
      "Broadcast announcements across Algonauts and student Year Slack workspaces.",
    adminOnly: false,
    isSensitive: true,
  },
  {
    key: "mail:send",
    label: "Send Club Emails & Blasts",
    category: "Communication",
    description:
      "Send filtered announcement blasts, test emails, and manage reusable mail templates.",
    adminOnly: false,
    isSensitive: true,
  },
  {
    key: "finance:manage",
    label: "Manage Club Budget & Reimbursements",
    category: "Governance",
    description:
      "Record sponsorships and expenses, approve member reimbursements, mark payouts, and export financial ledgers.",
    adminOnly: false,
    isSensitive: true,
  },
  {
    key: "audit:view",
    label: "View Audit Logs",
    category: "Governance",
    description:
      "Inspect chronological security, membership, and role change records.",
    adminOnly: false,
    isSensitive: false,
  },
] as const

export type PermissionDefinition = (typeof PERMISSION_CATALOG)[number]
export type PermissionKey = PermissionDefinition["key"]

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.map(
  (item) => item.key,
)

export const ASSIGNABLE_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG
  .filter((item) => !item.adminOnly)
  .map((item) => item.key)

const ASSIGNABLE_SET = new Set<string>(ASSIGNABLE_PERMISSION_KEYS)

export function isAssignablePermission(key: string): key is PermissionKey {
  return ASSIGNABLE_SET.has(key)
}

export function isTopAdminRole(role: BaseRole): boolean {
  return (
    role === BaseRole.SUPER_ADMIN ||
    role === BaseRole.PRESIDENT ||
    role === BaseRole.COORDINATOR
  )
}

export function resolveEffectivePermissions(
  baseRole: BaseRole,
  rolePermissionKeys: string[],
): PermissionKey[] {
  if (isTopAdminRole(baseRole)) {
    return [...ALL_PERMISSION_KEYS]
  }

  const unique = new Set<PermissionKey>()
  for (const key of rolePermissionKeys) {
    if (isAssignablePermission(key)) {
      unique.add(key)
    }
  }
  return Array.from(unique).sort()
}
