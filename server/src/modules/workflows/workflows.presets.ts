import {
  EventAssetType,
  TaskPriority,
  WorkflowPhase,
} from "../../generated/prisma/client.js"

export interface WorkflowPresetTaskDef {
  key: string
  title: string
  description: string
  phase: WorkflowPhase
  priority: TaskPriority
  estimatedMinutes: number
  dependsOnKeys: string[]
}

export interface WorkflowPresetAssetDef {
  title: string
  assetType: EventAssetType
  versionLabel: string
  specs: string
  linkedTaskKey: string
}

export const WORKFLOW_PLAYBOOK_TASKS: WorkflowPresetTaskDef[] = [
  {
    key: "problem_set",
    title: "Lock Problem Statements, Tests & Validator",
    description:
      "Prepare Polygon statements, checker, constraints, and sample validation before freeze.",
    phase: WorkflowPhase.PRE_EVENT,
    priority: TaskPriority.CRITICAL,
    estimatedMinutes: 180,
    dependsOnKeys: [],
  },
  {
    key: "poster_form",
    title: "Design Poster & Open Registration Form",
    description:
      "Ship announcement artwork, Unstop/Google Form link, and Slack batch broadcast.",
    phase: WorkflowPhase.PRE_EVENT,
    priority: TaskPriority.HIGH,
    estimatedMinutes: 90,
    dependsOnKeys: [],
  },
  {
    key: "room_map",
    title: "Confirm NST Room Allocation & Seating Split",
    description:
      "Finalize room capacities and desk crew placement on Third–Fifth Floor blueprint.",
    phase: WorkflowPhase.PRE_EVENT,
    priority: TaskPriority.HIGH,
    estimatedMinutes: 60,
    dependsOnKeys: ["poster_form"],
  },
  {
    key: "print_kits",
    title: "Print Room Signage & Check-in Kits",
    description:
      "Promote approved print-ready signage and collect vendor prints before event evening.",
    phase: WorkflowPhase.DAY_BEFORE,
    priority: TaskPriority.HIGH,
    estimatedMinutes: 90,
    dependsOnKeys: ["poster_form", "room_map"],
  },
  {
    key: "store_stage",
    title: "Stage Extension Boards, Mics & HDMI Adapters",
    description:
      "Check out reusable hardware from Store Room under event custodian custody.",
    phase: WorkflowPhase.DAY_BEFORE,
    priority: TaskPriority.HIGH,
    estimatedMinutes: 45,
    dependsOnKeys: ["room_map"],
  },
  {
    key: "tech_rehearsal",
    title: "Run Judge Dry-Run & Lab Wi-Fi Verification",
    description:
      "Test judge portal, projector displays, and lab terminals in target lecture halls.",
    phase: WorkflowPhase.DAY_BEFORE,
    priority: TaskPriority.CRITICAL,
    estimatedMinutes: 60,
    dependsOnKeys: ["problem_set", "store_stage"],
  },
  {
    key: "desk_open",
    title: "Open Registration Desk & Hall Entry",
    description:
      "Activate registration corridors, distribute participant sheets, and begin entry.",
    phase: WorkflowPhase.EVENT_DAY,
    priority: TaskPriority.CRITICAL,
    estimatedMinutes: 45,
    dependsOnKeys: ["print_kits", "tech_rehearsal"],
  },
  {
    key: "post_editorial",
    title: "Publish Final Standings, Editorial & Store Return",
    description:
      "Lock official editorial doc, return borrowed hardware to Store Room, and wrap up.",
    phase: WorkflowPhase.POST_EVENT,
    priority: TaskPriority.MEDIUM,
    estimatedMinutes: 60,
    dependsOnKeys: ["desk_open"],
  },
]

export const WORKFLOW_PLAYBOOK_ASSETS: WorkflowPresetAssetDef[] = [
  {
    title: "Main Announcement Poster & Banners",
    assetType: EventAssetType.POSTER_DESIGN,
    versionLabel: "v1.0",
    specs: "1080x1350 Instagram + A3 campus noticeboard print",
    linkedTaskKey: "poster_form",
  },
  {
    title: "Contest Rulebook & Judging Criteria",
    assetType: EventAssetType.RULEBOOK,
    versionLabel: "v1.0",
    specs: "Official rules PDF — requires docs:approve_lock before release",
    linkedTaskKey: "problem_set",
  },
  {
    title: "Room Door Signage & Desk Wayfinding Pack",
    assetType: EventAssetType.BANNER_PRINT,
    versionLabel: "v1.0",
    specs: "A4 laminated room labels matching NST floor blueprint",
    linkedTaskKey: "print_kits",
  },
  {
    title: "Editorial & Official Solutions Pack",
    assetType: EventAssetType.EDITORIAL_SOLUTIONS,
    versionLabel: "v1.0",
    specs: "Post-contest writeups and Codeforces links",
    linkedTaskKey: "post_editorial",
  },
]
