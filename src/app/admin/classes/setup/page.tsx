import Link from "next/link"
import { notFound } from "next/navigation"

import { Button } from "@/components/ui/button"
import { ClassSectionForm } from "@/modules/admin/academic-management"
import { getAcademicSetupOptions } from "@/modules/admin/data"
import { RosterHeading, rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"

export const metadata = { title: "Create class" }

export default async function ClassSetupPage({ searchParams }: { searchParams: Promise<RosterQuery> }) {
  const [data, query] = await Promise.all([getAcademicSetupOptions(), searchParams])
  const subject = data.courses.find(item => item.id === query.subjectId)
  if (query.subjectId && (!subject || (query.organizationId && query.organizationId !== subject.organizationId))) {
    notFound()
  }
  const school = data.organizationOptions.find(item => item.id === (subject?.organizationId ?? query.organizationId))
  const navigation = rosterNavigation(query)
  const saveError = typeof query.saveError === "string" && query.saveError.slice(0, 300)

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] space-y-6 [overflow-wrap:anywhere]">
      <RosterHeading title="Create class" subtitle={school?.label ?? ""} href={navigation.classes} />
      {saveError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{saveError}</p>}
      {data.courses.length ? (
        <ClassSectionForm
          key={subject?.id ?? school?.id ?? "new"}
          data={data}
          initialOrganizationId={school?.id}
          initialCourseId={subject?.id}
        />
      ) : <p>No subjects available. Add a subject to create a class.</p>}
      <Button asChild variant="outline">
        <Link href={`/admin/classes/subjects/new${navigation.query}`}>Add subject</Link>
      </Button>
    </div>
  )
}
