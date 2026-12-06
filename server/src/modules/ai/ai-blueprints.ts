import { ASSIGNABLE_PERMISSION_KEYS } from "../roles/permissions.js"

export const AI_AUTOFILL_FORM_KEYS = [
  "meeting",
  "meeting_summary",
  "meeting_announce",
  "event",
  "event_room",
  "event_roster_role",
  "event_logistics",
  "execution_checkin",
  "execution_runsheet",
  "execution_incident",
  "workflow_task",
  "workflow_asset",
  "academy_contest",
  "academy_announce",
  "skill_node",
  "skill_skip_test",
  "inventory_item",
  "inventory_checkout",
  "vendor",
  "procurement",
  "procurement_fulfill",
  "finance_claim",
  "finance_transaction",
  "finance_review",
  "form_builder",
  "mail_compose",
  "mail_custom_emails",
  "mail_template",
  "slack_channel",
  "slack_broadcast",
  "slack_template",
  "slack_ping",
  "member_profile",
  "department",
  "role",
  "insight_custom",
  "csv_import",
] as const

export type AiFormKey = (typeof AI_AUTOFILL_FORM_KEYS)[number]

export interface AiBlueprintFieldSpec {
  type:
    | "string"
    | "number"
    | "boolean"
    | "enum"
    | "string_array"
    | "form_fields"
    | "skill_problems"
    | "skill_resources"
    | "skip_questions"
    | "skip_challenges"
  description: string
  enumValues?: readonly string[]
}

export interface AiFormBlueprint {
  label: string
  instructions: string
  fields: Record<string, AiBlueprintFieldSpec>
  localFallback: (params: {
    prompt: string
    currentValues: Record<string, unknown>
    context: Record<string, unknown>
  }) => Record<string, unknown>
}

function cleanStr(val: unknown): string {
  return typeof val === "string" ? val.trim() : ""
}

function toSlug(input: string, fallback: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
  return cleaned || fallback
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function toDateInput(date: Date): string {
  return toLocalDateTimeInput(date).slice(0, 10)
}

function extractFirstAmount(text: string): number | null {
  const match =
    text.match(/(?:₹|inr|rs\.?)\s*([0-9,]+(?:\.[0-9]+)?)/i) ??
    text.match(/\b([0-9]{2,6})\s*(?:inr|rs|rupees)\b/i)
  if (!match?.[1]) return null
  const num = Math.round(Number(match[1].replace(/,/g, "")))
  return Number.isFinite(num) && num > 0 ? num : null
}

function extractFirstQuantity(text: string): number | null {
  const match = text.match(/\b([0-9]{1,4})\s*(?:pcs?|units?|qty|items?|boxes?|packs?|posters?|standees?)\b/i)
  if (!match?.[1]) return null
  const num = Number(match[1])
  return Number.isInteger(num) && num > 0 ? num : null
}

function extractEmail(text: string): string | null {
  return text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0] ?? null
}

function extractUrl(text: string): string | null {
  return text.match(/https?:\/\/[^\s,)]+/i)?.[0] ?? null
}

function extractUpi(text: string): string | null {
  const candidates = text.match(/[a-z0-9._-]+@[a-z]{2,}/gi) ?? []
  return candidates.find((c) => !c.includes(".")) ?? null
}

function firstHeadline(prompt: string, fallback: string, maxLen = 72): string {
  const line = prompt
    .split(/\r?\n/)[0]
    ?.replace(/^[-*•\d.\s]+/, "")
    .trim()
  if (!line) return fallback
  return line.length > maxLen ? `${line.slice(0, maxLen - 1).trim()}…` : line
}

function defaultWindow(hoursAhead = 24, durationMinutes = 60) {
  const start = new Date(Date.now() + hoursAhead * 60 * 60_000)
  start.setMinutes(0, 0, 0)
  const end = new Date(start.getTime() + durationMinutes * 60_000)
  return {
    startsAt: toLocalDateTimeInput(start),
    endsAt: toLocalDateTimeInput(end),
  }
}

export const AI_FORM_BLUEPRINTS: Record<AiFormKey, AiFormBlueprint> = {
  meeting: {
    label: "Schedule / Edit Club Meeting",
    instructions:
      "Draft concise, structured Algonauts club meeting fields. Use YYYY-MM-DDTHH:mm format for startsAt and endsAt (Asia/Kolkata defaults).",
    fields: {
      title: { type: "string", description: "Clear meeting title" },
      audienceKind: {
        type: "enum",
        enumValues: ["CLUB_WIDE", "DEPARTMENT", "CUSTOM"],
        description: "Meeting audience scope",
      },
      startsAt: { type: "string", description: "Start datetime YYYY-MM-DDTHH:mm" },
      endsAt: { type: "string", description: "End datetime YYYY-MM-DDTHH:mm" },
      timezone: { type: "string", description: "IANA timezone e.g. Asia/Kolkata" },
      location: { type: "string", description: "Campus room or Online" },
      meetUrl: { type: "string", description: "Google Meet URL if provided" },
      agenda: { type: "string", description: "Numbered agenda bullet points" },
      description: { type: "string", description: "Pre-read links and context" },
    },
    localFallback: ({ prompt, currentValues }) => {
      const p = prompt.trim()
      const win = defaultWindow(24, 60)
      const lower = p.toLowerCase()
      const audienceKind = lower.includes("department") || lower.includes("dept")
        ? "DEPARTMENT"
        : lower.includes("core") || lower.includes("lead") || lower.includes("selected")
          ? "CUSTOM"
          : "CLUB_WIDE"
      return {
        title: firstHeadline(p, cleanStr(currentValues["title"]) || "Weekly CP Editorial & Club Sync"),
        audienceKind,
        startsAt: cleanStr(currentValues["startsAt"]) || win.startsAt,
        endsAt: cleanStr(currentValues["endsAt"]) || win.endsAt,
        timezone: cleanStr(currentValues["timezone"]) || "Asia/Kolkata",
        location:
          p.match(/\b(room\s+[a-z0-9-]+|lab\s+[0-9]+|auditorium|online)\b/i)?.[0] ??
          (cleanStr(currentValues["location"]) || "Online / Google Meet"),
        ...(extractUrl(p) ? { meetUrl: extractUrl(p) } : {}),
        agenda: p
          ? p
              .split(/[.;\n]+/)
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 5)
              .map((s, idx) => `${idx + 1}. ${s}`)
              .join("\n")
          : "1. Recent Codeforces / LeetCode contest debrief\n2. Upcoming event & logistics checkpoints\n3. Action items and owners",
        description:
          p ||
          "Please review the agenda and share blockers before joining.",
      }
    },
  },

  meeting_summary: {
    label: "Meeting Summary / MOM",
    instructions:
      "Turn rough meeting notes, transcript, or meeting context into clean Minutes of Meeting (MOM) with Executive Summary, Key Decisions, Action Items (Owner + Due), and Follow-ups.",
    fields: {
      notesSummary: {
        type: "string",
        description: "Structured Minutes of Meeting summary",
      },
    },
    localFallback: ({ prompt, currentValues, context }) => {
      const raw =
        prompt.trim() ||
        cleanStr(currentValues["notesSummary"]) ||
        cleanStr(context["agenda"]) ||
        cleanStr(context["description"])
      const meetingTitle = cleanStr(context["title"]) || "Club Meeting"
      const attendees = Array.isArray(context["attendees"])
        ? (context["attendees"] as string[]).slice(0, 8).join(", ")
        : ""
      const lines = raw
        .split(/\r?\n|[.;]+/)
        .map((l) => l.replace(/^[-*•\d.\s]+/, "").trim())
        .filter((l) => l.length > 2)

      const decisions = lines.filter((l) =>
        /\b(decided|agreed|approved|finalize|locked|confirmed|budget|venue)\b/i.test(
          l,
        ),
      )
      const actions = lines.filter(
        (l) =>
          /\b(will|todo|action|assign|create|send|setup|prepare|upload|check|sync|by )\b/i.test(
            l,
          ) && !decisions.includes(l),
      )
      const otherPoints = lines.filter(
        (l) => !decisions.includes(l) && !actions.includes(l),
      )

      const sections: string[] = [
        `## Meeting Summary: ${meetingTitle}`,
        attendees ? `Participants: ${attendees}` : "",
        "",
        "### Key Discussion Points",
        ...(otherPoints.length > 0
          ? otherPoints.map((p) => `- ${p}`)
          : [`- Reviewed ${meetingTitle} objectives and team status.`]),
      ]
      if (decisions.length > 0) {
        sections.push("", "### Decisions Made", ...decisions.map((d) => `- ${d}`))
      }
      sections.push(
        "",
        "### Action Items & Next Steps",
        ...(actions.length > 0
          ? actions.map((a) => `- [ ] ${a}`)
          : ["- [ ] Share recap and track follow-ups in Slack / Algonauts OS."]),
      )

      return {
        notesSummary: sections.filter((s, i) => s !== "" || i > 0).join("\n"),
      }
    },
  },

  meeting_announce: {
    label: "Meeting Slack Notice",
    instructions:
      "Write a crisp Slack announcement note for an upcoming meeting using @channel or @[Name] mentions if helpful.",
    fields: {
      customNote: {
        type: "string",
        description: "Slack announcement note",
      },
    },
    localFallback: ({ prompt, context }) => {
      const title = cleanStr(context["title"]) || "Club Meeting"
      const extra = prompt.trim()
      return {
        customNote: extra
          ? `@channel Heads up for **${title}**: ${extra}`
          : `@channel Reminder to RSVP and join **${title}** on time! Review the agenda beforehand.`,
      }
    },
  },

  event: {
    label: "Create / Edit Club Event",
    instructions:
      "Draft structured event fields for Algonauts (NST-ADYPU). StartsAt/EndsAt must be YYYY-MM-DDTHH:mm.",
    fields: {
      title: { type: "string", description: "Event name" },
      category: {
        type: "enum",
        enumValues: ["CONTEST", "WORKSHOP", "HACKATHON", "ORIENTATION", "GENERAL"],
        description: "Event category",
      },
      status: {
        type: "enum",
        enumValues: ["DRAFT", "PLANNING", "READY", "LIVE", "COMPLETED", "CANCELLED"],
        description: "Event status",
      },
      startsAt: { type: "string", description: "Start YYYY-MM-DDTHH:mm" },
      endsAt: { type: "string", description: "End YYYY-MM-DDTHH:mm" },
      venueSummary: { type: "string", description: "Building / floor / labs summary" },
      expectedParticipants: { type: "string", description: "Expected headcount integer as string" },
      description: { type: "string", description: "Event brief and highlights" },
    },
    localFallback: ({ prompt, currentValues }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const win = defaultWindow(72, 180)
      const category = lower.includes("hack")
        ? "HACKATHON"
        : lower.includes("workshop") || lower.includes("bootcamp")
          ? "WORKSHOP"
          : lower.includes("orient")
            ? "ORIENTATION"
            : lower.includes("meetup")
              ? "GENERAL"
              : "CONTEST"
      const count = p.match(/\b([0-9]{2,4})\b/)?.[1]
      return {
        title: firstHeadline(p, cleanStr(currentValues["title"]) || "Algonauts Winter Coding Contest"),
        category,
        status: cleanStr(currentValues["status"]) || "PLANNING",
        startsAt: cleanStr(currentValues["startsAt"]) || win.startsAt,
        endsAt: cleanStr(currentValues["endsAt"]) || win.endsAt,
        venueSummary:
          cleanStr(currentValues["venueSummary"]) || "NST Academic Block · Floor 3 Labs",
        expectedParticipants: count ?? (cleanStr(currentValues["expectedParticipants"]) || "120"),
        description:
          p ||
          "Campus competitive programming event featuring ICPC-style problems, live leaderboard, and editorial session.",
      }
    },
  },

  event_room: {
    label: "Event Room Allocation",
    instructions: "Draft room allocation details with realistic capacity and facilities.",
    fields: {
      roomCode: { type: "string", description: "Short room code e.g. 301" },
      name: { type: "string", description: "Room display name e.g. Lab 301" },
      building: { type: "string", description: "Building name" },
      floorLabel: { type: "string", description: "Floor label e.g. Third Floor" },
      capacity: { type: "string", description: "Max capacity number as string" },
      facilitiesText: { type: "string", description: "Comma-separated facilities" },
      notes: { type: "string", description: "Room setup notes" },
    },
    localFallback: ({ prompt, currentValues }) => {
      const p = prompt.trim()
      const code = p.match(/\b([A-Z]?[0-9]{3,4}[A-Z]?)\b/i)?.[1]?.toUpperCase()
      const cap = p.match(/\b([0-9]{2,3})\s*(?:seats?|cap|people|participants)?\b/i)?.[1]
      return {
        roomCode: code ?? (cleanStr(currentValues["roomCode"]) || "301"),
        name: firstHeadline(p, code ? `Room ${code}` : "Contest Lab 301", 40),
        building: cleanStr(currentValues["building"]) || "NST Academic Block",
        floorLabel: cleanStr(currentValues["floorLabel"]) || "Third Floor",
        capacity: cap ?? (cleanStr(currentValues["capacity"]) || "60"),
        facilitiesText:
          cleanStr(currentValues["facilitiesText"]) || "Projector, LAN Ethernet, Whiteboard, Extension Boards",
        notes: p || "Verify Wi-Fi / LAN stability and power strips 45 minutes prior.",
      }
    },
  },

  event_roster_role: {
    label: "Event Crew Role Label",
    instructions: "Suggest a concise event crew duty label.",
    fields: {
      roleLabel: { type: "string", description: "Specific shift duty title" },
    },
    localFallback: ({ prompt, currentValues }) => ({
      roleLabel: firstHeadline(
        prompt,
        cleanStr(currentValues["roleLabel"]) || "Registration & Lab Desk Coordinator",
        50,
      ),
    }),
  },

  event_logistics: {
    label: "Event Logistics Requirement",
    instructions: "Draft item name, category, quantity, unit label, unit INR cost, and notes.",
    fields: {
      itemName: { type: "string", description: "Item required" },
      category: { type: "string", description: "Category e.g. Cables & Power, Print & Signage, AV & Tech, Refreshments" },
      requiredQty: { type: "string", description: "Quantity integer string" },
      unitLabel: { type: "string", description: "Unit label e.g. pcs, boxes, reams" },
      estimatedUnitCostInr: { type: "string", description: "Unit cost in INR string" },
      notes: { type: "string", description: "Handling or deployment notes" },
    },
    localFallback: ({ prompt, currentValues }) => {
      const p = prompt.trim()
      const qty = extractFirstQuantity(p)
      const amt = extractFirstAmount(p)
      const lower = p.toLowerCase()
      const category = lower.includes("hdmi") || lower.includes("extension") || lower.includes("cable")
        ? "Cables & Power"
        : lower.includes("banner") || lower.includes("poster") || lower.includes("badge")
          ? "Print & Signage"
          : lower.includes("water") || lower.includes("snack") || lower.includes("pizza")
            ? "Refreshments"
            : "General"
      return {
        itemName: firstHeadline(p, cleanStr(currentValues["itemName"]) || "6-Socket Surge Extension Board", 60),
        category,
        requiredQty: qty ? String(qty) : cleanStr(currentValues["requiredQty"]) || "4",
        unitLabel: lower.includes("box") ? "boxes" : lower.includes("bottle") ? "bottles" : "pcs",
        estimatedUnitCostInr: amt ? String(amt) : cleanStr(currentValues["estimatedUnitCostInr"]) || "",
        notes: p || "Label with Algonauts asset tags before room deployment.",
      }
    },
  },

  execution_checkin: {
    label: "Event Manual Check-in Pass",
    instructions: "Extract participant details (name, email, rollNumber, batch, teamOrHandle, notes).",
    fields: {
      participantName: { type: "string", description: "Full name" },
      participantEmail: { type: "string", description: "Email address" },
      rollNumber: { type: "string", description: "College roll number" },
      batch: { type: "string", description: "Batch e.g. 2025-29" },
      teamOrHandle: { type: "string", description: "Team name or CP handle" },
      notes: { type: "string", description: "Desk notes" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const email = extractEmail(p)
      const roll = p.match(/\b[A-Z0-9]{6,14}\b/)?.[0] ?? ""
      return {
        participantName: firstHeadline(p.replace(email ?? "", ""), "Walk-in Participant", 48),
        participantEmail: email ?? "",
        rollNumber: roll,
        batch: p.match(/\b20\d{2}-\d{2}\b/)?.[0] ?? "2025-29",
        teamOrHandle: p.match(/@([a-z0-9_.-]+)/i)?.[1] ?? "",
        notes: p ? `Walk-in registration: ${p}` : "Spot registration verified at help desk.",
      }
    },
  },

  execution_runsheet: {
    label: "Event Run Sheet Cue",
    instructions: "Draft a live event runsheet cue (title, description, scheduledAt YYYY-MM-DDTHH:mm, durationMinutes, notes).",
    fields: {
      title: { type: "string", description: "Runsheet cue title" },
      description: { type: "string", description: "What happens during this cue" },
      scheduledAt: { type: "string", description: "Start datetime YYYY-MM-DDTHH:mm" },
      durationMinutes: { type: "string", description: "Duration in minutes as integer string" },
      notes: { type: "string", description: "AV / stage cues" },
    },
    localFallback: ({ prompt, currentValues }) => {
      const p = prompt.trim()
      const mins = p.match(/\b([0-9]{1,3})\s*(?:min|mins|minutes?)\b/i)?.[1]
      return {
        title: firstHeadline(p, cleanStr(currentValues["title"]) || "Contest Kickoff & Briefing", 64),
        description: p || "Welcome participants, announce judge login rules, and start timer.",
        scheduledAt: cleanStr(currentValues["scheduledAt"]) || defaultWindow(2, 30).startsAt,
        durationMinutes: mins ?? (cleanStr(currentValues["durationMinutes"]) || "20"),
        notes: "Confirm stage mic & scoreboard projector display 5 minutes prior.",
      }
    },
  },

  execution_incident: {
    label: "Event Live Incident Report",
    instructions: "Categorize and structure an operational incident report cleanly.",
    fields: {
      title: { type: "string", description: "Short incident summary" },
      description: { type: "string", description: "What happened & impact" },
      severity: { type: "enum", enumValues: ["LOW", "MEDIUM", "HIGH", "CRITICAL"], description: "Incident severity" },
      category: {
        type: "enum",
        enumValues: [
          "TECH_AV",
          "NETWORK_JUDGE",
          "FACILITY_SEATING",
          "LOGISTICS_SUPPLIES",
          "PARTICIPANT_DISCIPLINE",
          "OTHER",
        ],
        description: "Incident category",
      },
      resolutionNote: { type: "string", description: "Immediate mitigation steps" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const severity = lower.includes("down") || lower.includes("outage") || lower.includes("critical") || lower.includes("crash")
        ? "CRITICAL"
        : lower.includes("urgent") || lower.includes("fail") || lower.includes("broken")
          ? "HIGH"
          : "MEDIUM"
      const category = lower.includes("wifi") || lower.includes("internet") || lower.includes("judge") || lower.includes("server")
        ? "NETWORK_JUDGE"
        : lower.includes("mic") || lower.includes("projector") || lower.includes("audio") || lower.includes("hdmi")
          ? "TECH_AV"
          : lower.includes("chair") || lower.includes("seat") || lower.includes("room") || lower.includes("ac")
            ? "FACILITY_SEATING"
            : lower.includes("water") || lower.includes("cable") || lower.includes("print")
              ? "LOGISTICS_SUPPLIES"
              : "OTHER"
      return {
        title: firstHeadline(p, "Room Audio / Network Disruption", 64),
        description: p || "Observed operational disruption requiring immediate desk triage.",
        severity,
        category,
        resolutionNote: "Dispatched support lead to inspect hardware/connection and restore backup.",
      }
    },
  },

  workflow_task: {
    label: "Event Workflow DAG Task",
    instructions: "Create an actionable workflow task with clear verification criteria, phase, priority, and duration.",
    fields: {
      title: { type: "string", description: "Actionable task title" },
      description: { type: "string", description: "Detailed checklist steps" },
      phase: { type: "enum", enumValues: ["PRE_EVENT", "DAY_BEFORE", "EVENT_DAY", "POST_EVENT"], description: "Event phase" },
      priority: { type: "enum", enumValues: ["LOW", "MEDIUM", "HIGH", "CRITICAL"], description: "Priority" },
      dueAt: { type: "string", description: "Due YYYY-MM-DDTHH:mm" },
      estimatedMinutes: { type: "string", description: "Integer minutes >= 5 as string" },
      verificationNote: { type: "string", description: "Definition of done" },
    },
    localFallback: ({ prompt, currentValues }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const phase = lower.includes("post") || lower.includes("certificate") || lower.includes("feedback")
        ? "POST_EVENT"
        : lower.includes("day before") || lower.includes("dry run")
          ? "DAY_BEFORE"
          : lower.includes("morning") || lower.includes("desk") || lower.includes("day of")
            ? "EVENT_DAY"
            : "PRE_EVENT"
      const priority = lower.includes("urgent") || lower.includes("critical") || lower.includes("blocker")
        ? "CRITICAL"
        : lower.includes("high")
          ? "HIGH"
          : "MEDIUM"
      return {
        title: firstHeadline(p, cleanStr(currentValues["title"]) || "Finalize contest problems & testcases", 64),
        description: p || "Complete deliverable and coordinate dependencies with room leads.",
        phase,
        priority,
        dueAt: cleanStr(currentValues["dueAt"]) || defaultWindow(48, 30).startsAt,
        estimatedMinutes: "45",
        verificationNote: "Proof / final link reviewed and signed off by event lead.",
      }
    },
  },

  workflow_asset: {
    label: "Event Deliverable Asset",
    instructions: "Fill deliverable title, assetType, versionLabel, specs, notes.",
    fields: {
      title: { type: "string", description: "Asset title" },
      assetType: {
        type: "enum",
        enumValues: [
          "POSTER_DESIGN",
          "BANNER_PRINT",
          "PROBLEM_SET",
          "EDITORIAL_SOLUTIONS",
          "RULEBOOK",
          "SLIDE_DECK",
          "RUNBOOK",
          "FORM_LINK",
          "OTHER",
        ],
        description: "Asset category",
      },
      versionLabel: { type: "string", description: "Version tag e.g. v1.0" },
      stagingUrl: { type: "string", description: "Staging URL if present" },
      finalUrl: { type: "string", description: "Final URL if present" },
      specs: { type: "string", description: "Dimensions or format specs" },
      notes: { type: "string", description: "Review notes" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const assetType = lower.includes("banner") || lower.includes("standee")
        ? "BANNER_PRINT"
        : lower.includes("problem")
          ? "PROBLEM_SET"
          : lower.includes("editorial")
            ? "EDITORIAL_SOLUTIONS"
            : lower.includes("rule")
              ? "RULEBOOK"
              : lower.includes("slide") || lower.includes("ppt") || lower.includes("deck")
                ? "SLIDE_DECK"
                : lower.includes("form")
                  ? "FORM_LINK"
                  : "POSTER_DESIGN"
      return {
        title: firstHeadline(p, "Event Key Poster & Social Graphic", 60),
        assetType,
        versionLabel: "v1.0",
        ...(extractUrl(p) ? { stagingUrl: extractUrl(p) } : {}),
        specs: assetType === "BANNER_PRINT" ? "6ft x 3ft CMYK PDF (300 DPI)" : "1080x1350 PNG + Figma link",
        notes: p || "Ready for content verification and final lock.",
      }
    },
  },

  academy_contest: {
    label: "Academy Contest / Practice Sheet",
    instructions: "Draft competitive programming contest / practice sheet metadata.",
    fields: {
      title: { type: "string", description: "Contest title" },
      platform: { type: "enum", enumValues: ["CODEFORCES", "VJUDGE", "LEETCODE", "ATCODER", "CODECHEF", "OTHER"], description: "Judge platform" },
      externalContestId: { type: "string", description: "Numeric contest/group ID if visible" },
      divisionOrTrack: { type: "string", description: "Division or difficulty track e.g. Div 2 / Newbie->Pupil" },
      contestUrl: { type: "string", description: "Contest URL" },
      editorialUrl: { type: "string", description: "Editorial URL" },
      startsAt: { type: "string", description: "Start YYYY-MM-DDTHH:mm" },
      endsAt: { type: "string", description: "End YYYY-MM-DDTHH:mm" },
      problemCount: { type: "string", description: "Problem count string" },
      description: { type: "string", description: "Topics covered and notes" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const win = defaultWindow(24, 120)
      const platform = lower.includes("leetcode") || lower.includes("lc")
        ? "LEETCODE"
        : lower.includes("codechef") || lower.includes("cc")
          ? "CODECHEF"
          : lower.includes("atcoder")
            ? "ATCODER"
            : lower.includes("vjudge")
              ? "VJUDGE"
              : "CODEFORCES"
      const url = extractUrl(p)
      const extId = p.match(/(?:contest|round|contests)\/([0-9]{3,7})/i)?.[1] ?? ""
      return {
        title: firstHeadline(p, "Algonauts Weekly Ladder #12 — Graphs & DP", 64),
        platform,
        externalContestId: extId,
        divisionOrTrack: lower.includes("beginner") || lower.includes("freshers")
          ? "Foundation (800–1200)"
          : "Core Div 2/3 (1100–1600)",
        contestUrl: url ?? "",
        startsAt: win.startsAt,
        endsAt: win.endsAt,
        problemCount: "6",
        description: p || "Curated weekly practice set focusing on implementation speed, binary search, and DP transitions.",
      }
    },
  },

  academy_announce: {
    label: "Academy Contest Slack Notice",
    instructions: "Write an energizing Slack reminder for an Academy contest or practice sheet.",
    fields: {
      customNote: { type: "string", description: "Slack message note" },
    },
    localFallback: ({ prompt, context }) => {
      const title = cleanStr(context["title"]) || "Academy Contest"
      return {
        customNote: prompt.trim()
          ? `@channel Heads up for **${title}**: ${prompt.trim()}`
          : `@channel Warm up those templates! **${title}** starts soon — upsolve after the window closes and share approaches in thread.`,
      }
    },
  },

  skill_node: {
    label: "Academy Skill Tree Topic Node",
    instructions:
      "Draft an Algonauts CP Skill Tree topic node with concise summary, study notes, category, tier depth (1-5), minRequiredCount, learning resources [{title, url, kind: article|video|reference}], and 2-4 curated problems [{title, platform: CODEFORCES|LEETCODE|CSES|OTHER, externalId, url, difficulty, required}].",
    fields: {
      title: { type: "string", description: "Topic title e.g. Monotonic Stack & Queue" },
      slug: { type: "string", description: "URL-safe lowercase slug" },
      category: {
        type: "string",
        description:
          "Category such as Foundations, Core Techniques, Linear Structures, Trees & Graphs, Dynamic Programming, Range Queries, Math & Bits, Strings, or Advanced Graphs",
      },
      summary: { type: "string", description: "1-2 sentence overview of the topic" },
      guideMarkdown: {
        type: "string",
        description: "Concise key ideas, time/space complexities, and common implementation pitfalls",
      },
      tier: { type: "string", description: "Integer tier depth (1-5) as string" },
      minRequiredCount: {
        type: "string",
        description: "Minimum problems required to master topic as string (e.g. 2)",
      },
      resources: {
        type: "skill_resources",
        description: "Array of { title, url, kind } study resources",
      },
      problems: {
        type: "skill_problems",
        description: "Array of { title, platform, externalId, url, difficulty, required } practice problems",
      },
    },
    localFallback: ({ prompt, currentValues }) => {
      const raw = prompt.trim() || cleanStr(currentValues["title"]) || "Monotonic Stack & Sliding Window"
      const title = firstHeadline(cleanStr(currentValues["title"]) || raw, "Monotonic Stack", 64)
      const lower = `${title} ${raw}`.toLowerCase()

      const category =
        lower.includes("segment") || lower.includes("fenwick") || lower.includes("bit") || lower.includes("sparse")
          ? "Range Queries"
          : lower.includes("dp") || lower.includes("knapsack") || lower.includes("dynamic")
            ? "Dynamic Programming"
            : lower.includes("flow") || lower.includes("scc") || lower.includes("mst") || lower.includes("dijkstra")
              ? "Advanced Graphs"
              : lower.includes("tree") || lower.includes("bfs") || lower.includes("dfs") || lower.includes("graph")
                ? "Trees & Graphs"
                : lower.includes("trie") || lower.includes("kmp") || lower.includes("z-function") || lower.includes("string")
                  ? "Strings"
                  : lower.includes("math") || lower.includes("prime") || lower.includes("gcd") || lower.includes("combinatorics")
                    ? "Math & Bits"
                    : lower.includes("stack") || lower.includes("queue") || lower.includes("heap")
                      ? "Linear Structures"
                      : lower.includes("array") || lower.includes("prefix")
                        ? "Foundations"
                        : "Core Techniques"

      const tier =
        category === "Foundations"
          ? "1"
          : category === "Core Techniques" || category === "Linear Structures"
            ? "2"
            : category === "Trees & Graphs" || category === "Math & Bits"
              ? "3"
              : category === "Advanced Graphs"
                ? "5"
                : "4"

      const extractedProblems: Array<Record<string, unknown>> = []
      const cfMatches = raw.match(/\b([1-9][0-9]{2,3}[A-Za-z][0-9]?)\b/g) ?? []
      for (const rawCode of cfMatches.slice(0, 3)) {
        const code = rawCode.toUpperCase()
        const m = code.match(/^(\d+)([A-Z]\d*)$/)
        if (!m) continue
        extractedProblems.push({
          title: `Codeforces ${code}`,
          platform: "CODEFORCES",
          externalId: code,
          url: `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`,
          difficulty: "CF Practice",
          required: true,
        })
      }

      const lcSlug = raw.match(/leetcode\.com\/problems\/([a-z0-9-]+)/i)?.[1]
      if (lcSlug) {
        extractedProblems.push({
          title: lcSlug
            .split("-")
            .map((w) => (w ? `${w[0].toUpperCase()}${w.slice(1)}` : ""))
            .join(" "),
          platform: "LEETCODE",
          externalId: lcSlug.toLowerCase(),
          url: `https://leetcode.com/problems/${lcSlug.toLowerCase()}/`,
          difficulty: "Medium",
          required: true,
        })
      }

      const defaultProblems =
        lower.includes("monotonic") || lower.includes("stack")
          ? [
              {
                title: "Daily Temperatures",
                platform: "LEETCODE",
                externalId: "daily-temperatures",
                url: "https://leetcode.com/problems/daily-temperatures/",
                difficulty: "Medium",
                required: true,
              },
              {
                title: "Nearest Smaller Values",
                platform: "CSES",
                externalId: "1645",
                url: "https://cses.fi/problemset/task/1645",
                difficulty: "Sorting & Searching",
                required: true,
              },
            ]
          : lower.includes("dsu") || lower.includes("union") || lower.includes("kruskal")
            ? [
                {
                  title: "Disjoint Sets Union",
                  platform: "CSES",
                  externalId: "1676",
                  url: "https://cses.fi/problemset/task/1676",
                  difficulty: "Graphs",
                  required: true,
                },
                {
                  title: "Cutting a graph / Roads not only in Berland",
                  platform: "CODEFORCES",
                  externalId: "25D",
                  url: "https://codeforces.com/problemset/problem/25/D",
                  difficulty: "1900",
                  required: true,
                },
              ]
            : lower.includes("digit") || lower.includes("bitmask") || lower.includes("dp")
              ? [
                  {
                    title: "Boredom",
                    platform: "CODEFORCES",
                    externalId: "455A",
                    url: "https://codeforces.com/problemset/problem/455/A",
                    difficulty: "1500",
                    required: true,
                  },
                  {
                    title: "Dice Combinations",
                    platform: "CSES",
                    externalId: "1633",
                    url: "https://cses.fi/problemset/task/1633",
                    difficulty: "DP",
                    required: true,
                  },
                ]
              : [
                  {
                    title: "Sum of Two Values",
                    platform: "CSES",
                    externalId: "1640",
                    url: "https://cses.fi/problemset/task/1640",
                    difficulty: "Standard",
                    required: true,
                  },
                  {
                    title: "Interesting drink",
                    platform: "CODEFORCES",
                    externalId: "706B",
                    url: "https://codeforces.com/problemset/problem/706/B",
                    difficulty: "1100",
                    required: true,
                  },
                ]

      const problems =
        extractedProblems.length > 0 ? extractedProblems : defaultProblems

      return {
        title,
        slug: toSlug(title, "custom-topic"),
        category,
        summary: `Core theory, complexity invariants, and contest patterns for ${title}.`,
        guideMarkdown:
          "Identify the exact invariant and constraint bounds (N up to 10^5 -> O(N log N) or O(N)), verify edge cases on small inputs, and implement cleanly without overflow.",
        tier,
        minRequiredCount: String(Math.min(2, problems.length)),
        resources: [
          {
            title: "CP-Algorithms Reference",
            url: "https://cp-algorithms.com/",
            kind: "reference",
          },
          {
            title: "USACO Guide Practice Index",
            url: "https://usaco.guide/",
            kind: "article",
          },
        ],
        problems,
      }
    },
  },

  skill_skip_test: {
    label: "Academy Skill Topic Skip Test (MCQs + CF Challenge)",
    instructions:
      "Generate 3 challenging conceptual/complexity/output-prediction MCQs [{prompt, options: [4 strings], correctIndex (0-3), explanation}] and 1 alternate Codeforces challenge problem [{title, externalId (CF code like 1352C), url, difficulty}] not identical to the main checklist.",
    fields: {
      questions: {
        type: "skip_questions",
        description:
          "Array of { prompt, options: string[4], correctIndex: 0..3, explanation }",
      },
      challenges: {
        type: "skip_challenges",
        description:
          "Array of { title, externalId, url, difficulty } alternate Codeforces problems",
      },
    },
    localFallback: ({ prompt, context }) => {
      const topicTitle =
        cleanStr(context["title"]) ||
        firstHeadline(prompt, "Competitive Programming Topic", 64)
      const lower = `${topicTitle} ${prompt}`.toLowerCase()

      const cfMatch = prompt.match(/\b([1-9][0-9]{2,3}[A-Za-z][0-9]?)\b/)
      const challengeCode = cfMatch?.[1]?.toUpperCase() ?? (
        lower.includes("segment") || lower.includes("range")
          ? "356A"
          : lower.includes("dp")
            ? "698A"
            : lower.includes("graph")
              ? "977E"
              : "1133C"
      )
      const m = challengeCode.match(/^(\d+)([A-Z]\d*)$/)
      const challengeUrl = m
        ? `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`
        : "https://codeforces.com/problemset"

      return {
        questions: [
          {
            prompt: `For ${topicTitle}, which asymptotic bound safely passes N <= 2e5 within a 1.0s Codeforces limit?`,
            options: [
              "O(N^2)",
              "O(N log N) or O(N)",
              "O(2^N)",
              "O(N * sqrt(N) * log^2 N)",
            ],
            correctIndex: 1,
            explanation:
              "With ~10^8 ops/sec, N <= 2e5 requires O(N) or O(N log N) transitions with low constant factor.",
          },
          {
            prompt: `Which bug most frequently causes Wrong Answer on corner cases in ${topicTitle}?`,
            options: [
              "Using 64-bit integers instead of 32-bit floats",
              "32-bit int overflow, off-by-one boundary indices, or uninitialized sentinel values",
              "Reading fast I/O with std::cin.tie(nullptr)",
              "Declaring static global arrays cleanly",
            ],
            correctIndex: 1,
            explanation:
              "Overflow in intermediate sums/products and inclusive vs exclusive endpoints account for the majority of contest WAs.",
          },
          {
            prompt: `Before submitting a solution for ${topicTitle}, what invariant should you stress-test first?`,
            options: [
              "Only N = 10^5 random tests",
              "Minimum boundary cases (N=1, all equal, all zero, sorted/reverse) plus brute-force comparison on small N",
              "Compiler flag changes",
              "Removing edge weights",
            ],
            correctIndex: 1,
            explanation:
              "Small adversarial boundaries (N=1, duplicates, extrema) plus randomized stress against a trivial brute force catches subtle flaws immediately.",
          },
        ],
        challenges: [
          {
            title: `${topicTitle} Verification Problem (${challengeCode})`,
            externalId: challengeCode,
            url: challengeUrl,
            difficulty: "1300–1600",
          },
        ],
      }
    },
  },

  inventory_item: {
    label: "Storeroom Inventory Item",
    instructions: "Fill inventory item metadata using exact InventoryCategory and AssetCondition enums.",
    fields: {
      name: { type: "string", description: "Item name" },
      sku: { type: "string", description: "Short SKU code e.g. AV-HDMI-04" },
      category: {
        type: "enum",
        enumValues: [
          "AUDIO_VIDEO",
          "CABLES_ADAPTERS",
          "PRINT_SIGNAGE",
          "STATIONERY",
          "SWAG_PRIZES",
          "HARDWARE_MISC",
        ],
        description: "Inventory category",
      },
      totalQty: { type: "string", description: "Integer total quantity string" },
      minThreshold: { type: "string", description: "Safety threshold string" },
      unitLabel: { type: "string", description: "Unit e.g. pcs, boxes, packs" },
      condition: { type: "enum", enumValues: ["NEW", "GOOD", "FAIR", "DAMAGED", "RETIRED"], description: "Item condition" },
      storageLocation: { type: "string", description: "Cabinet / room location" },
      notes: { type: "string", description: "Condition / usage notes" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const qty = extractFirstQuantity(p) ?? 5
      const category = lower.includes("hdmi") || lower.includes("cable") || lower.includes("adapter") || lower.includes("extension")
        ? "CABLES_ADAPTERS"
        : lower.includes("mic") || lower.includes("speaker") || lower.includes("camera")
          ? "AUDIO_VIDEO"
          : lower.includes("banner") || lower.includes("standee") || lower.includes("poster")
            ? "PRINT_SIGNAGE"
            : lower.includes("sticker") || lower.includes("tshirt") || lower.includes("swag")
              ? "SWAG_PRIZES"
              : lower.includes("pen") || lower.includes("marker") || lower.includes("notebook")
                ? "STATIONERY"
                : "HARDWARE_MISC"
      const name = firstHeadline(p, "Belkin 6-Socket Surge Protector", 56)
      return {
        name,
        sku: `ALG-${toSlug(name, "ITEM").toUpperCase().slice(0, 10)}`,
        category,
        totalQty: String(qty),
        minThreshold: String(Math.max(1, Math.floor(qty / 3))),
        unitLabel: "pcs",
        condition: "GOOD",
        storageLocation: "Club Store Cupboard B",
        notes: p || "Check cable continuity before issuing.",
      }
    },
  },

  inventory_checkout: {
    label: "Inventory Equipment Checkout",
    instructions: "Fill quantity, dueAt (YYYY-MM-DDTHH:mm), purpose, and notes.",
    fields: {
      quantity: { type: "string", description: "Checkout quantity integer string" },
      dueAt: { type: "string", description: "Due return YYYY-MM-DDTHH:mm" },
      purpose: { type: "string", description: "Where/why equipment is issued" },
      notes: { type: "string", description: "Handling instructions" },
    },
    localFallback: ({ prompt }) => ({
      quantity: String(extractFirstQuantity(prompt) ?? 1),
      dueAt: defaultWindow(72, 60).endsAt,
      purpose: firstHeadline(prompt, "Event Room Setup & Logistics Support", 60),
      notes: prompt.trim() || "Return all issued items clean and coiled back to store desk.",
    }),
  },

  vendor: {
    label: "Club Vendor Directory",
    instructions: "Extract vendor contact details and category from rough text.",
    fields: {
      name: { type: "string", description: "Vendor business name" },
      category: {
        type: "enum",
        enumValues: [
          "PRINTING",
          "MERCHANDISE",
          "HARDWARE",
          "STATIONERY",
          "REFRESHMENTS",
          "AV_RENTAL",
          "OTHER",
        ],
        description: "Vendor category",
      },
      contactPerson: { type: "string", description: "Point of contact name" },
      contactChannel: { type: "string", description: "Phone or WhatsApp number" },
      email: { type: "string", description: "Vendor email" },
      address: { type: "string", description: "Shop or office location" },
      paymentTerms: { type: "string", description: "Payment terms e.g. UPI on delivery" },
      leadTimeDays: { type: "string", description: "Typical turnaround days as string" },
      notes: { type: "string", description: "Pricing or quality notes" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const phone = p.match(/(?:\+91[- ]?)?[6-9][0-9]{9}/)?.[0] ?? ""
      const category = lower.includes("print") || lower.includes("flex") || lower.includes("banner")
        ? "PRINTING"
        : lower.includes("shirt") || lower.includes("hoodie") || lower.includes("swag")
          ? "MERCHANDISE"
          : lower.includes("food") || lower.includes("cater") || lower.includes("pizza")
            ? "REFRESHMENTS"
            : lower.includes("mic") || lower.includes("sound") || lower.includes("led")
              ? "AV_RENTAL"
              : "OTHER"
      return {
        name: firstHeadline(p, "Pune Campus Print & Sign Studio", 56),
        category,
        contactChannel: phone,
        email: extractEmail(p) ?? "",
        paymentTerms: "UPI / Bank Transfer upon bill verification",
        leadTimeDays: "2",
        notes: p || "Always confirm final artwork proof and GST bill before dispatch.",
      }
    },
  },

  procurement: {
    label: "Procurement Request",
    instructions: "Fill procurement title, item, qty, unitLabel, INR estimate, and neededBy (YYYY-MM-DD).",
    fields: {
      title: { type: "string", description: "Short procurement title" },
      eventLabel: { type: "string", description: "Associated event/month" },
      plannedItemName: { type: "string", description: "Item to procure" },
      plannedQty: { type: "string", description: "Integer qty string" },
      unitLabel: { type: "string", description: "Unit label" },
      estimatedCostInr: { type: "string", description: "Estimated total INR amount string" },
      neededBy: { type: "string", description: "Date needed YYYY-MM-DD" },
      notes: { type: "string", description: "Vendor quote or justification notes" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const qty = extractFirstQuantity(p) ?? 10
      const amt = extractFirstAmount(p) ?? 1500
      const item = firstHeadline(p, "Printed Standees & Participant Certificates", 56)
      return {
        title: `Procure ${item}`,
        plannedItemName: item,
        plannedQty: String(qty),
        unitLabel: "pcs",
        estimatedCostInr: String(amt),
        neededBy: toDateInput(new Date(Date.now() + 5 * 86_400_000)),
        notes: p || "Attach itemized vendor quote or invoice upon fulfillment.",
      }
    },
  },

  procurement_fulfill: {
    label: "Procurement Fulfillment Details",
    instructions: "Extract actual item name, qty, actual INR spent, and substitution notes from bill text.",
    fields: {
      actualItemName: { type: "string", description: "Purchased item" },
      actualQty: { type: "string", description: "Purchased qty string" },
      actualCostInr: { type: "string", description: "Final INR paid string" },
      isSubstituted: { type: "boolean", description: "True if substituted from plan" },
      substitutionReason: { type: "string", description: "Why substituted" },
      receiptUrl: { type: "string", description: "Bill URL if present" },
      notes: { type: "string", description: "Reconciliation note" },
    },
    localFallback: ({ prompt, currentValues }) => {
      const p = prompt.trim()
      const amt = extractFirstAmount(p)
      const qty = extractFirstQuantity(p)
      const url = extractUrl(p)
      const substituted = /\b(substit|instead|alt|replace|out of stock)\b/i.test(p)
      return {
        ...(cleanStr(currentValues["actualItemName"])
          ? {}
          : { actualItemName: firstHeadline(p, "Purchased Item", 56) }),
        ...(qty ? { actualQty: String(qty) } : {}),
        ...(amt ? { actualCostInr: String(amt) } : {}),
        isSubstituted: substituted,
        ...(substituted ? { substitutionReason: p } : {}),
        ...(url ? { receiptUrl: url } : {}),
        notes: p || "Verified item delivery and final bill amount.",
      }
    },
  },

  finance_claim: {
    label: "Submit Reimbursement Claim",
    instructions: "Extract title, category (FinanceCategory enum), amountInr, upiId, receiptUrl, and notes.",
    fields: {
      title: { type: "string", description: "Reimbursement description" },
      category: {
        type: "enum",
        enumValues: [
          "SPONSORSHIP",
          "COLLEGE_ALLOCATION",
          "REGISTRATION_FEE",
          "EVENT_SUPPLIES",
          "PRINTING",
          "MERCHANDISE",
          "PRIZES",
          "SOFTWARE_INFRA",
          "TRAVEL",
          "REFRESHMENTS",
          "OTHER",
        ],
        description: "Expense category",
      },
      amountInr: { type: "string", description: "Total INR claimed string" },
      upiId: { type: "string", description: "Claimant UPI ID" },
      receiptUrl: { type: "string", description: "Receipt URL" },
      notes: { type: "string", description: "Expense context / itemized breakdown" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const amt = extractFirstAmount(p) ?? 500
      const category = lower.includes("print") || lower.includes("banner") || lower.includes("poster")
        ? "PRINTING"
        : lower.includes("food") || lower.includes("snack") || lower.includes("tea") || lower.includes("pizza")
          ? "REFRESHMENTS"
          : lower.includes("travel") || lower.includes("cab") || lower.includes("auto")
            ? "TRAVEL"
            : lower.includes("prize") || lower.includes("trophy")
              ? "PRIZES"
              : lower.includes("domain") || lower.includes("cloud") || lower.includes("hosting")
                ? "SOFTWARE_INFRA"
                : "EVENT_SUPPLIES"
      return {
        title: firstHeadline(p, "Event Supplies & Desk Stationery Purchase", 64),
        category,
        amountInr: String(amt),
        ...(extractUpi(p) ? { upiId: extractUpi(p) } : {}),
        ...(extractUrl(p) ? { receiptUrl: extractUrl(p) } : {}),
        notes: p || "Purchased for club operations with receipt attached.",
      }
    },
  },

  finance_transaction: {
    label: "Record Finance Ledger Transaction",
    instructions: "Classify INCOME or EXPENSE, FinanceCategory enum, title, amountInr, counterparty, reference.",
    fields: {
      kind: { type: "enum", enumValues: ["INCOME", "EXPENSE"], description: "Entry kind" },
      category: {
        type: "enum",
        enumValues: [
          "SPONSORSHIP",
          "COLLEGE_ALLOCATION",
          "REGISTRATION_FEE",
          "EVENT_SUPPLIES",
          "PRINTING",
          "MERCHANDISE",
          "PRIZES",
          "SOFTWARE_INFRA",
          "TRAVEL",
          "REFRESHMENTS",
          "OTHER",
        ],
        description: "Transaction category",
      },
      title: { type: "string", description: "Transaction title" },
      amountInr: { type: "string", description: "Amount INR string" },
      counterparty: { type: "string", description: "Sponsor / vendor / payee" },
      reference: { type: "string", description: "UTR / invoice ref" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const isIncome = /\b(sponsor|grant|income|fee|received|credit|fund|allocation)\b/i.test(lower)
      const amt = extractFirstAmount(p) ?? 2500
      return {
        kind: isIncome ? "INCOME" : "EXPENSE",
        category: isIncome
          ? lower.includes("college") || lower.includes("grant")
            ? "COLLEGE_ALLOCATION"
            : "SPONSORSHIP"
          : lower.includes("print")
            ? "PRINTING"
            : "EVENT_SUPPLIES",
        title: firstHeadline(p, isIncome ? "Club Sponsorship / Grant Credit" : "Event Vendor Expense", 64),
        amountInr: String(amt),
        counterparty: p.match(/\bfrom\s+([A-Z][a-zA-Z0-9\s]{2,28})/i)?.[1]?.trim() ?? "",
        reference: p.match(/\b(?:UTR|INV|REF)[-:\s#]*([A-Z0-9-]+)\b/i)?.[1] ?? "",
      }
    },
  },

  finance_review: {
    label: "Claim Payout / Review Note",
    instructions: "Format payment reference / rejection note cleanly.",
    fields: {
      paymentRef: { type: "string", description: "UTR or UPI payment reference" },
      reviewNote: { type: "string", description: "Concise review note" },
    },
    localFallback: ({ prompt, context }) => ({
      paymentRef:
        prompt.match(/\b[A-Z0-9]{8,22}\b/)?.[0] ??
        `UPI-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`,
      reviewNote:
        prompt.trim() ||
        `Verified invoice & settled ${cleanStr(context["claimCode"]) || "claim"} via club treasurer.`,
    }),
  },

  form_builder: {
    label: "Forms Builder (Metadata + Questions)",
    instructions:
      "Design complete form metadata (title, slug, description, confirmationMessage) AND an array `fields` of 3-8 form questions with key, label, fieldType (SHORT_TEXT|LONG_TEXT|EMAIL|PHONE|NUMBER|SELECT|MULTI_SELECT|CHECKBOX|URL), required, placeholder, optionsText (comma-separated choices for SELECT/MULTI_SELECT), and checkinMapping (NONE|PARTICIPANT_NAME|PARTICIPANT_EMAIL|ROLL_NUMBER|BATCH|TEAM_OR_HANDLE|NOTES).",
    fields: {
      title: { type: "string", description: "Public form title" },
      slug: { type: "string", description: "kebab-case URL slug" },
      description: { type: "string", description: "Form instructions" },
      confirmationMessage: { type: "string", description: "Shown after submitting" },
      fields: {
        type: "form_fields",
        description: "Array of generated form questions",
      },
    },
    localFallback: ({ prompt, currentValues }) => {
      const p = prompt.trim()
      const title = firstHeadline(p, cleanStr(currentValues["title"]) || "Event Registration Form", 64)
      const lower = p.toLowerCase()
      const generatedFields = [
        {
          key: "full_name",
          label: "Full Name",
          helpText: "",
          fieldType: "SHORT_TEXT",
          required: true,
          placeholder: "e.g. Aarav Sharma",
          optionsText: "",
          checkinMapping: "PARTICIPANT_NAME",
        },
        {
          key: "email",
          label: "College Email",
          helpText: "Use your @adypu.edu.in email if available.",
          fieldType: "EMAIL",
          required: true,
          placeholder: "name@adypu.edu.in",
          optionsText: "",
          checkinMapping: "PARTICIPANT_EMAIL",
        },
        {
          key: "batch",
          label: "Batch / Graduation Year",
          helpText: "",
          fieldType: "SELECT",
          required: true,
          placeholder: "",
          optionsText: "2025-29, 2024-28, 2023-27",
          checkinMapping: "BATCH",
        },
      ]
      if (lower.includes("cf") || lower.includes("codeforces") || lower.includes("contest") || lower.includes("cp")) {
        generatedFields.push({
          key: "codeforces_handle",
          label: "Codeforces Handle",
          helpText: "Required for leaderboard tracking.",
          fieldType: "SHORT_TEXT",
          required: true,
          placeholder: "e.g. tourist",
          optionsText: "",
          checkinMapping: "TEAM_OR_HANDLE",
        })
      }
      if (lower.includes("github") || lower.includes("hack")) {
        generatedFields.push({
          key: "github_url",
          label: "GitHub Profile URL",
          helpText: "",
          fieldType: "URL",
          required: true,
          placeholder: "https://github.com/username",
          optionsText: "",
          checkinMapping: "NONE",
        })
      }
      if (lower.includes("t-shirt") || lower.includes("tshirt") || lower.includes("size")) {
        generatedFields.push({
          key: "tshirt_size",
          label: "T-Shirt Size",
          helpText: "",
          fieldType: "SELECT",
          required: true,
          placeholder: "",
          optionsText: "S, M, L, XL",
          checkinMapping: "NOTES",
        })
      }
      if (generatedFields.length < 4) {
        generatedFields.push({
          key: "notes",
          label: "Anything else you'd like to share?",
          helpText: "",
          fieldType: "LONG_TEXT",
          required: false,
          placeholder: "Interests, team preference, or questions...",
          optionsText: "",
          checkinMapping: "NOTES",
        })
      }
      return {
        title,
        slug: toSlug(title, "club-registration"),
        description:
          p || "Complete this form to register and receive your event confirmation & pass.",
        confirmationMessage:
          "You're registered! Check your email or Algonauts OS inbox for updates.",
        fields: generatedFields,
      }
    },
  },

  mail_compose: {
    label: "Club Mailer Composer",
    instructions:
      "Draft an engaging campus email using {{name}}, {{event}}, {{passCode}} placeholders and **bold** markdown where helpful.",
    fields: {
      subject: { type: "string", description: "Email subject line" },
      bodyMarkdown: { type: "string", description: "Email body markdown" },
      linkUrl: { type: "string", description: "Optional CTA URL" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const headline = firstHeadline(p, "Algonauts Club Update & Next Contest", 64)
      const url = extractUrl(p)
      return {
        subject: headline,
        bodyMarkdown: [
          "Hi **{{name}}**,",
          "",
          p ||
            "We have an upcoming **Algonauts Programming Club** session at NST-ADYPU! Check details on Algonauts OS and make sure your CP handles are linked.",
          "",
          "See you there,",
          "**Algonauts Core Team**",
        ].join("\n"),
        ...(url ? { linkUrl: url } : {}),
      }
    },
  },

  mail_custom_emails: {
    label: "Custom Email Recipient List",
    instructions:
      "Extract all email addresses from the prompt AND match any club member names/batches mentioned against context.members to produce a clean comma-separated or newline-separated customEmailsText list (merging with currentValues.customEmailsText without duplicates).",
    fields: {
      customEmailsText: {
        type: "string",
        description: "Deduplicated list of valid email addresses",
      },
    },
    localFallback: ({ prompt, currentValues, context }) => {
      const existingRaw = cleanStr(currentValues["customEmailsText"])
      const emails = new Set<string>(
        (existingRaw.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []).map(
          (e) => e.toLowerCase(),
        ),
      )

      const p = prompt.trim()
      for (const hit of p.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []) {
        emails.add(hit.toLowerCase())
      }

      const lower = p.toLowerCase()
      const rawMembers = Array.isArray(context["members"])
        ? (context["members"] as Array<{
            name?: string
            email?: string
            batch?: string | null
          }>)
        : []
      for (const m of rawMembers) {
        const email = m.email?.trim().toLowerCase()
        const name = m.name?.trim().toLowerCase()
        if (!email) continue
        const firstToken = name?.split(/\s+/)[0]
        const emailPrefix = email.split("@")[0]?.toLowerCase()
        if (
          (name && lower.includes(name)) ||
          (firstToken && firstToken.length >= 3 && lower.includes(firstToken)) ||
          (emailPrefix && emailPrefix.length >= 3 && lower.includes(emailPrefix)) ||
          (m.batch && lower.includes(m.batch.toLowerCase()))
        ) {
          emails.add(email)
        }
      }

      return {
        customEmailsText: Array.from(emails).join("\n"),
      }
    },
  },

  mail_template: {
    label: "Mail Template Builder",
    instructions: "Draft a reusable email template with template name, subject, **bold** markdown body with {{name}} placeholders, and optional CTA URL.",
    fields: {
      name: { type: "string", description: "Short template display name" },
      subject: { type: "string", description: "Email subject template" },
      bodyMarkdown: { type: "string", description: "Email markdown body" },
      linkUrl: { type: "string", description: "Optional CTA URL" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const title = firstHeadline(p, "Contest Pass & Event Reminder", 48)
      return {
        name: title,
        subject: `[Algonauts] ${title}`,
        bodyMarkdown: [
          "Hi **{{name}}**,",
          "",
          p || "Here are your details for **{{event}}** (Pass: **{{passCode}}**). Arrive 15 minutes early for room check-in.",
          "",
          "— **Algonauts Core Team**",
        ].join("\n"),
        ...(extractUrl(p) ? { linkUrl: extractUrl(p) } : {}),
      }
    },
  },

  slack_channel: {
    label: "Slack Channel Registration",
    instructions: "Extract channel name, Slack Channel ID (C0... if mentioned), webhook URL if present, and purpose.",
    fields: {
      name: { type: "string", description: "Lowercase channel name without #" },
      slackChannelId: { type: "string", description: "Slack Channel ID e.g. C0123456" },
      webhookUrl: { type: "string", description: "Incoming webhook URL if provided" },
      purpose: { type: "string", description: "Short channel purpose" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const chId = p.match(/\b(C[A-Z0-9]{7,12})\b/)?.[1] ?? ""
      const rawName = p.match(/#([a-z0-9-_]+)/i)?.[1]
      return {
        name: rawName ? rawName.toLowerCase() : toSlug(firstHeadline(p, "announcements", 24), "general"),
        ...(chId ? { slackChannelId: chId } : {}),
        ...(extractUrl(p) ? { webhookUrl: extractUrl(p) } : {}),
        purpose: p || "Club announcements, reminders, and CP updates.",
      }
    },
  },

  slack_broadcast: {
    label: "Slack Channel Broadcast",
    instructions:
      "Draft an energizing Slack announcement supporting @channel/@here and @[Member Name] tokens.",
    fields: {
      title: { type: "string", description: "Slack message header" },
      message: { type: "string", description: "Slack body text" },
      linkUrl: { type: "string", description: "Optional CTA URL" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const headline = firstHeadline(p, "Important Algonauts Update", 60)
      const url = extractUrl(p)
      return {
        title: headline,
        message: p
          ? `@channel ${p}`
          : "@channel Quick heads up — check Algonauts OS for the latest contest schedule, meetings, and open tasks!",
        ...(url ? { linkUrl: url } : {}),
      }
    },
  },

  slack_template: {
    label: "Slack Template Builder",
    instructions: "Draft a reusable Slack template with template name, title, message supporting @channel and @[Member], and optional link.",
    fields: {
      name: { type: "string", description: "Template display name" },
      title: { type: "string", description: "Template message header" },
      message: { type: "string", description: "Reusable Slack body" },
      linkUrl: { type: "string", description: "Optional link URL" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const name = firstHeadline(p, "Weekly Contest Rollcall", 42)
      return {
        name,
        title: `🚀 ${name}`,
        message:
          p || "@channel Contest kicks off soon! Link your Codeforces handle in My Profile before joining.",
        ...(extractUrl(p) ? { linkUrl: extractUrl(p) } : {}),
      }
    },
  },

  slack_ping: {
    label: "Direct Slack Ping",
    instructions: "Write a polite, actionable direct Slack ping referencing the recipient.",
    fields: {
      message: { type: "string", description: "Direct Slack message body" },
      linkUrl: { type: "string", description: "Optional reference URL" },
    },
    localFallback: ({ prompt, context }) => {
      const targetName = cleanStr(context["targetName"])
      return {
        message: prompt.trim()
          ? `${targetName ? `Hey @[${targetName}] — ` : ""}${prompt.trim()}`
          : `Hey ${targetName ? `@[${targetName}]` : "there"}! Quick nudge to check your pending Algonauts OS action items when you have a moment.`,
        ...(extractUrl(prompt) ? { linkUrl: extractUrl(prompt) } : {}),
      }
    },
  },

  member_profile: {
    label: "Member Profile & CP Handles",
    instructions:
      "Extract member details and developer handles from pasted intro/bio/links: name, email, graduationYear (4-digit number string), batch, cfHandle, leetcodeHandle, codechefHandle, githubHandle, linkedinUrl. Do NOT invent handles that were not hinted or inferable.",
    fields: {
      name: { type: "string", description: "Full name" },
      email: { type: "string", description: "Email address" },
      graduationYear: { type: "string", description: "4-digit graduation year string" },
      batch: { type: "string", description: "Batch e.g. 2025-29" },
      cfHandle: { type: "string", description: "Codeforces handle (not full URL)" },
      leetcodeHandle: { type: "string", description: "LeetCode handle" },
      codechefHandle: { type: "string", description: "CodeChef handle" },
      githubHandle: { type: "string", description: "GitHub username" },
      linkedinUrl: { type: "string", description: "Full LinkedIn profile URL" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const cf =
        p.match(/codeforces\.com\/profile\/([a-zA-Z0-9._-]+)/i)?.[1] ??
        p.match(/\b(?:cf|codeforces)[:\s]+@?([a-zA-Z0-9._-]+)\b/i)?.[1]
      const lc =
        p.match(/leetcode\.com\/(?:u\/)?([a-zA-Z0-9._-]+)/i)?.[1] ??
        p.match(/\b(?:lc|leetcode)[:\s]+@?([a-zA-Z0-9._-]+)\b/i)?.[1]
      const cc =
        p.match(/codechef\.com\/users\/([a-zA-Z0-9._-]+)/i)?.[1] ??
        p.match(/\b(?:cc|codechef)[:\s]+@?([a-zA-Z0-9._-]+)\b/i)?.[1]
      const gh =
        p.match(/github\.com\/([a-zA-Z0-9-]+)/i)?.[1] ??
        p.match(/\b(?:gh|github)[:\s]+@?([a-zA-Z0-9-]+)\b/i)?.[1]
      const li = p.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[^\s,)]+/i)?.[0]
      const email = extractEmail(p)
      const gradYear = p.match(/\b(202[4-9]|203[0-5])\b/)?.[1]
      const batch = p.match(/\b(202\d-\d{2})\b/)?.[1]
      return {
        ...(email ? { email } : {}),
        ...(gradYear ? { graduationYear: gradYear } : {}),
        ...(batch ? { batch } : {}),
        ...(cf ? { cfHandle: cf } : {}),
        ...(lc ? { leetcodeHandle: lc } : {}),
        ...(cc ? { codechefHandle: cc } : {}),
        ...(gh ? { githubHandle: gh } : {}),
        ...(li ? { linkedinUrl: li } : {}),
      }
    },
  },

  department: {
    label: "Department Setup",
    instructions: "Draft a club department name, mission/responsibilities description, and suggested Slack channel hint.",
    fields: {
      name: { type: "string", description: "Department name" },
      description: { type: "string", description: "Scope and weekly duties" },
      slackChannelHint: { type: "string", description: "e.g. #problem-setting" },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const name = firstHeadline(p, "Problem Setting & Editorial Guild", 48)
      return {
        name,
        description:
          p || "Owns contest problem curation, testcase validation, and post-contest editorials.",
        slackChannelHint: `#${toSlug(name, "team").slice(0, 22)}`,
      }
    },
  },

  role: {
    label: "Custom Club Role & Permissions",
    instructions:
      `Draft custom role name, description, and an array 'permissions' containing ONLY valid keys from: ${ASSIGNABLE_PERMISSION_KEYS.join(", ")}.`,
    fields: {
      name: { type: "string", description: "Role title" },
      description: { type: "string", description: "Role scope & accountability" },
      permissions: {
        type: "string_array",
        description: "Recommended permission keys",
        enumValues: ASSIGNABLE_PERMISSION_KEYS,
      },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const perms = new Set<string>(["view:insights"])
      if (lower.includes("event") || lower.includes("hackathon") || lower.includes("ops")) {
        perms.add("view:events")
        perms.add("events:create")
        perms.add("tasks:manage")
      }
      if (lower.includes("logistics") || lower.includes("store") || lower.includes("inventory")) {
        perms.add("view:logistics")
        perms.add("logistics:manage")
      }
      if (lower.includes("meet")) {
        perms.add("view:meetings")
        perms.add("meetings:schedule")
      }
      if (lower.includes("slack")) {
        perms.add("view:slack")
        perms.add("slack:broadcast")
      }
      if (lower.includes("mail") || lower.includes("email")) {
        perms.add("view:mail")
        perms.add("mail:send")
      }
      if (lower.includes("form")) {
        perms.add("view:forms")
        perms.add("forms:manage")
      }
      if (lower.includes("academy") || lower.includes("contest") || lower.includes("cp")) {
        perms.add("academy:manage_contests")
      }
      if (lower.includes("finance") || lower.includes("budget") || lower.includes("treasurer")) {
        perms.add("view:finance")
        perms.add("finance:manage")
      }
      if (lower.includes("member") || lower.includes("dept") || lower.includes("vice president")) {
        perms.add("view:members")
        perms.add("view:departments")
        perms.add("team:manage_members")
      }
      return {
        name: firstHeadline(p, "Events & Logistics Lead", 40),
        description: p || "Scoped operational role generated from duties.",
        permissions: Array.from(perms),
      }
    },
  },

  insight_custom: {
    label: "AI Insights Custom Scope Prompt",
    instructions:
      "Turn a rough question or goal into a clear customScopeLabel, sharp focusQuestion requesting specific entities/metrics, and suggested customContexts array from CLUB|EVENTS|ACADEMY|STORE_FINANCE|MEMBER_CP.",
    fields: {
      customScopeLabel: { type: "string", description: "Short title up to 60 chars" },
      focusQuestion: { type: "string", description: "Concrete non-vague question up to 350 chars" },
      customContexts: {
        type: "string_array",
        description: "Relevant context slices",
        enumValues: ["CLUB", "EVENTS", "ACADEMY", "STORE_FINANCE", "MEMBER_CP"],
      },
    },
    localFallback: ({ prompt }) => {
      const p = prompt.trim()
      const lower = p.toLowerCase()
      const contexts: string[] = []
      if (lower.includes("event") || lower.includes("room") || lower.includes("task")) contexts.push("EVENTS")
      if (lower.includes("store") || lower.includes("finance") || lower.includes("budget") || lower.includes("inventory")) contexts.push("STORE_FINANCE")
      if (lower.includes("cf") || lower.includes("leetcode") || lower.includes("codechef") || lower.includes("github") || lower.includes("member")) contexts.push("MEMBER_CP")
      if (contexts.length === 0 || lower.includes("academy") || lower.includes("contest")) contexts.push("ACADEMY")
      if (lower.includes("club") || lower.includes("dept")) contexts.push("CLUB")
      return {
        customScopeLabel: firstHeadline(p, "Cross-Platform CP & Ops Audit", 60),
        focusQuestion:
          p ||
          "Identify concrete bottlenecks across active contests, member CP gaps (DP/graphs ratings), overdue store items, and blocked event tasks.",
        customContexts: contexts,
      }
    },
  },

  csv_import: {
    label: "Unstructured Text to CSV Converter",
    instructions:
      "Convert messy pasted roster / logistics / participant lines into clean CSV matching context.csvHeader.",
    fields: {
      csvText: { type: "string", description: "Valid CSV text starting with header row" },
    },
    localFallback: ({ prompt, context }) => {
      const mode = cleanStr(context["csvMode"])
      const lines = prompt
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      if (mode === "logistics") {
        const header =
          "itemName,category,requiredQty,securedQty,unitLabel,estimatedUnitCostInr,assignedRoomCode,notes"
        const rows = lines.map((line) => {
          const qty = extractFirstQuantity(line) ?? 1
          const cost = extractFirstAmount(line) ?? 0
          const item = line.replace(/[₹,\t]+/g, " ").slice(0, 60).trim()
          return `"${item}",General,${qty},0,pcs,${cost},,`
        })
        return {
          csvText: [header, ...(rows.length > 0 ? rows : [`"Extension Board",Cables & Power,4,0,pcs,450,301,Stage power`])].join("\n"),
        }
      }
      if (mode === "checkin") {
        const header = "name,email,rollNumber,batch,teamOrHandle,roomCode"
        const rows = lines.map((line) => {
          const email = extractEmail(line) ?? ""
          const cleanName = line.replace(email, "").replace(/[,|\t]+/g, " ").trim() || "Participant"
          return `"${cleanName}",${email},,,`
        })
        return {
          csvText: [header, ...(rows.length > 0 ? rows : [`"Aarav Sharma",aarav@adypu.edu.in,2025B01,2025-29,aarav_cf,301`])].join("\n"),
        }
      }
      const header = "name,email,graduationYear,batch,cfHandle"
      const rows = lines.map((line) => {
        const email = extractEmail(line) ?? ""
        const grad = line.match(/\b(202[4-9])\b/)?.[1] ?? "2029"
        const batch = line.match(/\b(202\d-\d{2})\b/)?.[1] ?? "2025-29"
        const cleanName = line.replace(email, "").replace(grad, "").replace(batch, "").replace(/[,|\t]+/g, " ").trim() || "Club Member"
        return `"${cleanName}",${email},${grad},${batch},`
      })
      return {
        csvText: [header, ...(rows.length > 0 ? rows : [`"New Member",member@adypu.edu.in,2029,2025-29,`])].join("\n"),
      }
    },
  },
}
