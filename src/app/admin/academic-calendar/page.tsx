import { redirect } from "next/navigation"

import { schoolFilter } from "@/lib/school-workspace"
import { getPrismaClient } from "@/lib/prisma"
import {
  getCampusWhereForAdmin, getOrganizationWhereForAdmin, getScopedWhereForAdmin,
  isSuperAdmin, requireAdmin,
} from "@/modules/admin/access"
import { canAccessAdminScope } from "@/modules/admin/scope-rules"
import { AcademicCalendar } from "./calendar"

export const metadata = { title: "Academic Calendar" }

export default async function CalendarPage() {
  const user = await requireAdmin()
  if (!isSuperAdmin(user) && user.roleAssignments.some(a => a.role === "SCHOOL_ADMIN")) {
    redirect("/admin/users")
  }
  const db = getPrismaClient()
  const filter = await schoolFilter()
  const scope = {AND:[getScopedWhereForAdmin(user),filter?{organizationId:filter}:{}]}
  const select = {
    id: true, organizationId: true, campusId: true, name: true,
    startsAt: true, endsAt: true, isActive: true,
  } as const
  const [schools, years, terms] = await Promise.all([
    db.organization.findMany({
      where: filter ? {id:filter} : getOrganizationWhereForAdmin(user),
      select: {
        id: true, name: true,
        campuses: {
          where: getCampusWhereForAdmin(user), select: { id: true, name: true }, orderBy: { name: "asc" },
        },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    db.academicYear.findMany({
      // A campus term may use a school-wide year. In that case show the parent
      // year for context, while leaving it read-only for campus staff.
      where: isSuperAdmin(user) ? scope : {
        OR: [scope, {
          campusId: null, organization: getOrganizationWhereForAdmin(user), terms: { some: scope },
        }],
      },
      select,
      orderBy: [{ startsAt: "desc" }, { organization: { name: "asc" } }, { name: "asc" }],
    }),
    db.term.findMany({
      where: scope,
      select: { ...select, academicYearId: true, sequence: true },
      orderBy: [{ sequence: "asc" }, { startsAt: "asc" }, { name: "asc" }],
    }),
  ])
  return <AcademicCalendar
    schools={schools.map(school => ({
      ...school,
      schoolWide: canAccessAdminScope(user.roleAssignments, { organizationId: school.id, campusId: null }),
    }))}
    years={years.map(year => ({ ...year, writable: canAccessAdminScope(user.roleAssignments, year) }))}
    terms={terms}
  />
}
