import { BaseRole } from "../../generated/prisma/enums.js"

export const PERMISSION_CATALOG = [
  {
    key: "view:members",
    label: "Members Directory",
    category: "Workspace Access",
    description:
      "Show the Members Directory tab to browse active club rosters.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:departments",
    label: "Departments",
    category: "Workspace Access",
    description:
      "Show the Departments tab to inspect department teams and structures.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:events",
    label: "Events & Floor Ops",
    category: "Workspace Access",
    description:
      "Show Events, Floor Maps, Workflow DAGs, and Run Sheet tabs.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:forms",
    label: "Forms Builder",
    category: "Workspace Access",
    description:
      "Show Forms Builder and inspect registration form responses.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:logistics",
    label: "Store & Vendors",
    category: "Workspace Access",
    description:
      "Show Storeroom inventory, checkouts, custody, vendors, and procurement.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:finance",
    label: "Finance & Claims",
    category: "Workspace Access",
    description:
      "Show the Finance workspace for budget tracking and reimbursement claims.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:slack",
    label: "Slack Hub",
    category: "Workspace Access",
    description:
      "Show the Slack Hub workspace for channel alerts and member pings.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:meetings",
    label: "Meetings",
    category: "Workspace Access",
    description:
      "Show the Meetings tab to view club meetings, Meet links, and RSVPs.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:insights",
    label: "AI Insights",
    category: "Workspace Access",
    description:
      "Show the AI Insights & Briefings workspace.",
    adminOnly: false,
    isSensitive: false,
  },
  {
    key: "view:mail",
    label: "Club Mailer",
    category: "Workspace Access",
    description:
      "Show the Club Mailer workspace, templates, and email dispatch logs.",
    adminOnly: false,
    isSensitive: false,
  },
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
    key: "academy:manage_curriculum",
    label: "Manage Academy Skill Tree & Skip Tests",
    category: "Academy",
    description:
      "Author and edit Skill Tree topic nodes, prerequisite DAG edges, curated problems, and skip-topic mastery tests.",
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
} as const satisfies Record<string, readonly PermissionKey[]>

export type RestrictedWorkspaceKey = keyof typeof WORKSPACE_PERMISSIONS

export function actorCanAccessWorkspace(
  actor: { isAdmin: boolean; permissions: readonly string[] },
  workspace: RestrictedWorkspaceKey,
): boolean {
  if (actor.isAdmin) {
    return true
  }
  const allowed: readonly string[] = WORKSPACE_PERMISSIONS[workspace]
  return allowed.some((perm) => actor.permissions.includes(perm))
}

const ALL_SET = new Set<string>(ALL_PERMISSION_KEYS)
const ASSIGNABLE_SET = new Set<string>(ASSIGNABLE_PERMISSION_KEYS)
const ADMIN_ONLY_SET = new Set<string>(
  PERMISSION_CATALOG.filter((item) => item.adminOnly).map((item) => item.key),
)

export function isValidPermissionKey(key: string): key is PermissionKey {
  return ALL_SET.has(key)
}

export function isAssignablePermission(key: string): key is PermissionKey {
  return ASSIGNABLE_SET.has(key)
}

export function isAdminOnlyPermission(key: string): boolean {
  return ADMIN_ONLY_SET.has(key)
}

export function isTopAdminRole(role: BaseRole): boolean {
  return role === BaseRole.SUPER_ADMIN
}

export function hasFullLeadershipPermissions(
  permissions: readonly string[],
): boolean {
  return ALL_PERMISSION_KEYS.every((key) => permissions.includes(key))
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
    if (isValidPermissionKey(key)) {
      unique.add(key)
    }
  }
  return Array.from(unique).sort()
}
