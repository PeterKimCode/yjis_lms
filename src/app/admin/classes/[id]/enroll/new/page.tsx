import { redirect } from "next/navigation"

import { getUserCreationOptions } from "@/modules/admin/quick-enrollment-data"
import { UserCreationForm } from "@/modules/admin/user-creation-form"
import { rosterNavigation, type RosterQuery } from "@/modules/admin/quick-roster-shared"

export const metadata = { title: "New student" }

export default async function EnrollNewStudentPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<RosterQuery>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const options = await getUserCreationOptions("classes", id)
  if (!options?.section) redirect("/admin/classes?unavailable=1")
  return <UserCreationForm key={id} options={options} navigation={rosterNavigation(query)} />
}
