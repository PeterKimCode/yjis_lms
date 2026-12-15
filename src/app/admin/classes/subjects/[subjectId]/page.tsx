import Link from "next/link"
import { notFound } from "next/navigation"

import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { getCourseWhereForAdmin, getDepartmentWhereForAdmin } from "@/modules/admin/access"
import { ClassRemoval } from "@/modules/admin/class-removal"
import { CourseForm } from "@/modules/admin/course-form"
import { getAdminData } from "@/modules/admin/data"
import { RosterHeading, rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"
import { canAccessAdminScope } from "@/modules/admin/scope-rules"

type Props = {
  params: Promise<{ subjectId: string }>
  searchParams: Promise<RosterQuery>
}

export async function generateMetadata({ params }: Props) {
  return { title: (await params).subjectId === "new" ? "Add subject" : "Subject settings" }
}

export default async function SubjectPage({ params, searchParams }: Props) {
  const { subjectId } = await params
  const [query, data] = await Promise.all([searchParams, getAdminData(subjectId === "new" ? "list" : "detail")])
  const db = getPrismaClient()
  const [course, departments] = await Promise.all([
    subjectId === "new" ? null : db.course.findFirst({
      where: { id: subjectId, ...getCourseWhereForAdmin(data.user) },
      select: {
        id: true, organizationId: true, campusId: true, departmentId: true, code: true,
        title: true, description: true, credits: true, defaultDeliveryMode: true,
        department: { select: { id: true, name: true, organizationId: true, campusId: true } },
      },
    }),
    db.department.findMany({
      where: data.focus ? { organizationId: data.focus } : getDepartmentWhereForAdmin(data.user),
      select: { id: true, name: true, organizationId: true, campusId: true },
      orderBy: { name: "asc" },
    }),
  ])
  if (!course && subjectId !== "new") notFound()

  // Preserve an existing school-wide department on a campus subject.
  const linked = course?.department
  if (linked && !linked.campusId && linked.organizationId === course.organizationId &&
      !departments.some(item => item.id === linked.id)) {
    departments.push(linked)
  }
  const initialSchool = data.organizationOptions.find(item => item.id === query.organizationId)
  const createPath = data.isSuperAdmin ? "/admin/classes/new" : "/admin/classes/setup"
  const createQuery = course && new URLSearchParams({ organizationId: course.organizationId, subjectId: course.id })

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] space-y-6 [overflow-wrap:anywhere]">
      <RosterHeading
        title={course ? "Subject settings" : "Add subject"}
        subtitle={course?.title ?? initialSchool?.label ?? ""}
        href={rosterNavigation(query).classes}
      />
      {course && query.created === "1" && (
        <p role="status" className="rounded-lg bg-emerald-50 p-4 text-emerald-900">Subject created.</p>
      )}
      <CourseForm
        key={course?.id ?? initialSchool?.id ?? "new"}
        initialOrganizationId={initialSchool?.id}
        data={{
          organizationOptions: data.organizationOptions.map(option => ({
            ...option,
            allowSchoolWide: canAccessAdminScope(data.user.roleAssignments, { organizationId: option.id, campusId: null }),
          })),
          campusOptions: data.campusOptions,
          departmentOptions: departments.map(({ id, name, organizationId, campusId }) => ({
            id, label: name, organizationId, campusId,
          })),
        }}
        course={course ? {
          id: course.id, organizationId: course.organizationId, campusId: course.campusId,
          departmentId: course.departmentId, code: course.code, title: course.title,
          description: course.description, credits: course.credits?.toString() ?? "",
          defaultDeliveryMode: course.defaultDeliveryMode,
        } : undefined}
      />
      {course && (
        <>
          <Button asChild variant="outline">
            <Link href={`${createPath}?${createQuery}`}>Create class</Link>
          </Button>
          <ClassRemoval entity="course" id={course.id} name={course.title} admin={data.user} />
        </>
      )}
    </div>
  )
}
