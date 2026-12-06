import { useEffect, useState } from "react"
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Printer,
  ShieldAlert,
} from "lucide-react"
import { AlgonautsLogo } from "@/components/algonauts-logo"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { type CertificateKind, type CertificateRecord } from "@/lib/api"

function formatKindLabel(kind: CertificateKind): string {
  switch (kind) {
    case "MERIT_WINNER":
      return "Certificate of Merit"
    case "ORGANIZER_ROLE":
      return "Certificate of Leadership & Appreciation"
    case "SKILL_TRACK":
      return "Certificate of Mastery"
    default:
      return "Certificate of Participation"
  }
}

function buildVerifyUrl(certCode: string): string {
  if (typeof window === "undefined") {
    return `/verify/${certCode}`
  }
  return `${window.location.origin}/verify/${certCode}`
}

export function CertificateSheet({
  certificate,
}: {
  certificate: CertificateRecord
}) {
  const [qrUrl, setQrUrl] = useState<string | null>(null)
  const verifyUrl = buildVerifyUrl(certificate.certCode)

  useEffect(() => {
    let active = true
    import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(verifyUrl, {
          width: 240,
          margin: 1,
          color: { dark: "#09090b", light: "#ffffff" },
        }),
      )
      .then((url) => {
        if (active) setQrUrl(url)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [verifyUrl])

  const issuedDateLabel = new Date(certificate.issuedAt).toLocaleDateString(
    "en-IN",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
    },
  )

  return (
    <div className="certificate-print-sheet relative overflow-hidden rounded-2xl border-2 border-zinc-800/20 bg-white p-6 text-zinc-950 shadow-sm sm:p-10">
      <div className="pointer-events-none absolute inset-3 rounded-xl border border-zinc-300/80" />
      <div className="pointer-events-none absolute inset-4 rounded-lg border border-dashed border-zinc-300/60" />

      {certificate.status === "REVOKED" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/75">
          <div className="-rotate-12 rounded-xl border-4 border-red-600/80 bg-white/95 px-6 py-2 text-center text-2xl font-bold tracking-[0.25em] text-red-600 uppercase">
            REVOKED
          </div>
        </div>
      )}

      <div className="relative z-10 flex flex-col justify-between gap-8">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-5">
          <div className="flex items-center gap-3">
            <AlgonautsLogo size="md" />
            <div>
              <p className="text-sm font-bold tracking-tight text-zinc-950">
                Algonauts Programming Club
              </p>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                Newton School of Technology · ADYPU
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-zinc-50 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-widest text-zinc-800">
              {certificate.status === "VALID" ? (
                <CheckCircle2 className="size-3 text-emerald-600" />
              ) : (
                <ShieldAlert className="size-3 text-red-600" />
              )}
              <span>{formatKindLabel(certificate.kind)}</span>
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 py-2 text-center sm:px-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-zinc-500">
            This proudly certifies that
          </p>

          <h2 className="text-3xl font-bold tracking-tight text-zinc-950 sm:text-4xl">
            {certificate.recipientName}
          </h2>

          <div className="mx-auto max-w-xl space-y-2 text-sm leading-relaxed text-zinc-700">
            <p>
              is hereby recognized as{" "}
              <span className="font-semibold text-zinc-950">
                {certificate.roleTitle}
              </span>{" "}
              for
            </p>
            <p className="text-lg font-semibold tracking-tight text-zinc-950">
              {certificate.title}
            </p>
            {certificate.event?.venueSummary && (
              <p className="font-mono text-xs text-zinc-500">
                Held at {certificate.event.venueSummary}
              </p>
            )}
            {certificate.notes && (
              <p className="pt-1 text-xs italic text-zinc-600">
                {certificate.notes}
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-end justify-between gap-6 border-t border-zinc-200 pt-5">
          <div className="min-w-[160px] space-y-1">
            <p className="border-b border-zinc-400 pb-1 font-serif text-base font-semibold text-zinc-900">
              {certificate.signatoryName || "Algonauts Club Lead"}
            </p>
            <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
              {certificate.signatoryTitle || "Authorized Signatory"}
            </p>
          </div>

          <div className="space-y-1 text-center font-mono text-[10px] text-zinc-500">
            <p className="font-semibold tracking-wider text-zinc-800">
              {certificate.certCode}
            </p>
            <p>Issued {issuedDateLabel}</p>
            <p className="text-[9px]">Verify at /verify/{certificate.certCode}</p>
          </div>

          <div className="flex flex-col items-center gap-1">
            {qrUrl ? (
              <img
                src={qrUrl}
                alt={`Verify ${certificate.certCode}`}
                width={76}
                height={76}
                className="rounded border border-zinc-200 bg-white p-0.5"
              />
            ) : (
              <div className="flex size-[76px] items-center justify-center rounded border border-zinc-200 bg-zinc-50 font-mono text-[9px] text-zinc-500">
                QR
              </div>
            )}
            <span className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
              Scan to Verify
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export function CertificatePreviewDialog({
  certificate,
  open,
  onOpenChange,
}: {
  certificate: CertificateRecord | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [copied, setCopied] = useState(false)
  if (!certificate) return null

  const verifyUrl = buildVerifyUrl(certificate.certCode)

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader className="print-hidden">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Award className="size-4 text-muted-foreground" />
            <span>Certificate · {certificate.certCode}</span>
            <Badge
              variant={certificate.status === "VALID" ? "emerald" : "destructive"}
              className="font-mono text-[10px]"
            >
              {certificate.status}
            </Badge>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Print or save as PDF, or share the public verification link.
          </DialogDescription>
        </DialogHeader>

        <CertificateSheet certificate={certificate} />

        <DialogFooter className="print-hidden sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={() => void handleCopyLink()}
            >
              {copied ? (
                <>
                  <Check className="size-3.5" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="size-3.5" />
                  <span>Copy Verify URL</span>
                </>
              )}
            </Button>
            <a
              href={`/verify/${certificate.certCode}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium hover:bg-muted"
            >
              <ExternalLink className="size-3.5" />
              <span>Public Verify Page</span>
            </a>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={() => window.print()}
            >
              <Printer className="size-3.5" />
              <span>Print / Save PDF</span>
            </Button>
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
