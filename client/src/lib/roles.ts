import { type BaseRole } from "@/lib/api"

export function formatRoleLabel(role: BaseRole): string {
  switch (role) {
    case "SUPER_ADMIN":
      return "Super Admin"
    case "PRESIDENT":
      return "President"
    case "COORDINATOR":
      return "Coordinator"
    case "MEMBER":
      return "Member"
  }
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return "A"
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase()
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}
