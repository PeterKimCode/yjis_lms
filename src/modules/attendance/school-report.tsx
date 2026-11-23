import Link from "next/link"
import { notFound } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getPrismaClient } from "@/lib/prisma"
import { schoolStudents, type SchoolScope } from "./school-data"
import { dailyLabels, dailyStatuses } from "./school-rules"
import { emptySchoolAttendanceCounts, schoolAttendanceRate, schoolReportPeriod, type SchoolAttendanceCounts } from "./school-report-rules"
import { AttendanceStatusLabel, attendanceStyle } from "./status-display"

const base = "/admin/attendance/today"
const reportStatuses = ["PRESENT", "LATE", "ABSENT", "EXCUSED"] as const
type ReportQuery = { interval: string; date: string; student: string; name: string }

function RateChart({ title, days, total, individual }: {
  title: string
  days: { date: string; counts: SchoolAttendanceCounts }[]
  total: SchoolAttendanceCounts
  individual: boolean
}) {
  const rate = schoolAttendanceRate(total)
  return (
    <section aria-label={title} className="space-y-4 rounded-lg border bg-white p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-2xl font-bold tabular-nums">{rate === null ? "—" : `${rate.toFixed(1)}%`} <span className="text-sm font-medium">attendance rate</span></p>
      </div>
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {reportStatuses.map((status) => (
          <li key={status} className={`flex flex-wrap justify-between gap-1 rounded-md border px-2.5 py-2 text-sm ${attendanceStyle[status].surface}`}>
            <AttendanceStatusLabel status={status} school /><span className="font-bold tabular-nums">{total[status]}</span>
          </li>
        ))}
      </ul>
      {reportStatuses.some((status) => total[status] > 0) ? (
        <ul aria-label="Daily attendance breakdown" className="grid grid-cols-3 gap-2 sm:grid-cols-5 xl:grid-cols-7">
          {days.map(({ date, counts }) => {
            const recorded = reportStatuses.reduce((sum, status) => sum + counts[status], 0)
            const dayRate = schoolAttendanceRate(counts)
            const label = reportStatuses.filter((status) => counts[status]).map((status) => `${dailyLabels[status]} ${counts[status]}`).join(", ")
            return (
              <li key={date} className="min-w-0 space-y-1.5 rounded-md border p-2 text-xs" title={label || "No confirmed records"}>
                <div className="flex flex-wrap items-center justify-between gap-x-1">
                  <time dateTime={date}>{date.slice(5).replace("-", "/")}</time>
                  <span className="font-semibold tabular-nums">{dayRate === null ? "—" : `${dayRate.toFixed(0)}%`}</span>
                </div>
                <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={label || "No confirmed records"}>
                  {reportStatuses.map((status) => counts[status] > 0 &&
                    <span key={status} className={attendanceStyle[status].fill} style={{ width: `${100 * counts[status] / recorded}%` }} />)}
                </div>
                <p className="text-muted-foreground">{recorded ? individual ? label : `${recorded} recorded` : "No records"}</p>
              </li>
            )
          })}
        </ul>
      ) : <p className="rounded-md bg-slate-50 p-3 text-sm">No confirmed attendance in this period.</p>}
    </section>
  )
}

export async function SchoolAttendanceReport({ scope, scopeKey, today, now, query }: {
  scope: SchoolScope
  scopeKey: string
  today: string
  now: Date
  query: ReportQuery
}) {
  const interval = query.interval === "week" ? "week" : "month"
  const range = schoolReportPeriod(today, interval, query.date)
  const prisma = getPrismaClient()
  const roster = schoolStudents(scope, now)
  const [student, choices] = await Promise.all([
    query.student ? prisma.user.findFirst({ where: { ...roster, id: query.student }, select: { id: true, name: true } }) : null,
    prisma.user.findMany({
      where: { ...roster, ...(query.name ? { name: { contains: query.name, mode: "insensitive" } } : {}) },
      select: { id: true, name: true, studentProfile: { select: { campus: { select: { name: true } }, homeroom: { select: { name: true } } } } },
      orderBy: [{ name: "asc" }, { id: "asc" }], take: 21,
    }),
  ])
  if (query.student && !student) notFound()
  const url = (params: Partial<ReportQuery>) => `${base}?${new URLSearchParams({
    scope: scopeKey, view: "report", interval, date: range.anchor, student: query.student, name: query.name, ...params,
  })}`
  const rows = await prisma.schoolAttendanceRecord.groupBy({
    by: ["schoolDate", "status"],
    where: {
      organizationId: scope.organizationId,
      ...(scope.campusId ? { campusId: scope.campusId } : {}),
      ...(student ? { studentId: student.id } : {}),
      schoolDate: { gte: range.start, lte: range.cutoff },
      status: { in: [...dailyStatuses] },
    },
    _count: { _all: true },
  })
  const total = emptySchoolAttendanceCounts()
  const byDate = new Map<string, SchoolAttendanceCounts>()
  for (const row of rows) {
    const status = dailyStatuses.find((value) => value === row.status)
    if (!status) continue
    const dateCounts = byDate.get(row.schoolDate) ?? emptySchoolAttendanceCounts()
    dateCounts[status] = row._count._all
    byDate.set(row.schoolDate, dateCounts)
    total[status] += row._count._all
  }
  return (
    <div className="space-y-4">
      <section aria-label="Report filters" className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4">
        <nav aria-label="Report interval" className="flex w-full flex-wrap gap-2">
          {(["week", "month"] as const).map((period) => (
            <Button key={period} variant={interval === period ? "default" : "outline"} asChild>
              <Link href={url({ interval: period })} aria-current={interval === period ? "page" : undefined}>{period === "week" ? "Weekly" : "Monthly"}</Link>
            </Button>
          ))}
        </nav>
        <form action={base} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="scope" value={scopeKey} />
          <input type="hidden" name="view" value="report" />
          <input type="hidden" name="student" value={query.student} />
          <input type="hidden" name="name" value={query.name} />
          <input type="hidden" name="interval" value={interval} />
          <label className="grid gap-1 text-sm">Date in period
            <Input type="date" name="date" required defaultValue={range.anchor} min="2000-01-01" max={today} />
          </label>
          <Button type="submit">Show report</Button>
        </form>
        <nav aria-label="Report period" className="flex flex-wrap gap-2">
          {range.previous ? <Button variant="outline" asChild><Link href={url({ date: range.previous })}>Previous {interval}</Link></Button> : null}
          {range.next ? <Button variant="outline" asChild><Link href={url({ date: range.next })}>Next {interval}</Link></Button> : null}
        </nav>
        <p className="w-full text-sm font-medium">{range.start} – {range.end}</p>
      </section>
      <nav aria-label="Attendance report scope" className="flex flex-wrap gap-2">
        <Button variant={student ? "outline" : "default"} asChild><Link href={url({ student: "", name: "" })} aria-current={!student ? "page" : undefined}>Overall</Link></Button>
        <Button variant={student ? "default" : "outline"} asChild><a href="#attendance-report-students">By student{student ? ` · ${student.name}` : ""}</a></Button>
      </nav>
      <RateChart title={student ? student.name : "Overall school attendance"} days={range.dates.map((date) => ({ date, counts: byDate.get(date) ?? emptySchoolAttendanceCounts() }))} total={total} individual={!!student} />
      <p className="text-sm text-muted-foreground">Attendance rate = (Arrived + Late) ÷ (Arrived + Late + Absent). Excused and unconfirmed days are excluded. Days without confirmed records are shown as no records.</p>
      <section id="attendance-report-students" className="scroll-mt-24 space-y-3 rounded-lg border bg-white p-4">
        <h2 className="text-lg font-semibold">Find a student</h2>
        <form action={base} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="scope" value={scopeKey} />
          <input type="hidden" name="view" value="report" />
          <input type="hidden" name="interval" value={interval} />
          <input type="hidden" name="date" value={range.anchor} />
          <input type="hidden" name="student" value={query.student} />
          <label className="grid min-w-0 gap-1 text-sm">Student name<Input name="name" defaultValue={query.name} maxLength={120} /></label>
          <Button variant="outline" type="submit">Search</Button>
        </form>
        {choices.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {choices.slice(0, 20).map(({ id, name, studentProfile }) => (
            <li key={id}>
              <Link href={url({ student: id })} aria-current={student?.id === id ? "page" : undefined}
                className="block rounded-md border px-3 py-2 text-sm wrap-break-word hover:border-current aria-[current=page]:border-current aria-[current=page]:bg-slate-50">
                <span className="font-medium">{name}</span>
                <span className="block text-xs text-muted-foreground">{[studentProfile?.campus?.name, studentProfile?.homeroom?.name].filter(Boolean).join(" · ")}</span>
              </Link>
            </li>
          ))}
        </ul> : <p className="text-sm">No students match this search.</p>}
        {choices.length > 20 ? <p className="text-sm text-muted-foreground">Showing 20 students. Search by name to narrow the results.</p> : null}
      </section>
    </div>
  )
}
