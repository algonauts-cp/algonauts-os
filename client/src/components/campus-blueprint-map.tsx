import { useState } from "react"
import { Check, Compass, Pencil, Plus, Users, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type {
  EventRoomRecord,
  EventRosterMemberRecord,
  RoomZoneKind,
} from "@/lib/api"

export type CampusFloorName = "Third Floor" | "Fourth Floor" | "Fifth Floor"

export interface CampusSlotTemplate {
  roomCode: string
  name: string
  subtitle: string
  building: string
  floorLabel: CampusFloorName
  zoneKind: RoomZoneKind
  defaultCapacity: number
  gridRow: number
  gridCol: number
  facilities: string[]
}

interface BlueprintGeometrySlot {
  key: string
  x: number
  y: number
  w: number
  h: number
  doors?: Array<{ x: number; y: number; vertical?: boolean }>
  internalDividers?: number[]
  template: CampusSlotTemplate
}

const FLOORS: CampusFloorName[] = [
  "Third Floor",
  "Fourth Floor",
  "Fifth Floor",
]

function buildSvgSlotsForFloor(floor: CampusFloorName): BlueprintGeometrySlot[] {
  if (floor === "Third Floor") {
    return [
      {
        key: "westLab",
        x: 16,
        y: 104,
        w: 120,
        h: 176,
        doors: [{ x: 136, y: 192, vertical: true }],
        template: {
          roomCode: "306",
          name: "306 Lab (Fixed)",
          subtitle: "LAB (FIXED)",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "CONTEST_LAB",
          defaultCapacity: 60,
          gridRow: 2,
          gridCol: 1,
          facilities: ["Fixed Lab", "Lab Systems"],
        },
      },
      {
        key: "northHall1",
        x: 136,
        y: 24,
        w: 328,
        h: 132,
        doors: [
          { x: 195, y: 156 },
          { x: 300, y: 156 },
          { x: 405, y: 156 },
        ],
        template: {
          roomCode: "301",
          name: "301 Lecture Hall (Fixed)",
          subtitle: "LECTURE HALL (FIXED)",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "MAIN_STAGE",
          defaultCapacity: 120,
          gridRow: 1,
          gridCol: 2,
          facilities: ["Lecture Hall", "Fixed Seating", "Projector"],
        },
      },
      {
        key: "northRoom2",
        x: 464,
        y: 24,
        w: 346,
        h: 132,
        doors: [
          { x: 525, y: 156 },
          { x: 635, y: 156 },
          { x: 745, y: 156 },
        ],
        template: {
          roomCode: "302",
          name: "302 Fixed Room",
          subtitle: "FIXED ROOM",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "WORKSHOP_ROOM",
          defaultCapacity: 70,
          gridRow: 1,
          gridCol: 3,
          facilities: ["Fixed Seating"],
        },
      },
      {
        key: "eastRoom3",
        x: 956,
        y: 24,
        w: 148,
        h: 204,
        doors: [
          { x: 956, y: 66, vertical: true },
          { x: 956, y: 170, vertical: true },
        ],
        template: {
          roomCode: "303",
          name: "303 Movable Room",
          subtitle: "MOVABLE ROOM",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "WORKSHOP_ROOM",
          defaultCapacity: 60,
          gridRow: 1,
          gridCol: 6,
          facilities: ["Movable Seating"],
        },
      },
      {
        key: "reception",
        x: 392,
        y: 168,
        w: 224,
        h: 48,
        template: {
          roomCode: "3F-RECEPTION",
          name: "3F Reception / Corridor",
          subtitle: "RECEPTION HALLWAY",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "REGISTRATION",
          defaultCapacity: 40,
          gridRow: 2,
          gridCol: 3,
          facilities: ["Registration Corridor"],
        },
      },
      {
        key: "southLabWest",
        x: 136,
        y: 228,
        w: 230,
        h: 132,
        doors: [
          { x: 190, y: 228 },
          { x: 310, y: 228 },
        ],
        template: {
          roomCode: "305",
          name: "305 Movable Lab",
          subtitle: "MOVABLE LAB",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "CONTEST_LAB",
          defaultCapacity: 60,
          gridRow: 3,
          gridCol: 2,
          facilities: ["Movable Lab"],
        },
      },
      {
        key: "southStore",
        x: 512,
        y: 228,
        w: 104,
        h: 132,
        doors: [{ x: 564, y: 228 }],
        template: {
          roomCode: "3F-STORE",
          name: "3F Store Room",
          subtitle: "STORE",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "HOLDING_STORAGE",
          defaultCapacity: 10,
          gridRow: 3,
          gridCol: 3,
          facilities: ["Equipment Storage"],
        },
      },
      {
        key: "southMidSlot",
        x: 616,
        y: 228,
        w: 194,
        h: 132,
        doors: [
          { x: 660, y: 228 },
          { x: 765, y: 228 },
        ],
        template: {
          roomCode: "304",
          name: "304 Movable Lab",
          subtitle: "MOVABLE LAB",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "CONTEST_LAB",
          defaultCapacity: 60,
          gridRow: 3,
          gridCol: 4,
          facilities: ["Movable Lab"],
        },
      },
      {
        key: "southMaint",
        x: 810,
        y: 228,
        w: 122,
        h: 132,
        doors: [{ x: 871, y: 228 }],
        template: {
          roomCode: "3F-MAINT",
          name: "3F Maintenance Room",
          subtitle: "MAINTENANCE ROOM",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "OTHER",
          defaultCapacity: 6,
          gridRow: 3,
          gridCol: 5,
          facilities: ["Utility / Power"],
        },
      },
      {
        key: "southCabins",
        x: 932,
        y: 228,
        w: 172,
        h: 132,
        internalDividers: [989, 1046],
        doors: [
          { x: 960, y: 228 },
          { x: 1018, y: 228 },
          { x: 1075, y: 228 },
        ],
        template: {
          roomCode: "3F-CABINS",
          name: "3F Cabins (3)",
          subtitle: "CABINS (3)",
          building: "NST Main Building",
          floorLabel: floor,
          zoneKind: "HELP_DESK",
          defaultCapacity: 12,
          gridRow: 3,
          gridCol: 6,
          facilities: ["3 Enclosed Cabins"],
        },
      },
    ]
  }

  const p = floor === "Fourth Floor" ? "4" : "5"
  return [
    {
      key: "westLab",
      x: 16,
      y: 104,
      w: 120,
      h: 176,
      doors: [{ x: 136, y: 192, vertical: true }],
      template: {
        roomCode: `${p}05`,
        name: `${p}05 Lab (Fixed)`,
        subtitle: "LAB (FIXED)",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "CONTEST_LAB",
        defaultCapacity: 60,
        gridRow: 2,
        gridCol: 1,
        facilities: ["Fixed Lab", "Lab Systems"],
      },
    },
    {
      key: "northHall1",
      x: 136,
      y: 24,
      w: 328,
      h: 132,
      doors: [
        { x: 195, y: 156 },
        { x: 300, y: 156 },
        { x: 405, y: 156 },
      ],
      template: {
        roomCode: `${p}01`,
        name: `${p}01 Lecture Hall (Fixed)`,
        subtitle: "LECTURE HALL (FIXED)",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "MAIN_STAGE",
        defaultCapacity: 120,
        gridRow: 1,
        gridCol: 2,
        facilities: ["Lecture Hall", "Fixed Seating", "Projector"],
      },
    },
    {
      key: "northRoom2",
      x: 464,
      y: 24,
      w: 346,
      h: 132,
      doors: [
        { x: 525, y: 156 },
        { x: 635, y: 156 },
        { x: 745, y: 156 },
      ],
      template: {
        roomCode: `${p}02`,
        name: `${p}02 Fixed Room`,
        subtitle: "FIXED ROOM",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "WORKSHOP_ROOM",
        defaultCapacity: 70,
        gridRow: 1,
        gridCol: 3,
        facilities: ["Fixed Seating"],
      },
    },
    {
      key: "eastRoom3",
      x: 956,
      y: 24,
      w: 148,
      h: 204,
      doors: [
        { x: 956, y: 66, vertical: true },
        { x: 956, y: 170, vertical: true },
      ],
      template: {
        roomCode: `${p}03`,
        name: `${p}03 Movable Room`,
        subtitle: "MOVABLE ROOM",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "WORKSHOP_ROOM",
        defaultCapacity: 60,
        gridRow: 1,
        gridCol: 6,
        facilities: ["Movable Seating"],
      },
    },
    {
      key: "reception",
      x: 392,
      y: 168,
      w: 224,
      h: 48,
      template: {
        roomCode: `${p}F-RECEPTION`,
        name: `${p}F Reception / Corridor`,
        subtitle: "RECEPTION HALLWAY",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "REGISTRATION",
        defaultCapacity: 40,
        gridRow: 2,
        gridCol: 3,
        facilities: ["Registration Corridor"],
      },
    },
    {
      key: "southLabWest",
      x: 136,
      y: 228,
      w: 230,
      h: 132,
      doors: [
        { x: 190, y: 228 },
        { x: 310, y: 228 },
      ],
      template: {
        roomCode: `${p}04`,
        name: `${p}04 Movable Lab`,
        subtitle: "MOVABLE LAB",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "CONTEST_LAB",
        defaultCapacity: 60,
        gridRow: 3,
        gridCol: 2,
        facilities: ["Movable Lab"],
      },
    },
    {
      key: "southStore",
      x: 512,
      y: 228,
      w: 104,
      h: 132,
      doors: [{ x: 564, y: 228 }],
      template: {
        roomCode: `${p}F-STORE`,
        name: `${p}F Store Room`,
        subtitle: "STORE",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "HOLDING_STORAGE",
        defaultCapacity: 10,
        gridRow: 3,
        gridCol: 3,
        facilities: ["Equipment Storage"],
      },
    },
    {
      key: "southMidSlot",
      x: 616,
      y: 228,
      w: 194,
      h: 132,
      doors: [
        { x: 660, y: 228 },
        { x: 765, y: 228 },
      ],
      template: {
        roomCode: `${p}F-STAFF`,
        name: `${p}F Staff Room`,
        subtitle: "STAFF ROOM",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "HELP_DESK",
        defaultCapacity: 20,
        gridRow: 3,
        gridCol: 4,
        facilities: ["Faculty / Staff Holding"],
      },
    },
    {
      key: "southMaint",
      x: 810,
      y: 228,
      w: 122,
      h: 132,
      doors: [{ x: 871, y: 228 }],
      template: {
        roomCode: `${p}F-MAINT`,
        name: `${p}F Maintenance Room`,
        subtitle: "MAINTENANCE ROOM",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "OTHER",
        defaultCapacity: 6,
        gridRow: 3,
        gridCol: 5,
        facilities: ["Utility / Power"],
      },
    },
    {
      key: "southCabins",
      x: 932,
      y: 228,
      w: 172,
      h: 132,
      internalDividers: [989, 1046],
      doors: [
        { x: 960, y: 228 },
        { x: 1018, y: 228 },
        { x: 1075, y: 228 },
      ],
      template: {
        roomCode: `${p}F-CABINS`,
        name: `${p}F Cabins (3)`,
        subtitle: "CABINS (3)",
        building: "NST Main Building",
        floorLabel: floor,
        zoneKind: "HELP_DESK",
        defaultCapacity: 12,
        gridRow: 3,
        gridCol: 6,
        facilities: ["3 Enclosed Cabins"],
      },
    },
  ]
}

const isSupportRoomCode = (code: string) => /^(3F|4F|5F)-/i.test(code)

export function CampusBlueprintMap({
  rooms,
  roster,
  canManage,
  previewOnly = false,
  selectedRoomCodes,
  disabledRoomCodes,
  onToggleRoomCode,
  onBatchSelectRooms,
  onClearSelectedRooms,
  onEditRoom,
  onAddFromSlot,
  onAdjustSeats,
}: {
  rooms: EventRoomRecord[]
  roster: EventRosterMemberRecord[]
  canManage: boolean
  previewOnly?: boolean
  selectedRoomCodes?: string[]
  disabledRoomCodes?: string[]
  onToggleRoomCode?: (roomCode: string, slot: CampusSlotTemplate) => void
  onBatchSelectRooms?: (roomCodes: string[]) => void
  onClearSelectedRooms?: () => void
  onEditRoom?: (room: EventRoomRecord) => void
  onAddFromSlot?: (slot: CampusSlotTemplate) => void
  onAdjustSeats?: (room: EventRoomRecord, delta: number) => void
}) {
  const [activeFloor, setActiveFloor] = useState<CampusFloorName>("Third Floor")
  const [selectedCode, setSelectedCode] = useState<string>("301")

  const selectionMode = Boolean(onToggleRoomCode)
  const selectedSet = new Set(
    (selectedRoomCodes ?? []).map((code) => code.trim().toUpperCase()),
  )
  const disabledSet = new Set(
    (disabledRoomCodes ?? []).map((code) => code.trim().toUpperCase()),
  )

  const slots = buildSvgSlotsForFloor(activeFloor)
  const allFloorSlotEntries = FLOORS.flatMap((floor) =>
    buildSvgSlotsForFloor(floor).map((s) => s.template),
  )
  const slotTemplateByCode = new Map(
    allFloorSlotEntries.map((tpl) => [tpl.roomCode.toUpperCase(), tpl]),
  )

  const roomByCode = new Map(
    rooms.map((r) => [r.roomCode.trim().toUpperCase(), r]),
  )

  const floorAllocatedCount = (floor: CampusFloorName) => {
    if (selectionMode) {
      return buildSvgSlotsForFloor(floor).filter((s) => {
        const code = s.template.roomCode.toUpperCase()
        return selectedSet.has(code) || disabledSet.has(code)
      }).length
    }
    return rooms.filter((r) => r.floorLabel === floor).length
  }

  const selectableFloorTeachingCodes = slots
    .map((s) => s.template.roomCode)
    .filter(
      (code) =>
        !isSupportRoomCode(code) && !disabledSet.has(code.toUpperCase()),
    )
  const selectableFloorAllCodes = slots
    .map((s) => s.template.roomCode)
    .filter((code) => !disabledSet.has(code.toUpperCase()))

  const activeSlot =
    slots.find((s) => s.template.roomCode === selectedCode) ?? slots[1]
  const activeAllocatedRoom = roomByCode.get(
    activeSlot.template.roomCode.toUpperCase(),
  )
  const activeCrew = activeAllocatedRoom
    ? roster.filter((m) => m.assignedRoom?.id === activeAllocatedRoom.id)
    : []

  const activeCodeUpper = activeSlot.template.roomCode.toUpperCase()
  const isActivePicked = selectionMode && selectedSet.has(activeCodeUpper)
  const isActiveDisabled = selectionMode && disabledSet.has(activeCodeUpper)

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FLOORS.map((floor) => {
            const count = floorAllocatedCount(floor)
            const active = activeFloor === floor
            const countSuffix = selectionMode
              ? count > 0
                ? ` (${count})`
                : ""
              : !previewOnly
                ? ` (${count})`
                : ""
            return (
              <Button
                key={floor}
                type="button"
                size="sm"
                variant={active ? "default" : "outline"}
                onClick={() => {
                  setActiveFloor(floor)
                  setSelectedCode(
                    floor === "Third Floor"
                      ? "301"
                      : floor === "Fourth Floor"
                        ? "401"
                        : "501",
                  )
                }}
                className="h-7 px-3 font-mono text-xs"
              >
                {floor}
                {countSuffix}
              </Button>
            )
          })}
        </div>

        {selectionMode ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {onBatchSelectRooms && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-[11px]"
                  onClick={() =>
                    onBatchSelectRooms(selectableFloorTeachingCodes)
                  }
                >
                  Select Teaching & Labs
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-[11px]"
                  onClick={() => onBatchSelectRooms(selectableFloorAllCodes)}
                >
                  Select Whole Floor
                </Button>
              </>
            )}
            {onClearSelectedRooms && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={selectedSet.size === 0}
                className="h-7 px-2.5 text-[11px]"
                onClick={onClearSelectedRooms}
              >
                Clear ({selectedSet.size})
              </Button>
            )}
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-md border border-border px-2.5 py-1 font-mono text-[10px] text-muted-foreground">
            <Compass className="size-3.5" />
            <span>
              NORTH ↑ · NST CAMPUS ARCHITECTURE ({activeFloor.toUpperCase()})
            </span>
          </div>
        )}
      </div>

      <div className="overflow-x-auto pb-1">
        <svg
          viewBox="0 0 1120 384"
          role="img"
          aria-label={`NST ${activeFloor} Architectural Floor Plan`}
          className="w-full min-w-[780px] rounded-xl border border-border bg-background bg-dot-grid select-none dark:bg-[#0b0b0e]"
        >
          <rect
            x={136}
            y={24}
            width={968}
            height={336}
            className="fill-muted/45 stroke-foreground"
            strokeWidth={2.5}
          />

          <rect
            x={136}
            y={156}
            width={820}
            height={72}
            className="fill-muted/85"
          />
          <rect
            x={904}
            y={24}
            width={52}
            height={204}
            className="fill-muted/85"
          />

          <g>
            <rect
              x={810}
              y={24}
              width={94}
              height={132}
              className="fill-background stroke-foreground"
              strokeWidth={1.5}
            />
            <line
              x1={810}
              y1={24}
              x2={904}
              y2={156}
              className="stroke-muted-foreground/50"
              strokeWidth={1}
            />
            <line
              x1={904}
              y1={24}
              x2={810}
              y2={156}
              className="stroke-muted-foreground/50"
              strokeWidth={1}
            />
            <text
              x={857}
              y={84}
              textAnchor="middle"
              className="fill-muted-foreground font-mono text-[10px] font-semibold"
            >
              SUNLIGHT
            </text>
            <text
              x={857}
              y={98}
              textAnchor="middle"
              className="fill-muted-foreground font-mono text-[10px] font-semibold"
            >
              AREA
            </text>
          </g>

          <g>
            <rect
              x={366}
              y={228}
              width={146}
              height={132}
              className="fill-background stroke-foreground"
              strokeWidth={1.75}
            />
            <rect
              x={366}
              y={228}
              width={44}
              height={132}
              className="fill-muted/40 stroke-foreground"
              strokeWidth={1.25}
            />
            {[242, 256, 270, 284, 298, 312, 326, 340].map((sy) => (
              <line
                key={`sl-${sy}`}
                x1={370}
                y1={sy}
                x2={406}
                y2={sy}
                className="stroke-muted-foreground"
                strokeWidth={1}
              />
            ))}
            <rect
              x={418}
              y={236}
              width={42}
              height={42}
              className="fill-background stroke-foreground"
              strokeWidth={1.25}
            />
            <line
              x1={418}
              y1={236}
              x2={460}
              y2={278}
              className="stroke-muted-foreground"
              strokeWidth={1}
            />
            <line
              x1={460}
              y1={236}
              x2={418}
              y2={278}
              className="stroke-muted-foreground"
              strokeWidth={1}
            />
            <text
              x={439}
              y={296}
              textAnchor="middle"
              className="fill-foreground font-mono text-[10px] font-bold"
            >
              LIFT
            </text>
            <text
              x={439}
              y={348}
              textAnchor="middle"
              className="fill-muted-foreground font-mono text-[9px]"
            >
              STAIRS
            </text>
            <rect
              x={468}
              y={228}
              width={44}
              height={132}
              className="fill-muted/40 stroke-foreground"
              strokeWidth={1.25}
            />
            {[242, 256, 270, 284, 298, 312, 326, 340].map((sy) => (
              <line
                key={`sr-${sy}`}
                x1={472}
                y1={sy}
                x2={508}
                y2={sy}
                className="stroke-muted-foreground"
                strokeWidth={1}
              />
            ))}
          </g>

          {slots.map((slot) => {
            const codeUpper = slot.template.roomCode.toUpperCase()
            const room = roomByCode.get(codeUpper)
            const isSelected = selectedCode === slot.template.roomCode
            const isPicked = selectionMode && selectedSet.has(codeUpper)
            const isDisabled = selectionMode && disabledSet.has(codeUpper)
            const isAllocated = Boolean(room)
            const isReception = slot.key === "reception"
            const crewCount = room
              ? roster.filter((m) => m.assignedRoom?.id === room.id).length
              : 0
            const pct = room
              ? Math.min(
                  100,
                  Math.round((room.allocatedCount / room.capacity) * 100),
                )
              : 0

            const centerX = slot.x + slot.w / 2
            const centerY = slot.y + slot.h / 2
            const rectClass = isDisabled
              ? "fill-muted/80 stroke-muted-foreground/60"
              : isPicked
                ? "fill-foreground stroke-foreground"
                : isSelected
                  ? "fill-card stroke-foreground"
                  : isAllocated
                    ? "fill-card/95 stroke-foreground group-hover:fill-muted/60"
                    : isReception
                      ? "fill-background/85 stroke-foreground/70 group-hover:fill-card"
                      : "fill-background stroke-foreground/70 group-hover:fill-muted/40"
            const titleTextClass = isPicked
              ? "fill-background"
              : isDisabled
                ? "fill-muted-foreground"
                : "fill-foreground"
            const subTextClass = isPicked
              ? "fill-background/80"
              : "fill-muted-foreground"

            return (
              <g
                key={slot.key}
                onClick={() => {
                  setSelectedCode(slot.template.roomCode)
                  if (selectionMode && !isDisabled) {
                    onToggleRoomCode?.(slot.template.roomCode, slot.template)
                  }
                }}
                className={
                  isDisabled
                    ? "cursor-not-allowed group"
                    : "cursor-pointer group"
                }
              >
                <rect
                  x={slot.x}
                  y={slot.y}
                  width={slot.w}
                  height={slot.h}
                  rx={isReception ? 8 : 0}
                  className={rectClass}
                  strokeWidth={isSelected || isPicked ? 3 : 1.75}
                  strokeDasharray={
                    isAllocated || previewOnly || selectionMode
                      ? undefined
                      : "5 3"
                  }
                />

                {slot.internalDividers?.map((dx) => (
                  <line
                    key={dx}
                    x1={dx}
                    y1={slot.y}
                    x2={dx}
                    y2={slot.y + slot.h}
                    className={
                      isPicked ? "stroke-background/35" : "stroke-border"
                    }
                    strokeWidth={1.25}
                  />
                ))}

                {slot.doors?.map((door, idx) =>
                  door.vertical ? (
                    <line
                      key={idx}
                      x1={door.x}
                      y1={door.y - 10}
                      x2={door.x}
                      y2={door.y + 10}
                      className="stroke-background"
                      strokeWidth={4}
                    />
                  ) : (
                    <line
                      key={idx}
                      x1={door.x - 10}
                      y1={door.y}
                      x2={door.x + 10}
                      y2={door.y}
                      className="stroke-background"
                      strokeWidth={4}
                    />
                  ),
                )}

                {isReception ? (
                  <>
                    <text
                      x={centerX}
                      y={centerY - 2}
                      textAnchor="middle"
                      className={`${titleTextClass} font-mono text-[12px] font-bold tracking-widest`}
                    >
                      RECEPTION ({slot.template.roomCode.split("-")[0]})
                    </text>
                    <text
                      x={centerX}
                      y={centerY + 13}
                      textAnchor="middle"
                      className={`${subTextClass} font-mono text-[9px]`}
                    >
                      {isDisabled
                        ? "ALREADY ON EVENT"
                        : isPicked
                          ? "✓ SELECTED FOR EVENT"
                          : selectionMode
                            ? "CLICK TO INCLUDE"
                            : room
                              ? `${room.allocatedCount}/${room.capacity} seats · ${crewCount} crew`
                              : "CENTRAL CORRIDOR / DESK"}
                    </text>
                  </>
                ) : (
                  <>
                    <text
                      x={centerX}
                      y={centerY - 12}
                      textAnchor="middle"
                      className={`${titleTextClass} font-mono text-[16px] font-bold`}
                    >
                      {slot.template.roomCode.replace(/^(3F|4F|5F)-/, "")}
                    </text>
                    <text
                      x={centerX}
                      y={centerY + 5}
                      textAnchor="middle"
                      className={`${subTextClass} font-mono text-[9px] font-semibold tracking-wide`}
                    >
                      {slot.template.subtitle}
                    </text>
                    <text
                      x={centerX}
                      y={centerY + 21}
                      textAnchor="middle"
                      className={`${titleTextClass} font-mono text-[10px]`}
                    >
                      {isDisabled
                        ? "Already Mapped"
                        : isPicked
                          ? `✓ Selected · ~${slot.template.defaultCapacity}`
                          : !selectionMode && room
                            ? `${room.allocatedCount}/${room.capacity} · ${room.status}`
                            : `Cap ~${slot.template.defaultCapacity}`}
                    </text>

                    {!selectionMode && room && (
                      <>
                        <rect
                          x={slot.x + 14}
                          y={slot.y + slot.h - 14}
                          width={Math.max(20, slot.w - 28)}
                          height={4}
                          rx={2}
                          className="fill-muted"
                        />
                        <rect
                          x={slot.x + 14}
                          y={slot.y + slot.h - 14}
                          width={Math.round(
                            (Math.max(20, slot.w - 28) * pct) / 100,
                          )}
                          height={4}
                          rx={2}
                          className="fill-foreground"
                        />
                      </>
                    )}
                  </>
                )}
              </g>
            )
          })}

          <g transform="translate(1078, 12)">
            <text
              x={0}
              y={4}
              textAnchor="middle"
              className="fill-muted-foreground font-mono text-[9px] font-bold"
            >
              N ↑
            </text>
          </g>
        </svg>
      </div>

      {selectionMode && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border/80 bg-muted/15 px-3 py-2">
          <span className="font-mono text-[11px] font-medium text-muted-foreground">
            Selected Rooms ({selectedRoomCodes?.length ?? 0}):
          </span>
          {!selectedRoomCodes || selectedRoomCodes.length === 0 ? (
            <span className="text-xs text-muted-foreground">
              Click any room on the floor plans above to include it in this event.
            </span>
          ) : (
            selectedRoomCodes.map((code) => {
              const tpl = slotTemplateByCode.get(code.trim().toUpperCase())
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    if (tpl) {
                      onToggleRoomCode?.(tpl.roomCode, tpl)
                    }
                  }}
                  title={
                    tpl
                      ? `${tpl.name} (${tpl.floorLabel}) — click to remove`
                      : "Click to remove"
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-foreground bg-foreground px-2 py-0.5 font-mono text-[11px] font-medium text-background transition-opacity hover:opacity-85"
                >
                  <span>{code}</span>
                  <X className="size-3" />
                </button>
              )
            })
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="font-mono text-xs">
              {activeSlot.template.roomCode}
            </Badge>
            <span className="text-sm font-semibold">
              {activeAllocatedRoom?.name ?? activeSlot.template.name}
            </span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {activeSlot.template.floorLabel}
            </Badge>
            {selectionMode ? (
              <Badge
                variant={isActivePicked ? "default" : "outline"}
                className="font-mono text-[10px]"
              >
                {isActiveDisabled
                  ? "Already Mapped"
                  : isActivePicked
                    ? "Selected for Event"
                    : `Default ~${activeSlot.template.defaultCapacity} seats`}
              </Badge>
            ) : activeAllocatedRoom ? (
              <Badge
                variant={
                  activeAllocatedRoom.status === "FULL"
                    ? "destructive"
                    : "secondary"
                }
                className="font-mono text-[10px]"
              >
                {activeAllocatedRoom.status} ·{" "}
                {activeAllocatedRoom.allocatedCount}/
                {activeAllocatedRoom.capacity} seats
              </Badge>
            ) : (
              <Badge variant="outline" className="font-mono text-[10px]">
                {previewOnly
                  ? `Campus Blueprint · Default ~${activeSlot.template.defaultCapacity} cap`
                  : "Not yet allocated to this event"}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <span>
              Zone:{" "}
              {(
                activeAllocatedRoom?.zoneKind ?? activeSlot.template.zoneKind
              ).replaceAll("_", " ")}
            </span>
            <span>·</span>
            <span>
              {(
                activeAllocatedRoom?.facilities ??
                activeSlot.template.facilities
              ).join(", ")}
            </span>
            {!selectionMode && activeAllocatedRoom && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-foreground">
                  <Users className="size-3" />
                  {activeCrew.length > 0
                    ? activeCrew.map((c) => c.name).join(", ")
                    : "No crew assigned yet"}
                </span>
              </>
            )}
          </div>
        </div>

        {selectionMode ? (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {isActiveDisabled ? (
              <Badge variant="secondary" className="font-mono text-[10px]">
                Already on Event
              </Badge>
            ) : isActivePicked ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={() =>
                  onToggleRoomCode?.(
                    activeSlot.template.roomCode,
                    activeSlot.template,
                  )
                }
              >
                <X className="size-3.5" />
                Remove {activeSlot.template.roomCode}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1 px-2.5 text-xs"
                onClick={() =>
                  onToggleRoomCode?.(
                    activeSlot.template.roomCode,
                    activeSlot.template,
                  )
                }
              >
                <Check className="size-3.5" />
                Select {activeSlot.template.roomCode}
              </Button>
            )}
          </div>
        ) : (
          !previewOnly &&
          canManage && (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {activeAllocatedRoom ? (
                <>
                  {onAdjustSeats && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 font-mono text-xs"
                        onClick={() => onAdjustSeats(activeAllocatedRoom, -10)}
                      >
                        -10 seats
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 font-mono text-xs"
                        onClick={() => onAdjustSeats(activeAllocatedRoom, 10)}
                      >
                        +10 seats
                      </Button>
                    </>
                  )}
                  {onEditRoom && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2.5 text-xs"
                      onClick={() => onEditRoom(activeAllocatedRoom)}
                    >
                      <Pencil className="size-3" />
                      Edit Room
                    </Button>
                  )}
                </>
              ) : (
                onAddFromSlot && (
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-xs"
                    onClick={() => onAddFromSlot(activeSlot.template)}
                  >
                    <Plus className="size-3.5" />
                    Allocate to Event
                  </Button>
                )
              )}
            </div>
          )
        )}
      </div>
    </div>
  )
}
