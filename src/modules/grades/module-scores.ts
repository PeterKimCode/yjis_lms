import { Prisma, type AttendanceStatus } from "@prisma/client"
import { getAttendanceSummary } from "@/modules/attendance/summary"
import type { AttendancePolicyValue } from "@/modules/policies/types"

type AssessmentForGrade = {
  assessmentType: string
  isPublished: boolean
  archivedAt: Date | null
  opensAt: Date | null
  closesAt: Date | null
  pointsPossible: Prisma.Decimal | null
  questions: { points: Prisma.Decimal }[]
  attempts: { studentId: string; score: Prisma.Decimal | null; submittedAt: Date | null; gradedAt: Date | null }[]
}

export function assessmentGradeTotals(quizzes: AssessmentForGrade[], studentId: string, now: Date) {
  let earned = new Prisma.Decimal(0)
  let possible = new Prisma.Decimal(0)
  for (const quiz of quizzes) {
    if (!quiz.isPublished || quiz.archivedAt || (quiz.opensAt && quiz.opensAt > now)) continue
    const submissions = quiz.attempts.filter((attempt) => attempt.studentId === studentId && attempt.submittedAt)
    const scores = submissions.flatMap(({ score, gradedAt }) => gradedAt && score !== null ? [score] : [])
    // A missing submission is counted after closing. Pending manual grades do not count as zero.
    if (!scores.length && (submissions.length || !quiz.closesAt || quiz.closesAt >= now)) continue
    const points = quiz.pointsPossible ?? quiz.questions.reduce((sum, question) => sum.plus(question.points), new Prisma.Decimal(0))
    if (points.lte(0)) continue
    possible = possible.plus(points)
    if (scores.length) earned = earned.plus(scores.reduce((best, score) => score.gt(best) ? score : best))
  }
  return { earned, possible }
}

export function calculateModuleScores(
  section: {
    lessons: Array<{
      isPublished: boolean
      videoProgress: Array<{ studentId: string; completed: boolean }>
    }>
    attendanceSessions: Array<{
      qrOpenedAt: Date | null
      qrFinalizedAt: Date | null
      records: Array<{ studentId: string; status: AttendanceStatus }>
    }>
    assignments: Array<{
      pointsPossible: Prisma.Decimal | null
      dueAt: Date | null
      submissions: Array<{ studentId: string; score: Prisma.Decimal | null }>
    }>
    quizzes: AssessmentForGrade[]
  },
  studentId: string,
  attendancePolicy: AttendancePolicyValue,
  now = new Date()
) {
  const publishedLessons = section.lessons.filter((lesson) => lesson.isPublished)
  const completedLessons = publishedLessons.filter((lesson) =>
    lesson.videoProgress.some(
      (progress) => progress.studentId === studentId && progress.completed
    )
  ).length
  const lessonsScore = publishedLessons.length
    ? new Prisma.Decimal(completedLessons).div(publishedLessons.length).mul(100)
    : new Prisma.Decimal(0)

  const attendanceRecords = section.attendanceSessions
    .filter((session) => !session.qrOpenedAt || session.qrFinalizedAt)
    .flatMap((session) => session.records.filter((record) => record.studentId === studentId))
  const attendanceSummary = getAttendanceSummary(attendanceRecords, attendancePolicy)
  const attendanceScore = new Prisma.Decimal(attendanceSummary.attendanceRate)

  const gradedAssignments = section.assignments.filter(
    (assignment) =>
      assignment.dueAt === null ||
      assignment.dueAt <= now ||
      assignment.submissions.some((submission) => submission.studentId === studentId)
  )
  const assignmentTotals = gradedAssignments.reduce(
    (total, assignment) => {
      const possible = assignment.pointsPossible ?? new Prisma.Decimal(100)
      const submission = assignment.submissions.find(
        (entry) => entry.studentId === studentId
      )
      return {
        earned: total.earned.plus(submission?.score ?? 0),
        possible: total.possible.plus(possible),
      }
    },
    { earned: new Prisma.Decimal(0), possible: new Prisma.Decimal(0) }
  )
  const assignmentsScore = assignmentTotals.possible.gt(0)
    ? assignmentTotals.earned.div(assignmentTotals.possible).mul(100)
    : new Prisma.Decimal(0)

  const assessmentScore = (category: "quiz" | "exam") => {
    const assessments = section.quizzes.filter(({ assessmentType }) => (assessmentType === "QUIZ") === (category === "quiz"))
    const { earned, possible } = assessmentGradeTotals(assessments, studentId, now)
    return possible.gt(0) ? earned.div(possible).mul(100) : new Prisma.Decimal(0)
  }
  const quizzesScore = assessmentScore("quiz")
  const examsScore = assessmentScore("exam")

  return {
    lessonsScore,
    attendanceScore,
    assignmentsScore,
    quizzesScore,
    examsScore,
  }
}
