"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"

import { getPrismaClient } from "@/lib/prisma"
import { requireAuth } from "@/modules/auth/permissions"
import {
  archiveNotification,
  restoreNotification,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
} from "@/modules/notifications/service"
import type { ArchiveState, NotificationActionState } from "@/modules/notifications/types"

const notificationSchema = z.object({
  notificationId: z.string().min(1),
})

export async function markNotificationReadAction(formData: FormData) {
  const user = await requireAuth()
  const data = notificationSchema.parse(Object.fromEntries(formData.entries()))
  await markNotificationRead(data.notificationId, user.id)
  revalidateNotifications()
}

export async function markNotificationUnreadAction(formData: FormData) {
  const user = await requireAuth()
  const data = notificationSchema.parse(Object.fromEntries(formData.entries()))
  await markNotificationUnread(data.notificationId, user.id)
  revalidateNotifications()
}

export async function archiveNotificationAction(_: ArchiveState, formData: FormData): Promise<ArchiveState> {
  const user = await requireAuth()
  const restore = formData.has("restore")
  const id = formData.get(restore ? "restore" : "archive")
  if (typeof id !== "string" || !id || id.length > 128) return { changed: "failed" }
  const change = restore ? restoreNotification : archiveNotification
  try {
    if (!(await change(id, user.id)).count) return { changed: "failed" }
  } catch {
    return { changed: "failed" }
  }
  revalidateNotifications()
  return { changed: restore ? "restore" : "archive", id }
}

export async function openNotificationAction(formData: FormData) {
  const user = await requireAuth()
  const data = notificationSchema.parse(Object.fromEntries(formData.entries()))
  const notification = await getPrismaClient().notification.findFirst({
    where: { id: data.notificationId, userId: user.id, archivedAt: null },
    select: { actionUrl: true },
  })

  if (!notification?.actionUrl) {
    redirect("/notifications")
  }

  await markNotificationRead(data.notificationId, user.id)
  revalidateNotifications()
  redirect(notification.actionUrl)
}

export async function markAllNotificationsReadAction(): Promise<NotificationActionState> {
  const user = await requireAuth()
  await markAllNotificationsRead(user.id)
  revalidateNotifications()

  return { ok: true, message: "All notifications marked as read." }
}

function revalidateNotifications() {
  revalidatePath("/notifications")
  revalidatePath("/admin")
  revalidatePath("/instructor")
  revalidatePath("/student")
  revalidatePath("/parent")
}
