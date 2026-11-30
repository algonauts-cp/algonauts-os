import { useCallback, useState } from "react"
import { AlertCircle, Lock, ShieldCheck } from "lucide-react"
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
import {
  ApiError,
  type AuthConfig,
  type AuthUser,
  loginWithGoogle,
} from "@/lib/api"

export function SignInView({
  config,
  onSignedIn,
}: {
  config: AuthConfig
  onSignedIn: (user: AuthUser) => void
}) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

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
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border/80 bg-background/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-7 items-center justify-center rounded-md bg-foreground text-background text-xs font-semibold tracking-tight">
              A
            </div>
            <span className="text-sm font-semibold tracking-tight">
              Algonauts OS
            </span>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
              NST-ADYPU · Internal Workspace
            </p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Algonauts OS
            </h1>
            <p className="text-sm text-muted-foreground">
              Central operations workspace for club members, coordinators, and
              faculty.
            </p>
          </div>

          <Card>
            <CardHeader className="border-b border-border/70 pb-4">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-sm font-medium">
                  <Lock className="size-4 text-muted-foreground" />
                  Member Sign In
                </CardTitle>
                <Badge variant="outline" className="font-mono text-[11px]">
                  @{config.allowedDomain}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Sign in with your administrator-provisioned Google account.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-5">
              {config.googleClientId ? (
                <GoogleSignInButton
                  clientId={config.googleClientId}
                  disabled={isSubmitting}
                  onCredential={(token) => void handleCredential(token)}
                  onLoadError={handleLoadError}
                />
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

              {isSubmitting && (
                <p className="text-center font-mono text-xs text-muted-foreground">
                  Verifying account & creating session...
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

            <CardFooter className="justify-between border-t border-border/70 py-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="size-3.5" />
                Provisioned access only
              </span>
              <span className="font-mono">No public signup</span>
            </CardFooter>
          </Card>
        </div>
      </main>
    </div>
  )
}
