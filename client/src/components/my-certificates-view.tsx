import { useEffect, useMemo, useState } from "react"
import {
  AlertCircle,
  Award,
  Check,
  Copy,
  ExternalLink,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trophy,
} from "lucide-react"
import { CertificatePreviewDialog } from "@/components/certificate-sheet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  BentoStatCard,
  PageHeader,
  SegmentedTabs,
} from "@/components/ui/page-header"
import {
  ApiError,
  type CertificateRecord,
  listMyCertificates,
} from "@/lib/api"

type CertFilter = "all" | "events" | "contests"

export function MyCertificatesView() {
  const [certificates, setCertificates] = useState<CertificateRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [reloadSeq, setReloadSeq] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<CertFilter>("all")
  const [previewTarget, setPreviewTarget] = useState<CertificateRecord | null>(
    null,
  )
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    listMyCertificates(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setCertificates(res.certificates)
          setError(null)
          setLoading(false)
          setRefreshing(false)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Could not load your certificates.",
          )
          setLoading(false)
          setRefreshing(false)
        }
      })
    return () => controller.abort()
  }, [reloadSeq])

  const filtered = useMemo(() => {
    if (filter === "events") return certificates.filter((c) => Boolean(c.event))
    if (filter === "contests") {
      return certificates.filter((c) => Boolean(c.contest))
    }
    return certificates
  }, [certificates, filter])

  const validCount = useMemo(
    () => certificates.filter((c) => c.status === "VALID").length,
    [certificates],
  )
  const meritCount = useMemo(
    () =>
      certificates.filter(
        (c) => c.status === "VALID" && c.kind === "MERIT_WINNER",
      ).length,
    [certificates],
  )

  const handleCopyVerifyLink = async (cert: CertificateRecord) => {
    const url =
      typeof window === "undefined"
        ? `/verify/${cert.certCode}`
        : `${window.location.origin}/verify/${cert.certCode}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(cert.id)
      window.setTimeout(() => setCopiedId(null), 1800)
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Verified Club Credentials"
        liveDot={validCount > 0}
        title="My Certificates"
        description="Download printable PDF certificates and share tamper-proof /verify/ credential links for events and contests."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true)
              setReloadSeq((s) => s + 1)
            }}
            className="gap-1.5"
          >
            <RefreshCw
              className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <BentoStatCard
          label="Active Certificates"
          sublabel="Verified credentials"
          value={validCount}
          badge={validCount > 0 ? "Verified" : "Empty"}
          badgeVariant={validCount > 0 ? "emerald" : "outline"}
          icon={<ShieldCheck className="size-4" />}
          footer="Matched to your member profile & email"
        />
        <BentoStatCard
          label="Merit & Winners"
          sublabel="Podium & top awards"
          value={meritCount}
          badge="Honors"
          badgeVariant={meritCount > 0 ? "indigo" : "outline"}
          icon={<Trophy className="size-4" />}
          footer="Contest rankings & hackathon awards"
        />
        <BentoStatCard
          label="Events & Contests"
          sublabel="Total records"
          value={certificates.length}
          badge="PDF Ready"
          badgeVariant="outline"
          icon={<Award className="size-4" />}
          footer="Publicly verifiable via QR code"
        />
      </div>

      <Card>
        <CardHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <Award className="size-4 text-muted-foreground" />
                <span>Credential Vault</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Click any certificate to preview, print/save as PDF, or share
                its public verification URL.
              </CardDescription>
            </div>

            <SegmentedTabs<CertFilter>
              value={filter}
              onChange={setFilter}
              items={[
                { id: "all", label: "All", count: certificates.length },
                {
                  id: "events",
                  label: "Events",
                  count: certificates.filter((c) => Boolean(c.event)).length,
                },
                {
                  id: "contests",
                  label: "Contests",
                  count: certificates.filter((c) => Boolean(c.contest)).length,
                },
              ]}
            />
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {loading ? (
            <p className="py-10 text-center font-mono text-xs text-muted-foreground">
              Loading your certificates...
            </p>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center text-xs text-muted-foreground">
              {certificates.length === 0
                ? "No certificates issued to your account yet. Checked-in event attendees and contest participants receive certificates here once organizers issue them."
                : "No certificates match the selected filter."}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filtered.map((cert) => (
                <div
                  key={cert.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-muted/15 p-4"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge
                        variant={
                          cert.status === "VALID" ? "emerald" : "destructive"
                        }
                        className="font-mono text-[10px]"
                      >
                        {cert.status}
                      </Badge>
                      <span className="font-mono text-[11px] font-medium text-muted-foreground">
                        {cert.certCode}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-semibold tracking-tight">
                        {cert.title}
                      </h3>
                      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                        Role: <span className="text-foreground">{cert.roleTitle}</span>
                      </p>
                    </div>

                    <p className="font-mono text-[11px] text-muted-foreground">
                      Issued {new Date(cert.issuedAt).toLocaleDateString()}
                      {cert.signatoryName ? ` · Signed by ${cert.signatoryName}` : ""}
                    </p>
                    {cert.revokedReason && (
                      <p className="text-xs text-destructive">
                        Revoked: {cert.revokedReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1 px-2.5 text-xs"
                        onClick={() => void handleCopyVerifyLink(cert)}
                      >
                        {copiedId === cert.id ? (
                          <>
                            <Check className="size-3" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            <span>Copy Verify URL</span>
                          </>
                        )}
                      </Button>
                      <a
                        href={`/verify/${cert.certCode}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                        title="Open public verify URL"
                      >
                        <ExternalLink className="size-3" />
                      </a>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1.5 px-3 text-xs"
                      onClick={() => setPreviewTarget(cert)}
                    >
                      <Printer className="size-3" />
                      <span>View &amp; Print PDF</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <CertificatePreviewDialog
        certificate={previewTarget}
        open={Boolean(previewTarget)}
        onOpenChange={(open) => {
          if (!open) setPreviewTarget(null)
        }}
      />
    </div>
  )
}
