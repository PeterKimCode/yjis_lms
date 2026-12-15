import Link from "next/link"
import { schoolFilter } from "@/lib/school-workspace"
import { redirect } from "next/navigation"
import { List } from "lucide-react"

import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { isSuperAdmin, requireAdmin } from "@/modules/admin/access"
import { QuickClassForm } from "@/modules/admin/quick-class-create-form"
import { getClassSetup } from "@/modules/admin/quick-class-create-data"
import { campusOptions } from "@/modules/admin/quick-class-create-rules"
import { rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"

export const metadata = { title: "Create class" }

export default async function NewClassPage({ searchParams }: {
  searchParams: Promise<RosterQuery>
}) {
  const admin = await requireAdmin()
  if (!isSuperAdmin(admin)) redirect("/admin/classes")
  const params = await searchParams
  const db = getPrismaClient()
  const focus = await schoolFilter()
  const schools = await db.organization.findMany({
    where: { isActive: true, id:focus },
    select: { id: true, name: true, slug: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  })
  const school = schools.find(item => item.id === (focus || params.organizationId || admin.organizationId)) ??
    (!params.organizationId ? schools[0] : null)
  const [setup, source] = await Promise.all([
    school && getClassSetup(db, school.id),
    school && typeof params.copy === "string" && params.copy ? db.classSection.findFirst({
      where: { id: params.copy, organizationId: school.id },
      select: {
        id: true, name: true, campusId: true, academicYearId: true, termId: true,
        courseId: true, deliveryMode: true, capacity: true,
        instructors: {
          where: { organizationId: school.id },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          select: { instructorId: true },
          take: 1,
        },
      },
    }) : null,
  ])
  const subject = setup?.courses.find(item => item.id === (source?.courseId ?? params.subjectId))
  const campusId = source ? source.campusId : subject?.campusId
  if ((params.copy && !source) || ((params.copy || params.subjectId) && !subject)
    || (campusId && !setup?.campuses.some(item => item.id === campusId))
    || (subject?.campusId && subject.campusId !== campusId)) {
    redirect("/admin/classes?unavailable=1")
  }
  const choices = source && setup ? campusOptions(setup, source.campusId) : null
  const yearId = source?.academicYearId ?? (typeof params.yearId === "string" ? params.yearId : undefined)
  const termId = source ? source.termId ?? "" : typeof params.termId === "string" ? params.termId : undefined
  const year = setup?.academicYears.find(item => yearId ? item.id === yearId : item.terms.some(t => t.id === termId))
  const term = year?.terms.find(item => item.id === termId)
  const initialCampus = subject ? campusId ?? "all"
    : typeof params.campusId === "string" ? params.campusId
    : year ? term?.campusId ?? year.campusId ?? "all" : undefined
  const copy = source && choices ? {
    id: source.id,
    name: source.name,
    capacity: source.capacity,
    mode: source.deliveryMode,
    instructorId: choices.instructors.find(item => item.id === source.instructors[0]?.instructorId)?.id ?? "",
  } : undefined
  const navigation = rosterNavigation(params)
  const detailedQuery = new URLSearchParams(navigation.query)
  if (school) detailedQuery.set("organizationId", school.id)
  if (subject) detailedQuery.set("subjectId", subject.id)

  return (
    <div className="mx-auto w-full max-w-[1000px]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <h1 className="text-2xl font-bold sm:text-3xl">{copy ? "Copy class" : "Create class"}</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="px-3 max-sm:text-sm">
            <Link href={`/admin/classes/setup?${detailedQuery}`}>Detailed form</Link>
          </Button>
          <Button asChild variant="outline" className="px-3 max-sm:text-sm">
            <Link href={navigation.classes}><List aria-hidden />All classes</Link>
          </Button>
        </div>
      </div>
      {setup ? (
        <QuickClassForm
          key={JSON.stringify([setup.id, params.copy, subject?.id, initialCampus, yearId, termId])}
          setup={setup}
          schools={schools}
          initialCampus={initialCampus}
          initialYearId={yearId}
          initialTermId={termId}
          initialSubject={subject}
          copy={copy}
          cancelHref={source ? `/admin/classes/${source.id}${navigation.query}` : navigation.classes}
        />
      ) : (
        <p role="alert">
          No active school selected.{" "}
          <Link className="underline" href={schools.length ? "/admin/classes/new" : "/admin/organizations"}>
            {schools.length ? "Choose a school" : "Manage schools"}
          </Link>
        </p>
      )}
    </div>
  )
}
