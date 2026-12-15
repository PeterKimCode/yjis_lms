import Link from "next/link"
import { notFound } from "next/navigation"
import { Copy, List, Settings2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { getCourseWhereForAdmin } from "@/modules/admin/access"
import {
  ClassSectionForm,
  EnrollmentManagement,
  InstructorManagement,
} from "@/modules/admin/academic-management"
import { ClassRemoval } from "@/modules/admin/class-removal"
import { AdminPageHeader, FormCard } from "@/modules/admin/components"
import { getClassSectionDetailForAdmin } from "@/modules/admin/data"
import { rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"
import { RecruitmentSettings } from "@/modules/catalog/recruitment-settings"

export const metadata = { title: "Class details" }

export default async function ClassDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<RosterQuery>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const saveError = typeof query.saveError === "string" ? query.saveError.slice(0, 300) : null
  const data = await getClassSectionDetailForAdmin(id)

  if (!data) {
    notFound()
  }

  const { classSection } = data
  const navigation = rosterNavigation(query)
  const enrolled = classSection.enrollments.filter(item => item.status === "ENROLLED").length
  // A shared subject may be visible in a campus class without being editable there.
  const editable = await getPrismaClient().course.findFirst({
    where: { id: classSection.courseId, ...getCourseWhereForAdmin(data.user) },
    select: { id: true },
  })
  const canCopy = data.isSuperAdmin && classSection.organization.isActive && classSection.campus?.isActive !== false
  const copyQuery = new URLSearchParams(navigation.query)
  copyQuery.set("organizationId", classSection.organizationId)
  copyQuery.set("copy", id)

  return (
    <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <AdminPageHeader
          title={classSection.name}
          description="Manage class details, instructors, and enrollments."
        />
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={navigation.classes}><List aria-hidden />Classes</Link>
          </Button>
          {editable && <Button asChild variant="outline">
            <Link href={`/admin/classes/subjects/${editable.id}${navigation.query}`}><Settings2 aria-hidden />Subject settings</Link>
          </Button>}
          {canCopy && <Button asChild variant="outline">
            <Link href={`/admin/classes/new?${copyQuery}`}><Copy aria-hidden />Copy class</Link>
          </Button>}
        </div>
      </header>

      {saveError ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{saveError}</p> : null}

      <FormCard title="Class summary">
        <dl className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
          <SummaryItem label="School" value={classSection.organization.name} />
          <SummaryItem label="Subject" value={classSection.course.title} />
          <SummaryItem
            label="Department"
            value={data.departments.find(item => item.id === classSection.course.departmentId)?.name ?? "-"}
          />
          <SummaryItem label="Term" value={classSection.term?.name ?? "-"} />
          <SummaryItem
            label="Campus"
            value={classSection.campus?.name ?? "Organization-wide"}
          />
          <SummaryItem
            label="Academic year"
            value={
              data.academicYears.find(
                (year) => year.id === classSection.academicYearId
              )?.name ?? "-"
            }
          />
          <SummaryItem label="Mode" value={classSection.deliveryMode} />
          <SummaryItem
            label="Credit"
            value={classSection.course.credits?.toString() ?? "-"}
          />
          <SummaryItem
            label="Capacity"
            value={classSection.capacity?.toString() ?? "Unlimited"}
          />
          <SummaryItem
            label="Grade level"
            value={
              data.editor.gradeLevelOptions.find(
                (gradeLevel) => gradeLevel.id === classSection.gradeLevelId
              )?.label ?? "-"
            }
          />
          <SummaryItem
            label="Homeroom"
            value={
              data.editor.homeroomOptions.find(
                (homeroom) => homeroom.id === classSection.homeroomId
              )?.label ?? "-"
            }
          />
          <SummaryItem label="Enrolled students" value={String(enrolled)} />
          {enrolled !== classSection._count.enrollments &&
            <SummaryItem label="All enrollment records" value={String(classSection._count.enrollments)} />}
        </dl>
      </FormCard>

      <RecruitmentSettings classSectionId={classSection.id} />
      <ClassSectionForm data={data.editor} section={classSection} />
      <InstructorManagement data={data} section={classSection} />
      <section id="class-roster" aria-label="Class roster" className="scroll-mt-20 space-y-3">
        {query.enrollmentSaved === "1" && !saveError && <p role="status" className="rounded-md bg-emerald-50 p-3 text-emerald-900">Enrollment saved.</p>}
        <EnrollmentManagement data={data} section={classSection} listQuery={navigation.query} />
      </section>
      <ClassRemoval id={classSection.id} name={classSection.name} admin={data.user} />
    </div>
  )
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase text-muted-foreground">
        {label}
      </dt>
      <dd className="font-medium">
        {value}
      </dd>
    </div>
  )
}
