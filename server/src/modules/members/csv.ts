export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "")
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ""
  let inQuotes = false

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        currentCell += char
      }
      continue
    }

    if (char === '"') {
      inQuotes = true
      continue
    }

    if (char === ",") {
      currentRow.push(currentCell.trim())
      currentCell = ""
      continue
    }

    if (char === "\r" || char === "\n") {
      if (char === "\r" && text[i + 1] === "\n") {
        i += 1
      }
      currentRow.push(currentCell.trim())
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow)
      }
      currentRow = []
      currentCell = ""
      continue
    }

    currentCell += char
  }

  currentRow.push(currentCell.trim())
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow)
  }

  return rows
}

/** Formats a single cell for CSV output while neutralizing spreadsheet formulas. */
export function formatCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return ""
  }
  const raw = Array.isArray(value)
    ? value.map((item) => String(item)).join("; ")
    : typeof value === "boolean"
      ? value
        ? "Yes"
        : "No"
      : String(value)

  const trimmed = raw.trim()
  const needsFormulaGuard =
    trimmed.length > 0 &&
    /^[=+\-@\t\r]/.test(trimmed) &&
    !/^-?\d+(\.\d+)?$/.test(trimmed)
  const neutralized = needsFormulaGuard ? `'${raw}` : raw

  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replaceAll('"', '""')}"`
  }
  return neutralized
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map((header) => formatCsvCell(header)).join(","),
    ...rows.map((row) => row.map((cell) => formatCsvCell(cell)).join(",")),
  ]
  return `\uFEFF${lines.join("\r\n")}`
}
