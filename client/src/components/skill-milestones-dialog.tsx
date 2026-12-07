import { useState } from "react"
import { Award, CheckCircle2, ExternalLink, Sparkles } from "lucide-react"
import { CertificatePreviewDialog } from "@/components/certificate-sheet"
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
import {
  ApiError,
  type CertificateRecord,
  claimSkillTrackCertificate,
  listMyCertificates,
  type SkillTrackMilestoneRecord,
} from "@/lib/api"

export function SkillMilestonesDialog({
  open,
  onOpenChange,
  milestones,
  onClaimed,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  milestones: SkillTrackMilestoneRecord[]
  onClaimed: () => void
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null)

  const handleClaim = async (trackKey: string) => {
    setBusyKey(trackKey)
    setErrorMsg(null)
    try {
      const res = await claimSkillTrackCertificate(trackKey)
      setPreviewCert(res.certificate)
      onClaimed()
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Could not claim mastery certificate.",
      )
    } finally {
      setBusyKey(null)
    }
  }

  const handleOpenCert = async (certCode: string) => {
    setBusyKey(certCode)
    setErrorMsg(null)
    try {
      const res = await listMyCertificates()
      const match = res.certificates.find((c) => c.certCode === certCode)
      if (match) {
        setPreviewCert(match)
      } else {
        window.open(`/verify/${certCode}`, "_blank", "noreferrer")
      }
    } catch {
      window.open(`/verify/${certCode}`, "_blank", "noreferrer")
    } finally {
      setBusyKey(null)
    }
  }

  const tierMilestones = milestones.filter((m) => m.kind === "TIER")
  const trackMilestones = milestones.filter((m) => m.kind === "CATEGORY")

  const renderRow = (m: SkillTrackMilestoneRecord) => {
    const pct =
      m.totalNodes > 0 ? Math.round((m.completedNodes / m.totalNodes) * 100) : 0
    return (
      <div
        key={m.trackKey}
        className="flex flex-col gap-2 rounded-lg border border-border/80 bg-card/50 p-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold">{m.label}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {m.completedNodes} / {m.totalNodes} topics
            </Badge>
            {m.certificate && (
              <Badge variant="emerald" className="gap-1 font-mono text-[10px]">
                <CheckCircle2 className="size-3" />
                {m.certificate.certCode}
              </Badge>
            )}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full transition-all ${
                m.eligible ? "bg-emerald-500" : "bg-primary"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {m.certificate ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2.5 text-xs"
                disabled={busyKey === m.certificate.certCode}
                onClick={() => void handleOpenCert(m.certificate!.certCode)}
              >
                <Award className="size-3" />
                View Certificate
              </Button>
              <a
                href={`/verify/${m.certificate.certCode}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-border px-2 text-xs text-muted-foreground hover:text-foreground"
                title="Open public verification link"
              >
                <ExternalLink className="size-3" />
              </a>
            </>
          ) : m.eligible ? (
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 px-2.5 text-xs"
              disabled={busyKey === m.trackKey}
              onClick={() => void handleClaim(m.trackKey)}
            >
              <Sparkles className="size-3" />
              {busyKey === m.trackKey ? "Issuing..." : "Claim Certificate"}
            </Button>
          ) : (
            <span className="font-mono text-[11px] text-muted-foreground">
              {m.totalNodes - m.completedNodes} left
            </span>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Award className="size-4 text-primary" />
              <span>Skill Track & Tier Mastery Certificates</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Complete all published topics in a Skill Tier or Category Track (or
              pass their Skip Tests) to claim a verifiable Algonauts Certificate
              of Mastery.
            </DialogDescription>
          </DialogHeader>

          {errorMsg && (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {errorMsg}
            </p>
          )}

          <div className="space-y-5">
            {tierMilestones.length > 0 && (
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  Tier Milestones
                </p>
                <div className="space-y-2">{tierMilestones.map(renderRow)}</div>
              </div>
            )}

            {trackMilestones.length > 0 && (
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  Category Tracks
                </p>
                <div className="space-y-2">
                  {trackMilestones.map(renderRow)}
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CertificatePreviewDialog
        certificate={previewCert}
        open={Boolean(previewCert)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPreviewCert(null)
        }}
      />
    </>
  )
}
