import { redirect } from "next/navigation"

export default async function LegacyClassPage({ params, searchParams }: {
  params: Promise<{ classSectionId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ classSectionId }, query] = await Promise.all([params, searchParams])
  const forwarded = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") forwarded.append(key, value)
    else value?.forEach(item => forwarded.append(key, item))
  }
  redirect(`/admin/classes/${encodeURIComponent(classSectionId)}${forwarded.size ? `?${forwarded}` : ""}`)
}
