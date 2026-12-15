import Link from "next/link"
import { Button } from "@/components/ui/button"
import { StudentQrRefresh } from "@/modules/attendance/student-qr"
import { AttendanceQrScanner } from "@/modules/attendance/qr-scanner"
import { recordSchoolAttendanceQr } from "@/modules/attendance/school-actions"
import { schoolScopeKey } from "@/modules/attendance/school-rules"
import { AttendanceStatusLabel, attendanceStyle, schoolStatusOrder } from "@/modules/attendance/status-display"
import { AttendanceTrend } from "./overview-attendance-chart"
import type { OverviewAttendanceData } from "./overview-attendance-data"

type SchoolDay = OverviewAttendanceData["bySchool"][string]

function checkInMessage(day: SchoolDay, ko: boolean) {
  if (day.needsSetup) return ko ? "등교 출석 일정을 먼저 설정하세요." : "Set a check-in schedule to start using the QR camera."
  if (day.checkInClosed) return ko ? "등교 출석 시간이 끝났습니다." : "Check-in has closed."
  if (day.opensAt) return ko ? `${day.opensAt}부터 출석할 수 있습니다.` : `Check-in opens at ${day.opensAt}.`
  return ko ? "현재 출석 시간이 아닙니다." : "No check-in window is open."
}

function Today({ schoolId, day, ko }: { schoolId: string; day: SchoolDay; ko: boolean }) {
  const scope = { organizationId: schoolId, campusId: null }
  const path = "/admin/attendance/today?" + new URLSearchParams({ scope: schoolScopeKey(schoolId, null) })
  return <section aria-labelledby="today-attendance-title" className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id="today-attendance-title" className="text-xl font-semibold">{ko ? "오늘 등교 출석" : "School attendance today"}</h2>
      <div className="flex flex-wrap gap-x-3 text-sm tabular-nums text-muted-foreground">
        {day.unconfirmed !== null && <span>{ko ? "출석률" : "Attendance rate"}{" "}
          <strong className="text-foreground">{day.rate === null ? "—" : day.rate.toFixed(1) + "%"}</strong>
        </span>}
        <time dateTime={day.date}>{day.date}</time>
      </div>
    </div>
    {day.unconfirmed !== null && <div className="flex flex-wrap gap-2">
      {schoolStatusOrder.map(status =>
        <Link key={status} href={`${path}&status=${status}`}
          className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-2 text-sm font-medium hover:underline ${attendanceStyle[status].surface}`}>
          <AttendanceStatusLabel status={status} school ko={ko} />
          <strong className="tabular-nums">{status === "PENDING" ? day.unconfirmed : day.counts[status]}</strong>
        </Link>)}
    </div>}
    {day.scannersOpen ?
      <div className={ko ? "[&>section]:border-0 [&>section]:p-0 [&_#attendance-scan-heading]:sr-only" : "[&>section]:border-0 [&>section]:p-0"}>
        <AttendanceQrScanner key={schoolId + day.date} recordAction={recordSchoolAttendanceQr.bind(null, scope)}
          manual={{ scope, date: day.date, label: day.name }} />
      </div> : <p className="text-sm text-muted-foreground">{checkInMessage(day, ko)}</p>}
    <div className="flex flex-wrap gap-2 max-sm:[&>*]:w-full">
      <StudentQrRefresh label={ko ? "출석 새로고침" : "Refresh attendance"} />
      {day.needsSetup ? <Button asChild>
        <Link href={path + "#school-attendance-schedule"}>{ko ? "일정 설정" : "Schedule settings"}</Link>
      </Button> : <Button asChild variant="outline">
        <Link href={path}>{ko ? "출석 명단 열기" : "Open attendance roster"}</Link>
      </Button>}
      <Button asChild variant="outline"><Link href={path + "&view=report"}>{ko ? "출석 통계" : "Attendance reports"}</Link></Button>
    </div>
  </section>
}

export function OverviewAttendance({ data, schoolId, ko }: {
  data: OverviewAttendanceData; schoolId?: string | null; ko: boolean
}) {
  const chart = <AttendanceTrend days={data.days} months={data.months} ko={ko} />
  if (!schoolId) return chart
  const day = data.bySchool[schoolId]
  if (!day) return <p className="text-sm text-muted-foreground">
    {ko ? "비활성 학교는 등교 출석을 사용할 수 없습니다." : "School attendance is unavailable for an inactive school."}
  </p>
  return <div className="grid min-w-0 gap-6 xl:grid-cols-2">
    <Today schoolId={schoolId} day={day} ko={ko} />
    {chart}
  </div>
}
