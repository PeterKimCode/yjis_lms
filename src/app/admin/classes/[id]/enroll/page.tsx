import { redirect } from "next/navigation"

import { getQuickEnrollment } from "@/modules/admin/quick-enrollment-data"
import { QuickRoster } from "@/modules/admin/quick-roster"
import { rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"

export const metadata = { title: "Enroll students" }

export default async function EnrollStudentsPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<RosterQuery>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const tab = query.tab === "enrolled" ? "enrolled" : "available"
  const data = await getQuickEnrollment(id, { tab })
  if (!data) redirect("/admin/classes?unavailable=1")
  return <QuickRoster key={id} initialData={data} initialTab={tab} navigation={rosterNavigation(query)} />
}
