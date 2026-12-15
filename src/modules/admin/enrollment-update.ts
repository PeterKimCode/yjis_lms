import type { EnrollmentStatus, Prisma } from "@prisma/client"
import { canReview } from "../catalog/rules"
import type { AdminScopeAssignment } from "./scope-rules"

type SectionScope = { organizationId: string; campusId: string | null }

// Load only the fields needed to decide eligibility. Never send other role
// assignments or requests to the browser with the per-student result.
export const enrollmentIdentity = {
  id: true, organizationId: true, isActive: true,
  studentProfile: { select: { organizationId: true, campusId: true } },
  roleAssignments: { select: { role: true, organizationId: true, campusId: true, startsAt: true, endsAt: true } },
} satisfies Prisma.UserSelect

type Identity = Prisma.UserGetPayload<{ select: typeof enrollmentIdentity }>
export function directEnrollmentIssue(student: Identity, section: SectionScope, now = new Date()) {
  if (student.organizationId !== section.organizationId) {
    return "Students from another school must apply from Browse classes. Review their application in Enrollment requests."
  }
  const roles = student.roleAssignments.filter(role =>
    role.role === "STUDENT" && role.organizationId === section.organizationId &&
    (!role.startsAt || role.startsAt <= now) && (!role.endsAt || role.endsAt > now))
  if (!student.isActive || !roles.length || student.roleAssignments.some(role => role.role === "SUPER_ADMIN")) {
    return "Check the active student account and role in Users."
  }
  const profile = student.studentProfile
  if (section.campusId && !roles.some(role => role.campusId === section.campusId ||
    (!role.campusId && profile?.organizationId === section.organizationId && profile.campusId === section.campusId))) {
    return "Campus mismatch. Check the student's campus in Users or select a class at their campus."
  }
  return null
}

export const pendingEnrollment = "Application pending. Review it in Enrollment requests."

type StatusChange = {
  enrollmentId?: string
  enrolledAt: Date
  studentId: string
  classSectionId: string
  status: EnrollmentStatus
}

// School reviewers can only close approved applications. A Super Admin can
// also close direct grants. Neither may start or reopen a grant via status edits.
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
      enrollmentRequests: assignments.some(a => a.role === "SUPER_ADMIN") ? undefined : {
        some: { studentId: change.studentId, status: "APPROVED", reviewedAt: { gte: change.enrolledAt } },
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
