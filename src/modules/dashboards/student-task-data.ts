import "server-only"
import { assessmentAttemptDeadline } from "@/modules/quizzes/availability"
import { submissionBlockReason } from "@/modules/assignments/status"
import { resolvePolicies } from "@/modules/policies/resolve"
import { getPrismaClient } from "@/lib/prisma"
import { quizTaskStatus, type StudentTask } from "./student-tasks"

export async function getStudentTasks(studentId: string, now: Date, includeSubmitted = false) {
  const sections = await getPrismaClient().classSection.findMany({
    where: { enrollments: { some: { studentId, status: "ENROLLED" } } },
    select: {
      id: true, name: true, organizationId: true, campusId: true, organization: { select: { timezone: true } },
      assignments: {
        where: includeSubmitted ? undefined : { submissions: { none: { studentId, submittedAt: { not: null } } } },
        select: {
          id: true, title: true, dueAt: true, acceptsLate: true,
          submissions: includeSubmitted ? {
            where: { studentId, submittedAt: { not: null } }, select: { submittedAt: true }, take: 1,
          } : false,
        },
      },
      quizzes: {
        where: { isPublished: true, archivedAt: null },
        select: {
          id: true, title: true, isPublished: true, archivedAt: true, opensAt: true,
          closesAt: true, maxAttempts: true, timeLimitMinutes: true,
          _count: { select: { questions: true } },
          attempts: {
            where: { studentId }, orderBy: { attemptNumber: "desc" },
            select: { attemptNumber: true, submittedAt: true, startedAt: true },
          },
          responseDrafts: { where: { studentId }, select: { attemptNumber: true } },
        },
      },
    },
  })
  const grouped = await Promise.all(sections.map(async (section) => {
    const shared = { className: section.name, timeZone: section.organization.timezone || "Asia/Seoul" }
    const { assignment: policy } = await resolvePolicies({ organizationId: section.organizationId, campusId: section.campusId, classSectionId: section.id })
    return [
      ...section.assignments.map((assignment): StudentTask => ({
        ...shared, id: `assignment:${assignment.id}`, title: assignment.title, dueAt: assignment.dueAt,
        kind: "Assignment", submitted: Boolean(assignment.submissions?.[0]?.submittedAt),
        status: assignment.submissions?.[0]?.submittedAt ? "Submitted" : submissionBlockReason(assignment, policy, false, now) ? "Closed" :
          assignment.dueAt && assignment.dueAt < now ? "Late submission allowed" : "Available",
        href: `/student/classes/${section.id}?tab=assessments&view=assignments&assignmentId=${assignment.id}`,
      })),
      ...section.quizzes.map((quiz): StudentTask => {
        const latest = quiz.attempts[0]
        const inProgress = latest && !latest.submittedAt ? latest : null
        const deadline = inProgress ? assessmentAttemptDeadline(quiz, inProgress.startedAt) : null
        const active = Boolean(inProgress && (!deadline || deadline >= now))
        const status = quizTaskStatus(quiz, quiz.attempts.length - (active ? 1 : 0), quiz._count.questions, now)
        // An untimed assessment has no attempt row until final submission.
        const canResume = status === "Available" && (active || (
          !quiz.timeLimitMinutes && !inProgress &&
          quiz.responseDrafts[0]?.attemptNumber === (latest?.attemptNumber ?? 0) + 1
        ))
        return {
          ...shared, id: `quiz:${quiz.id}`, title: quiz.title, dueAt: active ? deadline : quiz.closesAt, opensAt: quiz.opensAt,
          kind: "Exams / Quiz", status, inProgress: canResume,
          submitted: !canResume && quiz.attempts.some((attempt) => Boolean(attempt.submittedAt)),
          href: `/student/classes/${section.id}?tab=assessments&view=quizzes&quizId=${quiz.id}`,
        }
      }),
    ]
  }))
  return grouped.flat()
}
