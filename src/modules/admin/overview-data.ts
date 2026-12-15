import "server-only"

import { Prisma, UserRole } from "@prisma/client"
import { getPrismaClient } from "@/lib/prisma"
import { requireAnyRole } from "@/modules/auth/permissions"
import { adminActivityLabels, overviewCalendar } from "./overview-rules"
import { hasQuickInstructor, quickInstructors } from "./quick-enrollment-data"

function emptyCounts() {
  return {
    students: 0, enrolledStudents: 0, instructors: 0, classes: 0, currentClasses: 0, enrollableClasses: 0,
    users: 0, campuses: 0, files: 0, years: 0,
    pendingEnrollments: 0, pendingDocuments: 0, pendingUserDeletions: 0, pendingResourceDeletions: 0,
    missingYears: 0, missingTerms: 0, missingInstructors: 0, missingStudents: 0,
  }
}

export type OverviewCounts = ReturnType<typeof emptyCounts>
export type OverviewSchool = OverviewCounts & {
  id: string
  name: string
  timezone: string
  logoFileAssetId: string | null
  isActive: boolean
  activeCampuses: number
  roles: Record<UserRole, number>
}
export type OverviewActivity = {
  id: string
  organizationId: string
  schoolName: string
  timezone: string
  action: string
  entityType: string
  label: string
  labelKo: string
  createdAt: string
}

const calendarFields = {
  id: true, name: true, organizationId: true, campusId: true,
  isActive: true, startsAt: true, endsAt: true,
} as const

type CountBySchool = { organizationId: string; count: number }

export async function getOverviewData(organizationId?: string) {
  await requireAnyRole([UserRole.SUPER_ADMIN])
  const db = getPrismaClient()
  const now = new Date()
  const [organizations, roleCounts, enrollmentCounts, documentCounts, deletionCounts, logs] =
    await db.$transaction([
      db.organization.findMany({
        where: { id: organizationId },
        select: {
          id: true, name: true, timezone: true, logoFileAssetId: true, isActive: true,
          campuses: { select: { isActive: true } },
          _count: { select: {
            users: true, fileAssets: true,
            userDeletionRequests: { where: { status: "PENDING", targetUserId: { not: null } } },
          } },
          academicYears: { select: calendarFields },
          terms: { select: { ...calendarFields, academicYearId: true, sequence: true } },
          classSections: { select: {
            organizationId: true, campusId: true, academicYearId: true, termId: true,
            startsAt: true, endsAt: true, capacity: true, campus: { select: { isActive: true } },
            instructors: quickInstructors,
            _count: { select: {
              enrollments: { where: { status: "ENROLLED" } },
              enrollmentRequests: { where: { status: "PENDING" } },
            } },
          } },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
      // Match Users' current home-school roles. The grouping row with no role
      // counts the union of both teaching roles, even across multiple campuses.
      db.$queryRaw<(CountBySchool & { role: UserRole | null })[]>`
        SELECT r."organizationId", r.role::text AS role,
          (CASE WHEN GROUPING(r.role) = 1
            THEN count(DISTINCT r."userId") FILTER (WHERE r.role IN ('INSTRUCTOR', 'HOMEROOM_TEACHER'))
            ELSE count(DISTINCT r."userId") END)::int AS count
        FROM "UserRoleAssignment" r
        JOIN "User" u ON u.id = r."userId" AND u."organizationId" = r."organizationId"
        WHERE u."isActive" AND (r."startsAt" IS NULL OR r."startsAt" <= ${now})
          AND (r."endsAt" IS NULL OR r."endsAt" > ${now})
          ${organizationId === undefined ? Prisma.empty : Prisma.sql`AND r."organizationId" = ${organizationId}`}
        GROUP BY GROUPING SETS ((r."organizationId", r.role), (r."organizationId"))
      `,
      // A student can be enrolled outside their home school. The rollup row
      // counts them only once across the entire selected scope.
      db.$queryRaw<{ organizationId: string | null; count: number }[]>`
        SELECT s."organizationId", count(DISTINCT e."studentId")::int AS count
        FROM "Enrollment" e JOIN "ClassSection" s ON s.id = e."classSectionId"
        WHERE e.status = 'ENROLLED'
          ${organizationId === undefined ? Prisma.empty : Prisma.sql`AND s."organizationId" = ${organizationId}`}
        GROUP BY ROLLUP(s."organizationId")
      `,
      db.$queryRaw<CountBySchool[]>`
        SELECT u."organizationId", count(*)::int AS count
        FROM "GradeDocumentRequest" d JOIN "User" u ON u.id = d."studentId"
        JOIN "StudentProfile" p ON p."userId" = u.id
        WHERE d.status = 'PENDING'
          ${organizationId === undefined ? Prisma.empty : Prisma.sql`AND u."organizationId" = ${organizationId}`}
        GROUP BY u."organizationId"
      `,
      // Only list requests with a live matching target in the Classes queue.
      db.$queryRaw<CountBySchool[]>`
        SELECT d."organizationId", count(*)::int AS count
        FROM "ResourceDeletionRequest" d
        WHERE d.status = 'PENDING'
          ${organizationId === undefined ? Prisma.empty : Prisma.sql`AND d."organizationId" = ${organizationId}`}
          AND ((d."entityType" = 'course' AND EXISTS (
                 SELECT 1 FROM "Course" c WHERE c.id = d."entityId" AND c."organizationId" = d."organizationId"))
            OR (d."entityType" = 'classSection' AND EXISTS (
                 SELECT 1 FROM "ClassSection" s WHERE s.id = d."entityId" AND s."organizationId" = d."organizationId")))
        GROUP BY d."organizationId"
      `,
      db.auditLog.findMany({
        where: { organizationId, action: { in: Object.keys(adminActivityLabels) } },
        select: { id: true, organizationId: true, action: true, entityType: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 5,
      }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })

  const totals = emptyCounts()
  const enrolled = new Map(enrollmentCounts.map(row => [row.organizationId, row.count]))
  const documents = new Map(documentCounts.map(row => [row.organizationId, row.count]))
  const deletions = new Map(deletionCounts.map(row => [row.organizationId, row.count]))
  const people = new Map<string, Map<UserRole | null, number>>()
  for (const { organizationId, role, count } of roleCounts) {
    const school = people.get(organizationId) ?? new Map<UserRole | null, number>()
    school.set(role, count)
    people.set(organizationId, school)
  }
  const schools = organizations.map((school): OverviewSchool => {
    const { id, name, timezone, logoFileAssetId, isActive, campuses, academicYears, terms } = school
    const roleMap = people.get(id)
    const roles = Object.fromEntries(Object.values(UserRole).map(role => [role, roleMap?.get(role) ?? 0])) as Record<UserRole, number>
    const calendar = overviewCalendar(academicYears, terms, timezone, now)
    const counts = emptyCounts()
    counts.instructors = roleMap?.get(null) ?? 0
    counts.students = roles.STUDENT
    counts.enrolledStudents = enrolled.get(id) ?? 0
    counts.users = school._count.users
    counts.campuses = campuses.length
    counts.files = school._count.fileAssets
    counts.years = academicYears.length
    counts.pendingDocuments = documents.get(id) ?? 0
    counts.pendingResourceDeletions = deletions.get(id) ?? 0
    counts.pendingUserDeletions = school._count.userDeletionRequests
    counts.missingYears = calendar.missingYears
    counts.classes = school.classSections.length
    for (const section of school.classSections) {
      counts.pendingEnrollments += section._count.enrollmentRequests
      if (!section.termId) counts.missingTerms++
      if (section._count.enrollments === 0) counts.missingStudents++
      if (!isActive || section.campus?.isActive === false || (section.endsAt && section.endsAt <= now)) continue
      if (!hasQuickInstructor(section)) counts.missingInstructors++
      else if (section.capacity === null || section._count.enrollments < section.capacity) counts.enrollableClasses++
      if (calendar.inSession(section)) counts.currentClasses++
    }
    for (const key of Object.keys(totals) as (keyof OverviewCounts)[]) totals[key] += counts[key]
    return {
      id, name, timezone, logoFileAssetId, isActive, roles, ...counts,
      activeCampuses: campuses.filter(campus => campus.isActive).length,
    }
  })
  totals.enrolledStudents = enrolled.get(null) ?? 0
  const bySchool = new Map(schools.map(school => [school.id, school]))
  const activity = logs.flatMap((log): OverviewActivity[] => {
    const school = bySchool.get(log.organizationId)
    if (!school) return []
    const [label, labelKo] = adminActivityLabels[log.action]
    return [{
      ...log, schoolName: school.name, timezone: school.timezone, label, labelKo,
      createdAt: log.createdAt.toISOString(),
    }]
  })
  return { schools, totals, activity }
}
