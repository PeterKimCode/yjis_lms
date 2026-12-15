import { redirect } from "next/navigation"

export default async function ClassesPage({ searchParams }: PageProps<"/instructor/classes">) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.set(key, value)
    else value?.forEach(item => params.append(key, item))
  }
  redirect(`/instructor${params.size ? `?${params}` : ""}#classes`)
}
