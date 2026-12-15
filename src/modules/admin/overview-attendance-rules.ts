import { dailyStatuses } from "../attendance/school-rules"
import { emptySchoolAttendanceCounts, schoolAttendanceRate } from "../attendance/school-report-rules"

// Index each school by its own local today, rather than the browser or server day.
export function attendanceWindow(date: string) {
  const end = new Date(date + "T00:00:00Z")
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(end)
    day.setUTCDate(end.getUTCDate() + i - 6)
    return day.toISOString().slice(0, 10)
  })
  const months = Array.from({ length: 6 }, (_, i) =>
    new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + i - 5, 1)).toISOString().slice(0, 7))
  return { date, days, months, start: months[0] + "-01" }
}

type Window = ReturnType<typeof attendanceWindow>
type RecordCount = {
  organizationId: string
  schoolDate: string
  status: string
  _count: { _all: number }
}

function buckets(windows: Window[], interval: "months" | "days") {
  return Array.from({ length: interval === "days" ? 7 : 6 }, (_, i) => {
    const date = windows[0]?.[interval][i]
    // A combined plot can span two local dates at midnight. Label it relatively.
    const label = date && windows.every(w => w[interval][i] === date) ? date : null
    return { label, counts: emptySchoolAttendanceCounts() }
  })
}

export function attendanceSeries(schools: Map<string, Window>, records: RecordCount[]) {
  const windows = [...schools.values()]
  const days = buckets(windows, "days")
  const months = buckets(windows, "months")
  const today = new Map([...schools.keys()].map(id => [id, emptySchoolAttendanceCounts()]))
  for (const row of records) {
    const span = schools.get(row.organizationId)
    const status = dailyStatuses.find(key => row.status === key)
    if (!span || !status || row.schoolDate < span.start || row.schoolDate > span.date) continue
    const month = months[span.months.indexOf(row.schoolDate.slice(0, 7))]
    const day = days[span.days.indexOf(row.schoolDate)]
    const school = today.get(row.organizationId)
    if (month) month.counts[status] += row._count._all
    if (day) day.counts[status] += row._count._all
    if (school && row.schoolDate === span.date) school[status] += row._count._all
  }
  // Combine student counts first. Averaging percentages gives a single student
  // the same weight as a school of hundreds.
  const rates = (series: typeof days) => series.map(({ label, counts }) => ({
    label, rate: schoolAttendanceRate(counts),
  }))
  return { days: rates(days), months: rates(months), today }
}
