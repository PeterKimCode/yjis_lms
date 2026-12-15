import { redirect } from "next/navigation"

import { getQuickStudentOptions } from "@/modules/admin/quick-enrollment-data"
import { QuickRosterStudent } from "@/modules/admin/quick-roster-student"
import { rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"

export const metadata = { title: "New student" }

export default async function EnrollNewStudentPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<RosterQuery>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const options = await getQuickStudentOptions(id)
  if (!options?.section) redirect("/admin/classes?unavailable=1")
  return <QuickRosterStudent key={id} options={options} navigation={rosterNavigation(query)} />
}
