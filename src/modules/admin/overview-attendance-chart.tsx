"use client"

import { ChartColumn } from "lucide-react"
import { useState } from "react"
import { HelpTooltip } from "@/components/help-tooltip"
import { Button } from "@/components/ui/button"
import type { OverviewAttendanceData } from "./overview-attendance-data"

type Interval = "days" | "months"

function periodLabel(key: string | null, interval: Interval, offset: number, ko: boolean) {
  if (!key) {
    if (interval === "days") return ko ? (offset ? `${offset}일 전` : "오늘") : (offset ? `−${offset}d` : "Today")
    return ko ? (offset ? `${offset}개월 전` : "이번 달") : (offset ? `−${offset}mo` : "Now")
  }
  if (interval === "days") return key.slice(5).replace("-", "/")
  const month = Number(key.slice(5))
  return ko ? month + "월" : new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" }).format(new Date(key + "-01"))
}

export function AttendanceTrend({ days, months, ko }: Pick<OverviewAttendanceData, "days" | "months"> & { ko: boolean }) {
  const [interval, setInterval] = useState<Interval>("days")
  const points = interval === "days" ? days : months
  const labels = { days: ko ? "최근 7일" : "Last 7 days", months: ko ? "최근 6개월" : "Last 6 months" }
  return <section aria-labelledby="attendance-trend-title" className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <h2 id="attendance-trend-title" className="text-xl font-semibold">{ko ? "출석 추이" : "Attendance trend"}</h2>
        <HelpTooltip label={ko ? "출석률 계산 방법" : "How the attendance rate is calculated"}>
          {ko ? "각 학교 현지 날짜 기준으로 출석과 지각을 합쳐 출석·지각·결석 합계로 나눕니다. 인정 결석과 미확인은 제외합니다." :
            "Each school uses its local date. Arrived and late count toward attendance. The rate excludes excused and unconfirmed students."}
        </HelpTooltip>
      </div>
      <div role="group" aria-label={ko ? "출석 기간" : "Attendance period"} className="flex flex-wrap gap-1.5">
        {(["days", "months"] as const).map(key => <Button key={key} type="button"
          className="min-h-11 px-3 text-sm" variant={key === interval ? "default" : "outline"}
          aria-pressed={interval === key} onClick={() => setInterval(key)}>{labels[key]}</Button>)}
      </div>
    </div>
    {points.some(({ rate }) => rate !== null) ? (
      <ul aria-label={labels[interval]} className={`grid gap-0.5 text-center text-xs tabular-nums sm:text-sm ${interval === "days" ? "grid-cols-7" : "grid-cols-6"}`}>
        {points.map(({ label, rate }, i) => {
          const text = periodLabel(label, interval, points.length - i - 1, ko)
          const detail = rate === null ? (ko ? "집계 없음" : "No rate") : `${rate.toFixed(1)}%`
          return <li key={i} className="min-w-0" title={`${label ?? text} · ${detail}`}>
            <span className="sr-only">{label ?? text} {detail}</span>
            <div aria-hidden="true" className="space-y-1.5">
              <span className="font-semibold">{rate === null ? "—" : Math.round(rate) + "%"}</span>
              <div className="flex h-24 items-end justify-center border-b border-input">
                {rate !== null && <span className="w-3/5 max-w-10 rounded-t-sm bg-[#476C54]" style={{ height: rate + "%" }} />}
              </div>
              <span className="text-muted-foreground">{text}</span>
            </div>
          </li>
        })}
      </ul>
    ) : <p role="status" className="flex items-center gap-3 rounded-md bg-[#F7F8FA] p-5 text-sm text-[#515967]">
      <ChartColumn aria-hidden className="size-6 shrink-0" />
      {ko ? "선택한 기간에 출석률을 계산할 기록이 없습니다." : "No attendance rate is available for this period."}
    </p>}
  </section>
}
