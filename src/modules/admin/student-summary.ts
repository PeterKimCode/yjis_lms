import "server-only"

import { getPrismaClient } from "@/lib/prisma"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { getAttendanceSummary, normalizeAttendancePolicy } from "@/modules/attendance/summary"
import { canReview } from "@/modules/catalog/rules"
import { issuanceScope } from "@/modules/documents/issuance"
import type { requireAdmin } from "./access"
import type { getAdminUserDetail } from "./data"
import { canAccessAdminScope } from "./scope-rules"

type Admin = Awaited<ReturnType<typeof requireAdmin>>
type Student = NonNullable<Awaited<ReturnType<typeof getAdminUserDetail>>>["user"]

export function studentEnrollmentsInScope(admin: Admin, student: Student) {
  return student.enrollments.filter(({ organizationId, classSection }) =>
    classSection.organizationId === organizationId &&
    canAccessAdminScope(admin.roleAssignments, classSection)
  )
}

export async function getStudentSummary(admin: Admin, student: Student) {
  const db = getPrismaClient()
  const profile = student.studentProfile
  const enrollments = studentEnrollmentsInScope(admin, student)
    .filter(({ status }) => status === "ENROLLED" || status === "COMPLETED")
  const home = { organizationId: student.organizationId, campusId: profile?.campusId ?? null }
  const issuer = profile && canReview(admin.roleAssignments, home)
  const canWrite = admin.id !== student.id && student.isActive &&
    !admin.roleAssignments.some((role) => role.role === "STUDENT") &&
    enrollments.some(({ classSection, status }) => status === "ENROLLED" &&
      classSection.instructors.some(({ instructorId }) => instructorId === admin.id))
  const [school, documents, policies] = await Promise.all([
    canAccessAdminScope(admin.roleAssignments, home) ? db.schoolAttendanceRecord.findMany({
      where: { ...home, studentId: student.id },
      select: { schoolDate: true, status: true, checkedInAt: true },
      orderBy: { schoolDate: "desc" }, take: 5,
    }) : [],
    issuer ? db.gradeDocumentRequest.findMany({
      where: { studentId: student.id, student: issuanceScope(admin.roleAssignments) },
      select: { id: true, documentType: true, status: true, termLabel: true, createdAt: true },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 12,
    }) : null,
    // Collect the three possible policy levels in one query for all classes.
    enrollments.length ? db.attendancePolicy.findMany({
      where: { OR: enrollments.flatMap(({ classSection: { organizationId, campusId, id } }) => [
        { organizationId, campusId, classSectionId: id },
        { organizationId, campusId, classSectionId: null },
        { organizationId, campusId: null, classSectionId: null },
      ]) },
      orderBy: { createdAt: "desc" },
      select: { organizationId: true, campusId: true, classSectionId: true, settings: true, lateAfterMinutes: true, absenceAfterMinutes: true },
    }) : [],
  ])
  const now = Date.now()
  const classes = enrollments.map(({ classSection: section, status }) => {
    const policy = policies.filter((value) => value.organizationId === section.organizationId)
    const attendance = getAttendanceSummary(
      section.attendanceSessions.flatMap((session) => session.records),
      normalizeAttendancePolicy(
        policy.find((row) => row.classSectionId === section.id && row.campusId === section.campusId) ??
        policy.find((row) => !row.classSectionId && row.campusId === section.campusId) ??
        policy.find((row) => !row.classSectionId && !row.campusId)
      )
    )
    const grade = section.finalGrades[0]
    const outstanding = section.assignments.filter((task) => !task.submissions[0]?.submittedAt)
    return {
      id: section.id, name: section.name, term: section.term?.name, status, attendance,
      instructor: section.instructors.map((item) => item.instructor.name).join(", "),
      lessons: section.lessons.length,
      completed: section.lessons.filter((lesson) => lesson.videoProgress.some((progress) => progress.completed)).length,
      assignments: section.assignments.length,
      submitted: section.assignments.length - outstanding.length,
      missing: outstanding.filter((task) => task.dueAt && task.dueAt.getTime() < now).length,
      attempts: section.quizzes.reduce((sum, quiz) => sum + quiz.attempts.length, 0),
      grade: grade ? {
        status: grade.status,
        score: (grade.percentage ?? grade.numericScore)?.toString(),
        letter: grade.letterGrade,
      } : null,
    }
  })
  return {
    classes, canWrite,
    id: student.id, name: student.name, login: student.email,
    placement: [profile?.campus?.name, profile?.currentGradeLevel?.name, profile?.homeroom?.name].filter(Boolean).join(" · "),
    studentNumber: profile?.studentNumber,
    school: school.map(({ schoolDate, status, checkedInAt }) => ({
      schoolDate, status, checkedIn: checkedInAt ? formatDateTimeInTimeZone(checkedInAt,
        student.organization.timezone, { hour: "2-digit", minute: "2-digit", hour12: false }) : null,
    })),
    documents: documents?.map(({ id, documentType, status, termLabel, createdAt }) => ({
      id, documentType, status, termLabel, date: formatDateTimeInTimeZone(createdAt, student.organization.timezone),
    })) ?? null,
  }
}

export type StudentSummary = Awaited<ReturnType<typeof getStudentSummary>>
