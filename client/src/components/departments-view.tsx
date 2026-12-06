import { useCallback, useEffect, useState, type FormEvent } from "react"
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  Building2,
  Hash,
  Lock,
  Pencil,
  Plus,
  Search,
  Send,
  ShieldCheck,
  UserMinus,
  UserPlus,
} from "lucide-react"
import { ConfirmActionDialog } from "@/components/confirm-action-dialog"
import { SlackPingDialog } from "@/components/slack-ping-dialog"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
  addDepartmentMember,
  ApiError,
  type AuthUser,
  createDepartment,
  type DepartmentCandidate,
  type DepartmentMemberRecord,
  type DepartmentMemberRole,
  type DepartmentRecord,
  listDepartmentCandidates,
  listDepartments,
  removeDepartmentMember,
  updateDepartment,
  updateDepartmentMemberRole,
} from "@/lib/api"
import { canSendSlackPing, formatRoleLabel, getInitials } from "@/lib/roles"

function DepartmentFormDialog({
  open,
  onOpenChange,
  editingDepartment,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingDepartment: DepartmentRecord | null
  onSaved: () => void
}) {
  const [name, setName] = useState(editingDepartment?.name ?? "")
  const [description, setDescription] = useState(
    editingDepartment?.description ?? "",
  )
  const [slackChannelHint, setSlackChannelHint] = useState(
    editingDepartment?.slackChannelHint ?? "",
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setError(null)
    try {
      if (editingDepartment) {
        await updateDepartment(editingDepartment.id, {
          name: name.trim(),
          description: description.trim() || null,
          slackChannelHint: slackChannelHint.trim() || null,
        })
      } else {
        await createDepartment({
          name: name.trim(),
          description: description.trim() || null,
          slackChannelHint: slackChannelHint.trim() || null,
        })
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save department.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editingDepartment ? "Edit Department" : "Create Department"}
          </DialogTitle>
          <DialogDescription>
            Operational teams group members under In-charges and Juniors.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <AiAutofillBar
            formKey="department"
            getCurrentValues={() => ({
              name,
              description,
              slackChannelHint,
            })}
            onApply={(fields) => {
              if (typeof fields.name === "string") setName(fields.name)
              if (typeof fields.description === "string")
                setDescription(fields.description)
              if (typeof fields.slackChannelHint === "string")
                setSlackChannelHint(fields.slackChannelHint)
            }}
            placeholder="e.g. Sponsorship & Outreach team handling college grants & company partners"
          />

          <div className="space-y-1.5">
            <Label htmlFor="dept-name">Department Name</Label>
            <Input
              id="dept-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Logistics"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dept-desc">Description</Label>
            <Input
              id="dept-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Store room, vendor procurement, and event setup"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dept-channel">Slack Channel Hint</Label>
            <Input
              id="dept-channel"
              value={slackChannelHint}
              onChange={(e) => setSlackChannelHint(e.target.value)}
              placeholder="#ops-logistics"
              className="font-mono text-xs"
            />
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
                : editingDepartment
                  ? "Save Department"
                  : "Create Department"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function AddDepartmentMemberDialog({
  open,
  onOpenChange,
  department,
  actor,
  onAdded,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  department: DepartmentRecord
  actor: AuthUser
  onAdded: () => void
}) {
  const [candidates, setCandidates] = useState<DepartmentCandidate[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [selectedUserId, setSelectedUserId] = useState<string>("")
  const [role, setRole] = useState<DepartmentMemberRole>("JUNIOR")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    listDepartmentCandidates(department.id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setCandidates(res.candidates)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Failed to load eligible members.",
          )
          setLoading(false)
        }
      })

    return () => {
      controller.abort()
    }
  }, [department.id])

  const filteredCandidates = candidates.filter((candidate) => {
    const q = search.trim().toLowerCase()
    if (!q) {
      return true
    }
    return (
      candidate.name.toLowerCase().includes(q) ||
      candidate.email.toLowerCase().includes(q)
    )
  })

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedUserId) {
      return
    }
    setIsSubmitting(true)
    setError(null)
    try {
      await addDepartmentMember(department.id, {
        userId: selectedUserId,
        role: actor.isAdmin ? role : "JUNIOR",
      })
      onAdded()
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not add team member.",
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Member to {department.name}</DialogTitle>
          <DialogDescription>
            {actor.isAdmin
              ? "Assign an active club member as Junior or In-charge."
              : "Scoped delegation: add an active club member as Junior immediately (logged to Audit Trail)."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search active club members..."
              className="pl-8 text-xs"
            />
          </div>

          <div className="max-h-56 overflow-y-auto rounded-lg border border-border divide-y divide-border/70">
            {loading ? (
              <div className="p-4 text-center font-mono text-xs text-muted-foreground">
                Loading members...
              </div>
            ) : filteredCandidates.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                No eligible club members found.
              </div>
            ) : (
              filteredCandidates.map((candidate) => {
                const isSelected = selectedUserId === candidate.id
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => setSelectedUserId(candidate.id)}
                    className={`flex w-full items-center justify-between px-3 py-2.5 text-left transition-colors ${
                      isSelected ? "bg-muted" : "hover:bg-muted/40"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {candidate.name}
                      </p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {candidate.email}
                      </p>
                    </div>
                    <Badge variant="outline" className="ml-2 font-mono text-[11px]">
                      {candidate.graduationYear ??
                        formatRoleLabel(candidate.baseRole)}
                    </Badge>
                  </button>
                )
              })
            )}
          </div>

          {actor.isAdmin ? (
            <div className="space-y-1.5">
              <Label htmlFor="dept-member-role">Department Role</Label>
              <Select
                value={role}
                onValueChange={(value) => setRole(value as DepartmentMemberRole)}
              >
                <SelectTrigger id="dept-member-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="JUNIOR">Junior</SelectItem>
                  <SelectItem value="IN_CHARGE">In-charge</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Assigned Role</span>
              <Badge variant="outline" className="font-mono">
                Junior
              </Badge>
            </div>
          )}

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
            <Button type="submit" disabled={!selectedUserId || isSubmitting}>
              {isSubmitting ? "Adding..." : "Add to Team"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DepartmentsView({
  actor,
  onDepartmentsChanged,
}: {
  actor: AuthUser
  onDepartmentsChanged: () => Promise<void>
}) {
  const [departments, setDepartments] = useState<DepartmentRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editingDept, setEditingDept] = useState<DepartmentRecord | null>(null)
  const [addingDept, setAddingDept] = useState<DepartmentRecord | null>(null)
  const [pingMember, setPingMember] = useState<DepartmentMemberRecord | null>(
    null,
  )
  const [confirmToggleDept, setConfirmToggleDept] =
    useState<DepartmentRecord | null>(null)
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<{
    dept: DepartmentRecord
    member: DepartmentMemberRecord
  } | null>(null)
  const actorCanPing = canSendSlackPing(actor)

  const reload = useCallback(() => {
    setRefreshTick((t) => t + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    listDepartments(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDepartments(res.departments)
          setError(null)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Failed to load departments.",
          )
          setLoading(false)
        }
      })

    return () => {
      controller.abort()
    }
  }, [refreshTick])

  const handleToggleActive = async (dept: DepartmentRecord) => {
    setBusyKey(`archive:${dept.id}`)
    setError(null)
    try {
      await updateDepartment(dept.id, { isActive: !dept.isActive })
      setConfirmToggleDept(null)
      reload()
      await onDepartmentsChanged()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not update department.",
      )
    } finally {
      setBusyKey(null)
    }
  }

  const handleToggleMemberRole = async (
    dept: DepartmentRecord,
    userId: string,
    currentRole: DepartmentMemberRole,
  ) => {
    const nextRole: DepartmentMemberRole =
      currentRole === "IN_CHARGE" ? "JUNIOR" : "IN_CHARGE"
    setBusyKey(`role:${dept.id}:${userId}`)
    setError(null)
    try {
      await updateDepartmentMemberRole(dept.id, userId, nextRole)
      reload()
      await onDepartmentsChanged()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not change member role.",
      )
    } finally {
      setBusyKey(null)
    }
  }

  const handleRemoveMember = async (dept: DepartmentRecord, userId: string) => {
    setBusyKey(`remove:${dept.id}:${userId}`)
    setError(null)
    try {
      await removeDepartmentMember(dept.id, userId)
      setConfirmRemoveMember(null)
      reload()
      await onDepartmentsChanged()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not remove member.",
      )
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations Teams · Wings & In-Charges"
        title="Departments"
        description="Department In-charges with scoped delegation can add or remove Juniors inside their own team immediately. All changes are logged."
        badge={
          <Badge variant="outline" className="font-mono text-[11px]">
            {departments.length} Wing{departments.length === 1 ? "" : "s"}
          </Badge>
        }
        actions={
          actor.isAdmin && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingDept(null)
                setFormOpen(true)
              }}
              className="gap-1.5"
            >
              <Plus className="size-3.5" />
              <span>Create Department</span>
            </Button>
          )
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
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
          Loading departments...
        </div>
      ) : departments.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-1.5">
            <p className="text-sm font-medium">No operational departments</p>
            <p className="text-xs text-muted-foreground">
              {actor.isAdmin
                ? "Create your first department to organize operational teams."
                : "You are not currently assigned to an operational department."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {departments.map((dept) => (
            <Card key={dept.id} className={!dept.isActive ? "opacity-75" : ""}>
              <CardHeader className="border-b border-border/70 pb-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <Building2 className="size-4 text-muted-foreground" />
                        <span>{dept.name}</span>
                      </CardTitle>
                      {dept.slackChannelHint && (
                        <Badge
                          variant="outline"
                          className="gap-1 font-mono text-[11px]"
                        >
                          <Hash className="size-3" />
                          {dept.slackChannelHint.replace(/^#/, "")}
                        </Badge>
                      )}
                      {!dept.isActive && (
                        <Badge variant="secondary" className="font-mono">
                          Archived
                        </Badge>
                      )}
                      {!actor.isAdmin && dept.canManageMembers && (
                        <Badge
                          variant="default"
                          className="gap-1 font-mono text-[11px]"
                        >
                          <ShieldCheck className="size-3" />
                          Delegated Manager
                        </Badge>
                      )}
                    </div>
                    <CardDescription className="text-xs">
                      {dept.description ?? "No description provided."}
                    </CardDescription>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {dept.inChargeCount} in-charge · {dept.juniorCount} junior
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {dept.canManageMembers && dept.isActive && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setAddingDept(dept)}
                        className="gap-1.5"
                      >
                        <UserPlus className="size-3.5" />
                        <span>Add Member</span>
                      </Button>
                    )}

                    {actor.isAdmin && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          title="Edit department"
                          onClick={() => {
                            setEditingDept(dept)
                            setFormOpen(true)
                          }}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          disabled={busyKey === `archive:${dept.id}`}
                          title={
                            dept.isActive
                              ? "Archive department"
                              : "Restore department"
                          }
                          aria-label={
                            dept.isActive
                              ? `Archive ${dept.name}`
                              : `Restore ${dept.name}`
                          }
                          onClick={() => setConfirmToggleDept(dept)}
                        >
                          {dept.isActive ? (
                            <Archive className="size-3.5" />
                          ) : (
                            <ArchiveRestore className="size-3.5" />
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                {dept.members.length === 0 ? (
                  <div className="p-6 text-center font-mono text-xs text-muted-foreground">
                    No active members assigned to {dept.name} yet.
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="px-4">Member</TableHead>
                        <TableHead>Year / Batch</TableHead>
                        <TableHead>Team Role</TableHead>
                        {(actor.isAdmin || dept.canManageMembers || actorCanPing) && (
                          <TableHead className="px-4 text-right">
                            Actions
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dept.members.map((member) => {
                        const canRemoveRow =
                          actor.isAdmin ||
                          (dept.canManageMembers && member.role === "JUNIOR")

                        return (
                          <TableRow key={member.id}>
                            <TableCell className="px-4">
                              <div className="flex items-center gap-3">
                                {member.avatarUrl ? (
                                  <img
                                    src={member.avatarUrl}
                                    alt={member.name}
                                    referrerPolicy="no-referrer"
                                    className="size-7 shrink-0 rounded-full border border-border object-cover"
                                  />
                                ) : (
                                  <div className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-[11px] font-medium">
                                    {getInitials(member.name)}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium">
                                    {member.name}
                                  </p>
                                  <p className="truncate font-mono text-[11px] text-muted-foreground">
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
                              <Badge
                                variant={
                                  member.role === "IN_CHARGE"
                                    ? "default"
                                    : "outline"
                                }
                                className="font-mono"
                              >
                                {member.role === "IN_CHARGE"
                                  ? "In-charge"
                                  : "Junior"}
                              </Badge>
                            </TableCell>

                            {(actor.isAdmin ||
                              dept.canManageMembers ||
                              actorCanPing) && (
                              <TableCell className="px-4 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {actorCanPing && member.canDmSlack && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      title="Ping on Slack"
                                      onClick={() => setPingMember(member)}
                                    >
                                      <Send className="size-3.5" />
                                    </Button>
                                  )}
                                  {actor.isAdmin && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      disabled={
                                        busyKey ===
                                        `role:${dept.id}:${member.userId}`
                                      }
                                      title={
                                        member.role === "IN_CHARGE"
                                          ? "Demote to Junior"
                                          : "Promote to In-charge"
                                      }
                                      onClick={() =>
                                        void handleToggleMemberRole(
                                          dept,
                                          member.userId,
                                          member.role,
                                        )
                                      }
                                    >
                                      <ArrowUpDown className="size-3.5" />
                                    </Button>
                                  )}

                                  {(actor.isAdmin || dept.canManageMembers) &&
                                    (canRemoveRow ? (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        disabled={
                                          busyKey ===
                                          `remove:${dept.id}:${member.userId}`
                                        }
                                        title="Remove from department"
                                        aria-label={`Remove ${member.name} from ${dept.name}`}
                                        onClick={() =>
                                          setConfirmRemoveMember({
                                            dept,
                                            member,
                                          })
                                        }
                                      >
                                        <UserMinus className="size-3.5" />
                                      </Button>
                                    ) : (
                                      <span
                                        title="Only a Super Admin can modify In-charges"
                                        className="inline-flex size-7 items-center justify-center text-muted-foreground/50"
                                      >
                                        <Lock className="size-3.5" />
                                      </span>
                                    ))}
                                </div>
                              </TableCell>
                            )}
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {formOpen && (
        <DepartmentFormDialog
          key={editingDept?.id ?? "new-dept"}
          open={formOpen}
          onOpenChange={setFormOpen}
          editingDepartment={editingDept}
          onSaved={() => {
            reload()
            void onDepartmentsChanged()
          }}
        />
      )}

      {addingDept && (
        <AddDepartmentMemberDialog
          key={addingDept.id}
          open={Boolean(addingDept)}
          onOpenChange={(open) => {
            if (!open) {
              setAddingDept(null)
            }
          }}
          department={addingDept}
          actor={actor}
          onAdded={() => {
            reload()
            void onDepartmentsChanged()
          }}
        />
      )}

      {pingMember && (
        <SlackPingDialog
          key={pingMember.userId}
          open={Boolean(pingMember)}
          onOpenChange={(open) => {
            if (!open) {
              setPingMember(null)
            }
          }}
          targetUserId={pingMember.userId}
          targetName={pingMember.name}
          targetEmail={pingMember.email}
        />
      )}

      <ConfirmActionDialog
        open={Boolean(confirmToggleDept)}
        onOpenChange={(open) => {
          if (!open) setConfirmToggleDept(null)
        }}
        title={
          confirmToggleDept?.isActive
            ? "Archive Department"
            : "Restore Department"
        }
        destructive={Boolean(confirmToggleDept?.isActive)}
        description={
          confirmToggleDept
            ? confirmToggleDept.isActive
              ? `Archive "${confirmToggleDept.name}"? Team permissions granted through it will pause until restored.`
              : `Restore "${confirmToggleDept.name}" to active departments?`
            : ""
        }
        confirmLabel={
          confirmToggleDept?.isActive ? "Archive Department" : "Restore"
        }
        busy={Boolean(
          confirmToggleDept && busyKey === `archive:${confirmToggleDept.id}`,
        )}
        onConfirm={() => {
          if (confirmToggleDept) {
            return handleToggleActive(confirmToggleDept)
          }
        }}
      />

      <ConfirmActionDialog
        open={Boolean(confirmRemoveMember)}
        onOpenChange={(open) => {
          if (!open) setConfirmRemoveMember(null)
        }}
        title="Remove Department Member"
        description={
          confirmRemoveMember
            ? `Remove ${confirmRemoveMember.member.name} from ${confirmRemoveMember.dept.name}?`
            : ""
        }
        confirmLabel="Remove Member"
        busy={Boolean(
          confirmRemoveMember &&
            busyKey ===
              `remove:${confirmRemoveMember.dept.id}:${confirmRemoveMember.member.userId}`,
        )}
        onConfirm={() => {
          if (confirmRemoveMember) {
            return handleRemoveMember(
              confirmRemoveMember.dept,
              confirmRemoveMember.member.userId,
            )
          }
        }}
      />
    </div>
  )
}
