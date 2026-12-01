import { useCallback, useEffect, useState, type FormEvent } from "react"
import {
  AlertCircle,
  Lock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react"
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  ApiError,
  type AuthUser,
  createRole,
  deleteRole,
  listRoles,
  type PermissionDefinition,
  type RoleRecord,
  updateRole,
} from "@/lib/api"

const IMPLIED_WORKSPACE_VIEW: Record<string, string> = {
  "team:manage_members": "view:departments",
  "meetings:schedule": "view:meetings",
  "events:create": "view:events",
  "events:manage_roles": "view:events",
  "tasks:manage": "view:events",
  "docs:approve_lock": "view:events",
  "forms:manage": "view:forms",
  "logistics:manage": "view:logistics",
  "finance:manage": "view:finance",
  "slack:broadcast": "view:slack",
  "mail:send": "view:mail",
}

const ROLE_QUICK_PRESETS: Array<{
  id: string
  label: string
  defaultName: string
  defaultDescription: string
  permissions: string[]
}> = [
  {
    id: "vice-president",
    label: "Vice President",
    defaultName: "Vice President",
    defaultDescription:
      "Cross-club leadership role with delegated member, role, event, and operations access.",
    permissions: [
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
      "members:manage",
      "roles:manage",
      "team:manage_members",
      "meetings:schedule",
      "events:create",
      "events:manage_roles",
      "tasks:manage",
      "forms:manage",
      "finance:manage",
      "audit:view",
    ],
  },
  {
    id: "event-lead",
    label: "Event Lead",
    defaultName: "Event Lead",
    defaultDescription:
      "Runs event workspaces, floor maps, workflow DAGs, and registration forms.",
    permissions: [
      "view:events",
      "view:forms",
      "events:create",
      "events:manage_roles",
      "tasks:manage",
      "forms:manage",
      "meetings:schedule",
    ],
  },
  {
    id: "store-custodian",
    label: "Store & Vendors",
    defaultName: "Logistics In-charge",
    defaultDescription:
      "Manages club storeroom inventory, checkouts, custody, vendors, and procurement.",
    permissions: ["view:logistics", "logistics:manage", "team:manage_members", "view:departments"],
  },
  {
    id: "finance-lead",
    label: "Finance Lead",
    defaultName: "Finance Treasurer",
    defaultDescription:
      "Manages club ledgers, reimbursements, payouts, and financial exports.",
    permissions: ["view:finance", "finance:manage"],
  },
  {
    id: "comms-forms",
    label: "Comms & Forms",
    defaultName: "Outreach & Forms",
    defaultDescription:
      "Handles forms builder, Slack broadcasts, club mailer blasts, and meeting invites.",
    permissions: [
      "view:forms",
      "view:slack",
      "view:mail",
      "forms:manage",
      "slack:broadcast",
      "mail:send",
    ],
  },
  {
    id: "academy-lead",
    label: "Academy Lead",
    defaultName: "Academy Lead",
    defaultDescription:
      "Runs CP contests, Codeforces syncs, and Slack contest announcements.",
    permissions: ["view:slack", "academy:manage_contests", "slack:broadcast"],
  },
]

function RoleFormDialog({
  open,
  onOpenChange,
  actor,
  editingRole,
  permissionCatalog,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  actor: AuthUser
  editingRole: RoleRecord | null
  permissionCatalog: PermissionDefinition[]
  onSaved: () => void
}) {
  const [name, setName] = useState(editingRole?.name ?? "")
  const [description, setDescription] = useState(editingRole?.description ?? "")
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(
    editingRole?.permissions ?? [],
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canGrantAll = actor.baseRole === "SUPER_ADMIN"
  const assignableCatalog = canGrantAll
    ? permissionCatalog
    : permissionCatalog.filter((perm) => !perm.adminOnly)
  const adminOnlyCatalog = canGrantAll
    ? []
    : permissionCatalog.filter((perm) => perm.adminOnly)

  const workspaceAccessItems = assignableCatalog.filter(
    (perm) => perm.category === "Workspace Access",
  )
  const operationalCategories = Array.from(
    new Set(
      assignableCatalog
        .filter((perm) => perm.category !== "Workspace Access")
        .map((perm) => perm.category),
    ),
  )

  const assignableKeys = new Set(assignableCatalog.map((perm) => perm.key))

  const togglePermission = (key: string) => {
    setSelectedPermissions((prev) => {
      if (prev.includes(key)) {
        return prev.filter((item) => item !== key)
      }
      const next = new Set(prev)
      next.add(key)
      const impliedView = IMPLIED_WORKSPACE_VIEW[key]
      if (impliedView && assignableKeys.has(impliedView)) {
        next.add(impliedView)
      }
      return Array.from(next)
    })
  }

  const toggleCategoryAll = (categoryKeys: string[], selectAll: boolean) => {
    setSelectedPermissions((prev) => {
      const next = new Set(prev)
      if (selectAll) {
        for (const key of categoryKeys) {
          next.add(key)
          const impliedView = IMPLIED_WORKSPACE_VIEW[key]
          if (impliedView && assignableKeys.has(impliedView)) {
            next.add(impliedView)
          }
        }
      } else {
        for (const key of categoryKeys) {
          next.delete(key)
        }
      }
      return Array.from(next)
    })
  }

  const applyPreset = (preset: (typeof ROLE_QUICK_PRESETS)[number]) => {
    const validKeys = preset.permissions.filter((k) => assignableKeys.has(k))
    setSelectedPermissions(validKeys)
    if (!name.trim()) {
      setName(preset.defaultName)
    }
    if (!description.trim()) {
      setDescription(preset.defaultDescription)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setError(null)
    try {
      if (editingRole) {
        await updateRole(editingRole.id, {
          name: name.trim(),
          description: description.trim() || null,
          permissions: selectedPermissions,
        })
      } else {
        await createRole({
          name: name.trim(),
          description: description.trim() || null,
          permissions: selectedPermissions,
        })
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save role.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const selectedWorkspaceCount = workspaceAccessItems.filter((p) =>
    selectedPermissions.includes(p.key),
  ).length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {editingRole ? "Edit Custom Role" : "Create Custom Role"}
          </DialogTitle>
          <DialogDescription>
            Choose which restricted workspaces and capabilities members with
            this role unlock. Plain members only see Overview, Academy, and My
            Profile by default.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="role-name">Role Name</Label>
              <Input
                id="role-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Logistics In-charge"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="role-desc">Description</Label>
              <Input
                id="role-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Manages inventory, vendors, and event setup"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                Quick Presets:
              </span>
              {ROLE_QUICK_PRESETS.filter(
                (preset) => canGrantAll || preset.id !== "vice-president",
              ).map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => applyPreset(preset)}
                  className="h-6 px-2 text-[11px]"
                >
                  {preset.label}
                </Button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="font-mono text-[10px]">
                {selectedPermissions.length} selected
              </Badge>
              {selectedPermissions.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedPermissions([])}
                  className="h-6 px-2 font-mono text-[10px] text-muted-foreground"
                >
                  Clear All
                </Button>
              )}
            </div>
          </div>

          <div className="max-h-96 space-y-4 overflow-y-auto pr-1">
            {workspaceAccessItems.length > 0 && (
              <div className="space-y-2.5 rounded-lg border border-border bg-muted/15 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em]">
                      1 · Workspace Visibility
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Grant access to restricted tabs. Overview, Academy, and My
                      Profile are always visible.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {selectedWorkspaceCount}/{workspaceAccessItems.length}
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        toggleCategoryAll(
                          workspaceAccessItems.map((p) => p.key),
                          selectedWorkspaceCount < workspaceAccessItems.length,
                        )
                      }
                      className="h-6 px-2 font-mono text-[10px]"
                    >
                      {selectedWorkspaceCount === workspaceAccessItems.length
                        ? "Clear"
                        : "Select All"}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {workspaceAccessItems.map((perm) => {
                    const checked = selectedPermissions.includes(perm.key)
                    return (
                      <label
                        key={perm.key}
                        className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 transition-colors ${
                          checked
                            ? "border-foreground bg-background shadow-xs"
                            : "border-border/80 bg-background/50 hover:bg-muted/30"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermission(perm.key)}
                          className="mt-0.5 size-3.5 accent-foreground"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="block text-xs font-medium">
                            {perm.label}
                          </span>
                          <span className="mt-0.5 block text-[10px] leading-snug text-muted-foreground">
                            {perm.description}
                          </span>
                        </div>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                2 · Operational Capabilities
              </p>

              {operationalCategories.map((category) => {
                const items = assignableCatalog.filter(
                  (perm) => perm.category === category,
                )
                const catKeys = items.map((p) => p.key)
                const selectedInCat = catKeys.filter((k) =>
                  selectedPermissions.includes(k),
                ).length

                return (
                  <div
                    key={category}
                    className="space-y-2 rounded-lg border border-border/70 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                        {category}
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {selectedInCat}/{items.length}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            toggleCategoryAll(catKeys, selectedInCat < items.length)
                          }
                          className="h-5 px-1.5 font-mono text-[10px]"
                        >
                          {selectedInCat === items.length
                            ? "Clear"
                            : "Select All"}
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {items.map((perm) => {
                        const checked = selectedPermissions.includes(perm.key)
                        return (
                          <label
                            key={perm.key}
                            className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 transition-colors ${
                              checked
                                ? "border-foreground bg-muted/40"
                                : "border-border hover:bg-muted/20"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePermission(perm.key)}
                              className="mt-0.5 size-4 accent-foreground"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-medium">
                                  {perm.label}
                                </span>
                                {perm.isSensitive && (
                                  <Badge
                                    variant="secondary"
                                    className="font-mono text-[10px]"
                                  >
                                    Sensitive
                                  </Badge>
                                )}
                              </div>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {perm.description}
                              </p>
                            </div>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>

            {adminOnlyCatalog.length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                  <Lock className="size-3" />
                  Super Admin Grant Only
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {adminOnlyCatalog.map((perm) => (
                    <div
                      key={perm.key}
                      className="flex items-start gap-2.5 rounded-lg border border-dashed border-border bg-muted/20 p-2.5 opacity-60"
                    >
                      <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="text-xs font-medium">{perm.label}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {perm.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? "Saving..."
                : editingRole
                  ? "Save Role"
                  : "Create Role"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RolesView({
  actor,
  onRolesChanged,
}: {
  actor: AuthUser
  onRolesChanged: () => Promise<void>
}) {
  const [roles, setRoles] = useState<RoleRecord[]>([])
  const [catalog, setCatalog] = useState<PermissionDefinition[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)

  const [formOpen, setFormOpen] = useState(false)
  const [editingRole, setEditingRole] = useState<RoleRecord | null>(null)
  const [deletingRole, setDeletingRole] = useState<RoleRecord | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const reload = useCallback(() => {
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    listRoles(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setRoles(res.roles)
          setCatalog(res.permissionCatalog)
          setError(null)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          return
        }
        setError(
          err instanceof ApiError ? err.message : "Failed to load roles.",
        )
        setLoading(false)
      })

    return () => {
      controller.abort()
    }
  }, [refreshTick])

  const permissionLabelMap = new Map(catalog.map((p) => [p.key, p.label]))
  const governanceKeys = new Set(
    catalog.filter((p) => p.adminOnly).map((p) => p.key),
  )
  const canManageRoles =
    actor.isAdmin || actor.permissions.includes("roles:manage")

  const handleConfirmDelete = async () => {
    if (!deletingRole) {
      return
    }
    setIsDeleting(true)
    try {
      await deleteRole(deletingRole.id)
      setDeletingRole(null)
      reload()
      await onRolesChanged()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not delete role.",
      )
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            Access Control
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Roles & Permissions
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {actor.baseRole === "SUPER_ADMIN"
              ? "As Super Admin, you can delegate any permission—including Manage Members and Manage Roles—to custom roles."
              : "Configure scoped workspace and operational permissions for custom club roles."}
          </p>
        </div>

        {canManageRoles && (
          <Button
            type="button"
            onClick={() => {
              setEditingRole(null)
              setFormOpen(true)
            }}
            className="gap-1.5"
          >
            <Plus className="size-4" />
            <span>Create Role</span>
          </Button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center font-mono text-xs text-muted-foreground">
          Loading roles...
        </div>
      ) : roles.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2">
            <p className="text-sm font-medium">No custom roles yet</p>
            <p className="text-xs text-muted-foreground">
              Create your first custom role (for example Logistics In-charge,
              Academy Lead, or Instructor).
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {roles.map((role) => {
            const hasGovernancePerms = role.permissions.some((p) =>
              governanceKeys.has(p),
            )
            const canMutateThisRole =
              canManageRoles &&
              (!hasGovernancePerms || actor.baseRole === "SUPER_ADMIN")

            return (
              <Card key={role.id} className="justify-between">
                <CardHeader className="border-b border-border/70 pb-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <ShieldCheck className="size-4 text-muted-foreground" />
                        <span>{role.name}</span>
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {role.description ?? "No description provided."}
                      </CardDescription>
                    </div>

                    {canMutateThisRole && (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          title="Edit role"
                          onClick={() => {
                            setEditingRole(role)
                            setFormOpen(true)
                          }}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          title="Delete role"
                          onClick={() => setDeletingRole(role)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="pt-4">
                  {role.permissions.length === 0 ? (
                    <p className="font-mono text-xs text-muted-foreground">
                      No capabilities granted yet.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {role.permissions.map((perm) => (
                        <Badge
                          key={perm}
                          variant={
                            perm === "slack:broadcast" ? "default" : "outline"
                          }
                          className="font-mono text-[11px]"
                        >
                          {permissionLabelMap.get(perm) ?? perm}
                        </Badge>
                      ))}
                    </div>
                  )}
                </CardContent>

                <CardFooter className="justify-between border-t border-border/70 py-2.5 font-mono text-[11px] text-muted-foreground">
                  <span>slug: {role.slug}</span>
                  <span>
                    {role.memberCount} member{role.memberCount === 1 ? "" : "s"}
                  </span>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}

      {formOpen && (
        <RoleFormDialog
          key={editingRole?.id ?? "new-role"}
          open={formOpen}
          onOpenChange={setFormOpen}
          actor={actor}
          editingRole={editingRole}
          permissionCatalog={catalog}
          onSaved={() => {
            reload()
            void onRolesChanged()
          }}
        />
      )}

      {deletingRole && (
        <Dialog
          open={Boolean(deletingRole)}
          onOpenChange={(open) => {
            if (!open) {
              setDeletingRole(null)
            }
          }}
        >
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Delete Role</DialogTitle>
              <DialogDescription>
                Delete <strong>{deletingRole.name}</strong>? Currently assigned
                to {deletingRole.memberCount} member
                {deletingRole.memberCount === 1 ? "" : "s"}. This immediately
                revokes permissions granted only by this role.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeletingRole(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
              >
                {isDeleting ? "Deleting..." : "Delete Role"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
