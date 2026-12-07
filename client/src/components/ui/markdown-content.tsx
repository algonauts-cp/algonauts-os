import { Fragment, useState } from "react"
import { Check, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { sanitizeHttpUrl } from "@/lib/safe-format"

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  const tokenRegex =
    /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={match.index}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground"
        >
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={match.index} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (linkMatch) {
        const safeUrl = sanitizeHttpUrl(linkMatch[2])
        if (safeUrl) {
          nodes.push(
            <a
              key={match.index}
              href={safeUrl}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-primary/50 underline-offset-2 text-primary hover:decoration-primary"
            >
              {linkMatch[1]}
            </a>,
          )
        } else {
          nodes.push(linkMatch[1])
        }
      } else {
        nodes.push(token)
      }
    }
    lastIndex = tokenRegex.lastIndex
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

function CodeBlock({
  language,
  code,
}: {
  language: string
  code: string
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-muted/40">
      <div className="flex items-center justify-between border-b border-border/70 bg-muted/60 px-3 py-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          {language || "code"}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => void handleCopy()}
          className="h-6 gap-1 px-2 font-mono text-[10px]"
        >
          {copied ? (
            <>
              <Check className="size-3 text-emerald-500" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="size-3" />
              <span>Copy</span>
            </>
          )}
        </Button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-foreground">
        <code>{code}</code>
      </pre>
    </div>
  )
}

type MarkdownBlock =
  | { kind: "code"; language: string; code: string }
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "paragraph"; text: string }

function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n")
  const blocks: MarkdownBlock[] = []
  let idx = 0

  while (idx < lines.length) {
    const line = lines[idx]

    if (line.trimStart().startsWith("```")) {
      const lang = line.trimStart().slice(3).trim()
      idx += 1
      const codeLines: string[] = []
      while (idx < lines.length && !lines[idx].trimStart().startsWith("```")) {
        codeLines.push(lines[idx])
        idx += 1
      }
      if (idx < lines.length) idx += 1
      blocks.push({ kind: "code", language: lang, code: codeLines.join("\n") })
      continue
    }

    if (!line.trim()) {
      idx += 1
      continue
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3
      blocks.push({ kind: "heading", level, text: headingMatch[2].trim() })
      idx += 1
      continue
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = []
      while (idx < lines.length && /^\s*[-*]\s+/.test(lines[idx])) {
        items.push(lines[idx].replace(/^\s*[-*]\s+/, "").trim())
        idx += 1
      }
      blocks.push({ kind: "list", ordered: false, items })
      continue
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (idx < lines.length && /^\s*\d+\.\s+/.test(lines[idx])) {
        items.push(lines[idx].replace(/^\s*\d+\.\s+/, "").trim())
        idx += 1
      }
      blocks.push({ kind: "list", ordered: true, items })
      continue
    }

    const paraLines: string[] = []
    while (
      idx < lines.length &&
      lines[idx].trim() &&
      !lines[idx].trimStart().startsWith("```") &&
      !/^(#{1,3})\s+/.test(lines[idx]) &&
      !/^\s*[-*]\s+/.test(lines[idx]) &&
      !/^\s*\d+\.\s+/.test(lines[idx])
    ) {
      paraLines.push(lines[idx].trim())
      idx += 1
    }
    if (paraLines.length > 0) {
      blocks.push({ kind: "paragraph", text: paraLines.join(" ") })
    }
  }

  return blocks
}

/** Lightweight, XSS-safe Markdown renderer with copyable fenced code blocks. */
export function MarkdownContent({
  content,
  className = "",
}: {
  content: string
  className?: string
}) {
  const blocks = parseMarkdownBlocks(content)

  return (
    <div className={`space-y-2.5 text-xs leading-relaxed text-muted-foreground ${className}`}>
      {blocks.map((block, i) => {
        if (block.kind === "code") {
          return (
            <CodeBlock
              key={i}
              language={block.language}
              code={block.code}
            />
          )
        }
        if (block.kind === "heading") {
          const sizeClass =
            block.level === 1
              ? "text-sm font-semibold text-foreground"
              : block.level === 2
                ? "text-xs font-semibold text-foreground"
                : "font-mono text-[11px] font-semibold uppercase tracking-wide text-foreground"
          return (
            <p key={i} className={sizeClass}>
              {renderInlineMarkdown(block.text)}
            </p>
          )
        }
        if (block.kind === "list") {
          const Tag = block.ordered ? "ol" : "ul"
          return (
            <Tag
              key={i}
              className={`space-y-1 pl-4 ${
                block.ordered ? "list-decimal" : "list-disc"
              }`}
            >
              {block.items.map((item, j) => (
                <li key={j}>
                  <Fragment>{renderInlineMarkdown(item)}</Fragment>
                </li>
              ))}
            </Tag>
          )
        }
        return <p key={i}>{renderInlineMarkdown(block.text)}</p>
      })}
    </div>
  )
}
