import Link from "next/link"
import { notFound } from "next/navigation"
import type { Prisma } from "@prisma/client"
import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { AttendanceQrScanner } from "@/modules/attendance/qr-scanner"
import { recordSchoolAttendanceQr } from "@/modules/attendance/school-actions"
import { getSchoolAttendanceDay, getSchoolAttendanceScopes, getSchoolSchedules, schoolStudents } from "@/modules/attendance/school-data"
import { minuteLabel, schoolScopeKey } from "@/modules/attendance/school-rules"
import { AttendanceStatusLabel, attendanceStyle, schoolStatusOrder } from "@/modules/attendance/status-display"
import { StudentQrRefresh } from "@/modules/attendance/student-qr"
import { reviewScope } from "@/modules/catalog/rules"
import { issuanceScope } from "@/modules/documents/issuance"
import { getUnreadMessageCount } from "@/modules/messages/data"
import { getUnreadNotificationCount } from "@/modules/notifications/service"
import {
  getAcademicYearWhereForAdmin, getClassSectionWhereForAdmin, getCourseWhereForAdmin, getUserWhereForAdmin, type requireAdmin,
} from "./access"
import { subjectTotal } from "./components"

type Admin = Awaited<ReturnType<typeof requireAdmin>>

export async function SchoolAdminOverview({ admin, requestedScope }: { admin: Admin; requestedScope?: string }) {
  const prisma = getPrismaClient()
  const [scopes, yearCount, courses, classes, users, enrollments, documents, messages, notifications] = await Promise.all([
    getSchoolAttendanceScopes(admin.roleAssignments),
    prisma.academicYear.count({ where: getAcademicYearWhereForAdmin(admin) }),
    prisma.course.count({ where: getCourseWhereForAdmin(admin) }),
    prisma.classSection.count({ where: getClassSectionWhereForAdmin(admin) }),
    prisma.user.count({ where: getUserWhereForAdmin(admin) }),
    prisma.enrollmentRequest.count({ where: { status: "PENDING", classSection: reviewScope(admin.roleAssignments) } }),
    prisma.gradeDocumentRequest.count({ where: { status: "PENDING", student: issuanceScope(admin.roleAssignments) } }),
    getUnreadMessageCount(admin.id),
    getUnreadNotificationCount(admin.id),
  ])
  const selected = requestedScope
    ? scopes.find((scope) => schoolScopeKey(scope.organizationId, scope.campusId) === requestedScope)
    : scopes.find(({ organizationId }) => organizationId === admin.organizationId) ?? scopes[0]
  if (requestedScope && !selected) notFound()

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] space-y-7 [&_button]:min-h-11">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold sm:text-3xl">School overview</h1>
        {selected ? <span className="text-sm text-muted-foreground">{new Intl.DateTimeFormat("en-US", {
          dateStyle: "full", timeZone: selected.timezone,
        }).format(new Date())}</span> : null}
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {selected ? <SchoolAttendanceOverview selected={selected} scopes={scopes} /> : (
          <section className="space-y-2 rounded-lg border bg-white p-4">
            <h2 className="font-semibold">School attendance</h2>
            <p className="text-sm">No active schools or campuses are in your scope.</p>
          </section>
        )}
        <section aria-labelledby="school-overview-queue" className="min-w-0">
          <h2 id="school-overview-queue" className="border-b border-input pb-3 text-xl font-semibold">Needs attention</h2>
          <OverviewRow label="Enrollment requests" detail={`${enrollments} pending`} href="/admin/enrollment-requests?status=PENDING" action="Review" pending={enrollments > 0} />
          <OverviewRow label="Grade documents" detail={`${documents} pending`} href="/admin/grades-documents?tab=requests&status=PENDING" action="Review" pending={documents > 0} />
          <OverviewRow label="Messages" detail={`${messages} unread`} href="/messages" />
          <OverviewRow label="Notifications" detail={`${notifications} unread`} href="/notifications" />
        </section>
      </div>
      <section aria-labelledby="school-overview-totals">
        <h2 id="school-overview-totals" className="border-b border-input pb-3 text-xl font-semibold">School records</h2>
        <OverviewRow label="Users" detail={`${users} accounts`} href="/admin/users?role=STUDENT" action="Find student" />
        <OverviewRow label="Classes" detail={`${classes} ${classes === 1 ? "class" : "classes"} · ${subjectTotal(courses)}`} href="/admin/classes" action="Enroll students" />
        <OverviewRow label="Academic years" detail={String(yearCount)} />
      </section>
    </div>
  )
}

function OverviewRow({ label, detail, href, action = "Open", pending = false }: {
  label: string; detail: string; href?: string; action?: string; pending?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
      <div className="min-w-0">
        <h3 className="text-base font-semibold">{label}</h3>
        <p className={`mt-1 text-sm tabular-nums ${pending ? "font-semibold text-primary" : "text-muted-foreground"}`}>{detail}</p>
      </div>
      {href ? <Button asChild variant="outline" className="min-h-11 min-w-28">
        <Link href={href} aria-label={`${action} · ${label}`}>{action}</Link>
      </Button> : null}
    </div>
  )
}

type ScopeChoice = Awaited<ReturnType<typeof getSchoolAttendanceScopes>>[number]

async function SchoolAttendanceOverview({ selected, scopes }: { selected: ScopeChoice; scopes: ScopeChoice[] }) {
  const scope = { organizationId: selected.organizationId, campusId: selected.campusId }
  const scopeKey = schoolScopeKey(scope.organizationId, scope.campusId)
  const attendancePath = `/admin/attendance/today?${new URLSearchParams({ scope: scopeKey })}`
  const schedules = await getSchoolSchedules(scope.organizationId)
  const now = new Date()
  const { time, schoolDay, settled, schedule, phase, scannersOpen, canReview } =
    getSchoolAttendanceDay(scope, selected.timezone, schedules, now)
  const people: Prisma.UserWhereInput = { AND: [schoolStudents(scope, now), schoolDay] }
  const prisma = getPrismaClient()
  const [total, counts] = await Promise.all([
    prisma.user.count({ where: people }),
    prisma.schoolAttendanceRecord.groupBy({ by: ["status"], where: { ...settled, student: people }, _count: { _all: true } }),
  ])
  const countsByStatus = new Map(counts.map((row) => [row.status, row._count._all]))
  countsByStatus.set("PENDING", Math.max(0, total - counts.reduce((sum, row) => sum + row._count._all, 0)))

  return (
    <section aria-labelledby="school-overview-attendance" className="min-w-0 space-y-4 rounded-lg border border-[#e3d7c4] bg-[#fdf9f1] p-4 shadow-[inset_4px_0_#E9B97A] sm:p-6 [&_a]:min-h-11">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="school-overview-attendance" className="text-xl font-semibold">School attendance</h2>
          <p className="break-words text-sm text-muted-foreground">{selected.label} · {time.date}</p>
        </div>
        {scopes.length > 1 ? (
          <form action="/admin" className="flex max-w-full flex-wrap items-end gap-2">
            <label className="grid min-w-0 max-w-full gap-1 text-sm">School or campus
              <select name="scope" defaultValue={scopeKey} className="h-11 w-full min-w-0 rounded-md border bg-white px-2 text-base">
                {scopes.map((item) => {
                  const key = schoolScopeKey(item.organizationId, item.campusId)
                  return <option value={key} key={key}>{item.label}</option>
                })}
              </select>
            </label>
            <Button type="submit" variant="outline">Apply</Button>
          </form>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {schoolStatusOrder.map((status) => (
          <Link key={status} href={`${attendancePath}&status=${status}`} className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm font-medium hover:underline ${attendanceStyle[status].surface}`}>
            <span className="font-bold tabular-nums">{countsByStatus.get(status) ?? 0}</span>
            <AttendanceStatusLabel status={status} school />
          </Link>
        ))}
      </div>
      {scannersOpen ? <div className="space-y-2 [&>section]:border-0 [&>section]:bg-transparent [&>section]:p-0 [&>section>h2]:sr-only [&_button]:max-sm:w-full">
        <p>Use this device to scan the school QR code on the student’s screen.</p>
        <AttendanceQrScanner key={scopeKey} recordAction={recordSchoolAttendanceQr.bind(null, scope)} />
      </div> : (
        <div className="text-base">
          {canReview ? "Check-in has closed. Review unconfirmed students." :
            phase === "before" && schedule ? `The QR camera opens at ${minuteLabel(schedule.opensMinute)}.` :
              phase === "setup" ? "Set a school attendance schedule to use the QR camera." : "No check-in window is open."}
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t pt-4 [&>*]:max-sm:w-full">
        {canReview ? (
          <Button asChild><Link href={`${attendancePath}&status=PENDING`}>Review unconfirmed</Link></Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href={phase === "setup" && !scannersOpen ? `${attendancePath}#school-attendance-schedule` : attendancePath}>
            {phase === "setup" && !scannersOpen ? "Schedule settings" : "Open attendance roster"}
          </Link>
        </Button>
        <Button asChild variant="outline"><Link href={`${attendancePath}&view=report`}>Attendance reports</Link></Button>
        <StudentQrRefresh label="Refresh attendance" />
      </div>
    </section>
  )
}
