import crypto from "node:crypto"
import { MailProviderType } from "../../generated/prisma/client.js"
import { fetchGoogleWithTimeout } from "../../lib/google-oauth.js"

const BREVO_EMAIL_URL = "https://api.brevo.com/v3/smtp/email"
const RESEND_EMAIL_URL = "https://api.resend.com/emails"
const GMAIL_SEND_URL =
  "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"

export interface RenderedEmailContent {
  subject: string
  text: string
  html: string
}

export interface EmailTemplateVariables {
  name?: string | null
  email?: string | null
  event?: string | null
  passCode?: string | null
  linkUrl?: string | null
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim()
}

function sanitizeHttpUrl(url?: string | null): string | null {
  const trimmed = url?.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString()
    }
  } catch {
    return null
  }
  return null
}

function interpolateTemplate(
  raw: string,
  variables: EmailTemplateVariables,
): string {
  const map: Record<string, string> = {
    name: variables.name?.trim() || "Participant",
    email: variables.email?.trim() || "",
    event: variables.event?.trim() || "Algonauts Event",
    passcode: variables.passCode?.trim() || "",
    linkurl: variables.linkUrl?.trim() || "",
  }

  return raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const normalized = key.toLowerCase()
    return normalized in map ? map[normalized] : ""
  })
}

function formatBodyParagraphHtml(lineGroup: string): string {
  const escaped = escapeHtml(lineGroup)
  const withBold = escaped.replace(
    /\*\*([^*]+)\*\*/g,
    '<strong style="font-weight:600;color:#111111;">$1</strong>',
  )
  return `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#27272a;">${withBold.replaceAll("\n", "<br />")}</p>`
}

/** Interpolates template tokens and builds paired plain-text and HTML email bodies. */
export function renderClubEmail(params: {
  subjectTemplate: string
  bodyMarkdown: string
  variables: EmailTemplateVariables
  linkUrl?: string | null
  passCodeBadge?: string | null
  eventSummaryLine?: string | null
}): RenderedEmailContent {
  const safeLinkUrl = sanitizeHttpUrl(params.linkUrl ?? params.variables.linkUrl)
  const mergedVars: EmailTemplateVariables = {
    ...params.variables,
    linkUrl: safeLinkUrl ?? "",
  }

  const subject = sanitizeHeaderValue(
    interpolateTemplate(params.subjectTemplate, mergedVars),
  )
  const plainBody = interpolateTemplate(params.bodyMarkdown, mergedVars).trim()
  const passCode = params.passCodeBadge?.trim() || params.variables.passCode?.trim() || null

  const textParts = [plainBody]
  if (passCode) {
    textParts.push(`Event Check-In Pass: ${passCode}`)
  }
  if (params.eventSummaryLine) {
    textParts.push(params.eventSummaryLine)
  }
  if (safeLinkUrl) {
    textParts.push(`Open link: ${safeLinkUrl}`)
  }
  textParts.push("— Algonauts Programming Club")

  const paragraphs = plainBody
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(formatBodyParagraphHtml)
    .join("")

  const passHtml = passCode
    ? `<div style="margin:18px 0;padding:14px 16px;border:1px solid #d4d4d8;border-radius:8px;background:#fafafa;">
         <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;text-transform:uppercase;letter-spacing:0.12em;color:#71717a;">Event Check-In Pass</div>
         <div style="margin-top:4px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:22px;font-weight:700;letter-spacing:0.08em;color:#09090b;">${escapeHtml(passCode)}</div>
       </div>`
    : ""

  const eventHtml = params.eventSummaryLine
    ? `<div style="margin:12px 0;padding:10px 12px;border-left:2px solid #18181b;background:#f4f4f5;font-size:12px;color:#3f3f46;">${escapeHtml(params.eventSummaryLine)}</div>`
    : ""

  const ctaHtml = safeLinkUrl
    ? `<div style="margin-top:20px;">
         <a href="${escapeHtml(safeLinkUrl)}" style="display:inline-block;padding:10px 16px;border-radius:6px;background:#09090b;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;">Open Link</a>
       </div>`
    : ""

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;overflow:hidden;">
      <tr>
        <td style="padding:18px 24px;border-bottom:1px solid #e4e4e7;background:#09090b;color:#ffffff;">
          <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#a1a1aa;">Algonauts Programming Club</div>
          <div style="margin-top:4px;font-size:16px;font-weight:600;">${escapeHtml(subject)}</div>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          ${paragraphs}
          ${passHtml}
          ${eventHtml}
          ${ctaHtml}
        </td>
      </tr>
      <tr>
        <td style="padding:14px 24px;border-top:1px solid #e4e4e7;background:#fafafa;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:#71717a;">
          Sent via Algonauts OS · NST-ADYPU
        </td>
      </tr>
    </table>
  </body>
</html>`

  return {
    subject,
    text: textParts.join("\n\n"),
    html,
  }
}

function buildMimeBase64Url(params: {
  fromName: string
  fromEmail: string
  toName?: string | null
  toEmail: string
  replyToEmail?: string | null
  subject: string
  text: string
  html: string
}): string {
  const boundary = `algonauts_${crypto.randomBytes(12).toString("hex")}`
  const safeFromName = sanitizeHeaderValue(params.fromName).replaceAll('"', "")
  const safeFromEmail = sanitizeHeaderValue(params.fromEmail)
  const safeToEmail = sanitizeHeaderValue(params.toEmail)
  const safeToName = params.toName
    ? sanitizeHeaderValue(params.toName).replaceAll('"', "")
    : ""
  const encodedSubject = `=?UTF-8?B?${Buffer.from(sanitizeHeaderValue(params.subject), "utf8").toString("base64")}?=`

  const headers = [
    `From: "${safeFromName}" <${safeFromEmail}>`,
    safeToName
      ? `To: "${safeToName}" <${safeToEmail}>`
      : `To: <${safeToEmail}>`,
    ...(params.replyToEmail
      ? [`Reply-To: <${sanitizeHeaderValue(params.replyToEmail)}>`]
      : []),
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ]

  const mime = [
    ...headers,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(params.text, "utf8").toString("base64"),
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(params.html, "utf8").toString("base64"),
    "",
    `--${boundary}--`,
  ].join("\r\n")

  return Buffer.from(mime, "utf8").toString("base64url")
}

async function parseRemoteError(
  res: globalThis.Response,
  providerLabel: string,
): Promise<string> {
  const raw = await res.text().catch(() => "")
  try {
    const parsed = JSON.parse(raw) as {
      message?: string
      error?: { message?: string } | string
    }
    if (typeof parsed.message === "string" && parsed.message) {
      return `${providerLabel}: ${parsed.message}`
    }
    if (typeof parsed.error === "string" && parsed.error) {
      return `${providerLabel}: ${parsed.error}`
    }
    if (
      parsed.error &&
      typeof parsed.error === "object" &&
      typeof parsed.error.message === "string"
    ) {
      return `${providerLabel}: ${parsed.error.message}`
    }
  } catch {
    // Fallback to raw status message below
  }
  return `${providerLabel} HTTP ${res.status}`
}

export async function dispatchEmailViaProvider(params: {
  provider: MailProviderType
  senderName: string
  senderEmail: string
  replyToEmail?: string | null
  apiKey?: string | null
  gmailAccessToken?: string | null
  toEmail: string
  toName?: string | null
  rendered: RenderedEmailContent
}): Promise<void> {
  if (params.provider === MailProviderType.DRY_RUN) {
    return
  }

  if (params.provider === MailProviderType.BREVO) {
    if (!params.apiKey) {
      throw new Error("Brevo API key is not configured.")
    }
    const res = await fetchGoogleWithTimeout(BREVO_EMAIL_URL, {
      method: "POST",
      headers: {
        "api-key": params.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: params.senderName, email: params.senderEmail },
        to: [
          {
            email: params.toEmail,
            ...(params.toName ? { name: params.toName } : {}),
          },
        ],
        ...(params.replyToEmail
          ? { replyTo: { email: params.replyToEmail } }
          : {}),
        subject: params.rendered.subject,
        htmlContent: params.rendered.html,
        textContent: params.rendered.text,
      }),
    })
    if (!res.ok) {
      throw new Error(await parseRemoteError(res, "Brevo"))
    }
    return
  }

  if (params.provider === MailProviderType.RESEND) {
    if (!params.apiKey) {
      throw new Error("Resend API key is not configured.")
    }
    const res = await fetchGoogleWithTimeout(RESEND_EMAIL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${sanitizeHeaderValue(params.senderName)} <${sanitizeHeaderValue(params.senderEmail)}>`,
        to: [params.toEmail],
        ...(params.replyToEmail ? { reply_to: params.replyToEmail } : {}),
        subject: params.rendered.subject,
        html: params.rendered.html,
        text: params.rendered.text,
      }),
    })
    if (!res.ok) {
      throw new Error(await parseRemoteError(res, "Resend"))
    }
    return
  }

  if (params.provider === MailProviderType.GMAIL_OAUTH) {
    if (!params.gmailAccessToken) {
      throw new Error("Gmail OAuth token is missing or expired.")
    }
    const raw = buildMimeBase64Url({
      fromName: params.senderName,
      fromEmail: params.senderEmail,
      toName: params.toName,
      toEmail: params.toEmail,
      replyToEmail: params.replyToEmail,
      subject: params.rendered.subject,
      text: params.rendered.text,
      html: params.rendered.html,
    })

    const res = await fetchGoogleWithTimeout(GMAIL_SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.gmailAccessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
    })
    if (!res.ok) {
      throw new Error(await parseRemoteError(res, "Gmail API"))
    }
  }
}
