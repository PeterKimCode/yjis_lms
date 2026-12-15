"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getWorkspaceCalendar } from "./actions"
import type { WorkspaceCalendar, WorkspaceEvent } from "./types"

type Props = { ko: boolean; organizationId?: string; close: () => void }
const kinds = {
  lesson: ["Lesson", "강의"],
  assignment: ["Assignment", "과제"],
  session: ["Class", "수업"],
  exam: ["Exam / Quiz", "시험과 퀴즈"],
  school: ["School", "학교"],
}
const edges = { start: ["starts", "시작"], end: ["ends", "종료"], due: ["due", "마감"], date: ["", ""] }

function monthDate(month: string, offset = 0, day = 1) {
  const [year, number] = month.split("-").map(Number)
  return new Date(Date.UTC(year, number - 1 + offset, day))
}

export function CalendarPanel({ ko, organizationId, close }: Props) {
  const [calendar, setCalendar] = useState<WorkspaceCalendar | null>(null)
  const [requested, setRequested] = useState<string>()
  const [selectedDay, setSelectedDay] = useState("")
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    getWorkspaceCalendar(requested, organizationId).then(data => {
      if (!active) return
      if (data.month) setCalendar(data)
      else setError(true)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [requested, organizationId, retry])

  if (error) return <div className="grid gap-3" role="alert">
    {ko ? "일정을 불러올 수 없습니다." : "Could not load your calendar."}
    <Button type="button" variant="outline" onClick={() => {
      setError(false); setRequested(undefined); setRetry(v => v + 1)
    }}>{ko ? "다시 시도" : "Retry"}</Button>
  </div>
  if (!calendar) return <p role="status">{ko ? "일정 불러오는 중…" : "Loading calendar…"}</p>

  const { month, events, today } = calendar
  const lang = ko ? 1 : 0
  const locale = ko ? "ko-KR" : "en-US"
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" })
  const dayLabel = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
  const first = monthDate(month)
  const totalDays = monthDate(month, 1, 0).getUTCDate()
  const byDay = new Map<string, WorkspaceEvent[]>()
  for (const event of events) {
    if (!byDay.has(event.day)) byDay.set(event.day, [])
    byDay.get(event.day)!.push(event)
  }
  const busy = requested !== undefined && month !== requested
  function changeMonth(next: string) {
    if (busy) return
    setSelectedDay("")
    if (month === next) return
    setRequested(next)
  }

  return <>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
      <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-disabled={busy} disabled={month === "1000-01"}
        onClick={() => changeMonth(monthDate(month, -1).toISOString().slice(0, 7))} aria-label={ko ? "이전 달" : "Previous month"}>
        <ChevronLeft className="size-5" aria-hidden />
      </Button>
      <h3 aria-live="polite" className="min-w-0 flex-1 text-center text-lg font-semibold">{busy ? ko ? "불러오는 중…" : "Loading…" : monthLabel.format(first)}</h3>
      <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-disabled={busy} disabled={month === "9999-12"}
        onClick={() => changeMonth(monthDate(month, 1).toISOString().slice(0, 7))} aria-label={ko ? "다음 달" : "Next month"}>
        <ChevronRight className="size-5" aria-hidden />
      </Button>
      <Button type="button" className="hidden sm:inline-flex" variant="outline" onClick={() => changeMonth(today.slice(0, 7))}>
        {ko ? "이번 달" : "This month"}
      </Button>
    </div>
    <div className="grid grid-cols-7 text-center tabular-nums">
      {(ko ? ["일", "월", "화", "수", "목", "금", "토"] : ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]).map(label =>
        <span key={label} className="pb-1 font-medium text-muted-foreground">{label}</span>)}
      {Array.from({ length: totalDays }, (_, index) => {
        const day = month + "-" + String(index + 1).padStart(2, "0")
        const count = byDay.get(day)?.length ?? 0
        return <button key={day} type="button"
          style={!index ? { gridColumnStart: first.getUTCDay() + 1 } : undefined}
          disabled={!count || busy} aria-current={day === today ? "date" : undefined} aria-pressed={selectedDay === day}
          aria-label={day + (ko ? " 일정 " + count + "건" : ", " + count + " events")}
          className="relative flex min-h-12 flex-col items-center justify-center rounded-md border border-transparent leading-tight aria-[current=date]:border-primary enabled:cursor-pointer enabled:bg-sidebar enabled:font-semibold enabled:hover:underline disabled:text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary"
          onClick={() => setSelectedDay(day === selectedDay ? "" : day)}>
          {index + 1}
          {count > 0 && <span className="text-xs font-semibold"><span className="sm:hidden">+</span>{count}<span className="hidden sm:inline">{ko ? "건" : count === 1 ? " event" : " events"}</span></span>}
        </button>
      })}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
      <div className="text-sm text-muted-foreground">{ko ? "각 학교 기준 시각" : "Times local to each school"}</div>
      {selectedDay && <Button type="button" variant="outline" onClick={() => setSelectedDay("")}>{ko ? "전체 일정" : "All dates"}</Button>}
      {today.slice(0, 7) !== month && <Button type="button" className="sm:hidden" variant="outline" onClick={() => changeMonth(today.slice(0, 7))}>
        {ko ? "이번 달" : "This month"}</Button>}
    </div>
    {calendar.truncated && <p role="status">{ko ? "일정이 많아 일부만 표시합니다." : "Some events are omitted in this busy month."}</p>}
    <div className="max-h-[38dvh] space-y-3 overflow-y-auto overscroll-contain pr-1" key={month + selectedDay}>
      {!events.length && <p role="status">{ko ? "이달 일정이 없습니다." : "No scheduled events this month."}</p>}
      {Array.from(byDay).map(([day, rows]) => selectedDay && day !== selectedDay ? null : (
        <section key={day}>
          <h3 className="font-semibold">{dayLabel.format(new Date(day))}{day === today && (ko ? " (오늘)" : " (Today)")}</h3>
          <ul className="divide-y">
            {rows.map(event => (
              <li key={event.id}>
                <Link href={event.href} prefetch={false} onNavigate={close}
                  className="grid min-w-0 gap-1 rounded-md py-3 wrap-anywhere hover:underline sm:grid-cols-[6rem_1fr]">
                  <span className="font-medium tabular-nums" title={event.timeZone}>{event.time || (ko ? "종일" : "All day")}</span>
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-primary">{(ko && event.titleKo) || event.title}</p>
                    <p>{kinds[event.kind][lang]} {edges[event.edge][lang]}</p>
                    <p className="text-muted-foreground">{event.subtitle}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  </>
}
