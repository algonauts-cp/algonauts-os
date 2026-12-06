import { type FinanceCategory, type ReimbursementStatus } from "@/lib/api"

export const FINANCE_CATEGORY_OPTIONS: Array<{
  value: FinanceCategory
  label: string
}> = [
  { value: "SPONSORSHIP", label: "Sponsorship / Grant" },
  { value: "COLLEGE_ALLOCATION", label: "College Allocation" },
  { value: "REGISTRATION_FEE", label: "Registration Fee" },
  { value: "EVENT_SUPPLIES", label: "Event Supplies" },
  { value: "PRINTING", label: "Printing & Signage" },
  { value: "MERCHANDISE", label: "Merchandise / Swag" },
  { value: "PRIZES", label: "Contest Prizes" },
  { value: "SOFTWARE_INFRA", label: "Software / Cloud" },
  { value: "TRAVEL", label: "Travel & Logistics" },
  { value: "REFRESHMENTS", label: "Refreshments" },
  { value: "OTHER", label: "Other" },
]

export const EXPENSE_CLAIM_CATEGORY_OPTIONS = FINANCE_CATEGORY_OPTIONS.filter(
  (c) => c.value !== "SPONSORSHIP" && c.value !== "COLLEGE_ALLOCATION",
)

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`
}

export function getClaimStatusBadgeVariant(
  status: ReimbursementStatus,
): "emerald" | "indigo" | "amber" | "destructive" | "outline" {
  if (status === "REIMBURSED") return "emerald"
  if (status === "APPROVED") return "indigo"
  if (status === "REJECTED") return "destructive"
  return "amber"
}
