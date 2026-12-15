import "server-only"

import { getPrismaClient } from "@/lib/prisma"
import { getScopedWhereForAdmin } from "@/modules/admin/access"
import { schoolScopeKey } from "@/modules/attendance/school-rules"
import {
  effectiveSchoolSchedule, getSchoolAttendanceScopes, studentCampus,
} from "@/modules/attendance/school-data"
import { eventClock, eventLink, monthWindow, schoolOnly, sectionUrl } from "./rules"
import { linkedChildren, type WorkspaceScope } from "./scope"
import type { WorkspaceCalendar, WorkspaceEvent } from "./types"

type Event = Omit<WorkspaceEvent, "day" | "time" | "edge">
type Boundary = [WorkspaceEvent["edge"], Date | null]
const organization = { select: { name: true, timezone: true } } as const
const campus = { select: { name: true } } as const

// Never expose the full enrollment list. On the family calendar, the child
// selecting the route is constrained by BOTH the parent and the class.
type SectionEvent = {
  id: string
  title: string | null
  organizationId: string
  classSection: {
    id: string
    name: string
    organizationId: string
    organization: { name: string; timezone: string }
    enrollments?: { student: { id: string; name: string } }[]
  }
}

export async function calendarEvents(scope: WorkspaceScope, month: string): Promise<WorkspaceCalendar> {
  const db = getPrismaClient()
  const { classes, home, user, organizationId, today } = scope
  const range = monthWindow(month)
  const periods = home === "/admin"
    ? { ...getScopedWhereForAdmin(user), ...(organizationId && { organizationId }), organization: { isActive: true } }
    : { classSections: { some: classes }, organization: { isActive: true } }
  const periodWhere = { AND: [periods, { OR: [{ startsAt: range }, { endsAt: range }] }] }
  const periodFields = { id: true, organizationId: true, name: true, campus, organization, startsAt: true, endsAt: true }
  const classSection = { select: {
    id: true, name: true, organizationId: true, organization, ...linkedChildren(scope),
  } }
  const fields = { id: true, title: true, organizationId: true, classSection }
  // Bound work for global admin queries. Signal overflow explicitly to the UI.
  const limit = 500
  const cap = { take: limit + 1, orderBy: { id: "asc" } } as const
  const [lessons, sessions, assignments, exams, terms, years, events] = await Promise.all([
    db.lesson.findMany({
      where: { classSection: classes, isPublished: true, OR: [{ availableFrom: range }, { availableUntil: range }] },
      select: { ...fields, availableFrom: true, availableUntil: true }, ...cap,
    }),
    db.classSession.findMany({
      where: { classSection: classes, OR: [{ startsAt: range }, { endsAt: range }] },
      select: { ...fields, startsAt: true, endsAt: true }, ...cap,
    }),
    db.assignment.findMany({
      where: { classSection: classes, dueAt: range }, select: { ...fields, dueAt: true }, ...cap,
    }),
    // Quiz is the canonical source for Exams / Quiz. A companion Exam row
    // is legacy metadata without its own publication state.
    db.quiz.findMany({
      where: { classSection: classes, isPublished: true, archivedAt: null, OR: [{ opensAt: range }, { closesAt: range }] },
      select: { ...fields, opensAt: true, closesAt: true }, ...cap,
    }),
    db.term.findMany({ where: periodWhere, select: { ...periodFields, academicYearId: true }, ...cap }),
    db.academicYear.findMany({ where: periodWhere, select: periodFields, ...cap }),
    schoolClosures(scope, month),
  ])
  const truncated = [lessons, sessions, assignments, exams, terms, years].some(rows => rows.length > limit)
  function push(item: Event, dates: Boundary[]) {
    for (const [edge, date] of dates) {
      if (!date) continue
      const clock = eventClock(date, item.timeZone, item.kind === "school")
      if (clock.day.slice(0, 7) !== month) continue
      events.push({ ...item, ...clock, edge, id: item.id + ":" + edge })
    }
  }
  function add(kind: WorkspaceEvent["kind"], row: SectionEvent, ...dates: Boundary[]) {
    const section = row.classSection
    if (section.organizationId !== row.organizationId) return
    const children = home === "/parent" ? (section.enrollments ?? []).map(link => link.student) : [undefined]
    for (const child of children) {
      const href = eventLink(home, sectionUrl(home, section.id, child?.id), kind, row.id)
      push({
        id: [kind, row.id, child?.id].filter(Boolean).join(":"), kind, href,
        title: row.title || section.name, timeZone: section.organization.timezone,
        subtitle: [child?.name, row.title && section.name, section.organization.name].filter(Boolean).join(" / "),
      }, dates)
    }
  }
  for (const row of lessons.slice(0, limit)) add("lesson", row, ["start", row.availableFrom], ["end", row.availableUntil])
  for (const row of sessions.slice(0, limit)) add("session", row, ["start", row.startsAt], ["end", row.endsAt])
  for (const row of assignments.slice(0, limit)) add("assignment", row, ["due", row.dueAt])
  for (const row of exams.slice(0, limit)) add("exam", row, ["start", row.opensAt], ["end", row.closesAt])

  for (const row of [...years.slice(0, limit), ...terms.slice(0, limit)]) {
    const yearId = "academicYearId" in row ? String(row.academicYearId) : row.id
    const params = new URLSearchParams({ organizationId: row.organizationId, yearId })
    const href = home !== "/admin" ? home : schoolOnly(user) ? "/admin/classes" : "/admin/academic-calendar?" + params
    push({
      id: ("academicYearId" in row ? "term:" : "year:") + row.id, kind: "school", title: row.name, href,
      subtitle: [row.organization.name, row.campus?.name].filter(Boolean).join(" / "),
      timeZone: row.organization.timezone,
    }, [["start", row.startsAt], ["end", row.endsAt]])
  }
  events.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) ||
    a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
  return { today, month, events, truncated }
}

type ClosureTarget = {
  organizationId: string
  campusId: string | null
  label: string
  timeZone: string
  href: string
}

async function closureTargets({ user, home, organizationId }: WorkspaceScope): Promise<ClosureTarget[]> {
  if (home === "/admin") {
    const permitted = await getSchoolAttendanceScopes(user.roleAssignments)
    return permitted.filter(row => !organizationId || row.organizationId === organizationId)
      .map(row => ({
        ...row, timeZone: row.timezone,
        href: "/admin/attendance/today?scope=" + encodeURIComponent(schoolScopeKey(row.organizationId, row.campusId)),
      }))
  }
  const db = getPrismaClient()
  if (home === "/instructor") {
    const assignments = await db.userRoleAssignment.findMany({
      where: { userId: user.id, organization: { isActive: true }, OR: user.roleAssignments
        .filter(a => a.role === "INSTRUCTOR" || a.role === "HOMEROOM_TEACHER")
        .map(a => ({ organizationId: a.organizationId, campusId: a.campusId, role: a.role })) },
      select: { organizationId: true, campusId: true, organization, campus },
    })
    return assignments.map(a => ({
      organizationId: a.organizationId, campusId: a.campusId, timeZone: a.organization.timezone,
      label: [a.organization.name, a.campus?.name].filter(Boolean).join(" / "), href: home,
    }))
  }
  const children = await db.user.findMany({
    where: {
      isActive: true, organization: { isActive: true },
      ...(home === "/student" ? { id: user.id } : { studentParentRelations: { some: { parentId: user.id } } }),
    },
    select: {
      id: true, name: true, organizationId: true, organization,
      studentProfile: { select: {
        organizationId: true, campusId: true, campus: { select: { organizationId: true, isActive: true } },
      } },
    },
  })
  return children.map(student => ({
    organizationId: student.organizationId, campusId: studentCampus(student, student.organizationId),
    timeZone: student.organization.timezone,
    label: home === "/parent" ? student.name + " / " + student.organization.name : student.organization.name,
    href: home === "/parent" ? "/parent?student=" + encodeURIComponent(student.id) : "/student/school-attendance",
  }))
}

async function schoolClosures(scope: WorkspaceScope, month: string): Promise<WorkspaceEvent[]> {
  const targets = await closureTargets(scope)
  const keys = new Set(targets.flatMap(row => [schoolScopeKey(row.organizationId, row.campusId), schoolScopeKey(row.organizationId, null)]))
  if (!keys.size) return []
  const schedules = await getPrismaClient().schoolAttendanceSchedule.findMany({ where: { scopeKey: { in: [...keys] } } })
  const events = new Map<string, WorkspaceEvent>()
  for (const target of targets) {
    const schedule = effectiveSchoolSchedule(schedules, target)
    if (!schedule || schedule.organizationId !== target.organizationId) continue
    for (const day of schedule.closedDates) {
      if (day.slice(0, 7) !== month) continue
      const id = "closed:" + schedule.scopeKey + ":" + day + ":" + (scope.home === "/parent" ? target.href : "")
      if (events.has(id)) continue
      events.set(id, {
        id, day, time: "", timeZone: target.timeZone, kind: "school", edge: "date",
        title: "School check-in closed", titleKo: "학교 등교 출석 없음", href: target.href, subtitle: target.label,
      })
    }
  }
  return [...events.values()]
}
