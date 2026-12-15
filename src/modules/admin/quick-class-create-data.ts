import "server-only"

import type { Prisma } from "@prisma/client"
import { dateTimeLocalInTimeZone } from "@/lib/timezone"

const calendarFields = {
  id: true, organizationId: true, campusId: true, name: true, startsAt: true, endsAt: true,
  isActive: true, updatedAt: true,
} as const

// Fetch a single school, without rosters or teaching materials. Re-read the
// same choices inside the transaction so a stale form cannot bypass scope.
export async function getClassSetup(
  db: Prisma.TransactionClient,
  organizationId: string,
  selection?: { instructorId: string; academicYearId: string; termId: string },
) {
  const now = new Date()
  const school = await db.organization.findUnique({
    where: { id: organizationId, isActive: true },
    select: {
      id: true, name: true, timezone: true,
      campuses: {
        where: { isActive: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      },
      departments: {
        select: { id: true, campusId: true, name: true, code: true },
        orderBy: { name: "asc" },
      },
      courses: {
        select: { id: true, campusId: true, title: true, code: true, departmentId: true, defaultDeliveryMode: true },
        orderBy: { title: "asc" },
      },
      // A year without any terms must still be selectable for inline setup.
      academicYears: {
        where: { id: selection?.academicYearId },
        select: {
          ...calendarFields,
          terms: {
            where: { id: selection?.termId, organizationId },
            select: { ...calendarFields, sequence: true, academicYearId: true },
            orderBy: [{ sequence: "asc" }, { startsAt: "asc" }, { name: "asc" }],
          },
        },
        orderBy: [{ startsAt: "desc" }, { name: "asc" }],
      },
      roleAssignments: {
        where: {
          userId: selection?.instructorId,
          role: { in: ["INSTRUCTOR", "HOMEROOM_TEACHER"] },
          user: { isActive: true, organizationId },
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ],
        },
        select: {
          campusId: true,
          user: { select: {
            id: true, name: true, username: true, email: true,
            instructorProfile: { select: { organizationId: true, campusId: true } },
          } },
        },
        orderBy: { user: { name: "asc" } },
      },
      classSections: {
        where: { termId: selection?.termId ?? { not: null } },
        select: {
          id: true, courseId: true, campusId: true, termId: true, sectionCode: true, name: true,
          instructors: { select: { instructorId: true } },
        },
      },
    },
  })
  if (!school) return null
  // The academic setup stores calendar dates as UTC midnight.
  const today = dateTimeLocalInTimeZone(now, school.timezone).slice(0, 10)
  return {
    ...school,
    academicYears: school.academicYears.map(year => ({
      ...year,
      terms: year.terms.map(term => ({
        ...term,
        current: year.isActive && term.isActive &&
          term.startsAt.toISOString().slice(0, 10) <= today && today <= term.endsAt.toISOString().slice(0, 10),
      })),
    })),
  }
}

export type ClassSetup = NonNullable<Awaited<ReturnType<typeof getClassSetup>>>
