import type { NotificationType, Prisma } from "@prisma/client"

export const notificationTypeLabels: Record<NotificationType, string> = {
  ASSIGNMENT_DUE: "Assignment",
  ASSIGNMENT_GRADED: "Assignment",
  ASSIGNMENT_SUBMITTED: "Assignment",
  ATTENDANCE_CHANGED: "Attendance",
  ATTENDANCE_UPDATED: "Attendance",
  FINAL_GRADE_PUBLISHED: "Grade",
  GRADE_PUBLISHED: "Grade",
  NEW_ASSIGNMENT: "Assignment",
  NEW_BOARD_COMMENT: "Board",
  NEW_BOARD_POST: "Board",
  NEW_COMMENT: "Board",
  NEW_MESSAGE: "Message",
  NEW_POST: "Board",
  NEW_QUIZ: "Quiz",
  QUIZ_GRADED: "Quiz",
  QUIZ_OPENED: "Quiz",
  REPORT_CARD_AVAILABLE: "Document",
  SYSTEM_NOTICE: "System",
  TRANSCRIPT_AVAILABLE: "Document",
}

export const notificationFilters = [
  ["all", "All"],
  ["unread", "Unread"],
  ["messages", "Messages"],
  ["assignments", "Assignments"],
  ["quizzes", "Quizzes"],
  ["grades", "Grades"],
  ["boards", "Boards"],
  ["documents", "Documents"],
  ["attendance", "Attendance"],
] as const

export const notificationSegments = [
  ["all", "All", "전체"],
  ["follow-up", "Follow up", "확인할 알림"],
  ["updates", "Updates", "소식"],
  ["archived", "Archived", "보관함"],
] as const
export type NotificationSegment = typeof notificationSegments[number][0]

// This groups alerts by subject, never by whether a task was completed.
// Reading a message does not remove it from Follow up.
const followUpTypes: NotificationType[] = [
  "NEW_MESSAGE", "NEW_COMMENT", "NEW_BOARD_COMMENT", "NEW_ASSIGNMENT",
  "ASSIGNMENT_DUE", "ASSIGNMENT_SUBMITTED", "QUIZ_OPENED", "NEW_QUIZ",
]
const requests = ["UserDeletionRequest", "ResourceDeletionRequest", "LessonReminder"]
const review = "/admin/enrollment-requests"

export function notificationSegmentWhere(segment: NotificationSegment): Prisma.NotificationWhereInput {
  if (segment === "archived") return { archivedAt: { not: null } }
  if (segment === "follow-up") return {
    archivedAt: null,
    OR: [
      { type: { in: followUpTypes } },
      { type: "SYSTEM_NOTICE", OR: [{ actionUrl: { startsWith: review } }, { entityType: { in: requests } }] },
    ],
  }
  if (segment === "updates") return {
    archivedAt: null,
    OR: [
      { type: { notIn: [...followUpTypes, "SYSTEM_NOTICE"] } },
      // Explicitly include null metadata so the two sections cover every alert.
      { type: "SYSTEM_NOTICE", AND: [
        { OR: [{ actionUrl: null }, { NOT: { actionUrl: { startsWith: review } } }] },
        { OR: [{ entityType: null }, { entityType: { notIn: requests } }] },
      ] },
    ],
  }
  return { archivedAt: null }
}

export type ArchiveState = { changed: "archive" | "restore" | "failed" | null; id?: string }

export type NotificationActionState = {
  ok: boolean
  message: string
}

export const initialNotificationActionState: NotificationActionState = {
  ok: false,
  message: "",
}
