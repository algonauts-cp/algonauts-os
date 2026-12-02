import { useState, type FormEvent } from "react"
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Shield,
} from "lucide-react"
import { AiAutofillBar } from "@/components/ui/ai-autofill-bar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
  assignMemberRoles,
  type AssignedRoleSummary,
  type AuthUser,
  type BaseRole,
  commitMemberCsvImport,
  createMember,
  type CsvPreviewResult,
  type MemberRecord,
  previewMemberCsvImport,
  type RoleRecord,
  updateMember,
} from "@/lib/api"
import { formatRoleLabel } from "@/lib/roles"

const CSV_TEMPLATE = [
  "name,email,graduationYear,batch,cfHandle,baseRole",
  "Full Name,student@adypu.edu.in,2028,2024-28,,standard",
].join("\n")

export function MemberFormDialog({
  open,
  onOpenChange,
  actor,
  editingMember,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  actor: AuthUser
  editingMember: MemberRecord | null
  onSaved: (saved: MemberRecord) => void
}) {
  const isEdit = Boolean(editingMember)
  const [name, setName] = useState(editingMember?.name ?? "")
  const [email, setEmail] = useState(editingMember?.email ?? "")
  const [baseRole, setBaseRole] = useState<BaseRole>(
    editingMember?.baseRole ?? "MEMBER",
  )
  const [graduationYear, setGraduationYear] = useState(
    editingMember?.graduationYear ? String(editingMember.graduationYear) : "",
  )
  const [batch, setBatch] = useState(editingMember?.batch ?? "")
  const [cfHandle, setCfHandle] = useState(editingMember?.cfHandle ?? "")
  const [allowPersonalEmail, setAllowPersonalEmail] = useState(
    editingMember?.allowPersonalEmail ?? false,
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const parsedYear = graduationYear.trim()
      ? Number(graduationYear.trim())
      : null
    if (
      parsedYear !== null &&
      (!Number.isInteger(parsedYear) || parsedYear < 2020 || parsedYear > 2040)
    ) {
      setError("Graduation year must be between 2020 and 2040.")
      return
    }

    setIsSubmitting(true)
    try {
      const saved = editingMember
        ? await updateMember(editingMember.id, {
            name: name.trim(),
            baseRole,
            ...(actor.baseRole === "SUPER_ADMIN" ? { allowPersonalEmail } : {}),
            graduationYear: parsedYear,
            batch: batch.trim() || null,
            cfHandle: cfHandle.trim() || null,
          })
        : await createMember({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            baseRole,
            ...(actor.baseRole === "SUPER_ADMIN" ? { allowPersonalEmail } : {}),
            graduationYear: parsedYear,
            batch: batch.trim() || null,
            cfHandle: cfHandle.trim() || null,
          })
      onSaved(saved)
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save member.",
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
            {isEdit ? "Edit Member" : "Provision Club Member"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update club profile details and base role."
              : "Add a pre-provisioned Google account. Members default to @adypu.edu.in."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <AiAutofillBar
            formKey="member_profile"
            getCurrentValues={() => ({
              name,
              email,
              graduationYear,
              batch,
              cfHandle,
            })}
            onApply={(fields) => {
              if (typeof fields.name === "string") setName(fields.name)
              if (typeof fields.email === "string" && !isEdit)
                setEmail(fields.email)
              if (typeof fields.graduationYear === "string")
                setGraduationYear(fields.graduationYear)
              if (typeof fields.batch === "string") setBatch(fields.batch)
              if (typeof fields.cfHandle === "string") setCfHandle(fields.cfHandle)
            }}
            placeholder="Paste member intro/email/CF link to extract fields..."
          />

          <div className="space-y-1.5">
            <Label htmlFor="member-name">Full Name</Label>
            <Input
              id="member-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="member-email">Google Email</Label>
            <Input
              id="member-email"
              type="email"
              required
              disabled={isEdit}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@adypu.edu.in"
              className="font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="member-role">Access Tier</Label>
              <Select
                value={baseRole}
                onValueChange={(value) => setBaseRole(value as BaseRole)}
              >
                <SelectTrigger id="member-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MEMBER">
                    Standard (Custom Roles Only)
                  </SelectItem>
                  {actor.baseRole === "SUPER_ADMIN" && (
                    <SelectItem value="SUPER_ADMIN">Super Admin</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="member-year">Graduation Year</Label>
              <Input
                id="member-year"
                type="number"
                min={2020}
                max={2040}
                value={graduationYear}
                onChange={(e) => setGraduationYear(e.target.value)}
                placeholder="2028"
                className="font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="member-batch">Batch</Label>
              <Input
                id="member-batch"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
                placeholder="2024-28"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="member-cf">Codeforces Handle</Label>
              <Input
                id="member-cf"
                value={cfHandle}
                onChange={(e) => setCfHandle(e.target.value)}
                placeholder="aarav_cp"
                className="font-mono text-xs"
              />
            </div>
          </div>

          {actor.baseRole === "SUPER_ADMIN" && (
            <label className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs">
              <input
                type="checkbox"
                checked={allowPersonalEmail}
                onChange={(e) => setAllowPersonalEmail(e.target.checked)}
                className="size-3.5 accent-foreground"
              />
              <span>
                Allow personal Gmail exception (Super Admin privilege)
              </span>
            </label>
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
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? "Saving..."
                : isEdit
                  ? "Save Changes"
                  : "Add Member"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function AssignRolesDialog({
  open,
  onOpenChange,
  member,
  availableRoles,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: MemberRecord
  availableRoles: RoleRecord[]
  onSaved: (memberId: string, roles: AssignedRoleSummary[]) => void
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    member.roles.map((r) => r.id),
  )
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleRole = (roleId: string) => {
    setSelectedIds((prev) =>
      prev.includes(roleId)
        ? prev.filter((id) => id !== roleId)
        : [...prev, roleId],
    )
  }

  const handleSave = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const roles = await assignMemberRoles(member.id, selectedIds)
      onSaved(member.id, roles)
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not update roles.",
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="size-4 text-muted-foreground" />
            Assign Custom Roles
          </DialogTitle>
          <DialogDescription>
            {member.name} ({formatRoleLabel(member.baseRole)}) — members can
            hold multiple dynamic roles simultaneously.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {availableRoles.length === 0 ? (
            <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
              No custom roles created yet. Create roles from the Roles tab
              first.
            </p>
          ) : (
            availableRoles.map((role) => {
              const checked = selectedIds.includes(role.id)
              return (
                <label
                  key={role.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                    checked
                      ? "border-foreground bg-muted/40"
                      : "border-border hover:bg-muted/20"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRole(role.id)}
                    className="mt-0.5 size-4 accent-foreground"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{role.name}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {role.permissions.length} perms
                      </span>
                    </div>
                    {role.description && (
                      <p className="text-xs text-muted-foreground">
                        {role.description}
                      </p>
                    )}
                  </div>
                </label>
              )
            })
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
          <Button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
          >
            {isSaving ? "Saving..." : "Save Roles"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CsvImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: () => void
}) {
  const [csvText, setCsvText] = useState("")
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null)
  const [commitMessage, setCommitMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const handleDownloadSample = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "algonauts-members-template.csv"
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleFileChange = async (file: File | undefined) => {
    if (!file) {
      return
    }
    const text = await file.text()
    setCsvText(text)
    setPreview(null)
    setCommitMessage(null)
    setError(null)
  }

  const handlePreview = async () => {
    setError(null)
    setCommitMessage(null)
    setIsLoading(true)
    try {
      const result = await previewMemberCsvImport(csvText)
      setPreview(result)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not parse CSV input.",
      )
    } finally {
      setIsLoading(false)
    }
  }

  const handleCommit = async () => {
    setError(null)
    setIsLoading(true)
    try {
      const result = await commitMemberCsvImport(csvText)
      setCommitMessage(
        `Imported ${result.createdCount} member(s). Skipped ${result.skippedCount} existing, ${result.invalidCount} invalid.`,
      )
      setPreview(null)
      setCsvText("")
      onImported()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not import members.",
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 text-muted-foreground" />
            Bulk Import Members (CSV)
          </DialogTitle>
          <DialogDescription>
            Required columns: <code className="font-mono">name</code>,{" "}
            <code className="font-mono">email</code>. Optional:{" "}
            <code className="font-mono">graduationYear</code>,{" "}
            <code className="font-mono">batch</code>,{" "}
            <code className="font-mono">cfHandle</code>,{" "}
            <code className="font-mono">baseRole</code>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <AiAutofillBar
            formKey="csv_import"
            context={{ csvMode: "members" }}
            getCurrentValues={() => ({ csvText })}
            onApply={(fields) => {
              if (typeof fields.csvText === "string") {
                setCsvText(fields.csvText)
                setPreview(null)
              }
            }}
            placeholder="Paste messy member list (names, emails, batches, CF handles) to convert into CSV..."
            buttonLabel="Convert to CSV"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
              className="max-w-xs cursor-pointer text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadSample}
              className="gap-1.5 font-mono text-xs"
            >
              <Download className="size-3.5" />
              CSV Template
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="csv-textarea">Or paste CSV rows directly</Label>
            <textarea
              id="csv-textarea"
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value)
                setPreview(null)
              }}
              placeholder={CSV_TEMPLATE}
              className="w-full rounded-lg border border-input bg-transparent px-3 py-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          {preview && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default" className="font-mono">
                  {preview.summary.valid} valid
                </Badge>
                <Badge variant="secondary" className="font-mono">
                  {preview.summary.duplicateExisting} already exist
                </Badge>
                {preview.summary.invalid > 0 && (
                  <Badge variant="destructive" className="font-mono">
                    {preview.summary.invalid} invalid
                  </Badge>
                )}
              </div>

              <div className="max-h-56 overflow-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12 font-mono text-xs">#</TableHead>
                      <TableHead className="text-xs">Name</TableHead>
                      <TableHead className="text-xs">Email</TableHead>
                      <TableHead className="text-xs">Role</TableHead>
                      <TableHead className="text-xs">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.rows.map((row) => (
                      <TableRow key={`${row.rowNumber}-${row.email}`}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {row.rowNumber}
                        </TableCell>
                        <TableCell className="text-xs font-medium">
                          {row.name || "—"}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.email || "—"}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {formatRoleLabel(row.baseRole)}
                        </TableCell>
                        <TableCell className="text-xs">
                          {row.status === "valid" ? (
                            <Badge variant="default" className="font-mono">
                              Ready
                            </Badge>
                          ) : row.status === "duplicate_existing" ? (
                            <Badge variant="secondary" className="font-mono">
                              Skip
                            </Badge>
                          ) : (
                            <span className="font-mono text-[11px] text-destructive">
                              {row.reason}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {commitMessage && (
            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{commitMessage}</span>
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
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          {!preview ? (
            <Button
              type="button"
              disabled={!csvText.trim() || isLoading}
              onClick={() => void handlePreview()}
            >
              {isLoading ? "Validating..." : "Validate & Preview"}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={preview.summary.valid === 0 || isLoading}
              onClick={() => void handleCommit()}
            >
              {isLoading
                ? "Importing..."
                : `Import ${preview.summary.valid} Member${preview.summary.valid === 1 ? "" : "s"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
