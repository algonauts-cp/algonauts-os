import { useCallback, useState } from "react"
import {
  AlertCircle,
  GitBranch,
  KeyRound,
  Lock,
  ShieldCheck,
  Trophy,
} from "lucide-react"
import { AlgonautsLogo } from "@/components/algonauts-logo"
import { GoogleSignInButton } from "@/components/google-signin-button"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { LivePulseDot } from "@/components/ui/page-header"
import {
  ApiError,
  type AuthConfig,
  type AuthUser,
  loginWithGoogle,
} from "@/lib/api"

export function SignInView({
  config,
  notice,
  onSignedIn,
}: {
  config: AuthConfig
  notice?: string | null
  onSignedIn: (user: AuthUser) => void
}) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(notice ?? null)

  const handleCredential = useCallback(
    async (idToken: string) => {
      setIsSubmitting(true)
      setErrorMessage(null)

      try {
        const user = await loginWithGoogle(idToken)
        onSignedIn(user)
      } catch (error) {
        if (error instanceof ApiError) {
          setErrorMessage(error.message)
        } else {
          setErrorMessage("Sign-in failed. Please try again.")
        }
      } finally {
        setIsSubmitting(false)
      }
    },
    [onSignedIn],
  )

  const handleLoadError = useCallback((message: string) => {
    setErrorMessage(message)
  }, [])

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 bg-dot-grid opacity-70" />
      <div className="pointer-events-none fixed left-1/2 top-1/3 h-96 w-[38rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/[0.06] blur-3xl dark:bg-emerald-500/[0.07]" />

      <header className="relative z-10 border-b border-border/80 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <AlgonautsLogo size="sm" />
            <span className="text-sm font-semibold tracking-tight">
              Algonauts OS
            </span>
            <Badge
              variant="outline"
              className="hidden sm:inline-flex font-mono text-[10px]"
            >
              AUTH
            </Badge>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-3 text-center">
            <AlgonautsLogo size="lg" className="mx-auto shadow-lg" />
            <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/80 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground shadow-xs">
              <LivePulseDot />
              <span>NST-ADYPU · Internal Gateway</span>
              <span className="text-emerald-600 dark:text-emerald-400">
                Operational
              </span>
            </div>

            <h1 className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Algonauts OS
            </h1>
            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
              Central operations workspace for club engineers, competitive
              programming trackers, live event workflows, and governance.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
              <Badge variant="outline" className="gap-1 font-mono text-[10px]">
                <Trophy className="size-3 text-emerald-500" />
                Academy &amp; CF Sync
              </Badge>
              <Badge variant="outline" className="gap-1 font-mono text-[10px]">
                <GitBranch className="size-3 text-indigo-400" />
                Event Workflow DAG
              </Badge>
              <Badge variant="outline" className="gap-1 font-mono text-[10px]">
                <ShieldCheck className="size-3 text-amber-400" />
                RBAC Governance
              </Badge>
            </div>
          </div>

          <Card className="border-border/90 bg-card/95 backdrop-blur-sm dark:border-white/[0.1]">
            <CardHeader className="border-b border-border/70 pb-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg border border-border/80 bg-muted/50">
                    <Lock className="size-4 text-muted-foreground" />
                  </div>
                  <div>
                    <CardTitle className="text-sm font-semibold">
                      Member Sign In
                    </CardTitle>
                    <p className="text-[11px] text-muted-foreground">
                      Authenticate identity profile
                    </p>
                  </div>
                </div>
                <Badge variant="emerald" className="font-mono text-[11px]">
                  @{config.allowedDomain}
                </Badge>
              </div>
              <CardDescription className="pt-2 text-xs">
                Sign in with your administrator-provisioned Google Workspace
                account.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-5">
              {config.googleClientId ? (
                <div className="rounded-xl border border-border/80 bg-muted/25 p-3 flex flex-col items-center justify-center dark:bg-[#0b0b0e]">
                  <GoogleSignInButton
                    clientId={config.googleClientId}
                    disabled={isSubmitting}
                    onCredential={(token) => void handleCredential(token)}
                    onLoadError={handleLoadError}
                  />
                </div>
              ) : (
                <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-xs leading-relaxed text-muted-foreground">
                  Google OAuth is not configured yet. Set{" "}
                  <code className="font-mono text-foreground">
                    GOOGLE_CLIENT_ID
                  </code>{" "}
                  in{" "}
                  <code className="font-mono text-foreground">server/.env</code>{" "}
                  and restart the server.
                </div>
              )}

              <div className="rounded-lg border border-border/70 bg-muted/30 p-3 text-[11px] leading-relaxed text-muted-foreground dark:bg-white/[0.02]">
                <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-foreground">
                  <KeyRound className="size-3 text-emerald-500" />
                  Restricted Access Policy
                </div>
                Only administrator-provisioned accounts under{" "}
                <span className="font-mono text-foreground">
                  @{config.allowedDomain}
                </span>{" "}
                with active club membership clear the gateway challenge.
              </div>

              {isSubmitting && (
                <p className="text-center font-mono text-xs text-muted-foreground">
                  Verifying account &amp; creating session...
                </p>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}
            </CardContent>

            <CardFooter className="justify-between py-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-emerald-500" />
                Provisioned access only
              </span>
              <Badge variant="outline" className="font-mono text-[10px]">
                NO_PUBLIC_SIGNUP
              </Badge>
            </CardFooter>
          </Card>

          <div className="space-y-1.5 text-center font-mono text-[10px] tracking-wider text-muted-foreground/75">
            <p>NST-ADYPU ALGONAUTS ENGINEERING · OAUTH 2.0 SESSION AUTH</p>
            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px]">
              <a
                href="/privacy"
                className="underline underline-offset-2 transition-colors hover:text-foreground"
              >
                Privacy Policy
              </a>
              <span aria-hidden="true">·</span>
              <a
                href="/terms"
                className="underline underline-offset-2 transition-colors hover:text-foreground"
              >
                Terms of Service
              </a>
              <span aria-hidden="true">·</span>
              <span>
                Built by{" "}
                <a
                  href="https://github.com/skullxcode"
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2 transition-colors hover:text-foreground"
                >
                  skullxcode
                </a>
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
