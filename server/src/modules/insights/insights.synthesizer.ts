import { z } from "zod"
import {
  AssetStage,
  CheckinStatus,
  CheckoutStatus,
  EventStatus,
  IncidentStatus,
  InsightScope,
  ProcurementStatus,
  RunsheetStatus,
  WorkflowTaskStatus,
} from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"

export interface InsightRiskItem {
  severity: "LOW" | "MEDIUM" | "HIGH"
  area: string
  message: string
}

export interface InsightRecommendationItem {
  ownerHint: string
  action: string
  impact: string
}

export interface SynthesizedInsightDraft {
  title: string
  summary: string
  highlights: string[]
  risks: InsightRiskItem[]
  recommendations: InsightRecommendationItem[]
  metricsSnapshot: Record<string, unknown>
}

const geminiOutputSchema = z.object({
  summary: z.string().trim().min(20).max(2000),
  highlights: z.array(z.string().trim().min(4).max(300)).min(2).max(6),
  risks: z
    .array(
      z.object({
        severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
        area: z.string().trim().min(2).max(60),
        message: z.string().trim().min(5).max(300),
      }),
    )
    .max(6),
  recommendations: z
    .array(
      z.object({
        ownerHint: z.string().trim().min(2).max(60),
        action: z.string().trim().min(5).max(300),
        impact: z.string().trim().min(4).max(200),
      }),
    )
    .min(1)
    .max(6),
})

async function buildClubPulseDraft(): Promise<SynthesizedInsightDraft> {
  const prisma = requirePrismaClient()
  const now = new Date()

  const [
    activeMembers,
    departments,
    upcomingMeetings,
    activeEvents,
    openTasks,
    blockedTasks,
    openIncidents,
    criticalIncidents,
    inventoryItems,
    overdueCheckouts,
    cfProfiles,
  ] = await Promise.all([
    prisma.user.count({ where: { isActive: true } }),
    prisma.department.count({ where: { isActive: true } }),
    prisma.meeting.count({
      where: { status: "SCHEDULED", startsAt: { gte: now } },
    }),
    prisma.event.findMany({
      where: {
        status: {
          in: [
            EventStatus.DRAFT,
            EventStatus.PLANNING,
            EventStatus.READY,
            EventStatus.LIVE,
          ],
        },
      },
      select: {
        id: true,
        title: true,
        status: true,
        _count: { select: { rooms: true, roster: true } },
      },
    }),
    prisma.eventTask.count({
      where: { status: { not: WorkflowTaskStatus.VERIFIED } },
    }),
    prisma.eventTask.count({
      where: { status: WorkflowTaskStatus.BLOCKED },
    }),
    prisma.eventIncident.count({
      where: { status: { not: IncidentStatus.RESOLVED } },
    }),
    prisma.eventIncident.count({
      where: {
        status: { not: IncidentStatus.RESOLVED },
        severity: "CRITICAL",
      },
    }),
    prisma.inventoryItem.findMany({
      where: { isActive: true },
      select: { id: true, name: true, availableQty: true, minThreshold: true },
    }),
    prisma.inventoryCheckout.count({
      where: {
        status: CheckoutStatus.CHECKED_OUT,
        dueAt: { lt: now },
      },
    }),
    prisma.codeforcesProfile.findMany({
      select: { rating: true, problemsSolved30d: true },
    }),
  ])

  const lowStockItems = inventoryItems.filter(
    (item) => item.availableQty <= item.minThreshold,
  )
  const unmappedEvents = activeEvents.filter((e) => e._count.rooms === 0)
  const unstaffedEvents = activeEvents.filter((e) => e._count.roster === 0)
  const totalSolves30d = cfProfiles.reduce(
    (sum, p) => sum + p.problemsSolved30d,
    0,
  )

  const risks: InsightRiskItem[] = []
  if (criticalIncidents > 0) {
    risks.push({
      severity: "HIGH",
      area: "Live Event Ops",
      message: `${criticalIncidents} critical live event incident(s) require immediate triage.`,
    })
  }
  if (overdueCheckouts > 0 || lowStockItems.length > 0) {
    risks.push({
      severity: overdueCheckouts > 0 ? "HIGH" : "MEDIUM",
      area: "Store & Inventory",
      message: `${overdueCheckouts} overdue store return(s) and ${lowStockItems.length} item(s) at or below minimum threshold.`,
    })
  }
  if (unmappedEvents.length > 0 || unstaffedEvents.length > 0) {
    risks.push({
      severity: "MEDIUM",
      area: "Events Readiness",
      message: `${unmappedEvents.length} active event(s) lack NST room allocations and ${unstaffedEvents.length} lack assigned crew.`,
    })
  }
  if (blockedTasks > 0) {
    risks.push({
      severity: "MEDIUM",
      area: "Workflow DAG",
      message: `${blockedTasks} workflow task(s) are explicitly blocked across active events.`,
    })
  }
  if (activeMembers > 0 && cfProfiles.length / activeMembers < 0.5) {
    risks.push({
      severity: "LOW",
      area: "Academy Participation",
      message: `Only ${cfProfiles.length}/${activeMembers} active members have linked Codeforces handles.`,
    })
  }

  const recommendations: InsightRecommendationItem[] = []
  if (overdueCheckouts > 0) {
    recommendations.push({
      ownerHint: "Store Coordinator",
      action:
        "Follow up with custodians holding overdue store hardware before scheduling the next contest.",
      impact: "Restores stock availability for event-day staging",
    })
  }
  if (unmappedEvents.length > 0) {
    recommendations.push({
      ownerHint: "Event Leads",
      action:
        "Allocate NST Third–Fifth Floor rooms and seed workflow playbooks on upcoming events.",
      impact: "Unblocks signage printing and registration seat caps",
    })
  }
  if (openTasks > 0) {
    recommendations.push({
      ownerHint: "Department Heads",
      action:
        "Review IN_REVIEW and blocked DAG tasks with owners and verify prerequisites.",
      impact: "Prevents day-before bottlenecks",
    })
  }
  if (recommendations.length === 0) {
    recommendations.push({
      ownerHint: "Core Leadership",
      action:
        "Maintain weekly Codeforces batch syncs and lock upcoming contest rulebooks early.",
      impact: "Sustains high operational readiness",
    })
  }

  return {
    title: "Club Operational Pulse Briefing",
    summary: `Algonauts OS currently tracks ${activeMembers} active members across ${departments} department(s), with ${activeEvents.length} active event workspace(s), ${upcomingMeetings} scheduled meeting(s), and ${totalSolves30d} Codeforces problems solved over the last 30 days.`,
    highlights: [
      `${activeMembers} active club members and ${departments} active department(s).`,
      `${activeEvents.length} active event workspace(s) with ${openTasks} open workflow task(s) and ${openIncidents} open incident(s).`,
      `${cfProfiles.length} linked Codeforces profile(s) averaging 30-day solve throughput totaling ${totalSolves30d}.`,
      `${inventoryItems.length} store catalog item(s) tracked (${lowStockItems.length} low-stock).`,
    ],
    risks,
    recommendations,
    metricsSnapshot: {
      activeMembers,
      departments,
      upcomingMeetings,
      activeEvents: activeEvents.length,
      openTasks,
      blockedTasks,
      openIncidents,
      criticalIncidents,
      lowStockCount: lowStockItems.length,
      overdueCheckouts,
      linkedCfProfiles: cfProfiles.length,
      totalSolves30d,
    },
  }
}

async function buildEventRetrospectiveDraft(
  eventId?: string,
): Promise<SynthesizedInsightDraft> {
  if (!eventId) {
    throw new HttpError(
      400,
      "Select an event workspace for Event Retrospective insights.",
    )
  }

  const prisma = requirePrismaClient()
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: {
      rooms: true,
      roster: true,
      tasks: true,
      assets: true,
      checkins: true,
      runsheetItems: true,
      incidents: true,
    },
  })
  if (!event) {
    throw new HttpError(404, "Selected event workspace not found.")
  }

  const totalCap = event.rooms.reduce((sum, r) => sum + r.capacity, 0)
  const totalOccupied = event.rooms.reduce((sum, r) => sum + r.allocatedCount, 0)
  const occupancyPct =
    totalCap > 0 ? Math.round((totalOccupied / totalCap) * 100) : 0

  const verifiedTasks = event.tasks.filter(
    (t) => t.status === WorkflowTaskStatus.VERIFIED,
  ).length
  const unverifiedTasks = event.tasks.length - verifiedTasks
  const lockedAssets = event.assets.filter(
    (a) => a.stage === AssetStage.LOCKED,
  ).length

  const registeredCount = event.checkins.length
  const checkedInCount = event.checkins.filter(
    (c) => c.status === CheckinStatus.CHECKED_IN,
  ).length
  const turnoutPct =
    registeredCount > 0
      ? Math.round((checkedInCount / registeredCount) * 100)
      : 0

  const completedCues = event.runsheetItems.filter(
    (r) => r.status === RunsheetStatus.COMPLETED,
  ).length
  const totalDelayMinutes = event.runsheetItems.reduce(
    (sum, r) => sum + r.delayMinutes,
    0,
  )

  const openIncidents = event.incidents.filter(
    (i) => i.status !== IncidentStatus.RESOLVED,
  )
  const resolvedIncidents = event.incidents.length - openIncidents.length

  const risks: InsightRiskItem[] = []
  if (openIncidents.length > 0) {
    risks.push({
      severity: "HIGH",
      area: "Incidents",
      message: `${openIncidents.length} incident(s) remain unresolved from "${event.title}".`,
    })
  }
  if (totalDelayMinutes > 0) {
    risks.push({
      severity: totalDelayMinutes >= 30 ? "HIGH" : "MEDIUM",
      area: "Runsheet Pacing",
      message: `Cumulative schedule drift of ${totalDelayMinutes} minute(s) recorded across runsheet cues.`,
    })
  }
  if (unverifiedTasks > 0) {
    risks.push({
      severity: "MEDIUM",
      area: "Workflow Verification",
      message: `${unverifiedTasks} workflow task(s) are not yet verified in the event DAG.`,
    })
  }
  if (event.assets.length > 0 && lockedAssets === 0) {
    risks.push({
      severity: "MEDIUM",
      area: "Asset Governance",
      message: `None of the ${event.assets.length} registered deliverable(s) have reached LOCKED status.`,
    })
  }
  if (registeredCount > 0 && turnoutPct < 50 && event.status === EventStatus.COMPLETED) {
    risks.push({
      severity: "LOW",
      area: "Attendance",
      message: `Turnout was ${checkedInCount}/${registeredCount} (${turnoutPct}%); consider stronger 24h Slack/reminder pings.`,
    })
  }

  const recommendations: InsightRecommendationItem[] = []
  if (openIncidents.length > 0) {
    recommendations.push({
      ownerHint: "Event Lead & Tech Support",
      action:
        "Close remaining open incident tickets with root-cause notes and hardware status updates.",
      impact: "Feeds directly into next event readiness playbook",
    })
  }
  if (unverifiedTasks > 0) {
    recommendations.push({
      ownerHint: "Workflow Owners",
      action:
        "Verify remaining post-event or setup DAG tasks (such as Store Room return and editorial lock).",
      impact: "Leaves a clean audit trail for club continuity",
    })
  }
  if (totalDelayMinutes >= 15) {
    recommendations.push({
      ownerHint: "Stage Coordinator",
      action:
        "Add +15m buffer before contest kickoff to absorb desk check-in congestion.",
      impact: "Keeps future runsheet cues on schedule",
    })
  }
  if (recommendations.length === 0) {
    recommendations.push({
      ownerHint: "Event Lead",
      action:
        "Archive locked editorial & rulebook links in Event Assets and celebrate crew contributions.",
      impact: "Builds reusable template knowledge for future cohorts",
    })
  }

  return {
    title: `Event Brief: ${event.title}`,
    summary: `"${event.title}" (${event.status}) spans ${event.rooms.length} room(s) (${occupancyPct}% seat utilization across ${totalCap} capacity), ${event.roster.length} crew member(s), ${checkedInCount}/${registeredCount} checked-in participants (${turnoutPct}%), and ${resolvedIncidents}/${event.incidents.length} resolved incident(s).`,
    highlights: [
      `Floor capacity utilization: ${totalOccupied}/${totalCap} seats (${occupancyPct}%) across ${event.rooms.length} NST room(s).`,
      `Workflow completion: ${verifiedTasks}/${event.tasks.length} DAG task(s) verified; ${lockedAssets}/${event.assets.length} deliverable(s) locked.`,
      `Check-in turnout: ${checkedInCount}/${registeredCount} registered (${turnoutPct}%).`,
      `Runsheet execution: ${completedCues}/${event.runsheetItems.length} cue(s) completed with ${totalDelayMinutes}m total delay.`,
    ],
    risks,
    recommendations,
    metricsSnapshot: {
      eventId: event.id,
      status: event.status,
      rooms: event.rooms.length,
      occupancyPct,
      crewCount: event.roster.length,
      verifiedTasks,
      totalTasks: event.tasks.length,
      lockedAssets,
      checkedInCount,
      registeredCount,
      turnoutPct,
      totalDelayMinutes,
      openIncidents: openIncidents.length,
    },
  }
}

async function buildAcademyCoachingDraft(): Promise<SynthesizedInsightDraft> {
  const prisma = requirePrismaClient()
  const now = new Date()
  const staleCutoff = new Date(now.getTime() - 7 * 86400_000)

  const [members, profiles, upcomingContests, participations] =
    await Promise.all([
      prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, graduationYear: true, cfHandle: true },
      }),
      prisma.codeforcesProfile.findMany({
        select: {
          userId: true,
          handle: true,
          rating: true,
          maxRating: true,
          ratingDelta30d: true,
          problemsSolved7d: true,
          problemsSolved30d: true,
          activitySyncedAt: true,
        },
      }),
      prisma.academyContest.count({
        where: { status: { in: ["UPCOMING", "LIVE"] } },
      }),
      prisma.contestParticipation.count(),
    ])

  const linkedCount = profiles.length
  const ratedProfiles = profiles.filter((p) => p.rating !== null)
  const avgRating =
    ratedProfiles.length > 0
      ? Math.round(
          ratedProfiles.reduce((s, p) => s + (p.rating ?? 0), 0) /
            ratedProfiles.length,
        )
      : 0
  const maxRating = ratedProfiles.reduce(
    (m, p) => Math.max(m, p.maxRating ?? p.rating ?? 0),
    0,
  )
  const totalSolves7d = profiles.reduce((s, p) => s + p.problemsSolved7d, 0)
  const totalSolves30d = profiles.reduce((s, p) => s + p.problemsSolved30d, 0)
  const zeroSolveActive = profiles.filter((p) => p.problemsSolved30d === 0).length
  const staleSyncCount = profiles.filter(
    (p) => !p.activitySyncedAt || p.activitySyncedAt < staleCutoff,
  ).length

  const risks: InsightRiskItem[] = []
  if (staleSyncCount > 0) {
    risks.push({
      severity: "MEDIUM",
      area: "Data Freshness",
      message: `${staleSyncCount} Codeforces profile(s) have not synced 7d/30d activity within the last week.`,
    })
  }
  if (zeroSolveActive > 0) {
    risks.push({
      severity: zeroSolveActive > Math.max(3, linkedCount / 2) ? "HIGH" : "MEDIUM",
      area: "Practice Momentum",
      message: `${zeroSolveActive} linked member(s) logged 0 Codeforces solves in the last 30 days.`,
    })
  }
  if (upcomingContests === 0) {
    risks.push({
      severity: "LOW",
      area: "Contest Cadence",
      message: "No upcoming Academy club contests are currently scheduled.",
    })
  }

  return {
    title: "Academy Competitive Programming Insights",
    summary: `Across ${members.length} active members, ${linkedCount} have synced Codeforces profiles with an average rating of ${avgRating || "N/A"} (club peak ${maxRating || "N/A"}) and ${totalSolves30d} problem(s) solved in the last 30 days (${totalSolves7d} in 7 days).`,
    highlights: [
      `${linkedCount}/${members.length} active members have synced Codeforces handles.`,
      `Average rating: ${avgRating || "N/A"} · Club peak rating: ${maxRating || "N/A"}.`,
      `Solve velocity: ${totalSolves7d} in 7d · ${totalSolves30d} in 30d.`,
      `${upcomingContests} upcoming/live club contest(s) and ${participations} recorded participation entries.`,
    ],
    risks,
    recommendations: [
      {
        ownerHint: "Academy Lead",
        action:
          "Run a Div.2/Div.3 mashup contest and schedule weekly rating + activity batch syncs.",
        impact: "Re-engages inactive handles and keeps year leaderboards accurate",
      },
      {
        ownerHint: "Batch Mentors",
        action:
          "Pair members below 1000 rating or with 0 30d solves with Div.3 practice ladders.",
        impact: "Raises club-wide baseline consistency",
      },
    ],
    metricsSnapshot: {
      activeMembers: members.length,
      linkedProfiles: linkedCount,
      avgRating,
      maxRating,
      totalSolves7d,
      totalSolves30d,
      zeroSolveActive,
      staleSyncCount,
      upcomingContests,
    },
  }
}

async function buildStoreForecastDraft(): Promise<SynthesizedInsightDraft> {
  const prisma = requirePrismaClient()
  const now = new Date()

  const [items, checkouts, procurements] = await Promise.all([
    prisma.inventoryItem.findMany({ where: { isActive: true } }),
    prisma.inventoryCheckout.findMany({
      where: { status: CheckoutStatus.CHECKED_OUT },
    }),
    prisma.procurementRequest.findMany(),
  ])

  const lowStock = items.filter((i) => i.availableQty <= i.minThreshold)
  const damaged = items.filter((i) => i.condition === "DAMAGED")
  const overdue = checkouts.filter((c) => c.dueAt && c.dueAt < now)
  const pendingProcurement = procurements.filter(
    (p) =>
      p.status === ProcurementStatus.PLANNED ||
      p.status === ProcurementStatus.APPROVED,
  )
  const substitutedCount = procurements.filter((p) => p.isSubstituted).length

  let estimatedSpend = 0
  let actualSpend = 0
  for (const p of procurements) {
    if (p.status !== ProcurementStatus.CANCELLED) {
      estimatedSpend += p.estimatedCostInr ?? 0
      actualSpend += p.actualCostInr ?? 0
    }
  }

  const risks: InsightRiskItem[] = []
  if (lowStock.length > 0) {
    risks.push({
      severity: "HIGH",
      area: "Low Stock Replenishment",
      message: `${lowStock.length} store item(s) at or below minimum threshold (${lowStock
        .slice(0, 3)
        .map((i) => i.name)
        .join(", ")}).`,
    })
  }
  if (overdue.length > 0) {
    risks.push({
      severity: "HIGH",
      area: "Overdue Custody",
      message: `${overdue.length} checked-out hardware/supply batch(es) are past due date.`,
    })
  }
  if (damaged.length > 0) {
    risks.push({
      severity: "MEDIUM",
      area: "Hardware Maintenance",
      message: `${damaged.length} catalog item(s) currently flagged DAMAGED.`,
    })
  }

  return {
    title: "Store Inventory & Procurement Forecast",
    summary: `Monitoring ${items.length} active store item(s), ${checkouts.length} open equipment checkout(s) (${overdue.length} overdue), and ${procurements.length} procurement request(s) (₹${actualSpend.toLocaleString("en-IN")} spent vs ₹${estimatedSpend.toLocaleString("en-IN")} estimated).`,
    highlights: [
      `${lowStock.length} item(s) require restock below safety threshold.`,
      `${checkouts.length} active checkout(s), with ${overdue.length} past due return date.`,
      `${pendingProcurement.length} planned/approved procurement item(s) awaiting purchase.`,
      `${substitutedCount} vendor substitution(s) logged with budget variance tracking.`,
    ],
    risks,
    recommendations: [
      {
        ownerHint: "Logistics / Store Lead",
        action:
          "Collect overdue equipment before the next event and approve restock requests for threshold items.",
        impact: "Eliminates emergency event-day cable/extension shortages",
      },
      {
        ownerHint: "Finance / Procurement",
        action:
          "Close pending procurement requests with final vendor bills and restock flags.",
        impact: "Keeps ledger variance accurate",
      },
    ],
    metricsSnapshot: {
      activeItems: items.length,
      lowStockCount: lowStock.length,
      openCheckouts: checkouts.length,
      overdueCheckouts: overdue.length,
      damagedItems: damaged.length,
      pendingProcurement: pendingProcurement.length,
      estimatedSpendInr: estimatedSpend,
      actualSpendInr: actualSpend,
    },
  }
}

export async function synthesizeInsightDraft(params: {
  scope: InsightScope
  eventId?: string | null
}): Promise<SynthesizedInsightDraft> {
  switch (params.scope) {
    case InsightScope.CLUB_PULSE:
      return buildClubPulseDraft()
    case InsightScope.EVENT_RETROSPECTIVE:
      return buildEventRetrospectiveDraft(params.eventId ?? undefined)
    case InsightScope.ACADEMY_COACHING:
      return buildAcademyCoachingDraft()
    case InsightScope.STORE_FORECAST:
      return buildStoreForecastDraft()
  }
}

export async function tryEnhanceWithGemini(params: {
  apiKey: string
  modelName: string
  scope: InsightScope
  focusQuestion?: string | null
  draft: SynthesizedInsightDraft
}): Promise<{
  enhanced: SynthesizedInsightDraft | null
  fallbackReason: string | null
}> {
  const prompt = [
    "You are an operational intelligence analyst for Algonauts, a college Competitive Programming & campus tech club.",
    "Given verified metrics and baseline findings below, produce a concise, factual JSON briefing.",
    "STRICT RULE: Only cite numbers that appear in the input metricsSnapshot or summary. Do not invent facts or people.",
    `Scope: ${params.scope}`,
    params.focusQuestion ? `Organizer focus question: ${params.focusQuestion}` : "",
    `Baseline draft: ${JSON.stringify(params.draft)}`,
    'Return valid JSON matching {"summary": string, "highlights": string[], "risks": [{"severity":"LOW"|"MEDIUM"|"HIGH","area":string,"message":string}], "recommendations":[{"ownerHint":string,"action":string,"impact":string}]}.',
  ]
    .filter(Boolean)
    .join("\n")

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.modelName)}:generateContent`
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(12_000),
    })

    if (!response.ok) {
      return {
        enhanced: null,
        fallbackReason: `Gemini API returned HTTP ${response.status}; served deterministic local analysis instead.`,
      }
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> }
      }>
    }
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text
    if (!rawText) {
      return {
        enhanced: null,
        fallbackReason:
          "Gemini API returned an empty completion; served deterministic local analysis.",
      }
    }

    const parsedJson = JSON.parse(rawText) as unknown
    const validated = geminiOutputSchema.safeParse(parsedJson)
    if (!validated.success) {
      return {
        enhanced: null,
        fallbackReason:
          "Gemini response failed schema validation; served deterministic local analysis.",
      }
    }

    return {
      enhanced: {
        ...params.draft,
        summary: validated.data.summary,
        highlights: validated.data.highlights,
        risks: validated.data.risks,
        recommendations: validated.data.recommendations,
      },
      fallbackReason: null,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error"
    return {
      enhanced: null,
      fallbackReason: `Gemini enhancement unavailable (${msg}); served deterministic local analysis.`,
    }
  }
}
