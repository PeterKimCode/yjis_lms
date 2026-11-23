import { dailyStatuses } from "./school-rules"

export type ReportInterval = "week" | "month"
export type SchoolAttendanceCounts = Record<(typeof dailyStatuses)[number], number>

const asDate = (key: string) => new Date(`${key}T00:00:00Z`)
const dateKey = (date: Date) => date.toISOString().slice(0, 10)

function shiftDay(key: string, days: number) {
  const date = asDate(key)
  date.setUTCDate(date.getUTCDate() + days)
  return dateKey(date)
}

function monthStart(key: string, offset = 0) {
  const date = asDate(`${key.slice(0, 7)}-01`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  return dateKey(date)
}

export function schoolReportPeriod(today: string, interval: ReportInterval, date?: string) {
  const parsed = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= "2000-01-01" && date <= today ? asDate(date) : null
  const anchor = parsed && !Number.isNaN(parsed.valueOf()) && dateKey(parsed) === date ? date : today
  const start = interval === "month" ? monthStart(anchor) : shiftDay(anchor, -((asDate(anchor).getUTCDay() + 6) % 7))
  const next = interval === "month" ? monthStart(start, 1) : shiftDay(start, 7)
  const previous = interval === "month" ? monthStart(start, -1) : shiftDay(start, -7)
  const end = shiftDay(next, -1)
  const cutoff = end < today ? end : today
  const dates: string[] = []
  for (let date = start; date <= cutoff; date = shiftDay(date, 1)) dates.push(date)
  return { anchor, start, end, cutoff, dates, previous: previous >= "2000-01-01" ? previous : null, next: next <= today ? next : null }
}

export function emptySchoolAttendanceCounts(): SchoolAttendanceCounts {
  return { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 }
}

export function schoolAttendanceRate(counts: SchoolAttendanceCounts) {
  const attended = counts.PRESENT + counts.LATE
  const counted = attended + counts.ABSENT
  return counted ? 100 * attended / counted : null
}
