import { z } from "zod"
import { InsightEngineMode } from "../../generated/prisma/client.js"
import { HttpError } from "../../lib/http-error.js"
import {
  AI_AUTOFILL_FORM_KEYS,
  AI_FORM_BLUEPRINTS,
  type AiBlueprintFieldSpec,
  type AiFormKey,
} from "./ai-blueprints.js"
import { resolveActiveGeminiProvider } from "./ai-provider.js"

const GEMINI_TIMEOUT_MS = 16_000

const FORM_FIELD_TYPES = new Set([
  "SHORT_TEXT",
  "LONG_TEXT",
  "EMAIL",
  "PHONE",
  "NUMBER",
  "SELECT",
  "MULTI_SELECT",
  "CHECKBOX",
  "URL",
])

const CHECKIN_MAPPINGS = new Set([
  "NONE",
  "PARTICIPANT_NAME",
  "PARTICIPANT_EMAIL",
  "ROLL_NUMBER",
  "BATCH",
  "TEAM_OR_HANDLE",
  "NOTES",
])

export const aiAutofillSchema = z
  .object({
    formKey: z.enum(AI_AUTOFILL_FORM_KEYS),
    prompt: z.string().trim().max(6000).default(""),
    currentValues: z.record(z.string(), z.unknown()).default({}),
    context: z.record(z.string(), z.unknown()).default({}),
    preferLocalOnly: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (Object.keys(data.currentValues).length > 40) {
      ctx.addIssue({
        code: "custom",
        path: ["currentValues"],
        message: "Too many fields in currentValues (max 40).",
      })
    }
    if (Object.keys(data.context).length > 40) {
      ctx.addIssue({
        code: "custom",
        path: ["context"],
        message: "Too many keys in context (max 40).",
      })
    }
    if (
      JSON.stringify(data.currentValues).length +
        JSON.stringify(data.context).length >
      24_000
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["context"],
        message: "AI autofill context exceeds 24 KB limit.",
      })
    }
  })

function sanitizeFormFieldsArray(raw: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return []
  const cleaned: Array<Record<string, unknown>> = []
  for (let i = 0; i < Math.min(raw.length, 15); i += 1) {
    const item = raw[i]
    if (!item || typeof item !== "object") continue
    const rec = item as Record<string, unknown>
    const label =
      typeof rec["label"] === "string" ? rec["label"].trim().slice(0, 120) : ""
    if (!label) continue
    const rawKey =
      typeof rec["key"] === "string" ? rec["key"].trim() : `field_${i + 1}`
    const key =
      rawKey
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 48) || `field_${i + 1}`
    const fieldTypeRaw = String(rec["fieldType"] ?? "SHORT_TEXT").toUpperCase()
    const fieldType = FORM_FIELD_TYPES.has(fieldTypeRaw)
      ? fieldTypeRaw
      : "SHORT_TEXT"
    const mappingRaw = String(rec["checkinMapping"] ?? "NONE").toUpperCase()
    const checkinMapping = CHECKIN_MAPPINGS.has(mappingRaw)
      ? mappingRaw
      : "NONE"

    let optionsText = ""
    if (typeof rec["optionsText"] === "string") {
      optionsText = rec["optionsText"].trim().slice(0, 400)
    } else if (Array.isArray(rec["options"])) {
      optionsText = rec["options"]
        .filter((v): v is string => typeof v === "string")
        .join(", ")
        .slice(0, 400)
    }

    cleaned.push({
      key,
      label,
      helpText:
        typeof rec["helpText"] === "string"
          ? rec["helpText"].trim().slice(0, 220)
          : "",
      fieldType,
      required: Boolean(rec["required"]),
      placeholder:
        typeof rec["placeholder"] === "string"
          ? rec["placeholder"].trim().slice(0, 120)
          : "",
      optionsText,
      checkinMapping,
    })
  }
  return cleaned
}

function sanitizeSkillProblemsArray(
  raw: unknown,
): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return []
  const cleaned: Array<Record<string, unknown>> = []
  const platforms = new Set(["CODEFORCES", "LEETCODE", "CSES", "OTHER"])

  for (let i = 0; i < Math.min(raw.length, 10); i += 1) {
    const item = raw[i]
    if (!item || typeof item !== "object") continue
    const rec = item as Record<string, unknown>
    const title =
      typeof rec["title"] === "string" ? rec["title"].trim().slice(0, 140) : ""
    const rawPlatform = String(rec["platform"] ?? "CODEFORCES").toUpperCase()
    const platform = platforms.has(rawPlatform) ? rawPlatform : "OTHER"
    const externalId =
      typeof rec["externalId"] === "string"
        ? rec["externalId"].trim().slice(0, 100)
        : ""
    if (!title || !externalId) continue

    let url = typeof rec["url"] === "string" ? rec["url"].trim().slice(0, 400) : ""
    if (!/^https?:\/\//i.test(url)) {
      if (platform === "CODEFORCES") {
        const m = externalId.toUpperCase().match(/^(\d+)([A-Z]\d*)$/)
        url = m
          ? `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`
          : "https://codeforces.com/problemset"
      } else if (platform === "LEETCODE") {
        url = `https://leetcode.com/problems/${externalId.toLowerCase()}/`
      } else if (platform === "CSES") {
        url = `https://cses.fi/problemset/task/${externalId}`
      } else {
        continue
      }
    }

    cleaned.push({
      title,
      platform,
      externalId: platform === "CODEFORCES" ? externalId.toUpperCase() : externalId,
      url,
      difficulty:
        typeof rec["difficulty"] === "string"
          ? rec["difficulty"].trim().slice(0, 40)
          : "",
      required: rec["required"] !== false,
    })
  }
  return cleaned
}

function sanitizeSkillResourcesArray(
  raw: unknown,
): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return []
  const cleaned: Array<Record<string, unknown>> = []
  for (let i = 0; i < Math.min(raw.length, 8); i += 1) {
    const item = raw[i]
    if (!item || typeof item !== "object") continue
    const rec = item as Record<string, unknown>
    const title =
      typeof rec["title"] === "string" ? rec["title"].trim().slice(0, 120) : ""
    const url = typeof rec["url"] === "string" ? rec["url"].trim().slice(0, 400) : ""
    if (!title || !/^https?:\/\//i.test(url)) continue
    const rawKind = String(rec["kind"] ?? "article").toLowerCase()
    const kind =
      rawKind === "video" || rawKind === "reference" ? rawKind : "article"
    cleaned.push({ title, url, kind })
  }
  return cleaned
}

function sanitizeSkipQuestionsArray(
  raw: unknown,
): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return []
  const cleaned: Array<Record<string, unknown>> = []
  for (let i = 0; i < Math.min(raw.length, 8); i += 1) {
    const item = raw[i]
    if (!item || typeof item !== "object") continue
    const rec = item as Record<string, unknown>
    const prompt =
      typeof rec["prompt"] === "string"
        ? rec["prompt"].trim().slice(0, 1000)
        : ""
    const rawOpts = Array.isArray(rec["options"]) ? rec["options"] : []
    const options = rawOpts
      .filter((o): o is string => typeof o === "string")
      .map((o) => o.trim().slice(0, 260))
      .filter(Boolean)
      .slice(0, 5)
    if (!prompt || options.length < 2) continue
    const rawIdx = Number(rec["correctIndex"] ?? 0)
    const correctIndex =
      Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < options.length
        ? rawIdx
        : 0
    cleaned.push({
      prompt,
      options,
      correctIndex,
      explanation:
        typeof rec["explanation"] === "string"
          ? rec["explanation"].trim().slice(0, 500)
          : "",
    })
  }
  return cleaned
}

function sanitizeSkipChallengesArray(
  raw: unknown,
): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return []
  const cleaned: Array<Record<string, unknown>> = []
  for (let i = 0; i < Math.min(raw.length, 5); i += 1) {
    const item = raw[i]
    if (!item || typeof item !== "object") continue
    const rec = item as Record<string, unknown>
    const title =
      typeof rec["title"] === "string" ? rec["title"].trim().slice(0, 140) : ""
    const externalId =
      typeof rec["externalId"] === "string"
        ? rec["externalId"].replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 40)
        : ""
    if (!title || !externalId) continue
    let url = typeof rec["url"] === "string" ? rec["url"].trim().slice(0, 400) : ""
    if (!/^https?:\/\//i.test(url)) {
      const m = externalId.match(/^(\d+)([A-Z]\d*)$/)
      url = m
        ? `https://codeforces.com/problemset/problem/${m[1]}/${m[2]}`
        : "https://codeforces.com/problemset"
    }
    cleaned.push({
      title,
      externalId,
      url,
      difficulty:
        typeof rec["difficulty"] === "string"
          ? rec["difficulty"].trim().slice(0, 40)
          : "",
    })
  }
  return cleaned
}

function sanitizeFieldValue(
  spec: AiBlueprintFieldSpec,
  raw: unknown,
): unknown | undefined {
  if (raw === undefined || raw === null) return undefined

  switch (spec.type) {
    case "string": {
      if (typeof raw === "number") return String(raw)
      if (typeof raw !== "string") return undefined
      const trimmed = raw.trim()
      return trimmed.length > 0 ? trimmed.slice(0, 6000) : undefined
    }
    case "number": {
      const n = typeof raw === "number" ? raw : Number(raw)
      return Number.isFinite(n) ? n : undefined
    }
    case "boolean": {
      if (typeof raw === "boolean") return raw
      if (raw === "true") return true
      if (raw === "false") return false
      return undefined
    }
    case "enum": {
      if (typeof raw !== "string" || !spec.enumValues) return undefined
      const upper = raw.trim().toUpperCase()
      return spec.enumValues.includes(upper) ? upper : undefined
    }
    case "string_array": {
      if (!Array.isArray(raw)) return undefined
      const allowed = spec.enumValues ? new Set(spec.enumValues) : null
      const values = raw
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim())
        .filter((v) => Boolean(v) && (!allowed || allowed.has(v)))
      return values.length > 0 ? Array.from(new Set(values)) : undefined
    }
    case "form_fields": {
      const rows = sanitizeFormFieldsArray(raw)
      return rows.length > 0 ? rows : undefined
    }
    case "skill_problems": {
      const rows = sanitizeSkillProblemsArray(raw)
      return rows.length > 0 ? rows : undefined
    }
    case "skill_resources": {
      const rows = sanitizeSkillResourcesArray(raw)
      return rows.length > 0 ? rows : undefined
    }
    case "skip_questions": {
      const rows = sanitizeSkipQuestionsArray(raw)
      return rows.length > 0 ? rows : undefined
    }
    case "skip_challenges": {
      const rows = sanitizeSkipChallengesArray(raw)
      return rows.length > 0 ? rows : undefined
    }
  }
}

function sanitizeAutofillPayload(
  blueprintFields: Record<string, AiBlueprintFieldSpec>,
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [fieldName, spec] of Object.entries(blueprintFields)) {
    const clean = sanitizeFieldValue(spec, raw[fieldName])
    if (clean !== undefined) {
      result[fieldName] = clean
    }
  }
  return result
}

async function callGeminiForAutofill(params: {
  apiKey: string
  modelName: string
  formKey: AiFormKey
  prompt: string
  currentValues: Record<string, unknown>
  context: Record<string, unknown>
}): Promise<{ fields: Record<string, unknown> | null; fallbackReason: string | null }> {
  const blueprint = AI_FORM_BLUEPRINTS[params.formKey]
  const schemaSummary = Object.entries(blueprint.fields)
    .map(([key, spec]) => {
      const enumPart = spec.enumValues
        ? ` [allowed: ${spec.enumValues.join(" | ")}]`
        : ""
      return `- ${key} (${spec.type}${enumPart}): ${spec.description}`
    })
    .join("\n")

  const instructionText = [
    "You are the AI Autofill Assistant inside Algonauts OS (Competitive Programming & Tech Club portal at NST-ADYPU, India, timezone Asia/Kolkata).",
    `Target Form: ${blueprint.label} (formKey=${params.formKey})`,
    `Instructions: ${blueprint.instructions}`,
    "Current local reference ISO timestamp: " + new Date().toISOString(),
    "Output ONLY one valid JSON object containing keys from the field specification below.",
    "Rules:",
    "1. Extract concrete values from the user's text/notes whenever provided (amounts in INR as integer digits without commas, dates as YYYY-MM-DDTHH:mm unless noted otherwise, URLs/handles accurately).",
    "2. If user input is brief or empty, draft concise, realistic, club-ready defaults matching the context without generic filler.",
    "3. Omit fields that would be pure guesswork unless appropriate defaults apply (never fabricate external handles/emails/UTRs if not implied).",
    "",
    "Field Specification:",
    schemaSummary,
    "",
    `User Prompt / Notes:\n${params.prompt || "(No custom prompt provided — generate a smart starting draft based on context and existing values.)"}`,
    `Existing Form Values:\n${JSON.stringify(params.currentValues)}`,
    `Page Context:\n${JSON.stringify(params.context)}`,
  ].join("\n")

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.modelName)}:generateContent`
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: instructionText }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.25,
          maxOutputTokens: 2048,
        },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    })

    if (!response.ok) {
      return {
        fields: null,
        fallbackReason: `Gemini HTTP ${response.status} — used smart local autofill.`,
      }
    }

    const body = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> }
      }>
    }

    const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text
    if (!rawText) {
      return {
        fields: null,
        fallbackReason: "Gemini returned an empty payload — used local autofill.",
      }
    }

    const parsedJson = JSON.parse(rawText) as Record<string, unknown>
    if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
      return {
        fields: null,
        fallbackReason: "Gemini payload had invalid JSON structure.",
      }
    }

    const sanitized = sanitizeAutofillPayload(blueprint.fields, parsedJson)
    if (Object.keys(sanitized).length === 0) {
      return {
        fields: null,
        fallbackReason: "Gemini response matched no fillable fields.",
      }
    }

    return { fields: sanitized, fallbackReason: null }
  } catch (err) {
    return {
      fields: null,
      fallbackReason:
        err instanceof Error
          ? `Gemini autofill fallback (${err.message}).`
          : "Gemini autofill unavailable — used local parser.",
    }
  }
}

export async function autofillFormWithAi(params: z.infer<typeof aiAutofillSchema>) {
  const blueprint = AI_FORM_BLUEPRINTS[params.formKey]
  if (!blueprint) {
    throw new HttpError(400, `Unsupported form key: ${params.formKey}`)
  }

  const provider = await resolveActiveGeminiProvider()
  let engineMode: InsightEngineMode = InsightEngineMode.LOCAL_SYNTHESIS
  let modelUsed = "local-autofill-v1"
  let fallbackReason: string | null = null
  let fields: Record<string, unknown> | null = null

  if (!params.preferLocalOnly && provider.enabled && provider.activeApiKey) {
    const gemini = await callGeminiForAutofill({
      apiKey: provider.activeApiKey,
      modelName: provider.modelName,
      formKey: params.formKey,
      prompt: params.prompt,
      currentValues: params.currentValues,
      context: params.context,
    })
    if (gemini.fields) {
      fields = gemini.fields
      engineMode = InsightEngineMode.GEMINI_ENHANCED
      modelUsed = provider.modelName
    } else {
      fallbackReason = gemini.fallbackReason
    }
  }

  if (!fields) {
    const localRaw = blueprint.localFallback({
      prompt: params.prompt,
      currentValues: params.currentValues,
      context: params.context,
    })
    fields = sanitizeAutofillPayload(blueprint.fields, localRaw)
  }

  return {
    formKey: params.formKey,
    engineMode,
    modelUsed,
    fallbackReason,
    fields,
  }
}
