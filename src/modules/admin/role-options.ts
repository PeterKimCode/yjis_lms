import { UserRole } from "@prisma/client"
import { adminRoles } from "./scope-rules"

export function roleName(role: string) {
  return role.toLowerCase().split("_").map(word => word[0].toUpperCase() + word.slice(1)).join(" ")
}

export const selectableUserRoles = [
  UserRole.SUPER_ADMIN,
  UserRole.SCHOOL_ADMIN,
  UserRole.ACADEMIC_STAFF,
  UserRole.INSTRUCTOR,
  UserRole.STUDENT,
  UserRole.PARENT,
] as const

export function isSelectableUserRole(role: UserRole) {
  return (selectableUserRoles as readonly UserRole[]).includes(role)
}

export function getSelectableUserRoles({
  canManageAdminRoles,
}: {
  canManageAdminRoles: boolean
}) {
  return selectableUserRoles.filter(
    (role) =>
      canManageAdminRoles ||
      !adminRoles.includes(role)
  )
}
