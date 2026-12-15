import "server-only"

import { NotificationType } from "@prisma/client"

import { getPrismaClient } from "@/lib/prisma"
import { requireAuth } from "@/modules/auth/permissions"
import { notificationFilters, notificationSegments, notificationSegmentWhere, notificationTypeLabels } from "@/modules/notifications/types"

export async function getNotificationCenter({
  filter: requestedFilter,
  segment: requestedSegment,
  q: requestedSearch,
}: {
  filter?: string
  segment?: string
  q?: string
}) {
  const user = await requireAuth()
  const search = typeof requestedSearch === "string" ? requestedSearch.trim().slice(0, 150) : ""
  const segment = notificationSegments.find(([key]) => key === requestedSegment)?.[0] ?? "all"
  const filter = notificationFilters.find(([key]) => key === requestedFilter)?.[0] ?? "all"
  const typeFilter = getTypeFilter(filter)
  const db = getPrismaClient()
  const [notifications, school] = await Promise.all([db.notification.findMany({
    where: {
      userId: user.id,
      AND: [notificationSegmentWhere(segment)],
      ...(filter === "unread" ? { readAt: null } : {}),
      ...(typeFilter ? { type: { in: typeFilter } } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { body: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ [segment === "archived" ? "archivedAt" : "createdAt"]: "desc" }, { id: "desc" }],
    take: 101,
  }), db.organization.findUnique({ where: { id: user.organizationId }, select: { timezone: true } })])

  return {
    filter,
    segment,
    timezone: school?.timezone ?? "UTC",
    hasMore: notifications.length > 100,
    notifications: notifications.slice(0, 100).map((notification) => ({
      ...notification,
      typeLabel: notificationTypeLabels[notification.type] ?? notification.type,
    })),
    q: search,
    user,
  }
}

function getTypeFilter(filter: string): NotificationType[] | null {
  const map: Record<string, NotificationType[]> = {
    assignments: [
      "ASSIGNMENT_DUE",
      "NEW_ASSIGNMENT",
      "ASSIGNMENT_SUBMITTED",
      "ASSIGNMENT_GRADED",
    ],
    attendance: ["ATTENDANCE_CHANGED", "ATTENDANCE_UPDATED"],
    boards: ["NEW_POST", "NEW_COMMENT", "NEW_BOARD_POST", "NEW_BOARD_COMMENT"],
    documents: ["REPORT_CARD_AVAILABLE", "TRANSCRIPT_AVAILABLE"],
    grades: ["GRADE_PUBLISHED", "FINAL_GRADE_PUBLISHED"],
    messages: ["NEW_MESSAGE"],
    quizzes: ["QUIZ_OPENED", "NEW_QUIZ", "QUIZ_GRADED"],
  }

  return map[filter] ?? null
}
