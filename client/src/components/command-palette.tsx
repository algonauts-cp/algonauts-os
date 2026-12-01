import { useEffect, useMemo, useState, type ComponentType } from "react"
import { ArrowRight, Moon, Search, Sun } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { useTheme } from "@/hooks/use-theme"

export interface CommandRouteItem {
  id: string
  label: string
  group: "Core" | "Operations"
  icon: ComponentType<{ className?: string }>
}

export function CommandPalette({
  open,
  onOpenChange,
  items,
  activeId,
  onSelectTab,
}: {
  open: boolean
  onOpenChange: (next: boolean) => void
  items: ReadonlyArray<CommandRouteItem>
  activeId: string
  onSelectTab: (id: string) => void
}) {
  const { theme, toggleTheme } = useTheme()
  const [query, setQuery] = useState("")

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [open, onOpenChange])

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) {
      return items
    }
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(normalized) ||
        item.group.toLowerCase().includes(normalized),
    )
  }, [items, query])

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setQuery("")
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">Workspace Command Palette</DialogTitle>
        <div className="flex items-center gap-2.5 border-b border-border/80 px-3.5 py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to workspace module or action..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
          />
          <kbd className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filteredItems.length === 0 ? (
            <div className="px-3 py-8 text-center font-mono text-xs text-muted-foreground">
              No matching workspaces available for your current role.
            </div>
          ) : (
            filteredItems.map((item) => {
              const Icon = item.icon
              const isCurrent = item.id === activeId
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTab(item.id)
                    handleOpenChange(false)
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                    isCurrent
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-foreground/85 hover:bg-muted/60"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className={`size-4 shrink-0 ${
                        isCurrent
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-muted-foreground"
                      }`}
                    />
                    <span>{item.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      {item.group}
                    </span>
                    <ArrowRight className="size-3 text-muted-foreground/60" />
                  </div>
                </button>
              )
            })
          )}

          <div className="mt-1 border-t border-border/70 pt-1">
            <button
              type="button"
              onClick={() => {
                toggleTheme()
                handleOpenChange(false)
              }}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-foreground/85 transition-colors hover:bg-muted/60"
            >
              <div className="flex items-center gap-2.5">
                {theme === "dark" ? (
                  <Sun className="size-4 text-muted-foreground" />
                ) : (
                  <Moon className="size-4 text-muted-foreground" />
                )}
                <span>
                  Switch to {theme === "dark" ? "Light" : "Dark"} appearance
                </span>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Theme
              </span>
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
