import "server-only"
import type { NotificationType } from "@prisma/client"
import { startOfTodayInTimeZone } from "@/lib/timezone"
import { submissionBlockReason } from "@/modules/assignments/status"
import { lessonOpen, type Context, type Plan } from "./context"
import { TeachingError, type TeachingInput } from "./types"

export async function notificationRecipients(
  { tx, actorId, now }: Context, classSectionId: string, type: NotificationType
) {
  return tx.user.findMany({
    where: {
      id: { not: actorId }, isActive: true, organization: { isActive: true },
      roleAssignments: { some: { role: "STUDENT", AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ] } },
      enrollments: { some: { classSectionId, status: "ENROLLED" } },
      notificationPreferences: { none: { type, channel: "IN_APP", enabled: false } },
    },
    select: { id: true, name: true, organizationId: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  })
}

export async function reminderPlan(context: Context, input: Extract<TeachingInput, { kind: "reminder" }>): Promise<Plan> {
  const { tx, scope, now, policies, section } = context
  const { itemId, itemType, classSectionId } = input
  const lesson = itemType === "lesson"
  const type = lesson ? "SYSTEM_NOTICE" : "ASSIGNMENT_DUE"
  const entityType = lesson ? "LessonReminder" : "AssignmentReminder"
  const item = { id: itemId, ...scope }
  let title: string
  let completed: Array<{ studentId: string }>
  if (lesson) {
    const record = await tx.lesson.findFirst({
      where: item,
      select: { title: true, isPublished: true, availableFrom: true, availableUntil: true,
        videoProgress: { where: { materialId: null, completed: true }, select: { studentId: true } } },
    })
    if (!record || !lessonOpen(record, now)) throw new TeachingError("Select a published lesson that is currently available.")
    title = record.title
    completed = record.videoProgress
  } else {
    const record = await tx.assignment.findFirst({
      where: item,
      select: { title: true, dueAt: true, acceptsLate: true,
        submissions: { where: { submittedAt: { not: null } }, select: { studentId: true } } },
    })
    if (!record || submissionBlockReason(record, policies.assignment, false, now)) {
      throw new TeachingError("Select an assignment that is still accepting submissions.")
    }
    title = record.title
    completed = record.submissions
  }
  const previous = await tx.notification.findMany({
    where: { entityType, entityId: itemId, createdAt: { gte: startOfTodayInTimeZone(section.organization.timezone) } },
    select: { userId: true },
  })
  const excluded = new Set([...completed.map(row => row.studentId), ...previous.map(row => row.userId)])
  const recipients = (await notificationRecipients(context, classSectionId, type)).filter(user => !excluded.has(user.id))
  if (!recipients.length) throw new TeachingError("No students need a reminder. Students already notified today are skipped.")
  const label = lesson ? "Finish lesson" : "Submit assignment"
  const actionUrl = lesson ? `/student/classes/${classSectionId}/lessons/${itemId}` :
    `/student/classes/${classSectionId}?tab=assessments&view=assignments&assignmentId=${itemId}`
  return {
    summaryKo: `${section.name} 수업의 ‘${title}’ ${lesson ? "미완료" : "미제출"} 학생 ${recipients.length}명에게 LMS 알림을 보냅니다.`,
    summary: `${section.name}: send “${label}: ${title}” to ${recipients.length} students in LMS.`,
    details: recipients.map(student => student.name || "Student"),
    count: recipients.length,
    snapshot: recipients,
    async save() {
      await tx.notification.createMany({
        data: recipients.map(student => ({
          userId: student.id, organizationId: student.organizationId, type, entityType, entityId: itemId,
          title: `${label}: ${title}`.slice(0, 180), body: section.name.slice(0, 500), actionUrl,
        })),
      })
    },
  }
}
