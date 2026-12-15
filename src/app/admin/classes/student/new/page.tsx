import { notFound } from "next/navigation"

import { getQuickStudentOptions } from "@/modules/admin/quick-enrollment-data"
import { QuickRosterStudent } from "@/modules/admin/quick-roster-student"
import { rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"
import { userListQuery } from "@/modules/admin/user-list-navigation"

export const metadata = { title: "New student" }

export default async function NewStudentPage({ searchParams }: { searchParams: Promise<RosterQuery> }) {
  const [options, query] = await Promise.all([getQuickStudentOptions(), searchParams])
  if (!options) notFound()
  return (
    <QuickRosterStudent
      options={options}
      navigation={rosterNavigation(query)}
      usersQuery={query.fromUsers === "1" ? userListQuery(query).toString() : undefined}
      initialOrganizationId={typeof query.organizationId === "string" ? query.organizationId : ""}
    />
  )
}
