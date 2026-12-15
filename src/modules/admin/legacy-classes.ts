import { redirect } from "next/navigation"

// Preserve bookmarks, search filters and action feedback from the previous lists.
export function redirectClassList(values: Record<string, string | string[] | undefined>, subjects = false): never {
  const query = new URLSearchParams()
  if (subjects) query.set("filter", "subjects")
  for (const key of ["q", "organizationId", "page", "deleted", "deleteError", "deleteRequested",
    "requestError", "reviewed", "reviewError", "saveError"]) {
    const value = values[key]
    if (typeof value === "string" && value) query.set(key, value)
  }
  redirect(`/admin/classes${query.size ? `?${query}` : ""}`)
}
