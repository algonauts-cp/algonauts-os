import { useMemo, useState } from "react"
import { Check, Search, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { EventCandidateMember } from "@/lib/api"

export function SearchableMemberPicker({
  label,
  members,
  value,
  onChange,
  allowUnassigned = false,
  unassignedLabel = "Unassigned",
  placeholder = "Search member by name, email, or year...",
}: {
  label: string
  members: EventCandidateMember[]
  value: string
  onChange: (nextUserId: string) => void
  allowUnassigned?: boolean
  unassignedLabel?: string
  placeholder?: string
}) {
  const [search, setSearch] = useState("")

  const selectedMember = useMemo(
    () => members.find((m) => m.id === value) ?? null,
    [members, value],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return members
    return members.filter((m) => {
      const yearStr = m.graduationYear ? String(m.graduationYear) : ""
      const batchStr = m.batch ?? ""
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        yearStr.includes(q) ||
        batchStr.toLowerCase().includes(q)
      )
    })
  }, [members, search])

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>{label}</Label>
        {selectedMember ? (
          <div className="inline-flex items-center gap-1.5 rounded-md border border-foreground bg-foreground px-2 py-0.5 text-[11px] font-medium text-background">
            <span className="max-w-[220px] truncate">{selectedMember.name}</span>
            {allowUnassigned && (
              <button
                type="button"
                onClick={() => onChange("none")}
                aria-label="Clear selected member"
                className="rounded-sm opacity-80 hover:opacity-100"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        ) : (
          allowUnassigned && (
            <span className="font-mono text-[11px] text-muted-foreground">
              {unassignedLabel}
            </span>
          )
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          className="h-8 pl-8 pr-8 text-xs"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label="Clear search"
            className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      <div className="max-h-36 overflow-y-auto divide-y divide-border/60 rounded-lg border border-border bg-background">
        {allowUnassigned && !search.trim() && (
          <button
            type="button"
            onClick={() => onChange("none")}
            className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
              value === "none"
                ? "bg-foreground text-background"
                : "hover:bg-muted/50"
            }`}
          >
            <span className="font-medium">{unassignedLabel}</span>
            {value === "none" && <Check className="size-3.5 shrink-0" />}
          </button>
        )}

        {filtered.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs text-muted-foreground">
            {members.length === 0
              ? "No eligible members available."
              : `No club members match "${search.trim()}".`}
          </div>
        ) : (
          filtered.map((m) => {
            const isSelected = value === m.id
            const cohort = [
              m.batch,
              m.graduationYear ? `Class of ${m.graduationYear}` : null,
            ]
              .filter(Boolean)
              .join(" · ")
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChange(m.id)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                  isSelected
                    ? "bg-foreground text-background"
                    : "hover:bg-muted/50"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">{m.name}</div>
                  <div
                    className={`truncate font-mono text-[10px] ${
                      isSelected
                        ? "text-background/75"
                        : "text-muted-foreground"
                    }`}
                  >
                    {m.email}
                    {cohort ? ` · ${cohort}` : ""}
                  </div>
                </div>
                {isSelected && <Check className="size-3.5 shrink-0" />}
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
