import "server-only"
import { assessmentAttemptDeadline } from "@/modules/quizzes/availability"
import { submissionBlockReason } from "@/modules/assignments/status"
import { resolvePolicies } from "@/modules/policies/resolve"
import { getPrismaClient } from "@/lib/prisma"
import { groupStudentTasks, quizTaskStatus, type StudentTask } from "./student-tasks"

export async function getStudentTaskGroups(studentId: string, now = new Date()) {
  const sections = await getPrismaClient().classSection.findMany({
    where: { enrollments: { some: { studentId, status: "ENROLLED" } } },
    select: {
      id: true, name: true, organizationId: true, campusId: true, organization: { select: { timezone: true } },
      assignments: {
        where: { submissions: { none: { studentId, submittedAt: { not: null } } } },
        select: { id: true, title: true, dueAt: true, acceptsLate: true },
      },
      quizzes: { where: { isPublished: true, archivedAt: null }, select: { id: true, title: true, isPublished: true, archivedAt: true, opensAt: true, closesAt: true, maxAttempts: true, timeLimitMinutes: true, _count: { select: { questions: true } }, attempts: { where: { studentId }, orderBy: { attemptNumber: "desc" }, select: { submittedAt: true, startedAt: true } } } },
    },
  })
  const grouped = await Promise.all(sections.map(async (section) => {
    const shared = { className: section.name, timeZone: section.organization.timezone || "Asia/Seoul" }
    const { assignment: policy } = await resolvePolicies({ organizationId: section.organizationId, campusId: section.campusId, classSectionId: section.id })
    return [
      ...section.assignments.map((assignment): StudentTask => ({
        ...shared, id: `assignment:${assignment.id}`, title: assignment.title, dueAt: assignment.dueAt,
        kind: "Assignment", submitted: false,
        status: submissionBlockReason(assignment, policy, false, now) ? "Closed" :
          assignment.dueAt && assignment.dueAt < now ? "Late submission allowed" : "Available",
        href: `/student/classes/${section.id}?tab=assessments&view=assignments&assignmentId=${assignment.id}`,
      })),
      ...section.quizzes.map((quiz): StudentTask => {
        const latest = quiz.attempts[0]
        const inProgress = latest && !latest.submittedAt ? latest : null
        const deadline = inProgress ? assessmentAttemptDeadline(quiz, inProgress.startedAt) : null
        const active = Boolean(inProgress && (!deadline || deadline >= now))
        return {
          ...shared, id: `quiz:${quiz.id}`, title: quiz.title, dueAt: active ? deadline : quiz.closesAt, opensAt: quiz.opensAt,
          kind: "Exams / Quiz", submitted: !active && quiz.attempts.some((attempt) => Boolean(attempt.submittedAt)),
          status: quizTaskStatus(quiz, quiz.attempts.length - (active ? 1 : 0), quiz._count.questions, now),
          href: `/student/classes/${section.id}?tab=assessments&view=quizzes&quizId=${quiz.id}`,
        }
      }),
    ]
  }))
  return groupStudentTasks(grouped.flat(), now)
}
