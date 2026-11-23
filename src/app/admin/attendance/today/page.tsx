import Link from "next/link"
import { notFound } from "next/navigation"
import type { Prisma } from "@prisma/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getPrismaClient } from "@/lib/prisma"
import { cn } from "@/lib/utils"
import { requireAdmin } from "@/modules/admin/access"
import { AdminPageHeader } from "@/modules/admin/components"
import { AdminAttendanceTabs } from "@/modules/attendance/admin-tabs"
import { AttendanceQrScanner } from "@/modules/attendance/qr-scanner"
import { recordSchoolAttendanceQr } from "@/modules/attendance/school-actions"
import { DailyAbsenceReview, DailyAttendanceEdit, SchoolScheduleForm } from "@/modules/attendance/school-controls"
import { dailyStudentSelect, effectiveSchoolSchedule, getSchoolAttendanceDay, getSchoolAttendanceScopes, getSchoolSchedules, schoolStudents, studentCampus } from "@/modules/attendance/school-data"
import { SchoolAttendanceReport } from "@/modules/attendance/school-report"
import { dailyLabels, dailyStatuses, minuteLabel, schoolPhase, schoolScopeKey, schoolTime } from "@/modules/attendance/school-rules"
import { AttendanceBadge, AttendanceStatusLabel, attendanceStyle, schoolStatusOrder } from "@/modules/attendance/status-display"
import { StudentQrRefresh } from "@/modules/attendance/student-qr"

const base = "/admin/attendance/today"
const pageSize = 24
const selectClass = "h-10 min-w-0 w-full rounded-md border bg-white px-2 text-sm"

function read(value: string | string[] | undefined, max = 120) {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

export default async function SchoolAttendanceToday({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const admin = await requireAdmin()
  const query = await searchParams
  const scopes = await getSchoolAttendanceScopes(admin.roleAssignments)
  const requested = read(query.scope)
  const selected = requested ? scopes.find((scope) => schoolScopeKey(scope.organizationId, scope.campusId) === requested) :
    scopes.find(({ organizationId }) => organizationId === admin.organizationId) ?? scopes[0]
  if (requested && !selected) notFound()
  if (!selected) return <div className="space-y-4"><AdminAttendanceTabs view="today" /><p>No active schools or campuses are in your scope.</p></div>
  const scope = { organizationId: selected.organizationId, campusId: selected.campusId }
  const scopeKey = schoolScopeKey(scope.organizationId, scope.campusId)
  const url = (params: Record<string, string> = {}) => `${base}?${new URLSearchParams({ scope: scopeKey, ...params })}`
  const report = query.view === "report"
  const now = new Date()
  const header = (
    <>
      <AdminPageHeader title="School attendance" description="" />
      <AdminAttendanceTabs view="today" />
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-white p-3">
        <form action={base} className="flex min-w-0 flex-wrap items-end gap-2">
          {report ? <input type="hidden" name="view" value="report" /> : null}
          <label className="grid min-w-0 max-w-full gap-1 text-sm font-medium">School or campus
            <select name="scope" defaultValue={scopeKey} className={selectClass}>
              {scopes.map((item) => {
                const key = schoolScopeKey(item.organizationId, item.campusId)
                return <option key={key} value={key}>{item.label}</option>
              })}
            </select>
          </label>
          {scopes.length > 1 ? <Button variant="outline" type="submit">Apply</Button> : null}
        </form>
        <nav aria-label="School attendance views" className="flex flex-wrap gap-2">
          <Button asChild variant={report ? "outline" : "default"}><Link href={url()} aria-current={!report ? "page" : undefined}>Today</Link></Button>
          <Button asChild variant={report ? "default" : "outline"}><Link href={url({ view: "report" })} aria-current={report ? "page" : undefined}>Attendance reports</Link></Button>
        </nav>
      </div>
    </>
  )
  if (report) return <div className="space-y-4">
    {header}
    <SchoolAttendanceReport scope={scope} scopeKey={scopeKey} today={schoolTime(now, selected.timezone).date} now={now} query={{
      interval: read(query.interval, 8), date: read(query.date, 10), student: read(query.student, 80), name: read(query.name),
    }} />
  </div>
  const schedules = await getSchoolSchedules(scope.organizationId)
  const hasOverride = schedules.some((item) => item.scopeKey === scopeKey)
  const { time, schedule, phase, recordOnDay, settled, schoolDay, hasOverrides, scannersOpen, canReview } =
    getSchoolAttendanceDay(scope, selected.timezone, schedules, now)
  const scheduled = (value: ReturnType<typeof schoolPhase>) => value !== "setup" && value !== "closed-day"
  const prs = getPrismaClient()
  const q = read(query.q)
  const grade = read(query.grade, 80)
  const homeroom = read(query.homeroom, 80)
  const filter = (["PENDING", ...dailyStatuses] as const).find((status) => status === query.status)
  const requestedPage = Number(read(query.page, 5))
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 1000) : 1
  const people: Prisma.UserWhereInput = {
    ...schoolStudents(scope, now),
    AND: [
      schoolDay,
      ...(q ? [{ name: { contains: q, mode: "insensitive" as const } }] : []),
      ...(grade || homeroom ? [{ studentProfile: { ...(grade ? { currentGradeLevelId: grade } : {}), ...(homeroom ? { homeroomId: homeroom } : {}) } }] : []),
    ],
  }
  const statusWhere: Prisma.UserWhereInput = filter === "PENDING" ? { schoolAttendanceRecords: { none: settled } } :
    filter ? { schoolAttendanceRecords: { some: { ...recordOnDay, status: filter } } } : {}
  const placementScope = {
    organizationId: scope.organizationId,
    ...(scope.campusId ? { OR: [{ campusId: scope.campusId }, { campusId: null }] } : {}),
  }
  const [total, counts, students, grades, homerooms] = await Promise.all([
    prs.user.count({ where: people }),
    prs.schoolAttendanceRecord.groupBy({
      by: ["status"], where: { ...settled, student: people }, _count: { _all: true },
    }),
    prs.user.findMany({
      where: { AND: [people, statusWhere] }, orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize, take: pageSize + 1,
      select: {
        ...dailyStudentSelect,
        schoolAttendanceRecords: {
          where: recordOnDay, take: 1,
          select: { id: true, status: true, checkedInAt: true, note: true, updatedById: true, updatedAt: true },
        },
      },
    }),
    prs.gradeLevel.findMany({ where: placementScope, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prs.homeroom.findMany({ where: placementScope, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ])
  const summaries = new Map(counts.map((item) => [item.status, item._count._all]))
  summaries.set("PENDING", total - counts.reduce((sum, count) => sum + count._count._all, 0))
  const rows = students.slice(0, pageSize).map((student) => {
    const campusId = studentCampus(student, scope.organizationId)
    const studentPhase = schoolPhase(effectiveSchoolSchedule(schedules, { ...scope, campusId }), time)
    const record = student.schoolAttendanceRecords[0]
    return { student, record, studentPhase, status: (record?.status ?? "PENDING") as keyof typeof dailyLabels }
  })
  const staffIds = [...new Set(rows.flatMap(({ record }) => record?.updatedById ? [record.updatedById] : []))]
  const recordIds = rows.flatMap(({ record }) => record?.updatedById ? [record.id] : [])
  const [staffRows, changes] = await Promise.all([
    staffIds.length ? prs.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : [],
    recordIds.length ? prs.auditLog.findMany({
      where: { organizationId: scope.organizationId, entityType: "SchoolAttendanceRecord", entityId: { in: recordIds },
        action: { in: ["school-attendance.check-in", "school-attendance.revise", "school-attendance.absence"] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], distinct: ["entityId"], select: { entityId: true, action: true },
    }) : [],
  ])
  const staff = new Map(staffRows.map(({ id, name }) => [id, name]))
  const source = new Map(changes.map(({ entityId, action }) => [entityId, action]))
  const pendingIds = rows.filter(({ studentPhase, status }) => studentPhase === "review" && status === "PENDING").map(({ student }) => student.id)
  const paging = { q, grade, homeroom, status: filter ?? "" }

  return (
    <div className="space-y-4">
      {header}
      <section className="space-y-3" aria-label="Today’s school check-in">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="wrap-break-word text-lg font-semibold">{selected.label} · {time.date}</h2>
            {schedule ? <p className="text-sm text-muted-foreground">Check-in {minuteLabel(schedule.opensMinute)}–{minuteLabel(schedule.closesMinute)} · Late from {minuteLabel(schedule.lateMinute)}{hasOverrides ? " · Campus hours may differ" : ""}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <StudentQrRefresh label="Refresh attendance" />
            <Button variant="outline" asChild><a href="#school-attendance-schedule">Schedule settings</a></Button>
          </div>
        </div>
        {scannersOpen ? <AttendanceQrScanner key={scopeKey} recordAction={recordSchoolAttendanceQr.bind(null, scope)} /> :
          <p className="rounded-lg border bg-slate-50 p-3 text-sm">
            {canReview ? "Check-in has closed. Review unconfirmed students." :
              phase === "before" && schedule ? `The QR camera opens at ${minuteLabel(schedule.opensMinute)}.` :
                phase === "setup" ? "Set school or campus hours to begin daily attendance." : "No check-in window is open today."}
          </p>}
        <nav aria-label="Filter today by attendance status" className="grid grid-cols-2 gap-2 lg:grid-cols-5">
          {schoolStatusOrder.map((status) => (
            <Link key={status} href={url({ ...paging, status: filter === status ? "" : status })}
              aria-current={filter === status ? "page" : undefined}
              className={cn("flex flex-col items-start gap-1 rounded-lg border p-3 text-sm hover:underline aria-[current=page]:ring-2 aria-[current=page]:ring-current aria-[current=page]:ring-inset", attendanceStyle[status].surface)}>
              <AttendanceStatusLabel status={status} school /><span className="text-xl font-bold tabular-nums">{summaries.get(status) ?? 0}</span>
            </Link>
          ))}
        </nav>
      </section>
      <form action={base} className="grid gap-2 rounded-lg border bg-white p-3 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto] xl:items-end">
        <input type="hidden" name="scope" value={scopeKey} />
        <label className="grid gap-1 text-sm">Student name
          <Input name="q" defaultValue={q} maxLength={120} className="h-10 bg-white" />
        </label>
        <label className="grid gap-1 text-sm">
          <span id="school-attendance-grade">Grade</span>
          <select name="grade" aria-labelledby="school-attendance-grade" defaultValue={grade} className={selectClass}>
            <option value="">All grades</option>
            {grades.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span id="school-attendance-homeroom">Homeroom</span>
          <select name="homeroom" aria-labelledby="school-attendance-homeroom" defaultValue={homeroom} className={selectClass}>
            <option value="">All homerooms</option>
            {homerooms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span id="school-attendance-status">Status</span>
          <select name="status" aria-labelledby="school-attendance-status" defaultValue={filter ?? ""} className={selectClass}>
            <option value="">All statuses</option>
            {(["PENDING", ...dailyStatuses] as const).map((status) => <option key={status} value={status}>{dailyLabels[status]}</option>)}
          </select>
        </label>
        <Button variant="outline" type="submit">Filter</Button>
      </form>
      <DailyAbsenceReview key={`${url(paging)}:${page}:${time.date}`} scope={scope} schoolDate={time.date} studentIds={pendingIds} />
      {rows.length ? <ul className="divide-y rounded-lg border bg-white">
        {rows.map(({ student, status, record, studentPhase }) => (
          <li key={student.id} className="grid min-w-0 items-start gap-2 p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1fr)_minmax(13rem,1fr)] lg:gap-4">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="wrap-break-word font-semibold">{student.name}</h3>
              <div className="lg:hidden"><AttendanceBadge status={status} school /></div>
              <p className="basis-full wrap-break-word text-xs text-muted-foreground">{[student.studentProfile?.campus?.name, student.studentProfile?.currentGradeLevel?.name, student.studentProfile?.homeroom?.name].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="hidden lg:block"><AttendanceBadge status={status} school /></div>
            <div className="min-w-0 space-y-0.5 wrap-break-word text-sm">
              {record?.checkedInAt ? <p className="font-medium tabular-nums">Checked in {minuteLabel(schoolTime(record.checkedInAt, selected.timezone).minute)}</p> : null}
              {record?.updatedById ? (
                <p className="text-xs text-muted-foreground">
                  {source.get(record.id) === "school-attendance.check-in" ? "QR check-in" : source.has(record.id) ? "Manually updated" : "Recorded"} · {staff.get(record.updatedById) ?? "School staff"} · {minuteLabel(schoolTime(record.updatedAt, selected.timezone).minute)}
                </p>
              ) : null}
              {record?.note ? <p>{record.note}</p> : null}
            </div>
            <div className="flex flex-wrap items-start gap-2">
              <Button size="sm" asChild variant="outline"><Link href={url({ view: "report", student: student.id })}>Report</Link></Button>
              {scheduled(studentPhase) ? (
                <DailyAttendanceEdit key={`${time.date}:${student.id}:${status}:${record?.note ?? ""}`} scope={scope}
                  schoolDate={time.date} studentId={student.id} studentName={student.name}
                  status={status} note={record?.note ?? null} canConfirmAbsence={studentPhase === "review"} />
              ) : null}
            </div>
          </li>
        ))}
      </ul> : <p className="rounded-lg border bg-white p-4">No students match today’s schedule and filters.</p>}
      <nav aria-label="School attendance pages" className="flex flex-wrap gap-2">
        {page > 1 ? <Button asChild variant="outline"><Link href={url({ ...paging, page: String(page - 1) })}>Previous</Link></Button> : null}
        {students.length > pageSize ? <Button asChild variant="outline"><Link href={url({ ...paging, page: String(page + 1) })}>Next</Link></Button> : null}
      </nav>
      <section id="school-attendance-schedule" aria-labelledby="school-attendance-schedule-title" className="scroll-mt-24 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="school-attendance-schedule-title" className="text-lg font-semibold">Schedule settings</h2>
          {scope.campusId && !hasOverride && schedule ? <p className="text-sm text-muted-foreground">Using the school schedule</p> : null}
        </div>
        <SchoolScheduleForm key={`${scopeKey}:${JSON.stringify(schedule)}`} scope={scope} schedule={schedule} hasOverride={hasOverride} />
      </section>
    </div>
  )
}
