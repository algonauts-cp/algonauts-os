import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Download,
  Printer,
  QrCode,
  ScanLine,
} from "lucide-react"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  ApiError,
  buildEventPassQrPayload,
  type EventCheckinRecord,
  type EventExecutionWorkspace,
  type ExecutionRoomSlot,
  scanEventParticipantPass,
  type ScanCheckinResponse,
} from "@/lib/api"

export function PassQrCodeGraphic({
  payload,
  passCode,
  size = 180,
}: {
  payload: string
  passCode: string
  size?: number
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(payload, {
          width: size * 2,
          margin: 2,
          color: { dark: "#09090b", light: "#ffffff" },
        }),
      )
      .then((url) => {
        if (active) {
          setDataUrl(url)
        }
      })
      .catch(() => {
        // Leave fallback text visible if canvas fails
      })
    return () => {
      active = false
    }
  }, [payload, size])

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-lg border border-border bg-white font-mono text-xs text-zinc-700"
      >
        {passCode}
      </div>
    )
  }

  return (
    <div className="inline-flex flex-col items-center gap-2 rounded-lg border border-border bg-white p-2.5">
      <img
        src={dataUrl}
        alt={`QR Pass ${passCode}`}
        width={size}
        height={size}
        className="block rounded-xs"
      />
      <a
        href={dataUrl}
        download={`${passCode}-pass.png`}
        className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-zinc-700 hover:text-zinc-950"
      >
        <Download className="size-3" />
        <span>Download QR PNG</span>
      </a>
    </div>
  )
}

export function EventPassQrDialog({
  open,
  onOpenChange,
  eventId,
  eventTitle,
  checkin,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  eventId: string
  eventTitle: string
  checkin: EventCheckinRecord | null
}) {
  if (!checkin) {
    return null
  }

  const qrPayload = buildEventPassQrPayload(eventId, checkin.passCode)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="print-hidden">
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="size-4 text-muted-foreground" />
            Event Entry Pass
          </DialogTitle>
          <DialogDescription>
            Present this QR pass at the {eventTitle} Registration Desk.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center space-y-4 rounded-xl border border-border bg-muted/20 p-5 text-center">
          <Badge variant="outline" className="font-mono text-xs">
            {checkin.passCode}
          </Badge>

          <PassQrCodeGraphic payload={qrPayload} passCode={checkin.passCode} />

          <div className="space-y-1">
            <p className="text-sm font-semibold">{checkin.participantName}</p>
            <p className="font-mono text-[11px] text-muted-foreground">
              {checkin.participantEmail}
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">
              {checkin.assignedRoom
                ? `Room ${checkin.assignedRoom.roomCode} (${checkin.assignedRoom.floorLabel})`
                : "Room assigned on arrival"}
            </p>
          </div>
        </div>

        <DialogFooter className="print-hidden sm:justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => window.print()}
          >
            <Printer className="size-3.5" />
            <span>Print Pass</span>
          </Button>
          <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function QrScannerBody({
  eventId,
  rooms,
  initialCode,
  onCheckedIn,
  onClose,
}: {
  eventId: string
  rooms: ExecutionRoomSlot[]
  initialCode?: string | null
  onCheckedIn: (workspace: EventExecutionWorkspace, message: string) => void
  onClose: () => void
}) {
  const [manualCode, setManualCode] = useState(initialCode ?? "")
  const [targetRoom, setTargetRoom] = useState("auto")
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [scanOutcome, setScanOutcome] = useState<{
    type: "checked_in" | "already" | "error"
    message: string
    detail?: string
  } | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const lastScannedRef = useRef<{ value: string; ts: number }>({
    value: "",
    ts: 0,
  })
  const busyRef = useRef(false)

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    setCameraOn(false)
  }, [])

  const submitPassScan = useCallback(
    async (rawCode: string) => {
      const cleaned = rawCode.trim()
      if (!cleaned || busyRef.current) {
        return
      }
      busyRef.current = true
      setBusy(true)
      try {
        const res: ScanCheckinResponse = await scanEventParticipantPass(
          eventId,
          {
            code: cleaned,
            assignedRoomId: targetRoom === "auto" ? null : targetRoom,
            autoAssignRoom: targetRoom === "auto",
          },
        )
        const roomLabel = res.checkin.assignedRoom
          ? `Room ${res.checkin.assignedRoom.roomCode} (${res.checkin.assignedRoom.floorLabel})`
          : "No room assigned"

        if (res.alreadyCheckedIn) {
          setScanOutcome({
            type: "already",
            message: `${res.checkin.participantName} (${res.checkin.passCode}) already checked in`,
            detail: roomLabel,
          })
        } else {
          setScanOutcome({
            type: "checked_in",
            message: `Checked in ${res.checkin.participantName} (${res.checkin.passCode})`,
            detail: roomLabel,
          })
          onCheckedIn(
            res.workspace,
            `Checked in ${res.checkin.participantName} (${res.checkin.passCode}) -> ${roomLabel}.`,
          )
        }
        setManualCode("")
      } catch (err) {
        setScanOutcome({
          type: "error",
          message: err instanceof ApiError ? err.message : "Scan failed.",
        })
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [eventId, onCheckedIn, targetRoom],
  )

  const handleToggleCamera = async () => {
    if (cameraOn) {
      stopCamera()
      return
    }
    setCameraError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Camera scanning requires a browser with mediaDevices permission (HTTPS/localhost). Use pass code input below.",
      )
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      })
      streamRef.current = stream
      setCameraOn(true)
    } catch {
      setCameraError(
        "Camera permission denied or unavailable. Paste pass code (ALG-001), email, or roll number below.",
      )
    }
  }

  useEffect(() => {
    if (!cameraOn) {
      return
    }

    let rafId = 0
    let active = true
    let decodeQr: typeof import("jsqr").default | null = null
    const video = videoRef.current
    const canvas = canvasRef.current
    if (video && streamRef.current) {
      video.srcObject = streamRef.current
      void video.play().catch(() => {})
    }

    const tick = () => {
      if (!active || !video || !canvas) {
        return
      }
      if (
        decodeQr &&
        video.readyState === video.HAVE_ENOUGH_DATA &&
        video.videoWidth > 0
      ) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        const ctx = canvas.getContext("2d", { willReadFrequently: true })
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const detected = decodeQr(
            imageData.data,
            imageData.width,
            imageData.height,
          )
          if (detected?.data) {
            const now = Date.now()
            const isDuplicateFrame =
              lastScannedRef.current.value === detected.data &&
              now - lastScannedRef.current.ts < 3000
            if (!isDuplicateFrame && !busyRef.current) {
              lastScannedRef.current = { value: detected.data, ts: now }
              void submitPassScan(detected.data)
            }
          }
        }
      }
      rafId = window.requestAnimationFrame(tick)
    }

    void import("jsqr")
      .then(({ default: jsQR }) => {
        if (!active) return
        decodeQr = jsQR
        rafId = window.requestAnimationFrame(tick)
      })
      .catch(() => {
        if (active) {
          setCameraError(
            "Could not load QR scanner library. Paste pass code (ALG-001), email, or roll number below.",
          )
        }
      })

    return () => {
      active = false
      window.cancelAnimationFrame(rafId)
    }
  }, [cameraOn, submitPassScan])

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop()
        }
        streamRef.current = null
      }
    }
  }, [])

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault()
    void submitPassScan(manualCode)
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className="text-xs">Camera QR Feed</Label>
          <Button
            type="button"
            size="sm"
            variant={cameraOn ? "outline" : "default"}
            className="gap-1.5 text-xs"
            onClick={() => void handleToggleCamera()}
          >
            {cameraOn ? (
              <>
                <CameraOff className="size-3.5" />
                <span>Stop Camera</span>
              </>
            ) : (
              <>
                <Camera className="size-3.5" />
                <span>Start Camera Scanner</span>
              </>
            )}
          </Button>
        </div>

        {cameraError && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
            {cameraError}
          </div>
        )}

        {cameraOn && (
          <div className="relative overflow-hidden rounded-lg border border-border bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="aspect-video w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="size-36 rounded-lg border-2 border-white/80 shadow-xs" />
            </div>
            <canvas ref={canvasRef} className="hidden" />
          </div>
        )}
      </div>

      <form onSubmit={handleManualSubmit} className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="qr-pass-input" className="text-xs">
            Pass Code, Email, Roll No, or USB Scanner Input
          </Label>
          <div className="flex gap-2">
            <Input
              id="qr-pass-input"
              autoFocus
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="ALG-001 or student@nst.edu"
              className="font-mono text-xs"
            />
            <Button type="submit" disabled={busy || !manualCode.trim()}>
              {busy ? "Checking..." : "Check In"}
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Target Room Allocation</Label>
          <Select value={targetRoom} onValueChange={setTargetRoom}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto-assign next open room</SelectItem>
              {rooms.map((rm) => (
                <SelectItem key={rm.id} value={rm.id}>
                  {rm.roomCode} · {rm.allocatedCount}/{rm.capacity} seats
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </form>

      {scanOutcome && (
        <div
          role={scanOutcome.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
            scanOutcome.type === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-muted/40 text-foreground"
          }`}
        >
          {scanOutcome.type === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          )}
          <div>
            <p className="font-medium">{scanOutcome.message}</p>
            {scanOutcome.detail && (
              <p className="font-mono text-[11px] text-muted-foreground">
                {scanOutcome.detail}
              </p>
            )}
          </div>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close Scanner
        </Button>
      </DialogFooter>
    </div>
  )
}

export function EventQrScannerDialog({
  open,
  onOpenChange,
  eventId,
  rooms,
  initialCode,
  onCheckedIn,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  eventId: string
  rooms: ExecutionRoomSlot[]
  initialCode?: string | null
  onCheckedIn: (workspace: EventExecutionWorkspace, message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="print-hidden">
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="size-4 text-muted-foreground" />
            Desk QR &amp; Pass Scanner
          </DialogTitle>
          <DialogDescription>
            Scan an attendee QR code with your camera or type/scan `ALG-XXX` to
            check in and assign seats instantly.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <QrScannerBody
            key={`${eventId}-${initialCode ?? ""}`}
            eventId={eventId}
            rooms={rooms}
            initialCode={initialCode}
            onCheckedIn={onCheckedIn}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
