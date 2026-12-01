import { type ReactNode } from "react"
import { cn } from "cn"
import { Badge } from "@/components/ui/badge"

export function LivePulseDot({
  color = "emerald",
  className,
}: {
  color?: "emerald" | "indigo" | "amber"
  className?: string
}) {
  const tone =
    color === "indigo"
      ? { ring: "bg-indigo-400", solid: "bg-indigo-500" }
      : color === "amber"
        ? { ring: "bg-amber-400", solid: "bg-amber-500" }
        : { ring: "bg-emerald-400", solid: "bg-emerald-500" }

  return (
    <span className={cn("relative inline-flex size-2 shrink-0", className)}>
      <span
        className={cn(
          "absolute inline-flex h-full w-full animate-ping rounded-full opacity-60",
          tone.ring,
        )}
      />
      <span
        className={cn("relative inline-flex size-2 rounded-full", tone.solid)}
      />
    </span>
  )
}

export function PageHeader({
  eyebrow,
  liveDot = false,
  title,
  description,
  badge,
  meta,
  actions,
  className,
}: {
  eyebrow: string
  liveDot?: boolean
  title: string
  description?: string
  badge?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
          {liveDot && <LivePulseDot />}
          <span>{eyebrow}</span>
          {meta && (
            <>
              <span className="text-border">·</span>
              <span className="text-[10px] tracking-wider">{meta}</span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground sm:text-[26px]">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  )
}

export function BentoStatCard({
  label,
  value,
  sublabel,
  badge,
  badgeVariant = "emerald",
  footer,
  icon,
  className,
}: {
  label: string
  value: ReactNode
  sublabel?: string
  badge?: ReactNode
  badgeVariant?: "default" | "secondary" | "outline" | "emerald" | "amber" | "indigo" | "destructive"
  footer?: ReactNode
  icon?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "group relative flex flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-foreground/20 dark:border-white/[0.08] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] dark:hover:border-white/[0.15]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
            {label}
          </p>
          {sublabel && (
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">
              {sublabel}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {badge && (
            <Badge variant={badgeVariant} className="font-mono text-[10px]">
              {badge}
            </Badge>
          )}
          {icon && (
            <span className="flex size-7 items-center justify-center rounded-lg border border-border/70 bg-muted/40 text-muted-foreground">
              {icon}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
          {value}
        </div>
      </div>

      {footer && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/35 px-2.5 py-1.5 font-mono text-[10px] text-muted-foreground dark:bg-white/[0.02]">
          <span className="truncate">{footer}</span>
        </div>
      )}
    </div>
  )
}

export interface SegmentedTabItem<T extends string> {
  id: T
  label: string
  icon?: ReactNode
  count?: number | string
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: ReadonlyArray<SegmentedTabItem<T>>
  value: T
  onChange: (next: T) => void
  className?: string
}) {
  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/40 p-1 dark:border-white/[0.08] dark:bg-[#0d0d10]",
        className,
      )}
      role="tablist"
    >
      {items.map((item) => {
        const active = item.id === value
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all",
              active
                ? "bg-background text-foreground shadow-xs ring-1 ring-border/80 dark:bg-[#1c1c22] dark:ring-white/12"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 font-mono text-[10px] tabular-nums",
                  active
                    ? "bg-foreground/10 text-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
