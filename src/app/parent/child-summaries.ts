import "server-only"

import { getPrismaClient } from "@/lib/prisma"
import { getSubmissionStatus } from "@/modules/assignments/status"
import { effectiveSchoolSchedule, studentCampus } from "@/modules/attendance/school-data"
import { dailyStatuses, minuteLabel, schoolPhase, schoolTime } from "@/modules/attendance/school-rules"
import type { FamilyStudent } from "./family-overview"

// Reuse the selected child's details. Fetch only the information needed for
// the remaining children in one scoped query, even if they share a class.
async function otherChildren(parentId: string, ids: string[], now: Date) {
  if (!ids.length) return []
  const linked = { id: { in: ids }, studentParentRelations: { some: { parentId } } }
  const day = (shift: number) => new Date(now.getTime() + shift * 86_400_000).toISOString().slice(0, 10)
  return getPrismaClient().user.findMany({
    where: linked,
    select: {
      id: true, name: true, organizationId: true,
      studentProfile: { select: {
        organizationId: true, campusId: true, campus: { select: { organizationId: true, isActive: true } },
      } },
      organization: { select: {
        timezone: true, isActive: true, schoolAttendanceSchedules: true,
        schoolAttendanceRecords: {
          where: { student: linked, schoolDate: { gte: day(-1), lte: day(1) }, status: { in: [...dailyStatuses] } },
          select: { studentId: true, status: true, schoolDate: true, checkedInAt: true },
        },
      } },
      enrollments: {
        where: { status: "ENROLLED" },
        select: { status: true, classSection: { select: {
          id: true, name: true, organization: { select: { timezone: true } },
          instructors: { where: { instructor: { isActive: true } }, select: { instructorId: true }, take: 1 },
          assignments: {
            where: { dueAt: { lt: now } },
            select: { dueAt: true, submissions: {
              where: { student: linked }, select: { studentId: true, submittedAt: true, score: true },
            } },
          },
          quizzes: {
            where: { isPublished: true, archivedAt: null, opensAt: { gt: now } },
            select: { id: true, title: true, opensAt: true },
            orderBy: [{ opensAt: "asc" }, { id: "asc" }], take: 1,
          },
        } } },
      },
    },
  })
}

export async function childSummaries(parentId: string, ids: string[], selected: FamilyStudent, now: Date) {
  const others = await otherChildren(parentId, ids.filter(id => id !== selected.id), now)
  return [selected, ...others].map(child => {
    const { organization, organizationId } = child
    const clock = schoolTime(now, organization.timezone)
    const schedule = effectiveSchoolSchedule(organization.schoolAttendanceSchedules, {
      organizationId, campusId: studentCampus(child, organizationId),
    })
    const phase = organization.isActive ? schoolPhase(schedule, clock) : "closed-day"
    const today = organization.schoolAttendanceRecords.find(item => item.schoolDate === clock.date &&
      (!("studentId" in item) || item.studentId === child.id))
    const checkedIn = today?.checkedInAt && minuteLabel(schoolTime(today.checkedInAt, organization.timezone).minute)
    const classes = child.enrollments.filter(item => item.status === "ENROLLED").map(item => item.classSection)
    const missing = classes.flatMap(section => section.assignments.flatMap(item => {
      const submission = item.submissions.find(row => !("studentId" in row) || row.studentId === child.id)
      return getSubmissionStatus({ dueAt: item.dueAt, ...submission }) === "Missing" ? [section.name] : []
    }))
    const exams = classes.flatMap(section => section.quizzes.flatMap(quiz =>
      quiz.opensAt && quiz.opensAt > now ? [{
        id: quiz.id, title: quiz.title, opensAt: quiz.opensAt, timezone: section.organization.timezone, classId: section.id,
      }] : []
    )).sort((a, b) => a.opensAt.getTime() - b.opensAt.getTime() || a.id.localeCompare(b.id))
    return {
      id: child.id, name: child.name, date: clock.date, status: today?.status, phase, checkedIn,
      missing, exam: exams[0], canContact: classes.some(section => section.instructors.length > 0),
    }
  }).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
}
