const filterKeys = ["q", "organizationId", "role", "status", "sort", "dir"] as const

export type UserListFilters = Partial<Record<(typeof filterKeys)[number], string | string[]>>

// Only copy list filters. Return paths and mutation banners are never taken from the URL.
export function userListQuery(filters: UserListFilters) {
  const query = new URLSearchParams()
  for (const key of filterKeys) {
    const value = filters[key]
    if (typeof value === "string" && value.trim()) query.set(key, value.trim())
  }
  return query
}

export function usersReturnHref(filters: UserListFilters, userId: string) {
  const query = userListQuery(filters)
  query.set("focusUser", userId)
  return `/admin/users?${query}`
}
