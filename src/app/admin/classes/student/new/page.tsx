import { notFound } from "next/navigation"

import { getUserCreationOptions } from "@/modules/admin/quick-enrollment-data"
import { UserCreationForm } from "@/modules/admin/user-creation-form"
import { rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"
import { userListQuery } from "@/modules/admin/user-list-navigation"

export const metadata = { title: "New student" }

export default async function NewStudentPage({ searchParams }: { searchParams: Promise<RosterQuery> }) {
  const [options, query] = await Promise.all([getUserCreationOptions("classes"), searchParams])
  if (!options) notFound()
  return (
    <UserCreationForm
      options={options}
      navigation={rosterNavigation(query)}
      usersQuery={query.fromUsers === "1" ? userListQuery(query).toString() : undefined}
      initialOrganizationId={typeof query.organizationId === "string" ? query.organizationId : ""}
    />
  )
}
