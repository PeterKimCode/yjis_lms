import { redirect } from "next/navigation"

export default async function LegacyCalendarPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const query = new URLSearchParams()
  for (const key of ["q", "organizationId", "yearId", "deleted", "deleteError"]) {
    const value = params[key]
    if (typeof value === "string" && value) query.set(key, value)
  }
  redirect(`/admin/academic-calendar${query.size ? `?${query}` : ""}`)
}
