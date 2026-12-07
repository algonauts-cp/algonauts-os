import { useCallback, useEffect, useState } from "react"
import {
  AlertCircle,
  ExternalLink,
  Link2,
  Pencil,
  Search,
  Send,
  Shield,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react"
import {
  AssignRolesDialog,
  CsvImportDialog,
  MemberFormDialog,
} from "@/components/member-dialogs"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import {
  ManualSlackIdentityDialog,
  SlackPingDialog,
} from "@/components/slack-ping-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { PageHeader } from "@/components/ui/page-header"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  ApiError,
  type AuthUser,
  type DirectoryResponse,
  listMembers,
  listRoles,
  listSlackWorkspaces,
  type MemberRecord,
  type RoleRecord,
  type SlackWorkspaceRecord,
  updateMemberStatus,
} from "@/lib/api"
import {
  canAccessWorkspace,
  canSendSlackPing,
  formatRoleLabel,
  getInitials,
} from "@/lib/roles"

export function MembersView({
  actor,
  onActorSynced,
  onActorRolesUpdated,
}: {
  actor: AuthUser
  onActorSynced: (member: MemberRecord) => void
  onActorRolesUpdated: () => Promise<void>
}) {
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [graduationYear, setGraduationYear] = useState("all")

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 300)
    return () => window.clearTimeout(id)
  }, [search])
  const [baseRole, setBaseRole] = useState("all")
  const [status, setStatus] = useState("active")
  const [refreshTick, setRefreshTick] = useState(0)

  const [data, setData] = useState<DirectoryResponse | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [availableRoles, setAvailableRoles] = useState<RoleRecord[]>([])
  const [slackWorkspaces, setSlackWorkspaces] = useState<SlackWorkspaceRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editingMember, setEditingMember] = useState<MemberRecord | null>(null)
  const [roleDialogMember, setRoleDialogMember] = useState<MemberRecord | null>(
    null,
  )
  const [pingTargetMember, setPingTargetMember] = useState<MemberRecord | null>(
    null,
  )
  const [linkSlackMember, setLinkSlackMember] = useState<MemberRecord | null>(
    null,
  )
  const [csvOpen, setCsvOpen] = useState(false)
  const [confirmStatusMember, setConfirmStatusMember] =
    useState<MemberRecord | null>(null)
  const actorCanPing = canSendSlackPing(actor)
  const canManageMembers =
    actor.isAdmin || actor.permissions.includes("members:manage")
  const canAssignRoles =
    actor.isAdmin || actor.permissions.includes("roles:manage")
  const canViewSlack = canAccessWorkspace(actor, "slack")

  const reload = useCallback(() => {
    setRefreshTick((tick) => tick + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([
      listMembers(
        {
          search: debouncedSearch,
          graduationYear,
          baseRole,
          status: canManageMembers ? status : "active",
          limit: 120,
        },
        controller.signal,
      ),
      canAssignRoles ? listRoles(controller.signal) : Promise.resolve(null),
      canManageMembers && canViewSlack
        ? listSlackWorkspaces(controller.signal)
        : Promise.resolve(null),
    ])
      .then(([membersRes, rolesRes, slackRes]) => {
        if (!controller.signal.aborted) {
          setData(membersRes)
          if (rolesRes) {
            setAvailableRoles(rolesRes.roles)
          }
          if (slackRes) {
            setSlackWorkspaces(slackRes.workspaces)
          }
          setError(null)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          return
        }
        setError(
          err instanceof ApiError ? err.message : "Failed to load members.",
        )
        setLoading(false)
      })

    return () => {
      controller.abort()
    }
  }, [
    baseRole,
    canAssignRoles,
    canManageMembers,
    canViewSlack,
    graduationYear,
    refreshTick,
    debouncedSearch,
    status,
  ])

  const handleToggleStatus = async (member: MemberRecord) => {
    setBusyMemberId(member.id)
    setError(null)
    try {
      const updated = await updateMemberStatus(member.id, !member.isActive)
      if (updated.id === actor.id) {
        onActorSynced(updated)
      }
      setConfirmStatusMember(null)
      reload()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not update status.",
      )
    } finally {
      setBusyMemberId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Club Roster · Directory"
        liveDot
        title="Members"
        description="Manage provisioned club accounts, base tiers, custom delegated roles, and coding platform handles."
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="emerald" className="font-mono text-[11px]">
              {data?.stats.activeCount ?? "—"} active
            </Badge>
            <Badge variant="indigo" className="font-mono text-[11px]">
              {data?.stats.adminCount ?? "—"} admins
            </Badge>
            {canManageMembers && (data?.stats.inactiveCount ?? 0) > 0 && (
              <Badge variant="secondary" className="font-mono text-[11px]">
                {data?.stats.inactiveCount} deactivated
              </Badge>
            )}
          </div>
        }
        actions={
          canManageMembers && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCsvOpen(true)}
                className="gap-1.5"
              >
                <Upload className="size-3.5" />
                <span>Import CSV</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingMember(null)
                  setFormOpen(true)
                }}
                className="gap-1.5"
              >
                <UserPlus className="size-3.5" />
                <span>Add Member</span>
              </Button>
            </>
          )
        }
      />

      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle className="text-sm font-medium">Directory</CardTitle>
              <CardDescription className="text-xs">
                Provisioned club accounts, graduation batches, roles, and
                Codeforces handles.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, CF..."
                  className="pl-8 text-xs"
                />
              </div>

              <Select value={graduationYear} onValueChange={setGraduationYear}>
                <SelectTrigger className="w-32 text-xs">
                  <SelectValue placeholder="All years" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All years</SelectItem>
                  {(data?.filters.graduationYears ?? []).map((year) => (
                    <SelectItem key={year} value={String(year)}>
                      Class of {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={baseRole} onValueChange={setBaseRole}>
                <SelectTrigger className="w-40 text-xs">
                  <SelectValue placeholder="All access tiers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All tiers</SelectItem>
                  <SelectItem value="SUPER_ADMIN">Super Admin</SelectItem>
                  <SelectItem value="MEMBER">Standard (No Role)</SelectItem>
                </SelectContent>
              </Select>

              {canManageMembers && (
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger className="w-32 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Deactivated</SelectItem>
                    <SelectItem value="all">All</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {error && (
            <div
              role="alert"
              className="m-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={reload}
              >
                Retry
              </Button>
            </div>
          )}

          {loading ? (
            <div className="p-8 text-center font-mono text-xs text-muted-foreground">
              Loading directory...
            </div>
          ) : !data || data.members.length === 0 ? (
            <div className="p-10 text-center space-y-1">
              <p className="text-sm font-medium">No matching members</p>
              <p className="text-xs text-muted-foreground">
                Try clearing your filters or provision new members above.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-4">Member</TableHead>
                  <TableHead>Year / Batch</TableHead>
                  <TableHead>Codeforces & Links</TableHead>
                  <TableHead>Roles</TableHead>
                  {canManageMembers && <TableHead>Status</TableHead>}
                  {(canManageMembers || canAssignRoles || actorCanPing) && (
                    <TableHead className="px-4 text-right">Actions</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.members.map((member) => {
                  const isTargetProtected =
                    member.baseRole === "SUPER_ADMIN"
                      ? actor.baseRole !== "SUPER_ADMIN"
                      : member.isAdmin && !actor.isAdmin
                  const canManageTarget =
                    canManageMembers && !isTargetProtected
                  const canAssignTargetRoles =
                    canAssignRoles && !isTargetProtected
                  const canToggleActive =
                    canManageTarget &&
                    !(member.id === actor.id && member.isActive)

                  return (
                    <TableRow key={member.id}>
                      <TableCell className="px-4">
                        <div className="flex items-center gap-3">
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.name}
                              referrerPolicy="no-referrer"
                              className="size-8 shrink-0 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium">
                              {getInitials(member.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {member.name}
                            </p>
                            <p className="truncate font-mono text-xs text-muted-foreground">
                              {member.email}
                            </p>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {member.graduationYear || member.batch
                          ? [member.graduationYear, member.batch]
                              .filter(Boolean)
                              .join(" · ")
                          : "—"}
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {member.cfHandle ? (
                            <a
                              href={`https://codeforces.com/profile/${encodeURIComponent(member.cfHandle)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 font-mono text-xs hover:bg-muted"
                            >
                              <span>CF: {member.cfHandle}</span>
                              <ExternalLink className="size-3 text-muted-foreground" />
                            </a>
                          ) : (
                            <span className="font-mono text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                          {member.githubHandle && (
                            <a
                              href={`https://github.com/${encodeURIComponent(member.githubHandle)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              GH
                            </a>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={member.isAdmin ? "emerald" : "outline"}
                            className="font-mono"
                          >
                            {formatRoleLabel(member.baseRole)}
                          </Badge>
                          {member.roles.map((role) => (
                            <Badge
                              key={role.id}
                              variant="secondary"
                              className="font-mono text-[11px]"
                            >
                              {role.name}
                            </Badge>
                          ))}
                          {member.departments.map((dept) => (
                            <Badge
                              key={dept.id}
                              variant="outline"
                              className="font-mono text-[11px] text-muted-foreground"
                            >
                              {dept.name} ·{" "}
                              {dept.role === "IN_CHARGE" ? "In-charge" : "Jr"}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>

                      {canManageMembers && (
                        <TableCell>
                          <Badge
                            variant={member.isActive ? "outline" : "secondary"}
                            className="font-mono"
                          >
                            {member.isActive ? "Active" : "Deactivated"}
                          </Badge>
                        </TableCell>
                      )}

                      {(canManageMembers || canAssignRoles || actorCanPing) && (
                        <TableCell className="px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {actorCanPing &&
                              member.isActive &&
                              member.slackIdentities.some((s) => s.canDm) && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  title="Ping on Slack"
                                  onClick={() => setPingTargetMember(member)}
                                >
                                  <Send className="size-3.5" />
                                </Button>
                              )}
                            {canManageMembers && canViewSlack && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                title="Link Slack ID"
                                onClick={() => setLinkSlackMember(member)}
                              >
                                <Link2 className="size-3.5" />
                              </Button>
                            )}
                            {canAssignRoles && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                disabled={!canAssignTargetRoles}
                                title="Assign custom roles"
                                onClick={() => setRoleDialogMember(member)}
                              >
                                <Shield className="size-3.5" />
                              </Button>
                            )}
                            {canManageMembers && (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  disabled={!canManageTarget}
                                  title="Edit member"
                                  onClick={() => {
                                    setEditingMember(member)
                                    setFormOpen(true)
                                  }}
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  disabled={
                                    !canToggleActive ||
                                    busyMemberId === member.id
                                  }
                                  title={
                                    member.isActive
                                      ? "Deactivate member"
                                      : "Reactivate member"
                                  }
                                  aria-label={
                                    member.isActive
                                      ? `Deactivate ${member.name}`
                                      : `Reactivate ${member.name}`
                                  }
                                  onClick={() => setConfirmStatusMember(member)}
                                >
                                  {member.isActive ? (
                                    <UserX className="size-3.5" />
                                  ) : (
                                    <UserCheck className="size-3.5" />
                                  )}
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}

          {data?.nextCursor && (
            <div className="flex justify-center border-t border-border/60 p-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingMore}
                onClick={() => {
                  const cursor = data.nextCursor
                  if (!cursor || loadingMore) return
                  setLoadingMore(true)
                  void listMembers({
                    search: debouncedSearch,
                    graduationYear,
                    baseRole,
                    status: canManageMembers ? status : "active",
                    limit: 120,
                    cursor,
                  })
                    .then((nextPage) => {
                      setData((prev) =>
                        prev
                          ? {
                              ...nextPage,
                              members: [...prev.members, ...nextPage.members],
                            }
                          : nextPage,
                      )
                    })
                    .catch((err) => {
                      setError(
                        err instanceof ApiError
                          ? err.message
                          : "Failed to load more members.",
                      )
                    })
                    .finally(() => setLoadingMore(false))
                }}
                className="h-7 text-xs"
              >
                {loadingMore ? "Loading..." : "Load more members"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {formOpen && (
        <MemberFormDialog
          key={editingMember?.id ?? "new"}
          open={formOpen}
          onOpenChange={setFormOpen}
          actor={actor}
          editingMember={editingMember}
          onSaved={(saved) => {
            reload()
            if (saved.id === actor.id) {
              onActorSynced(saved)
            }
          }}
        />
      )}

      {roleDialogMember && (
        <AssignRolesDialog
          key={roleDialogMember.id}
          open={Boolean(roleDialogMember)}
          onOpenChange={(open) => {
            if (!open) {
              setRoleDialogMember(null)
            }
          }}
          member={roleDialogMember}
          availableRoles={availableRoles}
          onSaved={(memberId) => {
            reload()
            if (memberId === actor.id) {
              void onActorRolesUpdated()
            }
          }}
        />
      )}

      {csvOpen && (
        <CsvImportDialog
          open={csvOpen}
          onOpenChange={setCsvOpen}
          onImported={reload}
        />
      )}

      {pingTargetMember && (
        <SlackPingDialog
          key={pingTargetMember.id}
          open={Boolean(pingTargetMember)}
          onOpenChange={(open) => {
            if (!open) {
              setPingTargetMember(null)
            }
          }}
          targetUserId={pingTargetMember.id}
          targetName={pingTargetMember.name}
          targetEmail={pingTargetMember.email}
          identities={pingTargetMember.slackIdentities}
        />
      )}

      {linkSlackMember && (
        <ManualSlackIdentityDialog
          key={`slack-${linkSlackMember.id}`}
          open={Boolean(linkSlackMember)}
          onOpenChange={(open) => {
            if (!open) {
              setLinkSlackMember(null)
            }
          }}
          userId={linkSlackMember.id}
          userName={linkSlackMember.name}
          workspaces={slackWorkspaces}
          onSaved={reload}
        />
      )}

      <ConfirmActionDialog
        open={Boolean(confirmStatusMember)}
        onOpenChange={(open) => {
          if (!open) setConfirmStatusMember(null)
        }}
        title={
          confirmStatusMember?.isActive
            ? "Deactivate Member Account"
            : "Reactivate Member Account"
        }
        destructive={Boolean(confirmStatusMember?.isActive)}
        description={
          confirmStatusMember
            ? confirmStatusMember.isActive
              ? `Deactivate ${confirmStatusMember.name} (${confirmStatusMember.email})? They will immediately lose access to Algonauts OS sessions and operational roles.`
              : `Reactivate ${confirmStatusMember.name} (${confirmStatusMember.email}) and restore workspace access?`
            : ""
        }
        confirmLabel={
          confirmStatusMember?.isActive ? "Deactivate Member" : "Reactivate"
        }
        busy={Boolean(
          confirmStatusMember && busyMemberId === confirmStatusMember.id,
        )}
        onConfirm={() => {
          if (confirmStatusMember) {
            return handleToggleStatus(confirmStatusMember)
          }
        }}
      />
    </div>
  )
}
