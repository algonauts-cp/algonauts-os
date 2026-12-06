import { useState, type FormEvent } from "react"
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = true,
  busy = false,
  reasonLabel,
  reasonPlaceholder,
  initialReason = "",
  reasonMinLength = 0,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel?: string
  destructive?: boolean
  busy?: boolean
  reasonLabel?: string
  reasonPlaceholder?: string
  initialReason?: string
  reasonMinLength?: number
  onConfirm: (reason?: string) => void | Promise<void>
}) {
  const [reason, setReason] = useState(initialReason)
  const requiresReason = Boolean(reasonLabel)
  const reasonTooShort =
    requiresReason && reason.trim().length < Math.max(1, reasonMinLength)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || reasonTooShort) return
    await onConfirm(requiresReason ? reason.trim() : undefined)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setReason(initialReason)
        }
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {destructive && (
                <AlertTriangle className="size-4 shrink-0 text-destructive" />
              )}
              <span>{title}</span>
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              {description}
            </DialogDescription>
          </DialogHeader>

          {requiresReason && (
            <div className="space-y-1.5">
              <Label htmlFor="confirm-action-reason" className="text-xs">
                {reasonLabel}
              </Label>
              <Input
                id="confirm-action-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={reasonPlaceholder ?? "Enter details..."}
                required
                minLength={Math.max(1, reasonMinLength)}
              />
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant={destructive ? "destructive" : "default"}
              disabled={busy || reasonTooShort}
            >
              {busy ? "Processing..." : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
