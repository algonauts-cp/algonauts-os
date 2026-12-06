import { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  QrCode,
  RefreshCw,
  Ticket,
  Users,
} from "lucide-react"
import { EventPassQrDialog } from "@/components/event-qr-dialogs"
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
  BentoStatCard,
  PageHeader,
  SegmentedTabs,
} from "@/components/ui/page-header"
import {
  ApiError,
  type CheckinStatus,
  type EventCheckinRecord,
  type EventStatus,
  getMemberEventsPortal,
  type MemberEventPassRecord,
  type MemberEventsPortalResponse,
  type MemberPortalEventCard,
} from "@/lib/api"

function formatPortalDateRange(
  startsAtIso: string,
  endsAtIso: string,
  timezone?: string,
): string {
  const start = new Date(startsAtIso)
  const end = new Date(endsAtIso)
  if (Number.isNaN(start.getTime())) return startsAtIso
  const tz = timezone || undefined
  const datePart = start.toLocaleDateString([], {
    dateStyle: "medium",
    timeZone: tz,
  })
  const startTime = start.toLocaleTimeString([], {
    timeStyle: "short",
    timeZone: tz,
  })
  const endTime = Number.isNaN(end.getTime())
    ? ""
    : end.toLocaleTimeString([], { timeStyle: "short", timeZone: tz })
  return endTime ? `${datePart} · ${startTime} – ${endTime}` : `${datePart} · ${startTime}`
}

function formatCheckinStatusLabel(status: CheckinStatus): string {
  if (status === "CHECKED_IN") return "Checked In"
  if (status === "NO_SHOW") return "Marked No-Show"
  return "Pass Ready"
}

function getEventBadgeVariant(
  status: EventStatus,
): "default" | "emerald" | "indigo" | "amber" | "outline" {
  if (status === "LIVE") return "emerald"
  if (status === "READY") return "indigo"
  if (status === "COMPLETED") return "outline"
  return "amber"
}

function toQrCheckinRecord(pass: MemberEventPassRecord): EventCheckinRecord {
  return {
    id: pass.id,
    passCode: pass.passCode,
    participantName: pass.participantName,
    participantEmail: pass.participantEmail,
    rollNumber: null,
    batch: null,
    teamOrHandle: null,
    status: pass.status,
    assignedRoom: pass.assignedRoom
      ? {
          id: pass.assignedRoom.id,
          roomCode: pass.assignedRoom.roomCode,
          name: pass.assignedRoom.name,
          floorLabel: pass.assignedRoom.floorLabel,
        }
      : null,
    checkedInAt: pass.checkedInAt,
    checkedInBy: null,
    notes: null,
    createdAt: pass.event.startsAt,
  }
}

export function MemberPassesOverviewCard({
  onOpenEventsPortal,
}: {
  onOpenEventsPortal: () => void
}) {
  const [data, setData] = useState<MemberEventsPortalResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [qrTarget, setQrTarget] = useState<MemberEventPassRecord | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    getMemberEventsPortal(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res)
          setLoading(false)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [])

  const upcomingPasses = useMemo(() => {
    if (!data) return []
    return data.passes.filter((p) => p.event.status !== "COMPLETED")
  }, [data])

  const upcomingEventsCount = useMemo(() => {
    if (!data) return 0
    return data.events.filter((e) => e.status !== "COMPLETED").length
  }, [data])

  const nextPass = upcomingPasses[0] ?? data?.passes[0] ?? null
  const waitlistCount = data?.waitlistEntries.length ?? 0

  return (
    <>
      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Ticket className="size-4 text-muted-foreground" />
                <span>Events &amp; Entry Passes</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Upcoming club sessions, waitlists, and scannable registration passes.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={onOpenEventsPortal}
            >
              <span>All Events ({upcomingEventsCount})</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {loading ? (
            <p className="font-mono text-xs text-muted-foreground">
              Checking your event passes...
            </p>
          ) : nextPass ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="emerald" className="font-mono text-[10px]">
                    {nextPass.passCode}
                  </Badge>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {formatCheckinStatusLabel(nextPass.status)}
                  </Badge>
                  {upcomingPasses.length > 1 && (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      +{upcomingPasses.length - 1} more pass(es)
                    </span>
                  )}
                  {waitlistCount > 0 && (
                    <Badge variant="amber" className="font-mono text-[10px]">
                      {waitlistCount} waitlisted
                    </Badge>
                  )}
                </div>
                <p className="truncate text-sm font-semibold">
                  {nextPass.event.title}
                </p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {formatPortalDateRange(
                    nextPass.event.startsAt,
                    nextPass.event.endsAt,
                    nextPass.event.timezone,
                  )}
                  {nextPass.assignedRoom
                    ? ` · Room ${nextPass.assignedRoom.roomCode}`
                    : nextPass.event.venueSummary
                      ? ` · ${nextPass.event.venueSummary}`
                      : ""}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="gap-1.5"
                onClick={() => setQrTarget(nextPass)}
              >
                <QrCode className="size-3.5" />
                <span>Show QR Pass</span>
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border p-3.5 text-xs text-muted-foreground">
              <span>
                {upcomingEventsCount > 0
                  ? `${upcomingEventsCount} upcoming club event(s) open for discovery${
                      waitlistCount > 0
                        ? ` · you have ${waitlistCount} waitlisted spot(s)`
                        : ""
                    }.`
                  : "No active passes in your wallet yet."}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenEventsPortal}
              >
                Browse Upcoming Events
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {qrTarget && (
        <EventPassQrDialog
          open={Boolean(qrTarget)}
          onOpenChange={(open) => {
            if (!open) setQrTarget(null)
          }}
          eventId={qrTarget.eventId}
          eventTitle={qrTarget.event.title}
          checkin={toQrCheckinRecord(qrTarget)}
        />
      )}
    </>
  )
}

function EventCapacityPill({
  form,
}: {
  form: NonNullable<MemberPortalEventCard["registrationForm"]>
}) {
  if (form.maxSubmissions === null) {
    return (
      <Badge variant="outline" className="font-mono text-[10px]">
        {form.confirmedCount} registered
      </Badge>
    )
  }
  if (form.isFull) {
    return (
      <Badge
        variant={form.waitlistEnabled ? "amber" : "outline"}
        className="font-mono text-[10px]"
      >
        {form.waitlistEnabled
          ? `Full (${form.confirmedCount}/${form.maxSubmissions}) · Waitlist Open (${form.waitlistCount})`
          : `Full (${form.confirmedCount}/${form.maxSubmissions})`}
      </Badge>
    )
  }
  return (
    <Badge variant="indigo" className="font-mono text-[10px]">
      {form.remainingSeats} of {form.maxSubmissions} seats left
    </Badge>
  )
}

export function MemberEventsView() {
  const [data, setData] = useState<MemberEventsPortalResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [eventFilter, setEventFilter] = useState<"upcoming" | "past">("upcoming")
  const [qrPassTarget, setQrPassTarget] = useState<MemberEventPassRecord | null>(
    null,
  )

  useEffect(() => {
    const controller = new AbortController()
    getMemberEventsPortal(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res)
          setNowMs(Date.now())
          setError(null)
          setLoading(false)
          setRefreshing(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Could not load upcoming events and passes.",
          )
          setLoading(false)
          setRefreshing(false)
        }
      })
    return () => controller.abort()
  }, [reloadSeq])

  const passesByEventId = useMemo(() => {
    const map = new Map<string, MemberEventPassRecord>()
    for (const p of data?.passes ?? []) {
      if (!map.has(p.eventId)) map.set(p.eventId, p)
    }
    return map
  }, [data?.passes])

  const filteredEvents = useMemo(() => {
    const all = data?.events ?? []
    if (eventFilter === "past") {
      return all
        .filter((ev) => ev.status === "COMPLETED")
        .sort(
          (a, b) =>
            new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
        )
    }
    return all.filter((ev) => ev.status !== "COMPLETED")
  }, [data?.events, eventFilter])

  const upcomingCount = useMemo(
    () => (data?.events ?? []).filter((e) => e.status !== "COMPLETED").length,
    [data?.events],
  )
  const pastCount = useMemo(
    () => (data?.events ?? []).filter((e) => e.status === "COMPLETED").length,
    [data?.events],
  )
  const checkedInCount = useMemo(
    () => (data?.passes ?? []).filter((p) => p.status === "CHECKED_IN").length,
    [data?.passes],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Member Club Portal"
        liveDot={upcomingCount > 0}
        title="Events & My Passes"
        description="Discover upcoming workshops and contests, register directly, and pull up your QR entry pass at the venue desk."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true)
              setReloadSeq((seq) => seq + 1)
            }}
            className="gap-1.5"
          >
            <RefreshCw
              className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BentoStatCard
          label="My Event Passes"
          sublabel="Active & past passes"
          value={data?.passes.length ?? 0}
          badge={(data?.passes.length ?? 0) > 0 ? "Wallet" : "Empty"}
          badgeVariant={(data?.passes.length ?? 0) > 0 ? "emerald" : "outline"}
          icon={<Ticket className="size-4" />}
          footer="Matched automatically by club email"
        />
        <BentoStatCard
          label="Checked In"
          sublabel="Verified at venue"
          value={checkedInCount}
          badge="QR Scan"
          badgeVariant={checkedInCount > 0 ? "indigo" : "outline"}
          icon={<CheckCircle2 className="size-4" />}
          footer="Registration desk check-in records"
        />
        <BentoStatCard
          label="Waitlisted"
          sublabel="Pending capacity release"
          value={data?.waitlistEntries.length ?? 0}
          badge={
            (data?.waitlistEntries.length ?? 0) > 0 ? "Queued" : "None"
          }
          badgeVariant={
            (data?.waitlistEntries.length ?? 0) > 0 ? "amber" : "outline"
          }
          icon={<Clock className="size-4" />}
          footer="Auto-notified when promoted"
        />
        <BentoStatCard
          label="Upcoming Events"
          sublabel="Open club calendar"
          value={upcomingCount}
          badge="Live Feed"
          badgeVariant={upcomingCount > 0 ? "emerald" : "outline"}
          icon={<Calendar className="size-4" />}
          footer={`${pastCount} completed event(s) archived`}
        />
      </div>

      {/* My Passes & Waitlist Wallet */}
      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <QrCode className="size-4 text-muted-foreground" />
            <span>My QR Pass Wallet</span>
          </CardTitle>
          <CardDescription className="text-xs">
            Show these passes at the Registration Desk for instant QR check-in.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-5">
          {loading ? (
            <p className="py-6 text-center font-mono text-xs text-muted-foreground">
              Loading your passes...
            </p>
          ) : (data?.passes.length ?? 0) === 0 &&
            (data?.waitlistEntries.length ?? 0) === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              You don’t have any event passes or waitlisted registrations yet.
              Register for an upcoming event below to get your QR entry pass.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data?.passes.map((pass) => (
                <div
                  key={pass.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-muted/15 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge
                        variant={
                          pass.status === "CHECKED_IN"
                            ? "emerald"
                            : pass.status === "NO_SHOW"
                              ? "outline"
                              : "indigo"
                        }
                        className="font-mono text-[10px]"
                      >
                        {formatCheckinStatusLabel(pass.status)}
                      </Badge>
                      <span className="font-mono text-xs font-semibold tracking-wider">
                        {pass.passCode}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold">{pass.event.title}</h3>
                    <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                      <Calendar className="size-3.5 shrink-0" />
                      <span>
                        {formatPortalDateRange(
                          pass.event.startsAt,
                          pass.event.endsAt,
                          pass.event.timezone,
                        )}
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                      <MapPin className="size-3.5 shrink-0" />
                      <span>
                        {pass.assignedRoom
                          ? `Room ${pass.assignedRoom.roomCode} (${pass.assignedRoom.floorLabel})`
                          : pass.event.venueSummary || "Room assigned at venue"}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-border/60 pt-3">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {pass.checkedInAt
                        ? `Checked in ${new Date(pass.checkedInAt).toLocaleTimeString([], { timeStyle: "short" })}`
                        : "Present at desk"}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => setQrPassTarget(pass)}
                    >
                      <QrCode className="size-3.5" />
                      <span>Open QR Pass</span>
                    </Button>
                  </div>
                </div>
              ))}

              {data?.waitlistEntries.map((entry) => (
                <div
                  key={entry.submissionId}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/5 p-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="amber" className="font-mono text-[10px]">
                        Waitlisted #{entry.waitlistPosition}
                      </Badge>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        /f/{entry.formSlug}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold">
                      {entry.event?.title ?? entry.formTitle}
                    </h3>
                    {entry.event && (
                      <p className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                        <Calendar className="size-3.5 shrink-0" />
                        <span>
                          {formatPortalDateRange(
                            entry.event.startsAt,
                            entry.event.endsAt,
                            entry.event.timezone,
                          )}
                        </span>
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Your QR pass is generated automatically if an organizer
                      promotes your registration from the waitlist.
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upcoming & Past Events Discovery */}
      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Users className="size-4 text-muted-foreground" />
                <span>Club Events Calendar</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Register directly through official Algonauts forms with real-time
                seat availability.
              </CardDescription>
            </div>
            <SegmentedTabs
              value={eventFilter}
              onChange={(next) => setEventFilter(next)}
              items={[
                {
                  id: "upcoming",
                  label: "Upcoming & Live",
                  count: upcomingCount,
                },
                { id: "past", label: "Past", count: pastCount },
              ]}
            />
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {loading ? (
            <p className="py-8 text-center font-mono text-xs text-muted-foreground">
              Loading club events...
            </p>
          ) : filteredEvents.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
              {eventFilter === "upcoming"
                ? "No upcoming club events are published right now."
                : "No completed club events archived yet."}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredEvents.map((ev) => {
                const matchingPass = passesByEventId.get(ev.id)
                const form = ev.registrationForm
                const deadlinePassed = Boolean(
                  form?.closesAt &&
                    new Date(form.closesAt).getTime() <= nowMs,
                )

                return (
                  <div
                    key={ev.id}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-border p-4 transition-colors hover:bg-muted/15"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={getEventBadgeVariant(ev.status)}
                          className="font-mono text-[10px]"
                        >
                          {ev.status}
                        </Badge>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {ev.category}
                        </Badge>
                        {form && <EventCapacityPill form={form} />}
                      </div>

                      <div>
                        <h3 className="text-base font-semibold tracking-tight">
                          {ev.title}
                        </h3>
                        {ev.description && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                            {ev.description}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1 font-mono text-[11px] text-muted-foreground">
                        <p className="flex items-center gap-1.5">
                          <Calendar className="size-3.5 shrink-0" />
                          <span>
                            {formatPortalDateRange(
                              ev.startsAt,
                              ev.endsAt,
                              ev.timezone,
                            )}
                          </span>
                        </p>
                        {ev.venueSummary && (
                          <p className="flex items-center gap-1.5">
                            <MapPin className="size-3.5 shrink-0" />
                            <span>{ev.venueSummary}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {ev.leadName ? `Lead: ${ev.leadName}` : "Algonauts Event"}
                      </span>

                      {matchingPass ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="gap-1.5"
                          onClick={() => setQrPassTarget(matchingPass)}
                        >
                          <QrCode className="size-3.5" />
                          <span>Pass {matchingPass.passCode}</span>
                        </Button>
                      ) : ev.myWaitlist ? (
                        <Badge variant="amber" className="font-mono text-[10px]">
                          On Waitlist (#{ev.myWaitlist.waitlistPosition})
                        </Badge>
                      ) : ev.status === "COMPLETED" ? (
                        <span className="font-mono text-[11px] text-muted-foreground">
                          Event concluded
                        </span>
                      ) : form ? (
                        deadlinePassed ? (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            Registration Closed
                          </Badge>
                        ) : form.isFull && !form.waitlistEnabled ? (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            Seats Full
                          </Badge>
                        ) : (
                          <a
                            href={`/f/${form.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-foreground px-3 text-xs font-medium text-background transition-opacity hover:opacity-90"
                          >
                            <span>
                              {form.isFull && form.waitlistEnabled
                                ? "Join Waitlist"
                                : "Register Now"}
                            </span>
                            <ExternalLink className="size-3" />
                          </a>
                        )
                      ) : (
                        <span className="font-mono text-[11px] text-muted-foreground">
                          Registration opens soon
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {qrPassTarget && (
        <EventPassQrDialog
          open={Boolean(qrPassTarget)}
          onOpenChange={(open) => {
            if (!open) setQrPassTarget(null)
          }}
          eventId={qrPassTarget.eventId}
          eventTitle={qrPassTarget.event.title}
          checkin={toQrCheckinRecord(qrPassTarget)}
        />
      )}
    </div>
  )
}
