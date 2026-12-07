import { lazy, Suspense, useCallback, useEffect, useState } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RefreshCw } from "lucide-react"
import { AlgonautsLogo } from "@/components/algonauts-logo"
import { ErrorBoundary } from "@/components/error-boundary"
import { Button } from "@/components/ui/button"
import { useRealtimeStream } from "@/hooks/use-realtime-stream"
import {
  type AuthConfig,
  type AuthUser,
  getAuthConfig,
  getCurrentUser,
  logout,
  type MemberRecord,
  setUnauthorizedHandler,
} from "@/lib/api"

const AcademyPortalShell = lazy(() =>
  import("@/components/academy-portal-shell").then((m) => ({
    default: m.AcademyPortalShell,
  })),
)
const PublicCertificateVerifyView = lazy(() =>
  import("@/components/public-certificate-verify-view").then((m) => ({
    default: m.PublicCertificateVerifyView,
  })),
)
const PublicFormView = lazy(() =>
  import("@/components/public-form-view").then((m) => ({
    default: m.PublicFormView,
  })),
)
const SignInView = lazy(() =>
  import("@/components/sign-in-view").then((m) => ({
    default: m.SignInView,
  })),
)
const WorkspaceShell = lazy(() =>
  import("@/components/workspace-shell").then((m) => ({
    default: m.WorkspaceShell,
  })),
)

type SessionState =
  | { kind: "loading" }
  | { kind: "unauthenticated"; config: AuthConfig; notice?: string | null }
  | { kind: "authenticated"; user: AuthUser }
  | { kind: "error"; message: string }

function readPublicFormSlug(): string | null {
  if (typeof window === "undefined") return null
  const match = /^\/f\/([^/]+)\/?$/.exec(window.location.pathname)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

function readPublicVerifyCode(): string | null {
  if (typeof window === "undefined") return null
  const match = /^\/verify\/([^/]+)\/?$/.exec(window.location.pathname)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

function readIsAcademyRoute(): boolean {
  if (typeof window === "undefined") return false
  const path = window.location.pathname
  const tab = new URLSearchParams(window.location.search).get("tab")
  return path === "/academy" || path.startsWith("/academy/") || tab === "academy"
}

function RouteLoadingFallback({ label = "Loading view..." }: { label?: string }) {
  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-6">
      <div className="flex flex-col items-center gap-3 font-mono text-xs text-muted-foreground">
        <AlgonautsLogo size="md" className="animate-pulse" />
        <span>{label}</span>
      </div>
    </div>
  )
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
})

function AppShell() {
  const [publicFormSlug, setPublicFormSlug] = useState<string | null>(
    readPublicFormSlug,
  )
  const [publicVerifyCode, setPublicVerifyCode] = useState<string | null>(
    readPublicVerifyCode,
  )
  const [isAcademyPortal, setIsAcademyPortal] =
    useState<boolean>(readIsAcademyRoute)
  const [session, setSession] = useState<SessionState>({ kind: "loading" })
  const [authConfigCache, setAuthConfigCache] = useState<AuthConfig | null>(null)
  const [bootSeq, setBootSeq] = useState(0)

  useRealtimeStream(session.kind === "authenticated")

  useEffect(() => {
    const handlePopState = () => {
      setPublicFormSlug(readPublicFormSlug())
      setPublicVerifyCode(readPublicVerifyCode())
      setIsAcademyPortal(readIsAcademyRoute())
    }
    window.addEventListener("popstate", handlePopState)
    return () => window.removeEventListener("popstate", handlePopState)
  }, [])

  const openAcademyPortal = useCallback(() => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/academy")
    }
    setIsAcademyPortal(true)
  }, [])

  const exitAcademyPortal = useCallback(() => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/")
    }
    setIsAcademyPortal(false)
  }, [])

  useEffect(() => {
    if (publicFormSlug || publicVerifyCode) {
      return
    }
    const controller = new AbortController()

    Promise.all([
      getAuthConfig(controller.signal),
      getCurrentUser(controller.signal),
    ])
      .then(([config, user]) => {
        if (controller.signal.aborted) return
        setAuthConfigCache(config)
        if (user) {
          setSession({ kind: "authenticated", user })
        } else {
          setSession({ kind: "unauthenticated", config })
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        const message =
          error instanceof Error
            ? error.message
            : "Could not reach authentication server."
        setSession({ kind: "error", message })
      })

    return () => controller.abort()
  }, [publicFormSlug, publicVerifyCode, bootSeq])

  // Global 401 session expiry recovery back to Sign-In without trapping users
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSession((prev) => {
        if (prev.kind !== "authenticated") return prev
        const fallbackConfig: AuthConfig = authConfigCache ?? {
          googleClientId:
            (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ??
            null,
          allowedDomain: "adypu.edu.in",
        }
        return {
          kind: "unauthenticated",
          config: fallbackConfig,
          notice: "Your session expired or was revoked. Please sign in again.",
        }
      })
    })
    return () => setUnauthorizedHandler(null)
  }, [authConfigCache])

  const handleSignedIn = useCallback((user: AuthUser) => {
    setSession({ kind: "authenticated", user })
  }, [])

  const handleLogout = useCallback(async () => {
    try {
      await logout()
    } catch {
      // Clear local session regardless of transient network failure
    }
    try {
      const config = await getAuthConfig()
      setAuthConfigCache(config)
      setSession({ kind: "unauthenticated", config })
    } catch {
      setSession({
        kind: "unauthenticated",
        config: authConfigCache ?? {
          googleClientId:
            (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ??
            null,
          allowedDomain: "adypu.edu.in",
        },
      })
    }
  }, [authConfigCache])

  const handleRefreshCurrentUser = useCallback(async () => {
    try {
      const user = await getCurrentUser()
      if (user) {
        setSession({ kind: "authenticated", user })
      } else {
        const config = await getAuthConfig()
        setAuthConfigCache(config)
        setSession({ kind: "unauthenticated", config })
      }
    } catch {
      // Preserve current view on transient refresh errors
    }
  }, [])

  const handleUserSynced = useCallback((member: MemberRecord) => {
    setSession((prev) => {
      if (prev.kind !== "authenticated") return prev
      return {
        kind: "authenticated",
        user: {
          ...prev.user,
          name: member.name,
          baseRole: member.baseRole,
          isAdmin: member.isAdmin,
          allowPersonalEmail: member.allowPersonalEmail,
          isActive: member.isActive,
          graduationYear: member.graduationYear,
          batch: member.batch,
          cfHandle: member.cfHandle,
          leetcodeHandle: member.leetcodeHandle,
          codechefHandle: member.codechefHandle,
          atcoderHandle: member.atcoderHandle ?? null,
          githubHandle: member.githubHandle,
          linkedinUrl: member.linkedinUrl,
          roles: member.roles,
          departments: member.departments,
          slackIdentities: member.slackIdentities,
        },
      }
    })
  }, [])

  return (
    <ErrorBoundary fallbackTitle="Algonauts OS failed to render">
      <Suspense fallback={<RouteLoadingFallback />}>
        {publicFormSlug ? (
          <PublicFormView slug={publicFormSlug} />
        ) : publicVerifyCode ? (
          <PublicCertificateVerifyView certCode={publicVerifyCode} />
        ) : session.kind === "loading" ? (
          <RouteLoadingFallback label="Verifying session..." />
        ) : session.kind === "error" ? (
          <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-6">
            <div className="max-w-md rounded-xl border border-border bg-card p-6 text-center space-y-3">
              <p className="text-sm font-semibold">Server Unreachable</p>
              <p className="font-mono text-xs text-muted-foreground">
                {session.message}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => {
                  setSession({ kind: "loading" })
                  setBootSeq((s) => s + 1)
                }}
              >
                <RefreshCw className="size-3.5" />
                <span>Retry Connection</span>
              </Button>
            </div>
          </div>
        ) : session.kind === "unauthenticated" ? (
          <SignInView
            config={session.config}
            notice={session.notice}
            onSignedIn={handleSignedIn}
          />
        ) : isAcademyPortal ? (
          <AcademyPortalShell
            user={session.user}
            onUserSynced={handleUserSynced}
            onExitPortal={exitAcademyPortal}
            onLogout={handleLogout}
          />
        ) : (
          <WorkspaceShell
            user={session.user}
            onUserSynced={handleUserSynced}
            onRefreshCurrentUser={handleRefreshCurrentUser}
            onOpenAcademyPortal={openAcademyPortal}
            onLogout={handleLogout}
          />
        )}
      </Suspense>
    </ErrorBoundary>
  )
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppShell />
    </QueryClientProvider>
  )
}

export default App
