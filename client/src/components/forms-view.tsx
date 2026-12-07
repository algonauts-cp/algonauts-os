import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
  Search,
  Share2,
  Trash2,
  UserPlus,
} from "lucide-react"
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
import { BentoStatCard, PageHeader } from "@/components/ui/page-header"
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
  type CheckinFieldMapping,
  createForm,
  deleteForm,
  downloadFormSubmissionsCsv,
  type FormDetailRecord,
  type FormFieldInput,
  type FormFieldType,
  type FormStatus,
  type FormSummaryRecord,
  type FormsWorkspaceResponse,
  type FormVisibility,
  getFormDetail,
  listFormSubmissions,
  listFormsWorkspace,
  promoteWaitlistedSubmission,
  syncFormCheckins,
  updateForm,
} from "@/lib/api"

type DetailSubTab = "builder" | "responses" | "share"

interface DraftFieldRow {
  localId: string
  key: string
  label: string
  helpText: string
  fieldType: FormFieldType
  required: boolean
  placeholder: string
  optionsText: string
  checkinMapping: CheckinFieldMapping | "NONE"
}

const FIELD_TYPE_LABELS: Array<{ value: FormFieldType; label: string }> = [
  { value: "SHORT_TEXT", label: "Short Text" },
  { value: "LONG_TEXT", label: "Long Paragraph" },
  { value: "EMAIL", label: "Email Address" },
  { value: "PHONE", label: "Phone Number" },
  { value: "NUMBER", label: "Number" },
  { value: "SELECT", label: "Dropdown Choice" },
  { value: "MULTI_SELECT", label: "Multi-Select Chips" },
  { value: "CHECKBOX", label: "Yes / No Checkbox" },
  { value: "URL", label: "Web URL" },
]

const CHECKIN_MAPPING_OPTIONS: Array<{
  value: CheckinFieldMapping | "NONE"
  label: string
}> = [
  { value: "NONE", label: "No check-in column link" },
  { value: "PARTICIPANT_NAME", label: "Participant Name" },
  { value: "PARTICIPANT_EMAIL", label: "Participant Email" },
  { value: "ROLL_NUMBER", label: "Roll / Student ID" },
  { value: "BATCH", label: "Batch / Graduation Year" },
  { value: "TEAM_OR_HANDLE", label: "Team Name / CF Handle" },
  { value: "NOTES", label: "Check-in Desk Notes" },
]

const FORM_PRESETS: Array<{
  id: string
  label: string
  title: string
  description: string
  visibility: FormVisibility
  autoSyncCheckin: boolean
  fields: FormFieldInput[]
}> = [
  {
    id: "event-registration",
    label: "Event Registration",
    title: "Contest & Event Registration",
    description:
      "Register with your college email and Codeforces handle to receive your check-in pass.",
    visibility: "PUBLIC",
    autoSyncCheckin: true,
    fields: [
      {
        key: "full_name",
        label: "Full Name",
        fieldType: "SHORT_TEXT",
        required: true,
        placeholder: "e.g. Aarav Sharma",
        options: [],
        checkinMapping: "PARTICIPANT_NAME",
      },
      {
        key: "email",
        label: "College Email",
        fieldType: "EMAIL",
        required: true,
        placeholder: "name@nst.edu",
        options: [],
        checkinMapping: "PARTICIPANT_EMAIL",
      },
      {
        key: "roll_number",
        label: "Roll Number",
        fieldType: "SHORT_TEXT",
        required: true,
        placeholder: "2025BTECH001",
        options: [],
        checkinMapping: "ROLL_NUMBER",
      },
      {
        key: "batch",
        label: "Batch / Year",
        fieldType: "SELECT",
        required: true,
        options: ["First Year", "Second Year", "Third Year", "Fourth Year"],
        checkinMapping: "BATCH",
      },
      {
        key: "cf_handle",
        label: "Codeforces Handle or Team Name",
        fieldType: "SHORT_TEXT",
        required: false,
        placeholder: "tourist or Team Binary",
        options: [],
        checkinMapping: "TEAM_OR_HANDLE",
      },
    ],
  },
  {
    id: "workshop-feedback",
    label: "Workshop Feedback",
    title: "Session Feedback & Topic Requests",
    description:
      "Quick 1-minute post-session pulse from attendees to help Algonauts improve future workshops.",
    visibility: "PUBLIC",
    autoSyncCheckin: false,
    fields: [
      {
        key: "email",
        label: "Email (Optional for Certificate Follow-up)",
        fieldType: "EMAIL",
        required: false,
        placeholder: "name@nst.edu",
        options: [],
        checkinMapping: null,
      },
      {
        key: "rating",
        label: "Session Rating",
        fieldType: "SELECT",
        required: true,
        options: ["5 - Excellent", "4 - Good", "3 - Okay", "2 - Needs Work", "1 - Poor"],
        checkinMapping: null,
      },
      {
        key: "topics_next",
        label: "Topics You Want Covered Next",
        fieldType: "MULTI_SELECT",
        required: false,
        options: [
          "Dynamic Programming",
          "Graphs & Trees",
          "Segment Trees",
          "System Design / Backend",
          "Mock ICPC Contests",
        ],
        checkinMapping: null,
      },
      {
        key: "notes",
        label: "Suggestions / Feedback",
        fieldType: "LONG_TEXT",
        required: false,
        placeholder: "What worked well and what should we change?",
        options: [],
        checkinMapping: null,
      },
    ],
  },
]

function isoToLocalDatetimeInput(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function toDraftFields(form: FormDetailRecord): DraftFieldRow[] {
  return form.fields.map((f, index) => ({
    localId: f.id || `field-${index}`,
    key: f.key,
    label: f.label,
    helpText: f.helpText ?? "",
    fieldType: f.fieldType,
    required: f.required,
    placeholder: f.placeholder ?? "",
    optionsText: f.options.join(", "),
    checkinMapping: f.checkinMapping ?? "NONE",
  }))
}

function formatAnswerCell(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—"
  if (Array.isArray(val)) return val.length > 0 ? val.join(", ") : "—"
  if (typeof val === "boolean") return val ? "Yes" : "No"
  return String(val)
}

function FormDetailEditor({
  form,
  events,
  onFormUpdated,
  onFormDeleted,
  onBanner,
}: {
  form: FormDetailRecord
  events: FormsWorkspaceResponse["events"]
  onFormUpdated: (updated: FormDetailRecord) => void
  onFormDeleted: (deletedId: string) => void
  onBanner: (banner: { type: "success" | "error"; message: string }) => void
}) {
  const [subTab, setSubTab] = useState<DetailSubTab>("builder")
  const [title, setTitle] = useState(form.title)
  const [slug, setSlug] = useState(form.slug)
  const [description, setDescription] = useState(form.description ?? "")
  const [status, setStatus] = useState<FormStatus>(form.status)
  const [visibility, setVisibility] = useState<FormVisibility>(form.visibility)
  const [eventId, setEventId] = useState(form.eventId ?? "NONE")
  const [autoSyncCheckin, setAutoSyncCheckin] = useState(form.autoSyncCheckin)
  const [allowMultiple, setAllowMultiple] = useState(form.allowMultiple)
  const [maxSubmissionsInput, setMaxSubmissionsInput] = useState(() =>
    form.maxSubmissions !== null ? String(form.maxSubmissions) : "",
  )
  const [waitlistEnabled, setWaitlistEnabled] = useState(form.waitlistEnabled)
  const [closesAt, setClosesAt] = useState(() =>
    isoToLocalDatetimeInput(form.closesAt),
  )
  const [confirmationMessage, setConfirmationMessage] = useState(
    form.confirmationMessage ?? "",
  )
  const [fields, setFields] = useState<DraftFieldRow[]>(() =>
    toDraftFields(form),
  )

  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [promotingId, setPromotingId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [loadingMoreSubmissions, setLoadingMoreSubmissions] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const [responseSearch, setResponseSearch] = useState("")

  const publicUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/f/${form.slug}`
      : `/f/${form.slug}`

  const filteredSubmissions = useMemo(() => {
    const q = responseSearch.trim().toLowerCase()
    if (!q) return form.submissions
    return form.submissions.filter((sub) => {
      const base = [
        sub.submitterName ?? "",
        sub.submitterEmail ?? "",
        sub.passCode ?? "",
        ...Object.values(sub.answers).map(formatAnswerCell),
      ]
        .join(" ")
        .toLowerCase()
      return base.includes(q)
    })
  }, [form.submissions, responseSearch])

  const unsyncedCount = useMemo(
    () =>
      form.submissions.filter(
        (s) => s.status === "CONFIRMED" && !s.syncedCheckinId,
      ).length,
    [form.submissions],
  )

  const handleAddField = () => {
    setFields((prev) => [
      ...prev,
      {
        localId: `new-${Date.now()}-${prev.length}`,
        key: "",
        label: `Question ${prev.length + 1}`,
        helpText: "",
        fieldType: "SHORT_TEXT",
        required: false,
        placeholder: "",
        optionsText: "",
        checkinMapping: "NONE",
      },
    ])
  }

  const handleMoveField = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= fields.length) return
    setFields((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  const handleUpdateField = (
    localId: string,
    patch: Partial<DraftFieldRow>,
  ) => {
    setFields((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row)),
    )
  }

  const handleRemoveField = (localId: string) => {
    if (fields.length <= 1) return
    setFields((prev) => prev.filter((row) => row.localId !== localId))
  }

  const buildFieldsPayload = (): FormFieldInput[] =>
    fields.map((row) => ({
      ...(row.key ? { key: row.key } : {}),
      label: row.label.trim(),
      helpText: row.helpText.trim() || null,
      fieldType: row.fieldType,
      required: row.required,
      placeholder: row.placeholder.trim() || null,
      options:
        row.fieldType === "SELECT" || row.fieldType === "MULTI_SELECT"
          ? row.optionsText
              .split(",")
              .map((opt) => opt.trim())
              .filter(Boolean)
          : [],
      checkinMapping: row.checkinMapping === "NONE" ? null : row.checkinMapping,
    }))

  const handleSaveForm = async (e?: FormEvent, statusOverride?: FormStatus) => {
    e?.preventDefault()
    const rawCap = maxSubmissionsInput.trim()
    let parsedMaxSubmissions: number | null = null
    if (rawCap) {
      const capNum = Number(rawCap)
      if (!Number.isInteger(capNum) || capNum < 1 || capNum > 20000) {
        onBanner({
          type: "error",
          message: "Seat cap must be a whole number between 1 and 20,000.",
        })
        return
      }
      parsedMaxSubmissions = capNum
    }

    setSaving(true)
    try {
      const nextStatus = statusOverride ?? status
      const resolvedEventId = eventId === "NONE" ? null : eventId
      const res = await updateForm(form.id, {
        title: title.trim(),
        slug: slug.trim() || null,
        description: description.trim() || null,
        status: nextStatus,
        visibility,
        eventId: resolvedEventId,
        autoSyncCheckin: Boolean(resolvedEventId && autoSyncCheckin),
        allowMultiple,
        maxSubmissions: parsedMaxSubmissions,
        waitlistEnabled: Boolean(parsedMaxSubmissions && waitlistEnabled),
        closesAt: closesAt ? new Date(closesAt).toISOString() : null,
        confirmationMessage: confirmationMessage.trim() || null,
        fields: buildFieldsPayload(),
      })
      onFormUpdated(res.form)
      onBanner({
        type: "success",
        message: statusOverride
          ? `Form "${res.form.title}" marked ${nextStatus}.`
          : `Saved changes to "${res.form.title}".`,
      })
    } catch (err) {
      onBanner({
        type: "error",
        message: err instanceof ApiError ? err.message : "Failed to save form.",
      })
    } finally {
      setSaving(false)
    }
  }

  const handlePromoteSubmission = async (submissionId: string) => {
    setPromotingId(submissionId)
    try {
      const res = await promoteWaitlistedSubmission(form.id, submissionId)
      onFormUpdated(res.form)
      onBanner({
        type: "success",
        message:
          "Promoted waitlisted registration to Confirmed and dispatched pass notification.",
      })
    } catch (err) {
      onBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not promote waitlisted submission.",
      })
    } finally {
      setPromotingId(null)
    }
  }

  const handleSyncToCheckin = async () => {
    setSyncing(true)
    try {
      const res = await syncFormCheckins(form.id)
      const detailRes = await getFormDetail(form.id)
      onFormUpdated(detailRes.form)
      onBanner({
        type: "success",
        message: `Synced ${res.syncedCount} new check-in pass(es) (${res.alreadyLinkedCount} linked, ${res.skippedMissingIdentityCount} skipped without name/email).`,
      })
    } catch (err) {
      onBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Check-in sync failed.",
      })
    } finally {
      setSyncing(false)
    }
  }

  const handleLoadMoreSubmissions = async () => {
    const cursor = form.submissionsNextCursor
    if (!cursor || loadingMoreSubmissions) return
    setLoadingMoreSubmissions(true)
    try {
      const res = await listFormSubmissions(form.id, { cursor, limit: 100 })
      const seen = new Set(form.submissions.map((item) => item.id))
      const appended = res.submissions.filter((item) => !seen.has(item.id))
      onFormUpdated({
        ...form,
        submissions: [...form.submissions, ...appended],
        submissionsNextCursor: res.nextCursor,
      })
    } catch (err) {
      onBanner({
        type: "error",
        message:
          err instanceof ApiError
            ? err.message
            : "Could not load additional form responses.",
      })
    } finally {
      setLoadingMoreSubmissions(false)
    }
  }

  const handleExportCsv = async () => {
    setExporting(true)
    try {
      await downloadFormSubmissionsCsv(form.id, `${form.slug}-submissions.csv`)
    } catch (err) {
      onBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to export CSV.",
      })
    } finally {
      setExporting(false)
    }
  }

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopiedUrl(true)
      window.setTimeout(() => setCopiedUrl(false), 1800)
    } catch {
      onBanner({
        type: "error",
        message: "Clipboard unavailable; copy the URL manually.",
      })
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await deleteForm(form.id)
      setConfirmDeleteOpen(false)
      onFormDeleted(form.id)
    } catch (err) {
      onBanner({
        type: "error",
        message:
          err instanceof ApiError ? err.message : "Failed to delete form.",
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Card>
      <CardHeader className="border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base">{form.title}</CardTitle>
              <Badge variant="outline" className="font-mono text-[10px]">
                {form.status}
              </Badge>
              <Badge variant="secondary" className="font-mono text-[10px]">
                {form.visibility === "CLUB_ONLY" ? "CLUB ONLY" : "PUBLIC"}
              </Badge>
            </div>
            <CardDescription className="mt-1 font-mono text-xs">
              /f/{form.slug} · {form.fieldCount} field(s) ·{" "}
              {form.submissionCount} response(s)
              {form.event ? ` · Linked to ${form.event.title}` : ""}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border p-1">
            {(
              [
                { id: "builder", label: "Builder" },
                { id: "responses", label: `Responses (${form.submissionCount})` },
                { id: "share", label: "Share" },
              ] as const
            ).map((tab) => (
              <Button
                key={tab.id}
                type="button"
                size="sm"
                variant={subTab === tab.id ? "default" : "ghost"}
                onClick={() => setSubTab(tab.id)}
                className="text-xs"
              >
                {tab.label}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-5">
        {subTab === "builder" ? (
          <form onSubmit={(e) => void handleSaveForm(e)} className="space-y-6">
            <AiAutofillBar
              formKey="form_builder"
              getCurrentValues={() => ({
                title,
                slug,
                description,
                confirmationMessage,
                fields,
              })}
              onApply={(resFields) => {
                if (typeof resFields.title === "string") setTitle(resFields.title)
                if (typeof resFields.slug === "string") setSlug(resFields.slug)
                if (typeof resFields.description === "string")
                  setDescription(resFields.description)
                if (typeof resFields.confirmationMessage === "string")
                  setConfirmationMessage(resFields.confirmationMessage)
                if (Array.isArray(resFields.fields)) {
                  const mapped: DraftFieldRow[] = resFields.fields
                    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
                    .map((f, idx) => ({
                      localId: `ai-fld-${Date.now()}-${idx}`,
                      key: String(f.key ?? `field_${idx + 1}`),
                      label: String(f.label ?? "Question"),
                      helpText: String(f.helpText ?? ""),
                      fieldType: String(f.fieldType ?? "SHORT_TEXT") as FormFieldType,
                      required: Boolean(f.required),
                      placeholder: String(f.placeholder ?? ""),
                      optionsText: String(f.optionsText ?? ""),
                      checkinMapping: String(f.checkinMapping ?? "NONE") as CheckinFieldMapping | "NONE",
                    }))
                  if (mapped.length > 0) setFields(mapped)
                }
              }}
              placeholder="e.g. Build Winter Hackathon team registration with college email, GitHub, CF handle, T-shirt size..."
              buttonLabel="AI Build Form"
            />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="form-title" className="text-xs">
                  Form Title
                </Label>
                <Input
                  id="form-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="form-slug" className="text-xs">
                  Public URL Slug (`/f/...`)
                </Label>
                <Input
                  id="form-slug"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="winter-cp-workshop"
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="form-description" className="text-xs">
                  Description / Instructions
                </Label>
                <textarea
                  id="form-description"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring"
                  placeholder="Instructions displayed at the top of the student form..."
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Status</Label>
                <Select
                  value={status}
                  onValueChange={(v) => setStatus(v as FormStatus)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DRAFT">Draft (Hidden)</SelectItem>
                    <SelectItem value="PUBLISHED">
                      Published (Live Link Active)
                    </SelectItem>
                    <SelectItem value="CLOSED">Closed</SelectItem>
                    <SelectItem value="ARCHIVED">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Access Visibility</Label>
                <Select
                  value={visibility}
                  onValueChange={(v) => setVisibility(v as FormVisibility)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PUBLIC">
                      Public Campus Link (No Login Required)
                    </SelectItem>
                    <SelectItem value="CLUB_ONLY">
                      Algonauts Club Members Only
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Linked Event (Optional)</Label>
                <Select value={eventId} onValueChange={setEventId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">No Linked Event</SelectItem>
                    {events.map((ev) => (
                      <SelectItem key={ev.id} value={ev.id}>
                        {ev.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="form-closes-at" className="text-xs">
                  Close Deadline (Optional)
                </Label>
                <Input
                  id="form-closes-at"
                  type="datetime-local"
                  value={closesAt}
                  onChange={(e) => setClosesAt(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="form-max-submissions" className="text-xs">
                  Seat Cap / Max Confirmed (Optional)
                </Label>
                <Input
                  id="form-max-submissions"
                  type="number"
                  min={1}
                  max={20000}
                  value={maxSubmissionsInput}
                  onChange={(e) => setMaxSubmissionsInput(e.target.value)}
                  placeholder="Unlimited (e.g. 120)"
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="form-confirmation" className="text-xs">
                  Post-Submit Confirmation Message (Optional)
                </Label>
                <Input
                  id="form-confirmation"
                  value={confirmationMessage}
                  onChange={(e) => setConfirmationMessage(e.target.value)}
                  placeholder="Thanks for registering! Bring your student ID to LHC-101."
                />
              </div>

              <div className="flex flex-wrap gap-4 md:col-span-2">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={autoSyncCheckin}
                    disabled={eventId === "NONE"}
                    onChange={(e) => setAutoSyncCheckin(e.target.checked)}
                    className="size-4 accent-foreground"
                  />
                  <span>
                    Auto-issue Event Check-in Pass (`ALG-XXX`) on submit
                  </span>
                </label>

                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={allowMultiple}
                    onChange={(e) => setAllowMultiple(e.target.checked)}
                    className="size-4 accent-foreground"
                  />
                  <span>Allow multiple submissions from the same email</span>
                </label>

                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={waitlistEnabled}
                    disabled={!maxSubmissionsInput.trim()}
                    onChange={(e) => setWaitlistEnabled(e.target.checked)}
                    className="size-4 accent-foreground"
                  />
                  <span>Enable automatic waitlist when seat cap is full</span>
                </label>
              </div>
            </div>

            <div className="space-y-3 border-t border-border/70 pt-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium">Form Fields</h3>
                  <p className="text-xs text-muted-foreground">
                    Configure questions, validation, and Check-in Desk column
                    mapping.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddField}
                  className="gap-1.5"
                >
                  <Plus className="size-3.5" />
                  <span>Add Field</span>
                </Button>
              </div>

              <div className="space-y-3">
                {fields.map((field, index) => (
                  <div
                    key={field.localId}
                    className="space-y-3 rounded-lg border border-border bg-muted/15 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Field #{index + 1}
                        {field.key ? ` · key: ${field.key}` : ""}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={index === 0}
                          onClick={() => handleMoveField(index, -1)}
                          title="Move field up"
                        >
                          <ArrowUp className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={index === fields.length - 1}
                          onClick={() => handleMoveField(index, 1)}
                          title="Move field down"
                        >
                          <ArrowDown className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={fields.length <= 1}
                          onClick={() => handleRemoveField(field.localId)}
                          title="Remove field"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div className="space-y-1">
                        <Label className="text-[11px]">Label</Label>
                        <Input
                          value={field.label}
                          onChange={(e) =>
                            handleUpdateField(field.localId, {
                              label: e.target.value,
                            })
                          }
                          required
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px]">Field Type</Label>
                        <Select
                          value={field.fieldType}
                          onValueChange={(nextType) =>
                            handleUpdateField(field.localId, {
                              fieldType: nextType as FormFieldType,
                            })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FIELD_TYPE_LABELS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px]">
                          Event Check-in Sync Column
                        </Label>
                        <Select
                          value={field.checkinMapping}
                          onValueChange={(nextMap) =>
                            handleUpdateField(field.localId, {
                              checkinMapping: nextMap as
                                | CheckinFieldMapping
                                | "NONE",
                            })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CHECKIN_MAPPING_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px]">Placeholder</Label>
                        <Input
                          value={field.placeholder}
                          onChange={(e) =>
                            handleUpdateField(field.localId, {
                              placeholder: e.target.value,
                            })
                          }
                          placeholder="Optional hint inside input"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px]">Help Text</Label>
                        <Input
                          value={field.helpText}
                          onChange={(e) =>
                            handleUpdateField(field.localId, {
                              helpText: e.target.value,
                            })
                          }
                          placeholder="Displayed below field"
                        />
                      </div>

                      <div className="flex items-end pb-2">
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) =>
                              handleUpdateField(field.localId, {
                                required: e.target.checked,
                              })
                            }
                            className="size-4 accent-foreground"
                          />
                          <span>Required field</span>
                        </label>
                      </div>

                      {(field.fieldType === "SELECT" ||
                        field.fieldType === "MULTI_SELECT") && (
                        <div className="space-y-1 md:col-span-3">
                          <Label className="text-[11px]">
                            Options (comma-separated)
                          </Label>
                          <Input
                            value={field.optionsText}
                            onChange={(e) =>
                              handleUpdateField(field.localId, {
                                optionsText: e.target.value,
                              })
                            }
                            placeholder="First Year, Second Year, Third Year, Fourth Year"
                            required
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 text-destructive hover:text-destructive"
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 className="size-3.5" />
                <span>Delete Form</span>
              </Button>

              <div className="flex flex-wrap items-center gap-2">
                {status !== "PUBLISHED" && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void handleSaveForm(undefined, "PUBLISHED")}
                  >
                    Save &amp; Publish
                  </Button>
                )}
                <Button type="submit" disabled={saving} className="gap-1.5">
                  <Save className="size-3.5" />
                  <span>{saving ? "Saving..." : "Save Form"}</span>
                </Button>
              </div>
            </div>
          </form>
        ) : subTab === "responses" ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                  value={responseSearch}
                  onChange={(e) => setResponseSearch(e.target.value)}
                  placeholder="Filter responses..."
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {form.eventId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={syncing || form.submissions.length === 0}
                    onClick={() => void handleSyncToCheckin()}
                    className="gap-1.5 text-xs"
                  >
                    <UserPlus className="size-3.5" />
                    <span>
                      {syncing
                        ? "Syncing..."
                        : unsyncedCount > 0
                          ? `Sync ${unsyncedCount} to Event Check-in`
                          : "Verify Check-in Sync"}
                    </span>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={exporting || form.submissions.length === 0}
                  onClick={() => void handleExportCsv()}
                  className="gap-1.5 text-xs"
                >
                  <Download className="size-3.5" />
                  <span>{exporting ? "Exporting..." : "Download CSV"}</span>
                </Button>
              </div>
            </div>

            {filteredSubmissions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-10 text-center font-mono text-xs text-muted-foreground">
                {form.submissions.length === 0
                  ? "No submissions received yet. Share the form link to collect responses."
                  : "No submissions matched the current filter."}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Submitted</TableHead>
                      <TableHead className="text-xs">Submitter</TableHead>
                      <TableHead className="text-xs">Seat Status</TableHead>
                      <TableHead className="text-xs">Pass</TableHead>
                      {form.fields.map((field) => (
                        <TableHead key={field.id} className="text-xs">
                          {field.label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSubmissions.map((sub) => (
                      <TableRow key={sub.id}>
                        <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                          {new Date(sub.createdAt).toLocaleString([], {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-medium">
                            {sub.submitterName || "Anonymous"}
                          </p>
                          {sub.submitterEmail && (
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {sub.submitterEmail}
                            </p>
                          )}
                        </TableCell>
                        <TableCell>
                          {sub.status === "WAITLISTED" ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="amber"
                                className="font-mono text-[10px]"
                              >
                                Waitlist
                                {sub.waitlistPosition
                                  ? ` #${sub.waitlistPosition}`
                                  : ""}
                              </Badge>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={promotingId === sub.id}
                                onClick={() =>
                                  void handlePromoteSubmission(sub.id)
                                }
                                className="h-6 px-2 text-[11px]"
                              >
                                {promotingId === sub.id
                                  ? "Promoting..."
                                  : "Promote"}
                              </Button>
                            </div>
                          ) : (
                            <Badge
                              variant="emerald"
                              className="font-mono text-[10px]"
                            >
                              Confirmed
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {sub.passCode ? (
                            <Badge
                              variant="outline"
                              className="font-mono text-[10px]"
                            >
                              {sub.passCode}
                            </Badge>
                          ) : (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                        {form.fields.map((field) => (
                          <TableCell
                            key={field.id}
                            className="max-w-[220px] truncate text-xs"
                            title={formatAnswerCell(sub.answers[field.key])}
                          >
                            {formatAnswerCell(sub.answers[field.key])}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {form.submissions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[11px] text-muted-foreground">
                  Showing {form.submissions.length} of {form.submissionCount} response(s)
                </span>
                {form.submissionsNextCursor && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={loadingMoreSubmissions}
                    onClick={() => void handleLoadMoreSubmissions()}
                    className="h-7 gap-1.5 text-xs"
                  >
                    {loadingMoreSubmissions
                      ? "Loading more..."
                      : "Load more responses"}
                  </Button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium">Shareable Form URL</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {publicUrl}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyShareUrl()}
                    className="gap-1.5 text-xs"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="size-3.5" />
                        <span>Copied Link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </Button>
                  <a
                    href={`/f/${form.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-muted"
                  >
                    <ExternalLink className="size-3.5" />
                    <span>Open Form</span>
                  </a>
                </div>
              </div>

              {form.status !== "PUBLISHED" && (
                <div className="flex items-start gap-2 rounded-md border border-border bg-background p-3 text-xs text-muted-foreground">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>
                    This form is currently <strong>{form.status}</strong>.
                    Students visiting the link will see a closed message until
                    you publish it.
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {form.status !== "PUBLISHED" && (
                <Button
                  type="button"
                  size="sm"
                  disabled={saving}
                  onClick={() => void handleSaveForm(undefined, "PUBLISHED")}
                >
                  Publish Form Now
                </Button>
              )}
              {form.status === "PUBLISHED" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void handleSaveForm(undefined, "CLOSED")}
                >
                  Close Submissions
                </Button>
              )}
              {form.status !== "DRAFT" && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => void handleSaveForm(undefined, "DRAFT")}
                >
                  Revert to Draft
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>

      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Form</DialogTitle>
            <DialogDescription>
              Delete "{form.title}" along with its {form.submissionCount}{" "}
              recorded response(s)? Linked Event Check-in passes already created
              will be preserved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={() => void handleDelete()}
            >
              {deleting ? "Deleting..." : "Delete Form"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

export function FormsView({ actor }: { actor: AuthUser }) {
  const [forms, setForms] = useState<FormSummaryRecord[]>([])
  const [events, setEvents] = useState<FormsWorkspaceResponse["events"]>([])
  const [canManage, setCanManage] = useState(
    () =>
      actor.isAdmin ||
      actor.permissions.includes("forms:manage") ||
      actor.permissions.includes("events:create"),
  )
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null)
  const [detail, setDetail] = useState<FormDetailRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [creatingPreset, setCreatingPreset] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [banner, setBanner] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [listSeq, setListSeq] = useState(0)
  const [detailSeq, setDetailSeq] = useState(0)

  const reloadList = useCallback((refreshDetail = true) => {
    setIsRefreshing(true)
    setListSeq((s) => s + 1)
    if (refreshDetail) {
      setDetailSeq((s) => s + 1)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    listFormsWorkspace(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setCanManage(res.canManage)
        setForms(res.forms)
        setEvents(res.events)
        setSelectedFormId((prev) =>
          prev && res.forms.some((f) => f.id === prev)
            ? prev
            : (res.forms[0]?.id ?? null),
        )
        if (!res.canManage) {
          setDetail(null)
        }
        setBanner((prev) => (prev?.type === "error" ? null : prev))
        setLoading(false)
        setIsRefreshing(false)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setBanner({
          type: "error",
          message:
            err instanceof ApiError ? err.message : "Failed to load forms.",
        })
        setLoading(false)
        setIsRefreshing(false)
      })
    return () => controller.abort()
  }, [listSeq])

  useEffect(() => {
    if (!canManage || !selectedFormId) {
      return
    }
    const controller = new AbortController()
    getFormDetail(selectedFormId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDetail(res.form)
          setLoadingDetail(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setBanner({
            type: "error",
            message:
              err instanceof ApiError
                ? err.message
                : "Failed to inspect selected form.",
          })
          setLoadingDetail(false)
        }
      })
    return () => controller.abort()
  }, [canManage, selectedFormId, detailSeq])

  const handleSelectForm = (formId: string) => {
    if (formId === selectedFormId) return
    setLoadingDetail(true)
    setSelectedFormId(formId)
  }

  const handleCreateFromPreset = async (presetId?: string) => {
    const preset = FORM_PRESETS.find((p) => p.id === presetId)
    setCreatingPreset(presetId ?? "blank")
    setBanner(null)
    try {
      const res = await createForm(
        preset
          ? {
              title: preset.title,
              description: preset.description,
              status: "DRAFT",
              visibility: preset.visibility,
              eventId: null,
              autoSyncCheckin: preset.autoSyncCheckin,
              allowMultiple: false,
              fields: preset.fields,
            }
          : {
              title: "New Club Form",
              description: null,
              status: "DRAFT",
              visibility: "PUBLIC",
              eventId: null,
              autoSyncCheckin: false,
              allowMultiple: false,
              fields: [
                {
                  key: "full_name",
                  label: "Full Name",
                  fieldType: "SHORT_TEXT",
                  required: true,
                  options: [],
                  checkinMapping: "PARTICIPANT_NAME",
                },
                {
                  key: "email",
                  label: "Email Address",
                  fieldType: "EMAIL",
                  required: true,
                  options: [],
                  checkinMapping: "PARTICIPANT_EMAIL",
                },
              ],
            },
      )
      setDetail(res.form)
      setSelectedFormId(res.form.id)
      reloadList(false)
      setBanner({
        type: "success",
        message: `Created draft form "${res.form.title}". Configure fields and publish when ready.`,
      })
    } catch (err) {
      setBanner({
        type: "error",
        message: err instanceof ApiError ? err.message : "Could not create form.",
      })
    } finally {
      setCreatingPreset(null)
    }
  }

  const handleCopyLink = async (form: FormSummaryRecord) => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/f/${form.slug}`
        : `/f/${form.slug}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(form.id)
      window.setTimeout(() => setCopiedId(null), 1800)
    } catch {
      // Ignore clipboard failures
    }
  }

  const totalSubmissions = forms.reduce(
    (sum, item) => sum + item.submissionCount,
    0,
  )
  const publishedCount = forms.filter((f) => f.status === "PUBLISHED").length

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Registrations & Surveys"
        liveDot={publishedCount > 0}
        title="Forms Builder"
        description="Publish native Algonauts registration and feedback forms with /f/ links, CSV exports, and Event Check-in sync."
        actions={
          <>
            {canManage && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(creatingPreset)}
                  onClick={() => void handleCreateFromPreset("event-registration")}
                >
                  + Event Registration
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(creatingPreset)}
                  onClick={() => void handleCreateFromPreset("workshop-feedback")}
                >
                  + Feedback Survey
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={Boolean(creatingPreset)}
                  onClick={() => void handleCreateFromPreset()}
                  className="gap-1.5"
                >
                  <Plus className="size-3.5" />
                  <span>Blank Form</span>
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={isRefreshing}
              onClick={() => void reloadList()}
              title="Refresh forms and responses"
              aria-label="Refresh forms and responses"
            >
              <RefreshCw
                className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
            </Button>
          </>
        }
      />

      {banner && (
        <div
          role={banner.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
            banner.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-muted/40 text-foreground"
          }`}
        >
          {banner.type === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <BentoStatCard
          label={canManage ? "Total Forms" : "Open Forms"}
          value={forms.length}
          badge="Workspace"
          badgeVariant="outline"
          icon={<ClipboardList className="size-4" />}
          footer="Active builder registry"
        />
        <BentoStatCard
          label="Published Live"
          value={publishedCount}
          badge={publishedCount > 0 ? "Accepting" : "Drafts"}
          badgeVariant={publishedCount > 0 ? "emerald" : "outline"}
          icon={<Share2 className="size-4" />}
          footer="Public /f/ URLs"
        />
        <BentoStatCard
          label="Total Submissions"
          value={totalSubmissions}
          badge="Synced"
          badgeVariant="indigo"
          icon={<CheckCircle2 className="size-4" />}
          footer="CSV & check-in ready"
        />
      </div>

      {loading ? (
        <div className="p-10 text-center font-mono text-xs text-muted-foreground">
          Loading club forms...
        </div>
      ) : !canManage ? (
        <Card>
          <CardHeader className="border-b border-border/70">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <ClipboardList className="size-4 text-muted-foreground" />
              Active Club Forms
            </CardTitle>
            <CardDescription className="text-xs">
              Open any published form below to register or submit feedback.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {forms.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No published club forms are open right now.
              </p>
            ) : (
              <div className="divide-y divide-border/70">
                {forms.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">{item.title}</p>
                        {item.event && (
                          <Badge
                            variant="outline"
                            className="font-mono text-[10px]"
                          >
                            {item.event.title}
                          </Badge>
                        )}
                      </div>
                      {item.description && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {item.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleCopyLink(item)}
                        className="gap-1 text-xs"
                      >
                        <Share2 className="size-3.5" />
                        <span>
                          {copiedId === item.id ? "Copied" : "Copy Link"}
                        </span>
                      </Button>
                      <a
                        href={`/f/${item.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-foreground px-3 text-xs font-medium text-background"
                      >
                        <span>Fill Form</span>
                        <ExternalLink className="size-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardHeader className="border-b border-border/70 pb-3">
              <CardTitle className="text-sm font-medium">Club Forms</CardTitle>
              <CardDescription className="text-xs">
                Select a form to edit questions or inspect responses.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {forms.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No forms yet. Use <strong>+ Event Registration</strong> or{" "}
                  <strong>Blank Form</strong> above to launch one.
                </div>
              ) : (
                <div className="divide-y divide-border/70">
                  {forms.map((item) => {
                    const isSelected = item.id === selectedFormId
                    return (
                      <div
                        key={item.id}
                        className={`p-3.5 transition-colors ${
                          isSelected ? "bg-muted/50" : "hover:bg-muted/25"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectForm(item.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate text-xs font-medium">
                              {item.title}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                              /f/{item.slug} ·{" "}
                              {item.maxSubmissions !== null
                                ? `${item.confirmedCount}/${item.maxSubmissions} seats`
                                : `${item.submissionCount} response(s)`}
                              {item.waitlistCount > 0
                                ? ` · ${item.waitlistCount} waitlisted`
                                : ""}
                            </p>
                          </button>

                          <div className="flex items-center gap-1">
                            <Badge
                              variant={
                                item.status === "PUBLISHED"
                                  ? "default"
                                  : "outline"
                              }
                              className="font-mono text-[10px]"
                            >
                              {item.status}
                            </Badge>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              title="Copy form link"
                              onClick={() => void handleCopyLink(item)}
                            >
                              {copiedId === item.id ? (
                                <Check className="size-3.5" />
                              ) : (
                                <Copy className="size-3.5" />
                              )}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="lg:col-span-8">
            {!selectedFormId ? (
              <Card>
                <CardContent className="p-10 text-center text-xs text-muted-foreground">
                  Select a form from the left or create a new one to start
                  building fields.
                </CardContent>
              </Card>
            ) : loadingDetail || !detail || detail.id !== selectedFormId ? (
              <Card>
                <CardContent className="p-10 text-center font-mono text-xs text-muted-foreground">
                  Loading form workspace...
                </CardContent>
              </Card>
            ) : (
              <FormDetailEditor
                key={`${detail.id}-${detail.updatedAt}`}
                form={detail}
                events={events}
                onFormUpdated={(updated) => {
                  setDetail(updated)
                  reloadList(false)
                }}
                onFormDeleted={(deletedId) => {
                  setDetail(null)
                  setSelectedFormId((prev) => (prev === deletedId ? null : prev))
                  reloadList(false)
                  setBanner({
                    type: "success",
                    message: "Form deleted cleanly.",
                  })
                }}
                onBanner={setBanner}
              />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
