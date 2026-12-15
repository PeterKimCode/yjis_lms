import { schoolFilter } from "@/lib/school-workspace"
import { notFound } from "next/navigation"

import { getUserCreationOptions } from "@/modules/admin/quick-enrollment-data"
import { rosterNavigation } from "@/modules/admin/quick-roster-shared"
import { UserCreationForm } from "@/modules/admin/user-creation-form"
import { userListQuery, type UserListFilters } from "@/modules/admin/user-list-navigation"

export const metadata = { title: "Create user" }

export default async function CreateUserPage({ searchParams }: { searchParams: Promise<UserListFilters> }) {
  const [options, params] = await Promise.all([getUserCreationOptions("users"), searchParams])
  if (!options) notFound()
  const query = userListQuery(params)
  const focus = await schoolFilter()
  if (focus) query.set("organizationId",focus)
  return (
    <UserCreationForm
      options={options}
      navigation={rosterNavigation({})}
      usersQuery={query.toString()}
      initialOrganizationId={query.get("organizationId") ?? ""}
    />
  )
}
