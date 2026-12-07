import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react"
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  LogOut,
  Menu,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Trophy,
  X,
  Zap,
} from "lucide-react"
import { AlgonautsLogo } from "@/components/algonauts-logo"
import { ErrorBoundary } from "@/components/error-boundary"
import { JudgeHandlesDialog } from "@/components/judge-handles-dialog"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  type AcademySkillTreeResponse,
  ApiError,
  type AuthUser,
  fastTrackFoundationsPlacement,
  getAcademySkillTree,
  type MemberRecord,
  syncSkillTreeFromCfHistory,
} from "@/lib/api"
import { getInitials } from "@/lib/roles"

type AcademyPortalTab = "skill-tree" | "contests" | "leaderboard" | "insights"

const VALID_PORTAL_TABS: readonly AcademyPortalTab[] = [
  "skill-tree",
  "contests",
  "leaderboard",
  "insights",
]

const AcademySkillTreeView = lazy(() =>
  import("@/components/academy-skill-tree").then((m) => ({
    default: m.AcademySkillTreeView,
  })),
)
const AcademyView = lazy(() =>
  import("@/components/academy-view").then((m) => ({
    default: m.AcademyView,
  })),
)

function readAcademySubRoute(): {
  tab: AcademyPortalTab
  topicId: string | null
} {
  if (typeof window === "undefined") {
    return { tab: "skill-tree", topicId: null }
  }
  const params = new URLSearchParams(window.location.search)
  const rawTab = params.get("subtab")
  const tab = VALID_PORTAL_TABS.includes(rawTab as AcademyPortalTab)
    ? (rawTab as AcademyPortalTab)
    : "skill-tree"
  const topicId = tab === "skill-tree" ? params.get("topic")?.trim() || null : null
  return { tab, topicId }
}

function buildAcademyUrl(tab: AcademyPortalTab, topicId: string | null): string {
  const qs = new URLSearchParams()
  if (tab !== "skill-tree") {
    qs.set("subtab", tab)
  } else if (topicId) {
    qs.set("topic", topicId)
  }
  const encoded = qs.toString()
  return encoded ? `/academy?${encoded}` : "/academy"
}

export function AcademyPortalShell({
  user,
  onUserSynced,
  onExitPortal,
  onLogout,
}: {
  user: AuthUser
  onUserSynced?: (member: MemberRecord) => void
  onExitPortal: () => void
  onLogout: () => Promise<void>
}) {
  const [initialSubRoute] = useState(readAcademySubRoute)
  const [activeTab, setActiveTab] = useState<AcademyPortalTab>(
    initialSubRoute.tab,
  )
  const [studyNodeId, setStudyNodeId] = useState<string | null>(
    initialSubRoute.topicId,
  )
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [masteredOpen, setMasteredOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [judgeDialogOpen, setJudgeDialogOpen] = useState(false)
  const [dismissedRecIds, setDismissedRecIds] = useState<string[]>([])
  const [fastTrackingRec, setFastTrackingRec] = useState(false)

  const navigatePortal = useCallback(
    (nextTab: AcademyPortalTab, nextTopicId: string | null) => {
      setActiveTab(nextTab)
      setStudyNodeId(nextTopicId)
      if (typeof window !== "undefined") {
        const nextUrl = buildAcademyUrl(nextTab, nextTopicId)
        const currentUrl = `${window.location.pathname}${window.location.search}`
        if (currentUrl !== nextUrl) {
          window.history.pushState({}, "", nextUrl)
        }
      }
    },
    [],
  )

  useEffect(() => {
    const onPopState = () => {
      const next = readAcademySubRoute()
      setActiveTab(next.tab)
      setStudyNodeId(next.topicId)
    }
    window.addEventListener("popstate", onPopState)
    return () => window.removeEventListener("popstate", onPopState)
  }, [])

  useEffect(() => {
    if (!mobileMenuOpen) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [mobileMenuOpen])

  const [skillTree, setSkillTree] = useState<AcademySkillTreeResponse | null>(
    null,
  )
  const [treeLoading, setTreeLoading] = useState(true)
  const [treeError, setTreeError] = useState<string | null>(null)
  const [reloadSeq, setReloadSeq] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getAcademySkillTree(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setSkillTree(res)
        setTreeLoading(false)
        setTreeError(null)
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setTreeError(
            err instanceof ApiError
              ? err.message
              : "Could not load Academy Skill Tree.",
          )
          setTreeLoading(false)
        }
      })
    return () => controller.abort()
  }, [reloadSeq])

  const activeLearningNodes = useMemo(
    () =>
      (skillTree?.nodes ?? []).filter((n) => n.status === "IN_PROGRESS"),
    [skillTree?.nodes],
  )

  const masteredNodes = useMemo(
    () =>
      (skillTree?.nodes ?? []).filter(
        (n) => n.status === "COMPLETED" || n.status === "SKIPPED_BY_TEST",
      ),
    [skillTree?.nodes],
  )

  const activeStudyTitle = useMemo(() => {
    if (!studyNodeId || !skillTree) return null
    return skillTree.nodes.find((n) => n.id === studyNodeId)?.title ?? null
  }, [studyNodeId, skillTree])

  const handleSignOut = async () => {
    setIsLoggingOut(true)
    try {
      await onLogout()
    } finally {
      setIsLoggingOut(false)
    }
  }

  const navItems: Array<{
    id: AcademyPortalTab
    label: string
    icon: typeof Network
  }> = [
    { id: "skill-tree", label: "Skill Tree Map", icon: Network },
    { id: "contests", label: "Contests & Arena", icon: Trophy },
    { id: "leaderboard", label: "Leaderboard", icon: BarChart3 },
    { id: "insights", label: "Growth Insights", icon: Zap },
  ]

  const renderSidebarContent = ({
    collapsed,
    showMobileClose = false,
  }: {
    collapsed: boolean
    showMobileClose?: boolean
  }) => (
    <div className="flex h-full flex-col justify-between bg-sidebar text-sidebar-foreground">
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          className={`flex h-14 shrink-0 items-center border-b border-sidebar-border px-3 ${
            collapsed ? "justify-center" : "justify-between"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <AlgonautsLogo size="sm" />
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight">
                  Academy
                </p>
                <p className="truncate font-mono text-[10px] text-muted-foreground">
                  PROGRESSION PORTAL
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={
                sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              className="hidden md:inline-flex"
            >
              {collapsed ? (
                <PanelLeftOpen className="size-4" />
              ) : (
                <PanelLeftClose className="size-4" />
              )}
            </Button>

            {showMobileClose && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close Academy navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="md:hidden"
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="border-b border-sidebar-border/70 p-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onExitPortal}
            title="Back to Algonauts Club OS"
            className={`w-full gap-1.5 text-xs ${collapsed ? "px-0" : "justify-start"}`}
          >
            <ArrowLeft className="size-3.5 shrink-0" />
            {!collapsed && <span>Back to Club OS</span>}
          </Button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto p-3">
          {/* Portal Navigation */}
          <div className="space-y-1">
            {!collapsed && (
              <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Explore
              </p>
            )}
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive =
                activeTab === item.id &&
                (item.id !== "skill-tree" || studyNodeId === null)
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed ? item.label : undefined}
                  onClick={() => {
                    navigatePortal(
                      item.id,
                      item.id === "skill-tree" ? null : null,
                    )
                    setMobileMenuOpen(false)
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  } ${collapsed ? "justify-center px-0" : ""}`}
                >
                  <Icon className="size-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </button>
              )
            })}
          </div>

          {/* Active Learning Sidebar Deck (Unlocked Nodes) */}
          {!collapsed && (
            <div className="space-y-2 border-t border-sidebar-border/70 pt-3">
              <div className="flex items-center justify-between px-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Active Learning
                </span>
                <Badge
                  variant={activeLearningNodes.length > 0 ? "indigo" : "outline"}
                  className="font-mono text-[9px]"
                >
                  {activeLearningNodes.length}
                </Badge>
              </div>

              {activeLearningNodes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border/80 bg-muted/15 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  Click any glowing node on the Skill Map and hit{" "}
                  <strong className="text-foreground">Unlock Topic</strong> to
                  pin it here.
                </div>
              ) : (
                <div className="space-y-1">
                  {activeLearningNodes.map((node) => {
                    const isStudying =
                      activeTab === "skill-tree" && studyNodeId === node.id
                    const target = Math.max(
                      1,
                      node.requiredTarget || node.problems.length,
                    )
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => {
                          navigatePortal("skill-tree", node.id)
                          setMobileMenuOpen(false)
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                          isStudying
                            ? "border-indigo-500/60 bg-indigo-500/15 text-foreground"
                            : "border-transparent bg-muted/20 text-foreground/90 hover:border-border hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <BookOpen className="size-3.5 shrink-0 text-indigo-400" />
                          <span className="truncate font-medium">
                            {node.title}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          {node.solvedCount}/{target}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Collapsible Mastered Vault */}
          {!collapsed && masteredNodes.length > 0 && (
            <div className="space-y-1.5 border-t border-sidebar-border/70 pt-3">
              <button
                type="button"
                onClick={() => setMasteredOpen((v) => !v)}
                className="flex w-full items-center justify-between px-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground hover:text-foreground"
              >
                <span>Mastered ({masteredNodes.length})</span>
                {masteredOpen ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronRight className="size-3.5" />
                )}
              </button>

              {masteredOpen && (
                <div className="space-y-1">
                  {masteredNodes.map((node) => {
                    const isStudying =
                      activeTab === "skill-tree" && studyNodeId === node.id
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => {
                          navigatePortal("skill-tree", node.id)
                          setMobileMenuOpen(false)
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                          isStudying
                            ? "bg-emerald-500/15 text-foreground"
                            : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                        }`}
                      >
                        {node.status === "SKIPPED_BY_TEST" ? (
                          <Zap className="size-3 shrink-0 text-amber-400" />
                        ) : (
                          <CheckCircle2 className="size-3 shrink-0 text-emerald-500" />
                        )}
                        <span className="truncate">{node.title}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </nav>
      </div>

      {/* Player Card Footer */}
      <div className="shrink-0 space-y-2 border-t border-sidebar-border p-3">
        <button
          type="button"
          onClick={() => setJudgeDialogOpen(true)}
          title="Configure Codeforces & LeetCode handles"
          className={`flex w-full items-center gap-2.5 rounded-lg border border-sidebar-border/80 bg-card/60 p-2 text-left transition-colors hover:border-border hover:bg-muted/40 ${
            collapsed ? "justify-center" : ""
          }`}
        >
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="size-8 shrink-0 rounded-full border border-border object-cover"
            />
          ) : (
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium">
              {getInitials(user.name)}
            </div>
          )}

          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium">{user.name}</p>
              <p className="truncate font-mono text-[10px] text-primary">
                {user.cfHandle
                  ? `CF: ${user.cfHandle}`
                  : user.leetcodeHandle
                    ? `LC: ${user.leetcodeHandle}`
                    : "Link Judge Handles"}
              </p>
            </div>
          )}
        </button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isLoggingOut}
          onClick={() => void handleSignOut()}
          className={`w-full gap-1.5 font-mono text-xs ${collapsed ? "px-0" : ""}`}
        >
          <LogOut className="size-3.5 shrink-0" />
          {!collapsed && (
            <span>{isLoggingOut ? "Signing out..." : "Sign out"}</span>
          )}
        </Button>
      </div>
    </div>
  )

  const headerSubtitle =
    activeTab === "skill-tree"
      ? activeStudyTitle ?? "Skill Tree Map"
      : navItems.find((i) => i.id === activeTab)?.label ?? "Academy"

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside
        className={`print-hidden hidden shrink-0 border-r border-sidebar-border transition-[width] duration-150 md:block ${
          sidebarCollapsed ? "w-16" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen">
          {renderSidebarContent({ collapsed: sidebarCollapsed })}
        </div>
      </aside>

      {mobileMenuOpen && (
        <div className="print-hidden fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 border-r border-sidebar-border bg-sidebar">
            {renderSidebarContent({
              collapsed: false,
              showMobileClose: true,
            })}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print-hidden sticky top-0 z-10 border-b border-border/80 bg-background/85 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open Academy navigation menu"
                className="md:hidden"
              >
                <Menu className="size-4" />
              </Button>
              <span className="truncate font-mono text-xs text-muted-foreground">
                Algonauts Academy
              </span>
              <span className="text-border">/</span>
              <span className="truncate text-sm font-medium">
                {headerSubtitle}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onExitPortal}
                className="hidden h-8 gap-1.5 px-2.5 text-xs sm:inline-flex"
              >
                <ArrowLeft className="size-3.5" />
                <span>Club OS</span>
              </Button>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-4 sm:px-5 sm:py-5">
          {(() => {
            const topRec = (skillTree?.recommendations ?? []).find(
              (r) => !dismissedRecIds.includes(r.id),
            )
            if (!topRec || studyNodeId) return null
            return (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Compass className="size-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">
                      Next Recommended Focus: {topRec.title}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {topRec.description}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-xs"
                    disabled={fastTrackingRec}
                    onClick={() => {
                      if (topRec.kind === "LINK_CF") {
                        setJudgeDialogOpen(true)
                      } else if (
                        topRec.kind === "TOPIC_ALMOST_DONE" &&
                        topRec.topicId
                      ) {
                        navigatePortal("skill-tree", topRec.topicId)
                      } else if (topRec.kind === "CONTEST_UPSOLVE") {
                        navigatePortal("contests", null)
                      } else if (topRec.kind === "FAST_TRACK_TIER1") {
                        setFastTrackingRec(true)
                        void fastTrackFoundationsPlacement()
                          .then((nextTree) => setSkillTree(nextTree))
                          .catch(() => setReloadSeq((s) => s + 1))
                          .finally(() => setFastTrackingRec(false))
                      }
                    }}
                  >
                    <span>
                      {fastTrackingRec ? "Applying..." : topRec.ctaLabel}
                    </span>
                    <ChevronRight className="size-3.5" />
                  </Button>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedRecIds((prev) => [...prev, topRec.id])
                    }
                    className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )
          })()}

          <ErrorBoundary compact>
            <Suspense
              fallback={
                <div className="flex min-h-[280px] items-center justify-center rounded-xl border border-border/60 bg-card/40 font-mono text-xs text-muted-foreground">
                  Loading Academy module...
                </div>
              }
            >
              {activeTab === "skill-tree" ? (
                <AcademySkillTreeView
                  externalTree={skillTree}
                  externalLoading={treeLoading}
                  externalError={treeError}
                  onExternalTreeChange={setSkillTree}
                  onExternalReload={() => {
                    setTreeLoading(skillTree === null)
                    setTreeError(null)
                    setReloadSeq((s) => s + 1)
                  }}
                  activeStudyNodeId={studyNodeId}
                  onActiveStudyNodeChange={(nextId) => {
                    navigatePortal("skill-tree", nextId)
                  }}
                  onOpenJudgeSetup={() => setJudgeDialogOpen(true)}
                />
              ) : (
                <AcademyView
                  actor={user}
                  controlledSubTab={activeTab}
                  portalMode
                />
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <JudgeHandlesDialog
        open={judgeDialogOpen}
        onOpenChange={setJudgeDialogOpen}
        user={user}
        onSaved={(member, opts) => {
          onUserSynced?.(member)
          if (opts?.cascadeSync && member.cfHandle) {
            void syncSkillTreeFromCfHistory()
              .then((nextTree) => setSkillTree(nextTree))
              .catch(() => setReloadSeq((s) => s + 1))
          } else {
            setReloadSeq((s) => s + 1)
          }
        }}
      />
    </div>
  )
}
