import { redirect } from "next/navigation"

import { getPrismaClient } from "@/lib/prisma"
import { isSuperAdmin, requireAdmin } from "@/modules/admin/access"
import { QuickClassList } from "@/modules/admin/quick-class-list"
import {
  getQuickClassWhere, getQuickSchools, hasQuickInstructor, quickClassSelect, toQuickClass,
} from "@/modules/admin/quick-enrollment-data"

export const metadata = { title: "Classes" }

export default async function ClassesPage() {
  const admin = await requireAdmin()
  const superAdmin = isSuperAdmin(admin)
  if (!superAdmin && !admin.roleAssignments.some(a => a.role === "SCHOOL_ADMIN")) {
    redirect("/admin/class-sections")
  }
  // The list and the enrollment form share the same eligibility and scope.
  // Only send the directory information used by the immediate search.
  const [schools, rows] = await Promise.all([
    getQuickSchools(admin),
    getPrismaClient().classSection.findMany({
      where: getQuickClassWhere(admin),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        ...quickClassSelect,
        course: { select: { title: true, department: { select: { name: true } } } },
      },
    }),
  ])

  return <QuickClassList
    superAdmin={superAdmin}
    schools={schools.map(({ id, name }) => ({ id, name }))}
    classes={rows.filter(hasQuickInstructor).map(row => ({
      ...toQuickClass(row),
      course: row.course.title,
      department: row.course.department?.name,
    }))}
  />
}
