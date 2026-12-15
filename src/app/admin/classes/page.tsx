import { schoolFilter } from "@/lib/school-workspace"
import { getPrismaClient } from "@/lib/prisma"
import {
  getClassSectionWhereForAdmin, getCourseWhereForAdmin, getOrganizationWhereForAdmin,
  isSuperAdmin, requireAdmin,
} from "@/modules/admin/access"
import { ClassNotices } from "@/modules/admin/class-removal"
import { QuickClassList } from "@/modules/admin/quick-class-list"
import { quickClassSelect, toQuickClass } from "@/modules/admin/quick-enrollment-data"
import { canReview } from "@/modules/catalog/rules"

export const metadata = { title: "Classes" }

export default async function ClassesPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const admin = await requireAdmin()
  const db = getPrismaClient()
  // Management includes closed and unstaffed classes. Only a subset can use quick enrollment.
  const focus = await schoolFilter()
  const scope = focus ? {organizationId:focus} : getClassSectionWhereForAdmin(admin)
  const [schools, rows, subjects, query] = await Promise.all([
    db.organization.findMany({
      where: focus ? {id:focus} : getOrganizationWhereForAdmin(admin),
      select: { id: true, name: true, isActive: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    db.classSection.findMany({
      where: scope,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        ...quickClassSelect,
        organization: { select: { name: true, isActive: true } },
        campus: { select: { name: true, isActive: true } },
        course: { select: { id: true, title: true, code: true, credits: true, department: { select: { name: true } } } },
        deliveryMode: true, endsAt: true, termId: true,
        instructors: { ...quickClassSelect.instructors, where: {} },
      },
    }),
    db.course.findMany({
      where: focus ? {organizationId:focus} : getCourseWhereForAdmin(admin),
      select: {
        id: true, title: true, code: true, organizationId: true, credits: true, defaultDeliveryMode: true,
        organization: { select: { name: true } }, campus: { select: { name: true } },
        description: true, department: { select: { name: true } },
      },
      orderBy: [{ title: "asc" }, { id: "asc" }],
    }),
    searchParams,
  ])
  const counts = new Map<string, number>()
  const now = new Date()
  const classes = rows.map(row => {
    counts.set(row.course.id, (counts.get(row.course.id) ?? 0) + 1)
    const active = row.instructors.filter(a => a.instructor.isActive)
    const item = toQuickClass({ ...row, instructors: active })
    const ended = !!row.endsAt && row.endsAt <= now
    const inactive = !row.organization.isActive || row.campus?.isActive === false
    const status = ended ? "Ended" : inactive ? "Inactive" : !row.instructors.length ? "Unassigned" :
      !item.instructor ? "Check instructor" : ""
    return {
      ...item, status, missingTerm: !row.termId,
      instructor: row.instructors.map(a => a.instructor.name).join(", "),
      quickEnroll: !status && canReview(admin.roleAssignments, row),
      subject: row.course.title, code: row.course.code, sectionCode: row.sectionCode,
      department: row.course.department?.name, credits: row.course.credits?.toString(), mode: row.deliveryMode,
    }
  })
  const superAdmin = isSuperAdmin(admin)
  const createdSchool = superAdmin && query.created ? rows.find(c => c.id === query.created)?.organizationId : undefined
  const selectedId = focus ?? createdSchool ?? (typeof query.organizationId === "string" ? query.organizationId : undefined)
  const withinSchool = (item: { organizationId: string }) => !selectedId || item.organizationId === selectedId
  return (
    <QuickClassList
      superAdmin={superAdmin}
      canRegister={superAdmin || admin.roleAssignments.some(a => a.role === "SCHOOL_ADMIN")}
      schools={schools}
      classes={classes}
      subjects={subjects.map(s => ({
        id: s.id, name: s.title, organizationId: s.organizationId, organizationName: s.organization.name,
        campusName: s.campus?.name ?? "Organization-wide", code: s.code,
        department: s.department?.name, description: s.description,
        credits: s.credits?.toString(), mode: s.defaultDeliveryMode, count: counts.get(s.id) ?? 0,
      }))}
    >
      <ClassNotices query={query} superAdmin={superAdmin} organizationId={selectedId}
        classIds={rows.filter(withinSchool).map(c => c.id)} subjectIds={subjects.filter(withinSchool).map(s => s.id)} />
    </QuickClassList>
  )
}
