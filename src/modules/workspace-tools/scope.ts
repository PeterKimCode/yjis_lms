import "server-only"

import type { Prisma } from "@prisma/client"
import { getPrismaClient } from "@/lib/prisma"
import { getClassSectionWhereForAdmin, getOrganizationWhereForAdmin } from "@/modules/admin/access"
import { schoolTime } from "@/modules/attendance/school-rules"
import { getPostLoginPath } from "@/modules/auth/roles"
import { learnerScope, teachingScope, type Viewer } from "./rules"

export type WorkspaceScope = NonNullable<Awaited<ReturnType<typeof workspaceScope>>>

export async function workspaceScope(user: Viewer, requestedSchool: string | undefined, calendar: boolean) {
  const home = getPostLoginPath(user.roleAssignments)
  if (home === "/") return null

  // Selected school only narrows an existing admin scope. Visiting students and
  // parents use real class enrollments, including those outside their own school.
  const organizationId = home === "/admin" && requestedSchool ? requestedSchool : undefined
  const school = await getPrismaClient().organization.findFirst({
    where: {
      id: organizationId ?? user.organizationId, isActive: true,
      ...(organizationId && { AND: [getOrganizationWhereForAdmin(user)] }),
    },
    select: { timezone: true },
  })
  if (!school) return null
  const roster = learnerScope(user, home, calendar)
  const classes: Prisma.ClassSectionWhereInput = {
    organization: { isActive: true },
    ...(organizationId && { organizationId }),
    AND: [home === "/admin" ? getClassSectionWhereForAdmin(user)
      : home === "/instructor" ? teachingScope(user) : { enrollments: { some: roster } }],
  }
  return { user, home, organizationId, classes, roster, today: schoolTime(new Date(), school.timezone).date } as const
}

export function linkedChildren(scope: WorkspaceScope) {
  return { enrollments: {
    where: scope.home === "/parent" ? scope.roster : { OR: [] },
    select: { student: { select: { id: true, name: true } } },
    orderBy: { studentId: "asc" as const },
  } }
}
