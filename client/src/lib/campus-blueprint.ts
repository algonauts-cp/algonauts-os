import type { RoomZoneKind } from "@/lib/api"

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
