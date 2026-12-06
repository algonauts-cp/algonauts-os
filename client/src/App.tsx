import { useCallback, useEffect, useState } from "react"
import { AcademyPortalShell } from "@/components/academy-portal-shell"
import { AlgonautsLogo } from "@/components/algonauts-logo"
import { PublicCertificateVerifyView } from "@/components/public-certificate-verify-view"
import { PublicFormView } from "@/components/public-form-view"
import { SignInView } from "@/components/sign-in-view"
import { WorkspaceShell } from "@/components/workspace-shell"
import {
  type AuthConfig,
  type AuthUser,
  getAuthConfig,
  getCurrentUser,
  logout,
  type MemberRecord,
} from "@/lib/api"

type SessionState =
  | { kind: "loading" }
  | { kind: "unauthenticated"; config: AuthConfig }
  | { kind: "authenticated"; user: AuthUser }
  | { kind: "error"; message: string }

function readPublicFormSlug(): string | null {
  if (typeof window === "undefined") {
    return null
  }
  const match = /^\/f\/([^/]+)\/?$/.exec(window.location.pathname)
  if (!match) {
    return null
  }
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

function readPublicVerifyCode(): string | null {
  if (typeof window === "undefined") {
    return null
  }
  const match = /^\/verify\/([^/]+)\/?$/.exec(window.location.pathname)
  if (!match) {
    return null
  }
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

function readIsAcademyRoute(): boolean {
  if (typeof window === "undefined") {
    return false
  }
  const path = window.location.pathname
  const tab = new URLSearchParams(window.location.search).get("tab")
  return (
    path === "/academy" || path.startsWith("/academy/") || tab === "academy"
  )
}

function App() {
  const [publicFormSlug] = useState<string | null>(readPublicFormSlug)
  const [publicVerifyCode] = useState<string | null>(readPublicVerifyCode)
  const [isAcademyPortal, setIsAcademyPortal] =
    useState<boolean>(readIsAcademyRoute)
  const [session, setSession] = useState<SessionState>({ kind: "loading" })

  useEffect(() => {
    const handlePopState = () => {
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
        if (controller.signal.aborted) {
          return
        }
        if (user) {
          setSession({ kind: "authenticated", user })
        } else {
          setSession({ kind: "unauthenticated", config })
        }
      })
      .catch((error) => {
        if (controller.signal.aborted) {
          return
        }
        const message =
          error instanceof Error
            ? error.message
            : "Could not reach authentication server."
        setSession({ kind: "error", message })
      })

    return () => {
      controller.abort()
    }
  }, [publicFormSlug, publicVerifyCode])

  const handleSignedIn = useCallback((user: AuthUser) => {
    setSession({ kind: "authenticated", user })
  }, [])

  const handleLogout = useCallback(async () => {
    await logout()
    const config = await getAuthConfig()
    setSession({ kind: "unauthenticated", config })
  }, [])

  const handleRefreshCurrentUser = useCallback(async () => {
    const user = await getCurrentUser()
    if (user) {
      setSession({ kind: "authenticated", user })
    } else {
      const config = await getAuthConfig()
      setSession({ kind: "unauthenticated", config })
    }
  }, [])

  const handleUserSynced = useCallback((member: MemberRecord) => {
    setSession((prev) => {
      if (prev.kind !== "authenticated") {
        return prev
      }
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
          githubHandle: member.githubHandle,
          linkedinUrl: member.linkedinUrl,
          roles: member.roles,
          departments: member.departments,
          slackIdentities: member.slackIdentities,
        },
      }
    })
  }, [])

  if (publicFormSlug) {
    return <PublicFormView slug={publicFormSlug} />
  }

  if (publicVerifyCode) {
    return <PublicCertificateVerifyView certCode={publicVerifyCode} />
  }

  if (session.kind === "loading") {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-6">
        <div className="flex flex-col items-center gap-3 font-mono text-xs text-muted-foreground">
          <AlgonautsLogo size="md" className="animate-pulse" />
          <span>Verifying session...</span>
        </div>
      </div>
    )
  }

  if (session.kind === "error") {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-6">
        <div className="max-w-md rounded-xl border border-border bg-card p-6 text-center space-y-2">
          <p className="text-sm font-medium">Server Unreachable</p>
          <p className="font-mono text-xs text-muted-foreground">
            {session.message}
          </p>
        </div>
      </div>
    )
  }

  if (session.kind === "unauthenticated") {
    return (
      <SignInView config={session.config} onSignedIn={handleSignedIn} />
    )
  }

  if (isAcademyPortal) {
    return (
      <AcademyPortalShell
        user={session.user}
        onExitPortal={exitAcademyPortal}
        onLogout={handleLogout}
      />
    )
  }

  return (
    <WorkspaceShell
      user={session.user}
      onUserSynced={handleUserSynced}
      onRefreshCurrentUser={handleRefreshCurrentUser}
      onOpenAcademyPortal={openAcademyPortal}
      onLogout={handleLogout}
    />
  )
}

export default App
