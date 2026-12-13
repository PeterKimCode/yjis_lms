import type { EnrollmentStatus, Prisma } from "@prisma/client"
import { canReview } from "../catalog/rules"
import type { AdminScopeAssignment } from "./scope-rules"

type SectionScope = { organizationId: string; campusId: string | null }
type StatusChange = {
  enrollmentId?: string
  studentId: string
  classSectionId: string
  status: EnrollmentStatus
}

// An external enrollment can be closed by the admitting school's reviewer.
// Starting or reopening it always requires the student's normal application.
export function externalStatusFilter(
  assignments: AdminScopeAssignment[],
  section: SectionScope,
  change: StatusChange,
  now = new Date()
) {
  if (!change.enrollmentId || change.status === "ENROLLED" || !canReview(assignments, section)) return null
  return {
    id: change.enrollmentId,
    classSectionId: change.classSectionId,
    studentId: change.studentId,
    organizationId: section.organizationId,
    campusId: section.campusId,
    status: "ENROLLED",
    classSection: {
      organizationId: section.organizationId,
      campusId: section.campusId,
      enrollmentRequests: {
        some: { studentId: change.studentId, status: "APPROVED", reviewedAt: { not: null } },
      },
    },
    student: {
      isActive: true,
      organizationId: { not: section.organizationId },
      roleAssignments: {
        some: {
          role: "STUDENT",
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ],
        },
      },
    },
  } satisfies Prisma.EnrollmentWhereInput
}
