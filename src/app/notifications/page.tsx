import Link from "next/link"
import { CurrentWorkspaceShell } from "@/components/current-workspace-shell"
import { HelpTooltip } from "@/components/help-tooltip"
import { Button } from "@/components/ui/button"
import { workspaceLanguage } from "@/lib/workspace-language"
import { getPostLoginPath } from "@/modules/auth/roles"
import { StatusBadge } from "@/modules/dashboards/components"
import { markNotificationReadAction, markNotificationUnreadAction, openNotificationAction } from "@/modules/notifications/actions"
import { getNotificationCenter } from "@/modules/notifications/data"
import { MarkAllNotificationsReadButton, NotificationArchiveBar } from "@/modules/notifications/notification-actions"
import { notificationFilters, notificationSegments } from "@/modules/notifications/types"

export const metadata = { title: "Notifications" }

type Alerts = Awaited<ReturnType<typeof getNotificationCenter>>["notifications"]
const filterKo = { all: "전체", unread: "읽지 않음", messages: "메시지", assignments: "과제",
  quizzes: "시험과 퀴즈", grades: "성적", boards: "게시판", documents: "증명서", attendance: "출석" }
const typeKo: Record<string, string> = { Assignment: "과제", Attendance: "출석", Grade: "성적", Board: "게시판",
  Message: "메시지", Quiz: "시험과 퀴즈", Document: "증명서", System: "시스템" }

export default async function NotificationsPage({ searchParams }: {
  searchParams: Promise<{ filter?: string; segment?: string; q?: string }>
}) {
  const [data, language] = await Promise.all([getNotificationCenter(await searchParams), workspaceLanguage()])
  const { filter, segment, notifications, q, user, timezone, hasMore } = data
  const ko = language === "ko"
  const archived = segment === "archived"
  const unread = notifications.filter(item => !item.readAt)
  const read = notifications.filter(item => item.readAt)
  const params = new URLSearchParams()
  if (q) params.set("q", q)
  if (filter !== "all") params.set("filter", filter)
  function href(key: string) {
    const query = new URLSearchParams(params)
    if (key !== "all") query.set("segment", key)
    return "/notifications" + (query.size ? "?" + query : "")
  }
  const formatter = new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US", {
    dateStyle: "medium", timeStyle: "short", timeZone: timezone,
  })
  function group(rows: Alerts, heading: string) {
    if (!rows.length) return null
    return (
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{heading} ({rows.length})</h2>
        <div className="divide-y border-y">
          {rows.map(item => (
            <article key={item.id} className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2 py-4">
              <div className="min-w-0 flex-1 basis-72 space-y-1 wrap-anywhere">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge label={ko ? typeKo[item.typeLabel] ?? item.typeLabel : item.typeLabel} value={item.type} />
                  {!item.readAt && <StatusBadge label={ko ? "읽지 않음" : "Unread"} value="PENDING" />}
                  <time dateTime={item.createdAt.toISOString()} className="text-sm text-muted-foreground">{formatter.format(item.createdAt)}</time>
                </div>
                <h3 className="font-semibold">{item.title}</h3>
                {item.body && <p className="text-muted-foreground">{item.body}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {!archived && item.actionUrl && (
                  <form action={openNotificationAction}>
                    <input name="notificationId" type="hidden" value={item.id} />
                    <Button className="min-h-11" type="submit">{ko ? "열기" : "Open"}</Button>
                  </form>
                )}
                {!archived && (
                  <form action={item.readAt ? markNotificationUnreadAction : markNotificationReadAction}>
                    <input name="notificationId" type="hidden" value={item.id} />
                    <Button className="min-h-11" type="submit" variant="outline">
                      {item.readAt ? ko ? "읽지 않음 처리" : "Mark unread" : ko ? "읽음 처리" : "Mark read"}
                    </Button>
                  </form>
                )}
                <Button className="min-h-11" form="notification-archive" name={archived ? "restore" : "archive"}
                  value={item.id} type="submit" variant="outline">
                  {archived ? ko ? "복원" : "Restore" : ko ? "보관" : "Archive"}
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>
    )
  }

  return (
    <CurrentWorkspaceShell>
      <main className="app-shell-surface min-w-0 flex-1 px-4 py-8">
        <div className="mx-auto w-full max-w-6xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-tight lms-help-heading">
              {ko ? "알림" : "Notifications"}
              <HelpTooltip>{ko ? "메시지, 과제, 시험, 검토 요청은 확인할 알림에 표시됩니다. 읽음 여부로 업무 완료를 판단하지 않습니다." :
                "Follow up includes messages, assignments, exams and review requests. Marking an alert read does not complete the task."}</HelpTooltip>
            </h1>
            <Button asChild className="min-h-11" variant="outline">
              <Link href={getPostLoginPath(user.roleAssignments)}>{ko ? "첫 화면" : "Back"}</Link>
            </Button>
          </div>
          <nav aria-label={ko ? "알림 분류" : "Notification sections"} className="flex flex-wrap gap-1 border-b pb-2">
            {notificationSegments.map(([key, label, localized]) => (
              <Link key={key} href={href(key)} aria-current={key === segment ? "page" : undefined}
                className="inline-flex min-h-11 items-center rounded-lg px-3 font-semibold hover:bg-muted aria-[current=page]:bg-foreground aria-[current=page]:text-white">
                {ko ? localized : label}
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <form action="/notifications" className="flex min-w-0 grow basis-full flex-wrap xl:basis-[38rem] items-center gap-2">
              <input type="hidden" name="segment" value={segment} />
              <input className="h-11 min-w-0 grow basis-full rounded-lg sm:basis-52 border border-input bg-background px-3 text-base md:max-w-sm"
                defaultValue={q} key={q} name="q" maxLength={150} type="search"
                aria-label={ko ? "알림 검색" : "Search notifications"} placeholder={ko ? "알림 검색" : "Search notifications…"} />
              <select className="h-11 w-full max-w-full rounded-lg border border-input bg-background px-3 text-base sm:w-auto"
                key={filter} defaultValue={filter} name="filter" aria-label={ko ? "알림 필터" : "Notification filter"}>
                {notificationFilters.map(([value, label]) => <option key={value} value={value}>{ko ? filterKo[value] : label}</option>)}
              </select>
              <Button className="min-h-11" type="submit" variant="outline">{ko ? "적용" : "Filter"}</Button>
              <Button asChild className="min-h-11" variant="ghost"><Link href="/notifications">{ko ? "초기화" : "Reset"}</Link></Button>
            </form>
            {!archived && <MarkAllNotificationsReadButton />}
          </div>
          <NotificationArchiveBar key={href(segment)} />
          {hasMore && <p className="text-muted-foreground">{ko ? "최근 100건을 표시합니다. 검색어로 범위를 좁히세요." : "Showing the latest 100. Use search to narrow the list."}</p>}
          {archived ? group(notifications, ko ? "보관함" : "Archived") : <>
            {group(unread, ko ? "읽지 않음" : "Unread")}
            {group(read, ko ? "읽음" : "Read")}
          </>}
          {!notifications.length && <p role="status" className="py-8 text-center text-muted-foreground">
            {q || filter !== "all" ? ko ? "조건에 맞는 알림이 없습니다." : "No alerts match these filters."
              : ko ? "이 분류에 알림이 없습니다." : "No notifications in this section."}
          </p>}
        </div>
      </main>
    </CurrentWorkspaceShell>
  )
}
