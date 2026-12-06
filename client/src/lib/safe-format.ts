/**
 * Restrict rendered external links to explicit http(s) URLs so malformed or
 * script-scheme payloads never render clickable `javascript:`/`data:` anchors.
 */
export function sanitizeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

export function formatSafeDateRange(
  startsAtIso: string,
  endsAtIso: string,
  timezone?: string | null,
): string {
  const start = new Date(startsAtIso)
  const end = new Date(endsAtIso)
  if (Number.isNaN(start.getTime())) return startsAtIso
  const tz = timezone?.trim() || undefined
  const formatWithTz = (zone: string | undefined) => {
    const datePart = start.toLocaleDateString([], {
      dateStyle: "medium",
      timeZone: zone,
    })
    const startTime = start.toLocaleTimeString([], {
      timeStyle: "short",
      timeZone: zone,
    })
    const endTime = Number.isNaN(end.getTime())
      ? ""
      : end.toLocaleTimeString([], { timeStyle: "short", timeZone: zone })
    return endTime ? `${datePart} · ${startTime} – ${endTime}` : `${datePart} · ${startTime}`
  }

  try {
    return formatWithTz(tz)
  } catch {
    try {
      return formatWithTz(undefined)
    } catch {
      return startsAtIso
    }
  }
}
