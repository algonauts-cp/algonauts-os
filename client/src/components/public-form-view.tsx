import { useCallback, useEffect, useState, type FormEvent } from "react"
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Lock,
  MapPin,
  RefreshCw,
  Ticket,
} from "lucide-react"
import { AlgonautsLogo } from "@/components/algonauts-logo"
import { PassQrCodeGraphic } from "@/components/event-qr-dialogs"
import { GoogleSignInButton } from "@/components/google-signin-button"
import { ThemeToggle } from "@/components/theme-toggle"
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
  ApiError,
  type AuthConfig,
  buildEventPassQrPayload,
  getAuthConfig,
  getPublicForm,
  loginWithGoogle,
  type PublicFormResponse,
  type PublicFormSubmitResponse,
  submitPublicForm,
} from "@/lib/api"

function buildInitialAnswers(data: PublicFormResponse): Record<string, unknown> {
  const answers: Record<string, unknown> = {}
  for (const field of data.form.fields) {
    if (field.fieldType === "CHECKBOX") {
      answers[field.key] = false
    } else if (field.fieldType === "MULTI_SELECT") {
      answers[field.key] = []
    } else {
      let prefill = ""
      if (data.viewer) {
        const k = field.key.toLowerCase()
        if (
          field.checkinMapping === "PARTICIPANT_NAME" ||
          k === "name" ||
          k === "full_name" ||
          k === "participant_name"
        ) {
          prefill = data.viewer.name
        } else if (
          field.checkinMapping === "PARTICIPANT_EMAIL" ||
          field.fieldType === "EMAIL" ||
          k.includes("email")
        ) {
          prefill = data.viewer.email
        } else if (
          (field.checkinMapping === "BATCH" || k === "batch") &&
          data.viewer.batch
        ) {
          prefill = data.viewer.batch
        }
      }
      answers[field.key] = prefill
    }
  }
  return answers
}

function PublicFormRenderer({
  data,
  slug,
}: {
  data: PublicFormResponse
  slug: string
}) {
  const [answers, setAnswers] = useState<Record<string, unknown>>(() =>
    buildInitialAnswers(data),
  )
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitted, setSubmitted] =
    useState<PublicFormSubmitResponse["submission"] | null>(null)
  const [copiedPass, setCopiedPass] = useState(false)

  const handleToggleMultiSelect = (fieldKey: string, option: string) => {
    setAnswers((prev) => {
      const current = Array.isArray(prev[fieldKey])
        ? (prev[fieldKey] as string[])
        : []
      const next = current.includes(option)
        ? current.filter((item) => item !== option)
        : [...current, option]
      return { ...prev, [fieldKey]: next }
    })
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    for (const field of data.form.fields) {
      if (!field.required) continue
      const val = answers[field.key]
      if (field.fieldType === "SELECT") {
        if (typeof val !== "string" || !field.options.includes(val)) {
          setSubmitError(`Please select an option for "${field.label}".`)
          return
        }
      } else if (field.fieldType === "MULTI_SELECT") {
        if (!Array.isArray(val) || val.length === 0) {
          setSubmitError(`Please select at least one option for "${field.label}".`)
          return
        }
      } else if (field.fieldType === "CHECKBOX") {
        if (val !== true) {
          setSubmitError(`Please confirm "${field.label}".`)
          return
        }
      } else if (typeof val !== "string" || val.trim().length === 0) {
        setSubmitError(`Please fill in "${field.label}".`)
        return
      }
    }
    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await submitPublicForm(slug, answers)
      setSubmitted(res.submission)
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : "Could not submit your response. Please review your entries.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleCopyPass = async (passCode: string) => {
    try {
      await navigator.clipboard.writeText(passCode)
      setCopiedPass(true)
      window.setTimeout(() => setCopiedPass(false), 1800)
    } catch {
      // Ignore clipboard failures in restricted browsers
    }
  }

  if (submitted) {
    const isWaitlisted = submitted.status === "WAITLISTED"
    return (
      <Card>
        <CardHeader className="border-b border-border/70">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-muted-foreground">
            <CheckCircle2 className="size-4 text-foreground" />
            <span>
              {isWaitlisted
                ? `Waitlisted${submitted.waitlistPosition ? ` (#${submitted.waitlistPosition})` : ""}`
                : "Submission Recorded"}
            </span>
          </div>
          <CardTitle className="mt-1 text-xl">{data.form.title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <p className="text-sm leading-relaxed">
            {submitted.confirmationMessage}
          </p>

          {isWaitlisted && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs leading-relaxed">
              You are currently{" "}
              <strong>
                #{submitted.waitlistPosition ?? 1} on the waitlist
              </strong>
              .{" "}
              {data.viewer
                ? "Your Event Check-In QR Pass will be generated and emailed to your account automatically if an organizer promotes your registration."
                : "If an organizer promotes your registration, sign in with your Algonauts account or contact an organizer at the check-in desk for your QR Pass."}
            </div>
          )}

          {!isWaitlisted && submitted.passCode && (
            <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Ticket className="size-5 text-muted-foreground" />
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      Event Check-In Pass
                    </p>
                    <p className="font-mono text-xl font-semibold tracking-wider">
                      {submitted.passCode}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => void handleCopyPass(submitted.passCode!)}
                >
                  {copiedPass ? (
                    <>
                      <Check className="size-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" />
                      <span>Copy Pass</span>
                    </>
                  )}
                </Button>
              </div>

              {data.form.event && (
                <div className="flex justify-center pt-1">
                  <PassQrCodeGraphic
                    payload={buildEventPassQrPayload(
                      data.form.event.id,
                      submitted.passCode,
                    )}
                    passCode={submitted.passCode}
                    size={156}
                  />
                </div>
              )}

              {!data.viewer && (
                <p className="text-[11px] text-muted-foreground text-center">
                  Save or screenshot this QR pass now for check-in at the desk.
                </p>
              )}
            </div>
          )}

          {data.form.event && (
            <div className="rounded-lg border border-border/70 p-3 text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">
                {data.form.event.title}
              </p>
              <p className="flex items-center gap-1.5 font-mono">
                <Calendar className="size-3.5" />
                <span>
                  {new Date(data.form.event.startsAt).toLocaleString([], {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
              </p>
              {data.form.event.venueSummary && (
                <p className="flex items-center gap-1.5 font-mono">
                  <MapPin className="size-3.5" />
                  <span>{data.form.event.venueSummary}</span>
                </p>
              )}
            </div>
          )}
        </CardContent>
        <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" />
            <span>Open Algonauts OS</span>
          </a>
          {data.form.allowMultiple && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSubmitted(null)
                setAnswers(buildInitialAnswers(data))
              }}
            >
              Submit Another Response
            </Button>
          )}
        </CardFooter>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="border-b border-border/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-[10px] uppercase">
              {data.form.visibility === "CLUB_ONLY" ? "Club Members" : "Public Form"}
            </Badge>
            {data.form.maxSubmissions !== null && (
              <Badge
                variant={data.form.isFull ? "amber" : "indigo"}
                className="font-mono text-[10px]"
              >
                {data.form.isFull
                  ? `Full · Waitlist (${data.form.waitlistCount} queued)`
                  : `${data.form.remainingSeats} of ${data.form.maxSubmissions} seats left`}
              </Badge>
            )}
          </div>
          {data.form.closesAt && (
            <span className="font-mono text-[11px] text-muted-foreground">
              Closes{" "}
              {new Date(data.form.closesAt).toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
          )}
        </div>

        {data.form.isFull && data.form.waitlistEnabled && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              All <strong>{data.form.maxSubmissions}</strong> confirmed seats
              are currently filled. Submitting this form will place you on the{" "}
              <strong>Waitlist</strong>, and your pass will be issued if a spot
              opens up.
            </span>
          </div>
        )}

        <div>
          <CardTitle className="text-xl tracking-tight">
            {data.form.title}
          </CardTitle>
          {data.form.description && (
            <CardDescription className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed">
              {data.form.description}
            </CardDescription>
          )}
        </div>

        {data.form.event && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-xs">
            <span className="font-medium">{data.form.event.title}</span>
            <span className="font-mono text-muted-foreground">
              {new Date(data.form.event.startsAt).toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
            {data.form.event.venueSummary && (
              <span className="font-mono text-muted-foreground">
                · {data.form.event.venueSummary}
              </span>
            )}
            {data.form.autoSyncCheckin && (
              <Badge variant="secondary" className="font-mono text-[10px]">
                Instant Event Pass
              </Badge>
            )}
          </div>
        )}
      </CardHeader>

      <form onSubmit={(e) => void handleSubmit(e)}>
        <CardContent className="space-y-4 pt-5">
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {data.form.fields.map((field) => {
            const val = answers[field.key]
            const inputId = `pub-field-${field.id}`

            return (
              <div key={field.id} className="space-y-1.5">
                {field.fieldType !== "CHECKBOX" && (
                  <Label htmlFor={inputId} className="text-xs font-medium">
                    {field.label}
                    {field.required && (
                      <span className="ml-1 text-destructive">*</span>
                    )}
                  </Label>
                )}

                {field.fieldType === "LONG_TEXT" ? (
                  <textarea
                    id={inputId}
                    rows={3}
                    required={field.required}
                    value={typeof val === "string" ? val : ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    placeholder={field.placeholder ?? ""}
                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring"
                  />
                ) : field.fieldType === "SELECT" ? (
                  <Select
                    value={
                      typeof val === "string" && val.length > 0
                        ? val
                        : "__empty__"
                    }
                    onValueChange={(nextVal) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [field.key]: nextVal === "__empty__" ? "" : nextVal,
                      }))
                    }
                  >
                    <SelectTrigger id={inputId} className="w-full">
                      <SelectValue
                        placeholder={field.placeholder || "Select an option"}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__empty__">
                        {field.required
                          ? field.placeholder || "Select an option..."
                          : "No selection / Clear"}
                      </SelectItem>
                      {field.options.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : field.fieldType === "MULTI_SELECT" ? (
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {field.options.map((opt) => {
                      const selected =
                        Array.isArray(val) &&
                        (val as string[]).includes(opt)
                      return (
                        <button
                          key={opt}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            handleToggleMultiSelect(field.key, opt)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                            selected
                              ? "border-foreground bg-foreground text-background"
                              : "border-border bg-background hover:bg-muted/50"
                          }`}
                        >
                          {selected && <Check className="size-3" />}
                          <span>{opt}</span>
                        </button>
                      )
                    })}
                  </div>
                ) : field.fieldType === "CHECKBOX" ? (
                  <label
                    htmlFor={inputId}
                    className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3 text-xs hover:bg-muted/30"
                  >
                    <input
                      id={inputId}
                      type="checkbox"
                      checked={val === true}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [field.key]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 size-4 accent-foreground"
                    />
                    <span className="leading-relaxed">
                      {field.label}
                      {field.required && (
                        <span className="ml-1 text-destructive">*</span>
                      )}
                    </span>
                  </label>
                ) : (
                  <Input
                    id={inputId}
                    type={
                      field.fieldType === "EMAIL"
                        ? "email"
                        : field.fieldType === "NUMBER"
                          ? "number"
                          : field.fieldType === "URL"
                            ? "url"
                            : field.fieldType === "PHONE"
                              ? "tel"
                              : "text"
                    }
                    required={field.required}
                    value={typeof val === "string" ? val : ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    placeholder={field.placeholder ?? ""}
                  />
                )}

                {field.helpText && (
                  <p className="text-[11px] text-muted-foreground">
                    {field.helpText}
                  </p>
                )}
              </div>
            )
          })}
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
          <span className="font-mono text-[11px] text-muted-foreground">
            {data.viewer ? `Signed in as ${data.viewer.email}` : "Algonauts Club Form"}
          </span>
          <Button type="submit" disabled={submitting} className="gap-1.5">
            <ClipboardCheck className="size-3.5" />
            <span>
              {submitting
                ? "Submitting..."
                : data.form.isFull && data.form.waitlistEnabled
                  ? "Join Waitlist"
                  : "Submit Form"}
            </span>
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}

export function PublicFormView({ slug }: { slug: string }) {
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<PublicFormResponse | null>(null)
  const [errorStatus, setErrorStatus] = useState<number | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [reloadSeq, setReloadSeq] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getPublicForm(slug, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res)
          setErrorStatus(null)
          setErrorMessage(null)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        if (err instanceof ApiError) {
          setErrorStatus(err.status)
          setErrorMessage(err.message)
          if (err.status === 401) {
            void getAuthConfig(controller.signal)
              .then((cfg) => {
                if (!controller.signal.aborted) setAuthConfig(cfg)
              })
              .catch(() => {})
          }
        } else {
          setErrorStatus(500)
          setErrorMessage("Could not load this form right now.")
        }
        setLoading(false)
      })
    return () => controller.abort()
  }, [slug, reloadSeq])

  const handleGoogleSignIn = useCallback(async (idToken: string) => {
    setAuthError(null)
    try {
      await loginWithGoogle(idToken)
      setLoading(true)
      setReloadSeq((s) => s + 1)
    } catch (err) {
      setAuthError(
        err instanceof ApiError ? err.message : "Google sign-in failed.",
      )
    }
  }, [])

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 bg-dot-grid opacity-55" />
      <header className="relative z-10 border-b border-border/80 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <a href="/" className="flex items-center gap-2.5">
            <AlgonautsLogo size="sm" />
            <div>
              <p className="text-xs font-semibold tracking-tight">
                Algonauts OS
              </p>
              <p className="font-mono text-[10px] text-muted-foreground">
                /f/{slug}
              </p>
            </div>
          </a>
          <ThemeToggle />
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 items-start px-4 py-8">
        <div className="w-full">
          {loading ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center font-mono text-xs text-muted-foreground">
              Loading form...
            </div>
          ) : errorMessage ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-muted-foreground">
                  <Lock className="size-4" />
                  <span>
                    {errorStatus === 401
                      ? "Club Sign-In Required"
                      : "Form Unavailable"}
                  </span>
                </div>
                <CardTitle className="mt-1 text-lg">
                  {errorStatus === 401
                    ? "Algonauts Members Only"
                    : "Unable to Open Form"}
                </CardTitle>
                <CardDescription className="text-xs">
                  {errorMessage}
                </CardDescription>
              </CardHeader>

              {errorStatus === 401 && authConfig?.googleClientId && (
                <CardContent className="space-y-3">
                  {authError && (
                    <p className="text-xs text-destructive">{authError}</p>
                  )}
                  <GoogleSignInButton
                    clientId={authConfig.googleClientId}
                    onCredential={(token) => void handleGoogleSignIn(token)}
                    onLoadError={setAuthError}
                  />
                </CardContent>
              )}

              <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
                <a
                  href="/"
                  className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>Back to Algonauts OS</span>
                </a>
                {errorStatus !== 401 && errorStatus !== 404 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => {
                      setLoading(true)
                      setErrorMessage(null)
                      setReloadSeq((s) => s + 1)
                    }}
                  >
                    <RefreshCw className="size-3.5" />
                    <span>Retry</span>
                  </Button>
                )}
              </CardFooter>
            </Card>
          ) : data ? (
            <PublicFormRenderer
              key={`${data.form.id}-${data.viewer?.email ?? "anon"}`}
              data={data}
              slug={slug}
            />
          ) : null}
        </div>
      </main>

      <footer className="relative z-10 pb-6 text-center font-mono text-[11px] text-muted-foreground/75">
        <div className="flex flex-wrap items-center justify-center gap-2.5 px-4">
          <span>
            Built by{" "}
            <a
              href="https://github.com/skullxcode"
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 transition-colors hover:text-foreground"
            >
              skullxcode
            </a>
          </span>
          <span aria-hidden="true">·</span>
          <a
            href="/privacy"
            className="underline underline-offset-2 transition-colors hover:text-foreground"
          >
            Privacy Policy
          </a>
          <span aria-hidden="true">·</span>
          <a
            href="/terms"
            className="underline underline-offset-2 transition-colors hover:text-foreground"
          >
            Terms of Service
          </a>
        </div>
      </footer>
    </div>
  )
}
