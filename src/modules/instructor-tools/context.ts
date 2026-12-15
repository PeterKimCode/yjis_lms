import "server-only"
import type { Prisma } from "@prisma/client"
import { submissionBlockReason } from "@/modules/assignments/status"
import { resolvePolicies } from "@/modules/policies/resolve"
import type { CopyFiles } from "./files"
import { TeachingError, type TeachingOptions, type TeachingReview } from "./types"

export type Tx = Prisma.TransactionClient
export type Context = Awaited<ReturnType<typeof teachingContext>>
export type Plan = Omit<TeachingReview, "reviewKey"> & {
  snapshot: unknown
  files?: CopyFiles
  save: (assets: ReadonlyMap<string, string>) => Promise<void>
}

// The dashboard may be visited from an old bookmark. Check the current
// assignment, home school, active teaching role and campus on every request.
export async function teachingContext(tx: Tx, actorId: string, classSectionId: string) {
  const now = new Date()
  const actor = await tx.user.findFirst({
    where: { id: actorId, isActive: true, organization: { isActive: true } },
    select: {
      organizationId: true,
      roleAssignments: {
        where: { role: { in: ["INSTRUCTOR", "HOMEROOM_TEACHER"] }, AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ] },
        select: { organizationId: true, role: true },
      },
    },
  })
  if (!actor) throw new TeachingError("Sign in with your teaching account.")
  const { organizationId } = actor
  const roles = actor.roleAssignments.filter(role => role.organizationId === organizationId)
  if (!roles.length) throw new TeachingError("A current teaching assignment is required.")
  const where: Prisma.ClassSectionWhereInput = {
    organizationId,
    AND: [
      { OR: [{ campusId: null }, { campus: { isActive: true, organizationId } }] },
      // As in canManageClassSection, the actual class assignment grants
      // access. Never infer access from the teacher's campus alone.
      { OR: [
        { instructors: { some: { instructorId: actorId, organizationId } } },
        ...(roles.some(role => role.role === "HOMEROOM_TEACHER")
          ? [{ homeroom: { teacherId: actorId, organizationId } }] : []),
      ] },
    ],
  }
  const section = await tx.classSection.findFirst({
    where: { id: classSectionId, ...where },
    select: {
      id: true, name: true, organizationId: true, campusId: true, termId: true,
      lessonGroupTitles: true,
      course: { select: { credits: true } }, organization: { select: { timezone: true } },
    },
  })
  if (!section) throw new TeachingError("Choose a class you currently teach.")
  const scope = { organizationId, classSectionId }
  const destinationWhere: Prisma.ClassSectionWhereInput = {
    ...where, id: { not: section.id }, campusId: section.campusId,
    OR: [{ endsAt: null }, { endsAt: { gt: now } }],
  }
  const policies = await resolvePolicies({ ...scope, campusId: section.campusId }, tx)
  return { tx, actorId, now, scope, section, policies, destinationWhere }
}

export function lessonOpen(item: { isPublished: boolean; availableFrom: Date | null; availableUntil: Date | null }, now: Date) {
  return item.isPublished && (!item.availableFrom || item.availableFrom <= now) && (!item.availableUntil || item.availableUntil >= now)
}

export async function teachingOptions(context: Context): Promise<TeachingOptions> {
  const { tx, scope, section, destinationWhere, now, policies } = context
  const item = { id: true, title: true } as const
  const destinations = await tx.classSection.findMany({
    where: destinationWhere,
    select: { id: true, name: true, sectionCode: true, academicYear: { select: { name: true } }, term: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  })
  const lessons = await tx.lesson.findMany({
    where: scope, orderBy: [{ sequence: "asc" }, { id: "asc" }],
    select: { ...item, isPublished: true, availableFrom: true, availableUntil: true },
  })
  const assignments = await tx.assignment.findMany({
    where: scope, orderBy: { createdAt: "desc" },
    select: { ...item, dueAt: true, acceptsLate: true },
  })
  const quizzes = await tx.quiz.findMany({ where: { ...scope, archivedAt: null }, select: item, orderBy: { createdAt: "desc" } })
  return {
    className: section.name, timeZone: section.organization.timezone,
    destinations: destinations.map(d => ({
      id: d.id, title: [d.name, d.sectionCode, d.academicYear.name, d.term?.name].filter(Boolean).join(" / "),
    })),
    lessons: lessons.map(l => ({ id: l.id, title: l.title, canRemind: lessonOpen(l, now) })),
    assignments: assignments.map(a => ({
      id: a.id, title: a.title, canRemind: !submissionBlockReason(a, policies.assignment, false, now),
    })),
    quizzes,
  }
}
