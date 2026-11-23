import "server-only"

import { getPrismaClient } from "@/lib/prisma"

import {
  PermissionError,
  requireAnyRole,
} from "@/modules/auth/permissions"
import {
  adminRoles,
  canAccessAdminScope,
  getAdminAssignments,
  hasSuperAdminRole,
} from "@/modules/admin/scope-rules"

type AdminUser = Awaited<ReturnType<typeof requireAdmin>>

export async function requireAdmin() {
  return requireAnyRole(adminRoles)
}

export function isSuperAdmin(user: AdminUser) {
  return hasSuperAdminRole(user.roleAssignments)
}

export function getOrganizationWhereForAdmin(user: AdminUser) {
  if (isSuperAdmin(user)) return {}

  return {
    id: {
      in: [...new Set(getAdminAssignments(user.roleAssignments).map((item) => item.organizationId))],
    },
  }
}

export function getCampusWhereForAdmin(user: AdminUser) {
  if (isSuperAdmin(user)) return {}

  return {
    OR: getAdminAssignments(user.roleAssignments).map((assignment) => ({
      organizationId: assignment.organizationId,
      ...(assignment.campusId ? { id: assignment.campusId } : {}),
    })),
  }
}

export function getScopedWhereForAdmin(user: AdminUser) {
  if (isSuperAdmin(user)) return {}

  return {
    OR: getAdminAssignments(user.roleAssignments).map((assignment) => ({
      organizationId: assignment.organizationId,
      ...(assignment.campusId ? { campusId: assignment.campusId } : {}),
    })),
  }
}

export const getAcademicYearWhereForAdmin = getScopedWhereForAdmin
export const getTermWhereForAdmin = getScopedWhereForAdmin
export const getGradeLevelWhereForAdmin = getScopedWhereForAdmin
export const getHomeroomWhereForAdmin = getScopedWhereForAdmin
export const getDepartmentWhereForAdmin = getScopedWhereForAdmin
export const getCourseWhereForAdmin = getScopedWhereForAdmin
export const getClassSectionWhereForAdmin = getScopedWhereForAdmin

export function getUserWhereForAdmin(user: AdminUser) {
  if (isSuperAdmin(user)) return {}

  const assignments = getAdminAssignments(user.roleAssignments)
  return {
    OR: assignments.map((assignment) => ({
      organizationId: assignment.organizationId,
      ...(assignment.campusId ? { OR: [
        {
          roleAssignments: {
            some: {
              organizationId: assignment.organizationId,
              campusId: assignment.campusId,
            },
          },
        },
        {
          studentProfile: {
            is: {
              campusId: assignment.campusId,
            },
          },
        },
        {
          instructorProfile: {
            is: {
              campusId: assignment.campusId,
            },
          },
        },
        {
          parentRelations: {
            some: {
              student: {
                studentProfile: {
                  campusId: assignment.campusId,
                },
              },
            },
          },
        },
      ] } : {}),
    })),
  }
}

export async function assertAdminScope(input: {
  organizationId: string
  campusId?: string | null
}) {
  const admin = await requireAdmin()
  if (!canAccessAdminScope(admin.roleAssignments, input)) throw new PermissionError()
  if (input.campusId && !await getPrismaClient().campus.count({
    where: { id: input.campusId, organizationId: input.organizationId },
  })) throw new PermissionError()
}
