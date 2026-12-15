"use client"

import { useActionState } from "react"

import { Button } from "@/components/ui/button"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { archiveNotificationAction, markAllNotificationsReadAction } from "@/modules/notifications/actions"
import { initialNotificationActionState } from "@/modules/notifications/types"

export function MarkAllNotificationsReadButton() {
  const ko = useWorkspaceLanguage() === "ko"
  const [state, formAction, pending] = useActionState(
    markAllNotificationsReadAction,
    initialNotificationActionState
  )

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2"
      onSubmit={event => {
        if (!window.confirm(ko ? "필터로 숨긴 알림도 모두 읽음 처리할까요?" : "Mark all notifications as read, including those hidden by filters?")) event.preventDefault()
      }}>
      <Button disabled={pending} className="min-h-11" type="submit" variant="outline">
        {ko ? "모두 읽음 처리" : "Mark all as read"}
      </Button>
      {state.message ? (
        <span role="status" className="text-sm text-muted-foreground">{ko && state.ok ? "모두 읽음 처리했습니다." : state.message}</span>
      ) : null}
    </form>
  )
}

// Keep this form mounted when the archived row disappears after revalidation.
// Each row's button names this form, so undo survives even an empty result.
export function NotificationArchiveBar() {
  const ko = useWorkspaceLanguage() === "ko"
  const [state, submit, pending] = useActionState(archiveNotificationAction, { changed: null })
  const archived = state.changed === "archive"
  const label = state.changed === "failed" ? (ko ? "변경하지 못했습니다. 새로고침 후 다시 시도하세요." : "Could not update. Refresh and try again.")
    : archived ? (ko ? "알림을 보관했습니다." : "Notification archived.")
      : (ko ? "알림을 복원했습니다." : "Notification restored.")
  return <form action={submit} id="notification-archive" className="sticky top-20 z-10 empty:hidden">
    {(pending || state.changed) && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2">
      <span>{pending ? ko ? "저장 중…" : "Saving…" : label}</span>
      {!pending && state.id && <Button className="min-h-11" type="submit" variant="outline"
        name={archived ? "restore" : "archive"} value={state.id}>{ko ? "실행 취소" : "Undo"}</Button>}
    </div>}
  </form>
}
