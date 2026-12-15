"use server"

import { z } from "zod"
import { requireAuth } from "@/modules/auth/permissions"
import { workspaceScope } from "./scope"
import { findClasses, findPeople } from "./search"
import { calendarEvents } from "./calendar"
import { menuHits } from "./rules"
import { favoriteCount, recentCount, shortcutIds, shortcutKey } from "./shortcuts"
import type { WorkspaceCalendar, WorkspaceHit } from "./types"

const school = z.string().trim().max(128).optional()
const searchInput = z.object({ query: z.string().trim().min(1).max(100), organizationId: school })
const calendarInput = z.object({ month: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/).optional(), organizationId: school })

export async function searchWorkspace(query: string, organizationId?: string): Promise<WorkspaceHit[]> {
  const user = await requireAuth()
  const input = searchInput.safeParse({ query, organizationId })
  if (!input.success) return []
  const scope = await workspaceScope(user, input.data.organizationId, false)
  if (!scope) return []
  const [sections, people] = await Promise.all([
    findClasses(scope, input.data.query), findPeople(scope, input.data.query),
  ])
  return [...menuHits(user, input.data.query, scope.organizationId), ...sections, ...people]
}

export async function getWorkspaceCalendar(month?: string, organizationId?: string): Promise<WorkspaceCalendar> {
  const user = await requireAuth()
  const input = calendarInput.safeParse({ month, organizationId })
  const scope = input.success && await workspaceScope(user, input.data.organizationId, true)
  if (!scope) return { month: "", today: "", events: [], truncated: false }
  return calendarEvents(scope, month ?? scope.today.slice(0, 7))
}

// Browser storage isn't a permission grant. Rebuild every saved destination
// and label on the server and drop any removed or out-of-scope entries.
export async function workspaceShortcuts(keys: string[], organizationId?: string): Promise<WorkspaceHit[]> {
  const user = await requireAuth()
  const input = z.object({
    keys: z.array(z.string().max(180)).max(favoriteCount + recentCount), organizationId: school,
  }).safeParse({ keys, organizationId })
  if (!input.success) return []
  const scope = await workspaceScope(user, input.data.organizationId, false)
  if (!scope) return []
  const ids = shortcutIds(input.data.keys)
  const [sections, people] = await Promise.all([
    ids.classes.length ? findClasses(scope, ids.classes) : [],
    ids.people.length ? findPeople(scope, ids.people) : [],
  ])
  return [
    ...menuHits(user, "", scope.organizationId),
    ...[...sections, ...people].filter(hit => keys.includes(shortcutKey(hit.href))),
  ]
}
