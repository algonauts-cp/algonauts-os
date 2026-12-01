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

function RoleFormDialog({
  open,
  onOpenChange,
  editingRole,
  permissionCatalog,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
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

  const assignableCatalog = permissionCatalog.filter((perm) => !perm.adminOnly)
  const adminOnlyCatalog = permissionCatalog.filter((perm) => perm.adminOnly)

  const categories = Array.from(
    new Set(assignableCatalog.map((perm) => perm.category)),
  )

  const togglePermission = (key: string) => {
    setSelectedPermissions((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    )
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {editingRole ? "Edit Custom Role" : "Create Custom Role"}
          </DialogTitle>
          <DialogDescription>
            Configure capabilities for this designation. Top-admin controls
            remain locked to President and Coordinators.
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

          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {categories.map((category) => (
              <div key={category} className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                  {category}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {assignableCatalog
                    .filter((perm) => perm.category === category)
                    .map((perm) => {
                      const checked = selectedPermissions.includes(perm.key)
                      return (
                        <label
                          key={perm.key}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors ${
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
            ))}

            <div className="space-y-2 pt-1">
              <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                <Lock className="size-3" />
                Locked to President & Coordinators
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
            President and Coordinators share full admin powers. Custom roles
            configure scoped module and Slack broadcast access.
          </p>
        </div>

        {actor.isAdmin && (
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
          {roles.map((role) => (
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

                  {actor.isAdmin && (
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
          ))}
        </div>
      )}

      {formOpen && (
        <RoleFormDialog
          key={editingRole?.id ?? "new-role"}
          open={formOpen}
          onOpenChange={setFormOpen}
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
