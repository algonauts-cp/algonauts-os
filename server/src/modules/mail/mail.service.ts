import { z } from "zod"
import {
  CheckinStatus,
  MailDispatchKind,
  MailDispatchStatus,
  MailProviderType,
} from "../../generated/prisma/client.js"
import { env } from "../../config/env.js"
import { encryptSecret, tryDecryptSecret } from "../../lib/crypto.js"
import {
  createSignedGoogleOAuthUrl,
  exchangeGoogleCodeForProfile,
  isGoogleOAuthConfigured,
  refreshGoogleOAuthAccessToken,
  verifySignedGoogleOAuthState,
} from "../../lib/google-oauth.js"
import { HttpError } from "../../lib/http-error.js"
import { requirePrismaClient } from "../../lib/prisma.js"
import { slugifyLabel } from "../../lib/slug.js"
import {
  type AuthUser,
  isAdminRole,
  serializeAuthUser,
  userWithRolesInclude,
} from "../auth/auth.service.js"
import { dispatchEmailViaProvider, renderClubEmail } from "./mail.transport.js"

const MAIL_PROVIDER_VALUES = [
  MailProviderType.DRY_RUN,
  MailProviderType.GMAIL_OAUTH,
  MailProviderType.BREVO,
  MailProviderType.RESEND,
] as const

const AUDIENCE_SCOPE_VALUES = [
  "ALL_ACTIVE_MEMBERS",
  "DEPARTMENT",
  "EVENT_CHECKINS",
  "FORM_SUBMITTERS",
  "CUSTOM_EMAILS",
] as const

const GMAIL_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "openid",
  "email",
  "profile",
]

const STARTER_MAIL_TEMPLATES = [
  {
    id: "builtin:platform-onboarding",
    slug: "builtin-platform-onboarding",
    name: "Algonauts OS Member Onboarding",
    subject: "Welcome to Algonauts OS — Your Club Workspace Is Live",
    bodyMarkdown:
      "Hi {{name}},\n\nWelcome aboard! We have launched **Algonauts OS** (https://algonauts-os.onrender.com), our centralized operations and competitive programming workspace for **Algonauts (NST-ADYPU)**.\n\n**How to get started:**\n- Sign in at **https://algonauts-os.onrender.com** using your **@adypu.edu.in** Google Workspace account.\n- Open **My Profile** and link your **Codeforces**, **LeetCode**, **CodeChef**, and **GitHub** handles so leaderboard and contest stats sync automatically.\n- Explore the workspaces unlocked for your club role (**Academy**, **Meetings**, **Events & Logistics**, **Forms**, and more).\n\nIf you need access updates or run into any login trouble, reach out at **algonautscp@gmail.com**.",
    isBuiltIn: true,
  },
  {
    id: "builtin:event-invite",
    slug: "builtin-event-invite",
    name: "Event Launch & Registration Invite",
    subject: "You're invited: {{event}} — Register with Algonauts",
    bodyMarkdown:
      "Hi {{name}},\n\nAlgonauts is hosting **{{event}}**! Reserve your seat using the registration link below to receive your personal Event Check-In Pass.\n\nSee you there!",
    isBuiltIn: true,
  },
  {
    id: "builtin:pass-reminder",
    slug: "builtin-pass-reminder",
    name: "Registered Participants Reminder",
    subject: "Reminder & Check-In Pass ({{passCode}}) for {{event}}",
    bodyMarkdown:
      "Hi {{name}},\n\nQuick reminder for **{{event}}**. Please keep your pass code (**{{passCode}}**) handy at the Registration Desk for smooth entry.",
    isBuiltIn: true,
  },
  {
    id: "builtin:contest-callout",
    slug: "builtin-contest-callout",
    name: "Codeforces / ICPC Contest Reminder",
    subject: "Contest Alert: Algonauts Ranked Round Tonight",
    bodyMarkdown:
      "Hi {{name}},\n\nQuick heads-up for tonight's competitive programming round.\n\n- **Target:** Join the live contest lobby 15 minutes early.\n- **Handle Sync:** Make sure your Codeforces handle is linked under **My Profile** on Algonauts OS so your rating delta counts toward the club standings.\n\nBring your A-game and review editorials afterward with the Academy squad!",
    isBuiltIn: true,
  },
  {
    id: "builtin:club-meeting",
    slug: "builtin-club-meeting",
    name: "Club Meeting & Agenda Brief",
    subject: "Meeting Invite: Algonauts Sync & Operations Review",
    bodyMarkdown:
      "Hi {{name}},\n\nYou're invited to our upcoming **Algonauts** sync.\n\n- **Agenda:** Upcoming event milestones, Academy cohort progress, and department action items.\n- **Details & Meet Link:** Check the **Meetings** tab in Algonauts OS for the room assignment or Google Meet link.\n\nPlease RSVP in Meetings if you won't be able to attend in person.",
    isBuiltIn: true,
  },
  {
    id: "builtin:crew-volunteer-call",
    slug: "builtin-crew-volunteer-call",
    name: "Event Crew & Logistics Roster Call",
    subject: "Crew Briefing & Logistics Setup: {{event}}",
    bodyMarkdown:
      "Hi {{name}},\n\nYou are scheduled on the operations crew for **{{event}}**.\n\n- Check your assigned room and operational role inside **Events → Floor & Room Map / Roster**.\n- Review pending equipment and room drop items inside **Events → Logistics** before setup.\n- Report to the check-in desk **45 minutes prior** to doors open.\n\nPing your Event Lead on Slack if you need a hand with gear or room handoff.",
    isBuiltIn: true,
  },
  {
    id: "builtin:last-chance-registration",
    slug: "builtin-last-chance-registration",
    name: "Last-Chance Registration Closing",
    subject: "Final Hours to Register: {{event}}",
    bodyMarkdown:
      "Hi {{name}},\n\nSeats for **{{event}}** are nearly full and registrations close shortly.\n\nSubmit the registration form using the button below to lock in your spot and receive your check-in pass before the cutoff.",
    isBuiltIn: true,
  },
  {
    id: "builtin:speaker-sponsor-outreach",
    slug: "builtin-speaker-sponsor-outreach",
    name: "Speaker / Sponsor Partnership Outreach",
    subject: "Collaboration Invite — Algonauts Programming Club (NST-ADYPU)",
    bodyMarkdown:
      "Hello {{name}},\n\nWarm greetings from **Algonauts**, the official Competitive Programming & Engineering Club at **Newton School of Technology, ADYPU (Pune)**.\n\nWe host campus-wide hackathons, technical workshops, and rated coding contests for 300+ engineering students, and would love to explore partnering with you for our upcoming initiative **{{event}}**.\n\nWould you be open to a quick 15-minute call this week? You can also review our club details via the link below.",
    isBuiltIn: true,
  },
  {
    id: "builtin:contest-followup",
    slug: "builtin-contest-followup",
    name: "Workshop / Contest Follow-Up",
    subject: "Thanks for joining {{event}} — Editorials & Feedback",
    bodyMarkdown:
      "Hi {{name}},\n\nThanks for participating in **{{event}}**. Solutions, resources, and feedback links are available below.",
    isBuiltIn: true,
  },
  {
    id: "builtin:feedback-certificate",
    slug: "builtin-feedback-certificate",
    name: "Event Feedback & Certificate Delivery",
    subject: "Your Participation Follow-Up & Feedback — {{event}}",
    bodyMarkdown:
      "Hi {{name}},\n\nThank you for attending **{{event}}** with Algonauts!\n\nWe would love your quick 1-minute feedback on the session, speaker pacing, and logistics so we can make our next event even sharper. Use the link below to share your feedback and access post-event materials.",
    isBuiltIn: true,
  },
] as const

export const updateMailSettingsSchema = z.object({
  provider: z.enum(MAIL_PROVIDER_VALUES).optional(),
  senderName: z.string().trim().min(2).max(120).optional(),
  senderEmail: z.string().trim().email().max(160).optional(),
  replyToEmail: z.string().trim().email().max(160).optional().nullable(),
  apiKey: z.string().trim().max(400).optional().nullable(),
  autoSendFormPasses: z.boolean().optional(),
})

export const audienceFilterSchema = z.object({
  scope: z.enum(AUDIENCE_SCOPE_VALUES),
  graduationYear: z.number().int().min(2000).max(2100).optional().nullable(),
  batch: z.string().trim().max(40).optional().nullable(),
  departmentId: z.string().trim().optional().nullable(),
  eventId: z.string().trim().optional().nullable(),
  checkinStatus: z.enum(["ALL", "REGISTERED", "CHECKED_IN"]).optional(),
  formId: z.string().trim().optional().nullable(),
  customEmailsText: z.string().max(40_000).optional().nullable(),
})

export const sendMailBlastSchema = z.object({
  audience: audienceFilterSchema,
  subject: z.string().trim().min(2, "Email subject is required.").max(180),
  bodyMarkdown: z.string().trim().min(2, "Email content is required.").max(12_000),
  linkUrl: z.string().trim().max(500).optional().nullable(),
})

export const sendTestMailSchema = z.object({
  toEmail: z.string().trim().email("Valid test email is required.").max(160),
  subject: z.string().trim().min(2).max(180),
  bodyMarkdown: z.string().trim().min(2).max(12_000),
  linkUrl: z.string().trim().max(500).optional().nullable(),
})

export const createMailTemplateSchema = z.object({
  name: z.string().trim().min(2, "Template name is required.").max(120),
  subject: z.string().trim().min(2, "Subject template is required.").max(180),
  bodyMarkdown: z.string().trim().min(2, "Body template is required.").max(12_000),
})

export interface ResolvedMailRecipient {
  email: string
  name: string | null
  passCode: string | null
  linkUrl?: string | null
  subjectOverride?: string
  bodyMarkdownOverride?: string
}

const EMAIL_VALIDATOR = z.string().trim().email().max(160)

export function canViewClubMailer(actor: AuthUser): boolean {
  return (
    actor.isAdmin ||
    actor.permissions.includes("view:mail") ||
    actor.permissions.includes("mail:send")
  )
}

export function canAccessClubMailer(actor: AuthUser): boolean {
  return actor.isAdmin || actor.permissions.includes("mail:send")
}

export function getGmailOAuthRedirectUri(): string {
  if (env.GMAIL_OAUTH_REDIRECT_URI) {
    return env.GMAIL_OAUTH_REDIRECT_URI
  }
  if (env.GOOGLE_OAUTH_REDIRECT_URI) {
    return env.GOOGLE_OAUTH_REDIRECT_URI
  }
  return `${env.CLIENT_ORIGIN.replace(/\/+$/, "")}/api/meetings/google/callback`
}

async function getOrCreateMailSettings() {
  const prisma = requirePrismaClient()
  return prisma.mailProviderSetting.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      provider: MailProviderType.DRY_RUN,
      senderName: "Algonauts Programming Club",
      senderEmail: env.GOOGLE_CALENDAR_CLUB_EMAIL,
      autoSendFormPasses: true,
    },
    update: {},
    include: {
      updatedBy: { select: { id: true, name: true, email: true } },
    },
  })
}

async function resolveRuntimeTransportConfig() {
  const setting = await getOrCreateMailSettings()
  const prisma = requirePrismaClient()

  let apiKey: string | null = null
  if (
    setting.provider === MailProviderType.BREVO ||
    setting.provider === MailProviderType.RESEND
  ) {
    if (!setting.apiKeyEnc) {
      throw new HttpError(
        422,
        `Configure a ${setting.provider} API key under Club Mailer Settings before sending.`,
      )
    }
    apiKey = tryDecryptSecret(setting.apiKeyEnc)
    if (!apiKey) {
      throw new HttpError(
        409,
        `Stored ${setting.provider} API key could not be decrypted. Re-enter and save your API key under Club Mailer → Settings & Logs.`,
      )
    }
  }

  let gmailAccessToken: string | null = null
  if (setting.provider === MailProviderType.GMAIL_OAUTH) {
    if (!setting.gmailRefreshTokenEnc) {
      throw new HttpError(
        422,
        "Connect algonautscp@gmail.com under Club Mailer Settings before sending with Gmail OAuth.",
      )
    }
    const refreshToken = tryDecryptSecret(setting.gmailRefreshTokenEnc)
    if (!refreshToken) {
      throw new HttpError(
        409,
        "Stored Gmail OAuth credentials could not be decrypted (APP_ENCRYPTION_KEY changed). Open Settings & Logs, click Disconnect Gmail, and reconnect your Gmail account.",
      )
    }
    const tokenInfo = await refreshGoogleOAuthAccessToken({
      redirectUri: getGmailOAuthRedirectUri(),
      refreshToken,
      accessToken: tryDecryptSecret(setting.gmailAccessTokenEnc),
      accessTokenExpiresAt: setting.gmailAccessTokenExpiresAt,
    })
    gmailAccessToken = tokenInfo.accessToken
    if (tokenInfo.refreshed) {
      await prisma.mailProviderSetting.update({
        where: { id: "default" },
        data: {
          gmailAccessTokenEnc: encryptSecret(tokenInfo.accessToken),
          gmailAccessTokenExpiresAt: tokenInfo.accessTokenExpiresAt,
        },
      })
    }
  }

  const effectiveSenderEmail =
    setting.provider === MailProviderType.GMAIL_OAUTH &&
    setting.gmailAccountEmail
      ? setting.gmailAccountEmail
      : setting.senderEmail

  return {
    setting,
    senderName: setting.senderName,
    senderEmail: effectiveSenderEmail,
    replyToEmail: setting.replyToEmail,
    apiKey,
    gmailAccessToken,
  }
}

export async function resolveAudience(
  filter: z.infer<typeof audienceFilterSchema>,
): Promise<{
  recipients: ResolvedMailRecipient[]
  audienceSummary: string
  eventTitle: string | null
  eventId: string | null
  formId: string | null
}> {
  const prisma = requirePrismaClient()

  switch (filter.scope) {
    case "ALL_ACTIVE_MEMBERS": {
      const batch = filter.batch?.trim() || null
      const members = await prisma.user.findMany({
        where: {
          isActive: true,
          ...(filter.graduationYear ? { graduationYear: filter.graduationYear } : {}),
          ...(batch ? { batch } : {}),
        },
        select: { email: true, name: true },
        orderBy: { name: "asc" },
      })
      const parts: string[] = ["All active members"]
      if (filter.graduationYear) parts.push(`Class of ${filter.graduationYear}`)
      if (batch) parts.push(`Batch ${batch}`)
      return {
        recipients: members.map((m) => ({
          email: m.email.toLowerCase(),
          name: m.name,
          passCode: null,
        })),
        audienceSummary: `${parts.join(" · ")} (${members.length})`,
        eventTitle: null,
        eventId: null,
        formId: null,
      }
    }

    case "DEPARTMENT": {
      const deptId = filter.departmentId?.trim()
      if (!deptId) {
        throw new HttpError(400, "Select a department to target.")
      }
      const dept = await prisma.department.findUnique({
        where: { id: deptId },
        include: {
          members: {
            include: {
              user: { select: { email: true, name: true, isActive: true } },
            },
          },
        },
      })
      if (!dept) {
        throw new HttpError(404, "Selected department was not found.")
      }
      const recipients = dept.members
        .filter((entry) => entry.user.isActive)
        .map((entry) => ({
          email: entry.user.email.toLowerCase(),
          name: entry.user.name,
          passCode: null,
        }))
      return {
        recipients,
        audienceSummary: `Department ${dept.name} (${recipients.length})`,
        eventTitle: null,
        eventId: null,
        formId: null,
      }
    }

    case "EVENT_CHECKINS": {
      const eventId = filter.eventId?.trim()
      if (!eventId) {
        throw new HttpError(400, "Select an event to target its registrants.")
      }
      const event = await prisma.event.findUnique({
        where: { id: eventId },
        select: { id: true, title: true },
      })
      if (!event) {
        throw new HttpError(404, "Selected event was not found.")
      }

      const statusFilter =
        filter.checkinStatus === "REGISTERED"
          ? CheckinStatus.REGISTERED
          : filter.checkinStatus === "CHECKED_IN"
            ? CheckinStatus.CHECKED_IN
            : undefined

      const checkins = await prisma.eventCheckin.findMany({
        where: {
          eventId: event.id,
          status: statusFilter ?? { not: CheckinStatus.NO_SHOW },
        },
        select: {
          participantEmail: true,
          participantName: true,
          passCode: true,
        },
        orderBy: { participantName: "asc" },
      })

      return {
        recipients: checkins.map((c) => ({
          email: c.participantEmail.toLowerCase(),
          name: c.participantName,
          passCode: c.passCode,
        })),
        audienceSummary: `Event "${event.title}" (${checkins.length})`,
        eventTitle: event.title,
        eventId: event.id,
        formId: null,
      }
    }

    case "FORM_SUBMITTERS": {
      const formId = filter.formId?.trim()
      if (!formId) {
        throw new HttpError(400, "Select a form to target its respondents.")
      }
      const form = await prisma.clubForm.findUnique({
        where: { id: formId },
        include: {
          event: { select: { id: true, title: true } },
          submissions: {
            where: { submitterEmail: { not: null } },
            select: {
              submitterEmail: true,
              submitterName: true,
              passCode: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
      })
      if (!form) {
        throw new HttpError(404, "Selected form was not found.")
      }

      const deduped = new Map<string, ResolvedMailRecipient>()
      for (const sub of form.submissions) {
        const email = sub.submitterEmail?.trim().toLowerCase()
        if (!email || deduped.has(email)) continue
        deduped.set(email, {
          email,
          name: sub.submitterName,
          passCode: sub.passCode,
        })
      }
      const recipients = Array.from(deduped.values())
      return {
        recipients,
        audienceSummary: `Form "${form.title}" (${recipients.length})`,
        eventTitle: form.event?.title ?? null,
        eventId: form.event?.id ?? null,
        formId: form.id,
      }
    }

    case "CUSTOM_EMAILS": {
      const rawText = filter.customEmailsText ?? ""
      const chunks = rawText
        .split(/[\r\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)

      const deduped = new Map<string, ResolvedMailRecipient>()
      for (const chunk of chunks) {
        const bracketMatch = chunk.match(/^(.*?)\s*<([^<>]+)>$/)
        if (bracketMatch) {
          const explicitName = bracketMatch[1]?.trim().replace(/^["']|["']$/g, "") || null
          const candidate = bracketMatch[2]!.trim().toLowerCase()
          if (!EMAIL_VALIDATOR.safeParse(candidate).success) {
            throw new HttpError(400, `Invalid email address: ${candidate}`)
          }
          if (!deduped.has(candidate)) {
            deduped.set(candidate, {
              email: candidate,
              name: explicitName,
              passCode: null,
            })
          }
          continue
        }

        const subTokens = chunk.split(/\s+/).filter(Boolean)
        for (const token of subTokens) {
          const candidate = token.trim().toLowerCase()
          if (!EMAIL_VALIDATOR.safeParse(candidate).success) {
            throw new HttpError(400, `Invalid email address: ${candidate}`)
          }
          if (!deduped.has(candidate)) {
            deduped.set(candidate, {
              email: candidate,
              name: null,
              passCode: null,
            })
          }
        }
      }

      if (deduped.size === 0) {
        throw new HttpError(400, "Enter at least one valid email address.")
      }

      const matchedMembers = await prisma.user.findMany({
        where: { email: { in: Array.from(deduped.keys()) } },
        select: { email: true, name: true },
      })
      for (const member of matchedMembers) {
        const key = member.email.trim().toLowerCase()
        const existing = deduped.get(key)
        if (existing && !existing.name) {
          existing.name = member.name
        }
      }

      const recipients = Array.from(deduped.values())
      return {
        recipients,
        audienceSummary: `Custom list (${recipients.length})`,
        eventTitle: null,
        eventId: null,
        formId: null,
      }
    }
  }
}

export async function getMailWorkspace(actor: AuthUser) {
  if (!canViewClubMailer(actor)) {
    throw new HttpError(
      403,
      "Club Mailer access requires view:mail or mail:send permission.",
    )
  }

  const prisma = requirePrismaClient()
  const [
    setting,
    customTemplates,
    logs,
    departments,
    events,
    forms,
    memberFilterRows,
  ] = await Promise.all([
    getOrCreateMailSettings(),
    prisma.mailTemplate.findMany({
      include: { createdBy: { select: { id: true, name: true } } },
      orderBy: [{ updatedAt: "desc" }],
    }),
    prisma.mailDispatchLog.findMany({
      include: { actor: { select: { id: true, name: true, email: true } } },
      orderBy: [{ createdAt: "desc" }],
      take: 50,
    }),
    prisma.department.findMany({
      where: { isActive: true },
      select: { id: true, name: true, slug: true },
      orderBy: { name: "asc" },
    }),
    prisma.event.findMany({
      where: { status: { not: "CANCELLED" } },
      select: { id: true, title: true, startsAt: true, status: true },
      orderBy: [{ startsAt: "desc" }],
      take: 30,
    }),
    prisma.clubForm.findMany({
      select: {
        id: true,
        title: true,
        slug: true,
        _count: { select: { submissions: true } },
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 30,
    }),
    prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        email: true,
        graduationYear: true,
        batch: true,
        departmentMemberships: { select: { departmentId: true } },
      },
      orderBy: { name: "asc" },
      take: 500,
    }),
  ])

  const graduationYears = Array.from(
    new Set(
      memberFilterRows
        .map((r) => r.graduationYear)
        .filter((y): y is number => typeof y === "number"),
    ),
  ).sort((a, b) => a - b)

  const batches = Array.from(
    new Set(
      memberFilterRows
        .map((r) => r.batch?.trim())
        .filter((b): b is string => Boolean(b)),
    ),
  ).sort()

  return {
    settings: {
      provider: setting.provider,
      senderName: setting.senderName,
      senderEmail: setting.senderEmail,
      replyToEmail: setting.replyToEmail,
      hasApiKey: Boolean(setting.apiKeyEnc),
      gmailConnected: Boolean(setting.gmailRefreshTokenEnc),
      gmailAccountEmail: setting.gmailAccountEmail,
      autoSendFormPasses: setting.autoSendFormPasses,
      oauthConfigured: isGoogleOAuthConfigured(),
      gmailRedirectUri: getGmailOAuthRedirectUri(),
      clubEmailHint: env.GOOGLE_CALENDAR_CLUB_EMAIL,
      updatedBy: setting.updatedBy,
      updatedAt: setting.updatedAt.toISOString(),
    },
    templates: [
      ...STARTER_MAIL_TEMPLATES.map((t) => ({
        ...t,
        createdBy: null,
        updatedAt: null,
      })),
      ...customTemplates.map((t) => ({
        id: t.id,
        slug: t.slug,
        name: t.name,
        subject: t.subject,
        bodyMarkdown: t.bodyMarkdown,
        isBuiltIn: false,
        createdBy: t.createdBy,
        updatedAt: t.updatedAt.toISOString(),
      })),
    ],
    logs: logs.map((l) => ({
      id: l.id,
      kind: l.kind,
      status: l.status,
      provider: l.provider,
      subject: l.subject,
      audienceSummary: l.audienceSummary,
      recipientCount: l.recipientCount,
      sentCount: l.sentCount,
      failedCount: l.failedCount,
      errorMessage: l.errorMessage,
      actor: l.actor,
      createdAt: l.createdAt.toISOString(),
    })),
    options: {
      departments,
      events: events.map((e) => ({
        id: e.id,
        title: e.title,
        startsAt: e.startsAt.toISOString(),
        status: e.status,
      })),
      forms: forms.map((f) => ({
        id: f.id,
        title: f.title,
        slug: f.slug,
        submissionCount: f._count.submissions,
      })),
      graduationYears,
      batches,
      members: memberFilterRows.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        graduationYear: m.graduationYear,
        batch: m.batch,
        departmentIds: (m.departmentMemberships ?? []).map(
          (d) => d.departmentId,
        ),
      })),
    },
  }
}

export async function updateMailSettings(params: {
  actor: AuthUser
  input: z.infer<typeof updateMailSettingsSchema>
}) {
  if (!params.actor.isAdmin) {
    throw new HttpError(
      403,
      "Only club administrators can modify email transport settings.",
    )
  }

  const existing = await getOrCreateMailSettings()
  const nextProvider = params.input.provider ?? existing.provider
  const nextApiKeyEnc =
    params.input.apiKey !== undefined
      ? params.input.apiKey?.trim()
        ? encryptSecret(params.input.apiKey.trim())
        : null
      : existing.apiKeyEnc

  if (
    (nextProvider === MailProviderType.BREVO ||
      nextProvider === MailProviderType.RESEND) &&
    !nextApiKeyEnc
  ) {
    throw new HttpError(
      400,
      `Provide an API key to activate ${nextProvider} delivery.`,
    )
  }

  if (
    nextProvider === MailProviderType.GMAIL_OAUTH &&
    !existing.gmailRefreshTokenEnc
  ) {
    throw new HttpError(
      400,
      "Connect Gmail via Google OAuth before selecting GMAIL_OAUTH as active provider.",
    )
  }

  const prisma = requirePrismaClient()
  await prisma.$transaction([
    prisma.mailProviderSetting.update({
      where: { id: "default" },
      data: {
        provider: nextProvider,
        ...(params.input.senderName ? { senderName: params.input.senderName } : {}),
        ...(params.input.senderEmail
          ? { senderEmail: params.input.senderEmail.toLowerCase() }
          : {}),
        ...(params.input.replyToEmail !== undefined
          ? { replyToEmail: params.input.replyToEmail?.toLowerCase() ?? null }
          : {}),
        apiKeyEnc: nextApiKeyEnc,
        ...(params.input.autoSendFormPasses !== undefined
          ? { autoSendFormPasses: params.input.autoSendFormPasses }
          : {}),
        updatedByUserId: params.actor.id,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: params.actor.id,
        action: "MAIL_SETTINGS_UPDATED",
        metadata: {
          provider: nextProvider,
          autoSendFormPasses:
            params.input.autoSendFormPasses ?? existing.autoSendFormPasses,
        },
      },
    }),
  ])

  return getMailWorkspace(params.actor)
}

export function startGmailOAuth(params: {
  actor: AuthUser
  sessionId: string
}) {
  if (!params.actor.isAdmin) {
    throw new HttpError(
      403,
      "Only club administrators can connect the club Gmail account.",
    )
  }
  return {
    authUrl: createSignedGoogleOAuthUrl({
      actorUserId: params.actor.id,
      sessionId: params.sessionId,
      purpose: "google_gmail_oauth",
      redirectUri: getGmailOAuthRedirectUri(),
      scopes: GMAIL_OAUTH_SCOPES,
      loginHint: env.GOOGLE_CALENDAR_CLUB_EMAIL,
    }),
    redirectUri: getGmailOAuthRedirectUri(),
  }
}

export async function completeGmailOAuth(params: {
  code: string
  state: string
  sessionId: string | null | undefined
}): Promise<{ accountEmail: string }> {
  const verified = await verifySignedGoogleOAuthState({
    token: params.state,
    expectedPurpose: "google_gmail_oauth",
    currentSessionId: params.sessionId,
  })
  if (!verified) {
    throw new HttpError(
      400,
      "Invalid, expired, or session-mismatched Gmail OAuth state token.",
    )
  }

  const prisma = requirePrismaClient()
  const actor = await prisma.user.findUnique({
    where: { id: verified.actorUserId },
    include: userWithRolesInclude,
  })
  if (
    !actor ||
    !actor.isActive ||
    (!isAdminRole(actor.baseRole) && !serializeAuthUser(actor).isAdmin)
  ) {
    throw new HttpError(
      403,
      "Only active club administrators can authorize club Gmail delivery.",
    )
  }

  const exchanged = await exchangeGoogleCodeForProfile({
    code: params.code,
    redirectUri: getGmailOAuthRedirectUri(),
  })
  const existing = await getOrCreateMailSettings()
  const reusableExistingRefresh = tryDecryptSecret(existing.gmailRefreshTokenEnc)
    ? existing.gmailRefreshTokenEnc
    : null
  const refreshTokenEnc = exchanged.refreshToken
    ? encryptSecret(exchanged.refreshToken)
    : reusableExistingRefresh

  if (!refreshTokenEnc) {
    throw new HttpError(
      400,
      "Google did not return a refresh token. Revoke access in Google Account security settings and reconnect.",
    )
  }

  await prisma.$transaction([
    prisma.mailProviderSetting.update({
      where: { id: "default" },
      data: {
        provider: MailProviderType.GMAIL_OAUTH,
        gmailAccountEmail: exchanged.email,
        senderEmail: exchanged.email,
        gmailRefreshTokenEnc: refreshTokenEnc,
        gmailAccessTokenEnc: exchanged.accessToken
          ? encryptSecret(exchanged.accessToken)
          : null,
        gmailAccessTokenExpiresAt: exchanged.accessTokenExpiresAt,
        updatedByUserId: actor.id,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "MAIL_GMAIL_CONNECTED",
        metadata: { gmailAccountEmail: exchanged.email },
      },
    }),
  ])

  return { accountEmail: exchanged.email }
}

export async function disconnectGmailOAuth(actor: AuthUser) {
  if (!actor.isAdmin) {
    throw new HttpError(403, "Only club administrators can disconnect Gmail.")
  }
  const existing = await getOrCreateMailSettings()
  const prisma = requirePrismaClient()
  await prisma.$transaction([
    prisma.mailProviderSetting.update({
      where: { id: "default" },
      data: {
        provider:
          existing.provider === MailProviderType.GMAIL_OAUTH
            ? MailProviderType.DRY_RUN
            : existing.provider,
        gmailAccountEmail: null,
        gmailRefreshTokenEnc: null,
        gmailAccessTokenEnc: null,
        gmailAccessTokenExpiresAt: null,
        updatedByUserId: actor.id,
      },
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "MAIL_GMAIL_DISCONNECTED",
      },
    }),
  ])

  return getMailWorkspace(actor)
}

export async function previewMailAudience(params: {
  actor: AuthUser
  input: z.infer<typeof audienceFilterSchema>
}) {
  if (!canAccessClubMailer(params.actor)) {
    throw new HttpError(403, "Club Mailer access requires mail:send permission.")
  }

  const resolved = await resolveAudience(params.input)
  return {
    totalCount: resolved.recipients.length,
    audienceSummary: resolved.audienceSummary,
    sample: resolved.recipients.slice(0, 12),
  }
}

async function sendBatchWithLogging(params: {
  kind: MailDispatchKind
  actorUserId: string | null
  eventId: string | null
  eventTitle: string | null
  formId: string | null
  audienceSummary: string
  recipients: ResolvedMailRecipient[]
  subjectTemplate: string
  bodyMarkdown: string
  linkUrl?: string | null
  eventSummaryLine?: string | null
}) {
  const prisma = requirePrismaClient()
  const runtime = await resolveRuntimeTransportConfig()

  let sentCount = 0
  let failedCount = 0
  let firstError: string | null = null
  const sampleResults: Array<{
    email: string
    status: "sent" | "dry_run" | "failed"
    error?: string
  }> = []

  const CHUNK_SIZE = 10
  for (let i = 0; i < params.recipients.length; i += CHUNK_SIZE) {
    const chunk = params.recipients.slice(i, i + CHUNK_SIZE)
    const outcomes = await Promise.allSettled(
      chunk.map(async (recipient) => {
        const resolvedLinkUrl = recipient.linkUrl ?? params.linkUrl
        const rendered = renderClubEmail({
          subjectTemplate: recipient.subjectOverride ?? params.subjectTemplate,
          bodyMarkdown: recipient.bodyMarkdownOverride ?? params.bodyMarkdown,
          variables: {
            name: recipient.name,
            email: recipient.email,
            event: params.eventTitle,
            passCode: recipient.passCode,
            linkUrl: resolvedLinkUrl,
          },
          linkUrl: resolvedLinkUrl,
          passCodeBadge: recipient.passCode,
          eventSummaryLine: params.eventSummaryLine,
        })

        await dispatchEmailViaProvider({
          provider: runtime.setting.provider,
          senderName: runtime.senderName,
          senderEmail: runtime.senderEmail,
          replyToEmail: runtime.replyToEmail,
          apiKey: runtime.apiKey,
          gmailAccessToken: runtime.gmailAccessToken,
          toEmail: recipient.email,
          toName: recipient.name,
          rendered,
        })
        return recipient.email
      }),
    )

    for (let idx = 0; idx < outcomes.length; idx += 1) {
      const outcome = outcomes[idx]
      const recipientEmail = chunk[idx].email
      if (outcome.status === "fulfilled") {
        sentCount += 1
        if (sampleResults.length < 25) {
          sampleResults.push({
            email: recipientEmail,
            status:
              runtime.setting.provider === MailProviderType.DRY_RUN
                ? "dry_run"
                : "sent",
          })
        }
      } else {
        failedCount += 1
        const errMsg =
          outcome.reason instanceof Error
            ? outcome.reason.message
            : "Delivery failed."
        if (!firstError) {
          firstError = errMsg
        }
        if (sampleResults.length < 25) {
          sampleResults.push({
            email: recipientEmail,
            status: "failed",
            error: errMsg,
          })
        }
      }
    }
  }

  const dispatchStatus =
    runtime.setting.provider === MailProviderType.DRY_RUN
      ? MailDispatchStatus.DRY_RUN
      : failedCount === params.recipients.length && failedCount > 0
        ? MailDispatchStatus.FAILED
        : MailDispatchStatus.SENT

  const log = await prisma.mailDispatchLog.create({
    data: {
      kind: params.kind,
      status: dispatchStatus,
      provider: runtime.setting.provider,
      actorUserId: params.actorUserId,
      eventId: params.eventId,
      formId: params.formId,
      subject: params.subjectTemplate.slice(0, 180),
      audienceSummary: params.audienceSummary,
      recipientCount: params.recipients.length,
      sentCount,
      failedCount,
      recipientSample: sampleResults,
      errorMessage: firstError,
    },
  })

  if (params.actorUserId) {
    await prisma.auditLog.create({
      data: {
        actorUserId: params.actorUserId,
        action:
          params.kind === MailDispatchKind.TEST
            ? "MAIL_TEST_SENT"
            : "MAIL_BLAST_SENT",
        metadata: {
          logId: log.id,
          provider: runtime.setting.provider,
          status: dispatchStatus,
          recipientCount: params.recipients.length,
          sentCount,
          failedCount,
        },
      },
    })
  }

  return {
    logId: log.id,
    status: dispatchStatus,
    provider: runtime.setting.provider,
    recipientCount: params.recipients.length,
    sentCount,
    failedCount,
    errorMessage: firstError,
  }
}

export async function sendMailBlast(params: {
  actor: AuthUser
  input: z.infer<typeof sendMailBlastSchema>
}) {
  if (!canAccessClubMailer(params.actor)) {
    throw new HttpError(403, "Sending club email blasts requires mail:send.")
  }

  const resolved = await resolveAudience(params.input.audience)
  if (resolved.recipients.length === 0) {
    throw new HttpError(
      400,
      "No recipients matched the selected audience filter.",
    )
  }

  return sendBatchWithLogging({
    kind: MailDispatchKind.BLAST,
    actorUserId: params.actor.id,
    eventId: resolved.eventId,
    eventTitle: resolved.eventTitle,
    formId: resolved.formId,
    audienceSummary: resolved.audienceSummary,
    recipients: resolved.recipients,
    subjectTemplate: params.input.subject,
    bodyMarkdown: params.input.bodyMarkdown,
    linkUrl: params.input.linkUrl,
  })
}

export async function sendTestMail(params: {
  actor: AuthUser
  input: z.infer<typeof sendTestMailSchema>
}) {
  if (!canAccessClubMailer(params.actor)) {
    throw new HttpError(403, "Sending test emails requires mail:send.")
  }

  return sendBatchWithLogging({
    kind: MailDispatchKind.TEST,
    actorUserId: params.actor.id,
    eventId: null,
    eventTitle: "Sample Algonauts Event",
    formId: null,
    audienceSummary: `Test recipient (${params.input.toEmail.toLowerCase()})`,
    recipients: [
      {
        email: params.input.toEmail.toLowerCase(),
        name: params.actor.name,
        passCode: "ALG-001",
      },
    ],
    subjectTemplate: params.input.subject,
    bodyMarkdown: params.input.bodyMarkdown,
    linkUrl: params.input.linkUrl,
  })
}

export async function createMailTemplate(params: {
  actor: AuthUser
  input: z.infer<typeof createMailTemplateSchema>
}) {
  if (!canAccessClubMailer(params.actor)) {
    throw new HttpError(403, "Creating mail templates requires mail:send.")
  }

  const prisma = requirePrismaClient()
  const baseSlug = slugifyLabel(params.input.name) || "mail-template"
  let candidate = baseSlug
  let idx = 2
  while (
    await prisma.mailTemplate.findUnique({
      where: { slug: candidate },
      select: { id: true },
    })
  ) {
    candidate = `${baseSlug}-${idx}`
    idx += 1
  }

  await prisma.mailTemplate.create({
    data: {
      slug: candidate,
      name: params.input.name.trim(),
      subject: params.input.subject.trim(),
      bodyMarkdown: params.input.bodyMarkdown.trim(),
      createdByUserId: params.actor.id,
    },
  })

  return getMailWorkspace(params.actor)
}

export async function deleteMailTemplate(params: {
  actor: AuthUser
  templateId: string
}) {
  if (!canAccessClubMailer(params.actor)) {
    throw new HttpError(403, "Deleting mail templates requires mail:send.")
  }

  const prisma = requirePrismaClient()
  const existing = await prisma.mailTemplate.findUnique({
    where: { id: params.templateId },
    select: { id: true },
  })
  if (!existing) {
    throw new HttpError(404, "Mail template not found.")
  }

  await prisma.mailTemplate.delete({ where: { id: existing.id } })
  return getMailWorkspace(params.actor)
}

/** Sends a non-blocking registration/pass/waitlist confirmation email after form submit, promotion, or desk registration. */
export async function sendAutomatedPassConfirmation(params: {
  recipientName: string | null
  recipientEmail: string
  eventId: string | null
  formId?: string | null
  formTitle?: string | null
  passCode: string | null
  triggerSource: "FORM_SUBMIT" | "DESK_REGISTER" | "WAITLIST_PROMOTED"
  isWaitlisted?: boolean
  waitlistPosition?: number | null
}): Promise<void> {
  try {
    const setting = await getOrCreateMailSettings()
    if (!setting.autoSendFormPasses) {
      return
    }

    const prisma = requirePrismaClient()
    const event = params.eventId
      ? await prisma.event.findUnique({
          where: { id: params.eventId },
          select: {
            id: true,
            title: true,
            startsAt: true,
            venueSummary: true,
          },
        })
      : null

    const targetLabel = event?.title ?? params.formTitle ?? "Algonauts Club Event"
    const waitPosLabel =
      params.waitlistPosition && params.waitlistPosition > 0
        ? ` (#${params.waitlistPosition})`
        : ""

    const subject = params.isWaitlisted
      ? `Waitlisted${waitPosLabel}: ${targetLabel}`
      : params.triggerSource === "WAITLIST_PROMOTED"
        ? params.passCode
          ? `Spot Confirmed: ${targetLabel} (Pass ${params.passCode})`
          : `Spot Confirmed: ${targetLabel}`
        : event
          ? params.passCode
            ? `Confirmed: ${event.title} (Pass ${params.passCode})`
            : `Registration Received: ${event.title}`
          : `Confirmation: ${params.formTitle ?? "Algonauts Club Form"}`

    const eventSummaryLine = event
      ? `${event.title} · ${event.startsAt.toLocaleString("en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Kolkata",
        })}${event.venueSummary ? ` · ${event.venueSummary}` : ""}`
      : null

    const bodyMarkdown = params.isWaitlisted
      ? `Hi {{name}},\n\nConfirmed seats for **${targetLabel}** are currently full. You have been placed on the waitlist${waitPosLabel}. We will email you automatically if a spot opens up.`
      : params.triggerSource === "WAITLIST_PROMOTED"
        ? params.passCode
          ? `Hi {{name}},\n\nGood news — a seat opened up for **${targetLabel}** and you have been promoted from the waitlist! Present your Event Check-In Pass at the registration desk.`
          : `Hi {{name}},\n\nGood news — a seat opened up for **${targetLabel}** and your registration has been confirmed from the waitlist.`
        : params.passCode
          ? "Hi {{name}},\n\nYour registration for **{{event}}** is confirmed! Please present your Event Check-In Pass at the registration desk."
          : `Hi {{name}},\n\nThank you for submitting **${params.formTitle ?? "{{event}}"}**. We have recorded your response.`

    await sendBatchWithLogging({
      kind: MailDispatchKind.TRANSACTIONAL,
      actorUserId: null,
      eventId: event?.id ?? null,
      eventTitle: event?.title ?? params.formTitle ?? "Algonauts Club",
      formId: params.formId ?? null,
      audienceSummary:
        params.triggerSource === "DESK_REGISTER"
          ? `Event Desk pass (${params.recipientEmail})`
          : params.triggerSource === "WAITLIST_PROMOTED"
            ? `Waitlist promotion (${params.recipientEmail})`
            : params.isWaitlisted
              ? `Form waitlist (${params.recipientEmail})`
              : `Form confirmation (${params.recipientEmail})`,
      recipients: [
        {
          email: params.recipientEmail.trim().toLowerCase(),
          name: params.recipientName,
          passCode: params.isWaitlisted ? null : params.passCode,
        },
      ],
      subjectTemplate: subject,
      bodyMarkdown,
      eventSummaryLine,
    })
  } catch (err) {
    // Registration must stay atomic even if an external mail API fails temporarily.
    console.warn("[club-mailer] automated pass confirmation skipped:", err)
  }
}

/** Sends certificate verification emails non-blockingly when organizers enable notification on issue. */
export async function sendCertificateIssuedEmails(params: {
  actorUserId: string
  eventId: string | null
  citationTitle: string
  recipients: Array<{
    email: string
    name: string
    certCode: string
    roleTitle: string
    verifyUrl: string
  }>
}): Promise<void> {
  if (params.recipients.length === 0) {
    return
  }

  try {
    await sendBatchWithLogging({
      kind: MailDispatchKind.TRANSACTIONAL,
      actorUserId: params.actorUserId,
      eventId: params.eventId,
      eventTitle: params.citationTitle,
      formId: null,
      audienceSummary: `Certificate delivery (${params.recipients.length} recipient${params.recipients.length === 1 ? "" : "s"})`,
      recipients: params.recipients.map((r) => ({
        email: r.email.trim().toLowerCase(),
        name: r.name,
        passCode: null,
        linkUrl: r.verifyUrl,
        subjectOverride: `Certificate Issued: ${params.citationTitle} (${r.certCode})`,
        bodyMarkdownOverride: `Hi {{name}},\n\nCongratulations! Your Algonauts Programming Club certificate for **${params.citationTitle}** (${r.roleTitle}) has been issued.\n\nCertificate Code: **${r.certCode}**\n\nOpen the verification link below anytime to view, print, or save a PDF copy.`,
      })),
      subjectTemplate: `Certificate Issued: ${params.citationTitle}`,
      bodyMarkdown: `Hi {{name}},\n\nYour certificate for **${params.citationTitle}** is ready.`,
    })
  } catch (err) {
    console.warn("[club-mailer] certificate email dispatch skipped:", err)
  }
}
