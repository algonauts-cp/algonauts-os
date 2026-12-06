import { useEffect, useState } from "react"
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react"
import { AlgonautsLogo } from "@/components/algonauts-logo"
import { CertificateSheet } from "@/components/certificate-sheet"
import { ThemeToggle } from "@/components/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
  type CertificateRecord,
  verifyPublicCertificate,
} from "@/lib/api"

export function PublicCertificateVerifyView({
  certCode,
}: {
  certCode: string
}) {
  const [loading, setLoading] = useState(true)
  const [certificate, setCertificate] = useState<CertificateRecord | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    verifyPublicCertificate(certCode, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setCertificate(res.certificate)
          setErrorMessage(null)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setErrorMessage(
            err instanceof ApiError
              ? err.message
              : "Could not verify this certificate code right now.",
          )
          setLoading(false)
        }
      })
    return () => controller.abort()
  }, [certCode, reloadSeq])

  const handleCopyUrl = async () => {
    if (typeof window === "undefined") return
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div className="min-h-screen bg-background bg-dot-grid text-foreground">
      <header className="print-hidden border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <a href="/" className="flex items-center gap-2.5">
            <AlgonautsLogo size="sm" />
            <div>
              <p className="text-sm font-semibold tracking-tight">
                Algonauts Verification
              </p>
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                NST-ADYPU Credential Registry
              </p>
            </div>
          </a>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {loading ? (
          <Card>
            <CardContent className="p-12 text-center font-mono text-xs text-muted-foreground">
              Checking credential registry for {certCode}...
            </CardContent>
          </Card>
        ) : errorMessage || !certificate ? (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-destructive">
                <AlertCircle className="size-4" />
                <span>Credential Not Found</span>
              </div>
              <CardTitle className="mt-1 text-lg">
                Unable to verify `{certCode}`
              </CardTitle>
              <CardDescription className="text-xs">
                {errorMessage ??
                  "No Algonauts certificate matched this verification code."}
              </CardDescription>
            </CardHeader>
            <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4">
              <a
                href="/"
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="size-3.5" />
                <span>Return to Algonauts OS</span>
              </a>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  setLoading(true)
                  setErrorMessage(null)
                  setReloadSeq((s) => s + 1)
                }}
              >
                <RefreshCw className="size-3.5" />
                <span>Retry</span>
              </Button>
            </CardFooter>
          </Card>
        ) : (
          <div className="space-y-5">
            <Card className="print-hidden">
              <CardHeader className="pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {certificate.status === "VALID" ? (
                      <div className="flex size-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-500">
                        <ShieldCheck className="size-5" />
                      </div>
                    ) : (
                      <div className="flex size-10 items-center justify-center rounded-xl border border-destructive/40 bg-destructive/10 text-destructive">
                        <ShieldAlert className="size-5" />
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">
                          {certificate.status === "VALID"
                            ? "Verified Authentic Credential"
                            : "Credential Revoked"}
                        </CardTitle>
                        <Badge
                          variant={
                            certificate.status === "VALID"
                              ? "emerald"
                              : "destructive"
                          }
                          className="font-mono text-[10px]"
                        >
                          {certificate.certCode}
                        </Badge>
                      </div>
                      <CardDescription className="mt-0.5 text-xs">
                        {certificate.status === "VALID"
                          ? `Issued to ${certificate.recipientName} on ${new Date(
                              certificate.issuedAt,
                            ).toLocaleDateString()}.`
                          : `Revoked${
                              certificate.revokedReason
                                ? `: ${certificate.revokedReason}`
                                : "."
                            }`}
                      </CardDescription>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-xs"
                      onClick={() => void handleCopyUrl()}
                    >
                      {copied ? (
                        <>
                          <Check className="size-3.5" />
                          <span>Copied Link</span>
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" />
                          <span>Share Verify URL</span>
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5 text-xs"
                      onClick={() => window.print()}
                    >
                      <Printer className="size-3.5" />
                      <span>Print / Save PDF</span>
                    </Button>
                  </div>
                </div>
              </CardHeader>
            </Card>

            <CertificateSheet certificate={certificate} />

            <div className="print-hidden flex items-center justify-between text-xs text-muted-foreground">
              <a
                href="/"
                className="inline-flex items-center gap-1.5 hover:text-foreground"
              >
                <ArrowLeft className="size-3.5" />
                <span>Open Algonauts OS</span>
              </a>
              <span className="font-mono text-[11px]">
                Verified against live Algonauts PostgreSQL registry
              </span>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
