import Link from "next/link"
import { notFound } from "next/navigation"
import type { Prisma } from "@prisma/client"
import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { workspaceLanguage } from "@/lib/workspace-language"
import { AttendanceQrScanner } from "@/modules/attendance/qr-scanner"
import { recordSchoolAttendanceQr } from "@/modules/attendance/school-actions"
import { getSchoolAttendanceDay, getSchoolAttendanceScopes, getSchoolSchedules, schoolStudents } from "@/modules/attendance/school-data"
import { minuteLabel, schoolScopeKey, schoolTime } from "@/modules/attendance/school-rules"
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
  const ko = await workspaceLanguage() === "ko"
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
        <h1 className="text-2xl font-semibold sm:text-3xl">{ko ? "학교 현황" : "School overview"}</h1>
        {selected ? <span className="text-sm text-muted-foreground">{new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US", {
          dateStyle: "full", timeZone: selected.timezone,
        }).format(new Date())}</span> : null}
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {selected ? <SchoolAttendanceOverview selected={selected} scopes={scopes} ko={ko} /> : (
          <section className="space-y-2 rounded-lg border bg-white p-4">
            <h2 className="font-semibold">{ko ? "등교 출석" : "School attendance"}</h2>
            <p className="text-sm">{ko ? "관리할 수 있는 활성 학교 또는 캠퍼스가 없습니다." : "No active schools or campuses are in your scope."}</p>
          </section>
        )}
        <section aria-labelledby="school-overview-queue" className="min-w-0">
          <h2 id="school-overview-queue" className="border-b border-input pb-3 text-xl font-semibold">{ko ? "처리할 일" : "Needs attention"}</h2>
          <OverviewRow label={ko ? "수강 신청" : "Enrollment requests"} detail={ko ? `대기 ${enrollments}건` : `${enrollments} pending`} href="/admin/enrollment-requests?status=PENDING" action={ko ? "검토" : "Review"} pending={enrollments > 0} />
          <OverviewRow label={ko ? "성적표 발급" : "Grade documents"} detail={ko ? `대기 ${documents}건` : `${documents} pending`} href="/admin/grades-documents?tab=requests&status=PENDING" action={ko ? "검토" : "Review"} pending={documents > 0} />
          <OverviewRow label={ko ? "메시지" : "Messages"} detail={ko ? `읽지 않은 메시지 ${messages}건` : `${messages} unread`} href="/messages" action={ko ? "열기" : "Open"} />
          <OverviewRow label={ko ? "알림" : "Notifications"} detail={ko ? `읽지 않은 알림 ${notifications}건` : `${notifications} unread`} href="/notifications" action={ko ? "열기" : "Open"} />
        </section>
      </div>
      <section aria-labelledby="school-overview-totals">
        <h2 id="school-overview-totals" className="border-b border-input pb-3 text-xl font-semibold">{ko ? "학교 정보" : "School records"}</h2>
        <OverviewRow label={ko ? "사용자" : "Users"} detail={ko ? `${users}명` : `${users} accounts`} href="/admin/users?role=STUDENT" action={ko ? "학생 찾기" : "Find student"} />
        <OverviewRow label={ko ? "수업" : "Classes"} detail={ko ? `수업 ${classes}개 · 과목 ${courses}개` : `${classes} ${classes === 1 ? "class" : "classes"} · ${subjectTotal(courses)}`} href="/admin/classes" action={ko ? "학생 등록" : "Enroll students"} />
        <OverviewRow label={ko ? "학년도" : "Academic years"} detail={String(yearCount)} />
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

async function SchoolAttendanceOverview({ selected, scopes, ko }: { selected: ScopeChoice; scopes: ScopeChoice[]; ko: boolean }) {
  const scope = { organizationId: selected.organizationId, campusId: selected.campusId }
  const scopeKey = schoolScopeKey(scope.organizationId, scope.campusId)
  const attendancePath = `/admin/attendance/today?${new URLSearchParams({ scope: scopeKey })}`
  const schedules = await getSchoolSchedules(scope.organizationId)
  const now = new Date()
  const { time, schoolDay, settled, schedule, phase, scannersOpen, canReview } =
    getSchoolAttendanceDay(scope, selected.timezone, schedules, now)
  const people: Prisma.UserWhereInput = { AND: [schoolStudents(scope, now), schoolDay] }
  const prisma = getPrismaClient()
  const [total, counts, recent] = await Promise.all([
    prisma.user.count({ where: people }),
    prisma.schoolAttendanceRecord.groupBy({ by: ["status"], where: { ...settled, student: people }, _count: { _all: true } }),
    prisma.schoolAttendanceRecord.findMany({
      where: { ...settled, student: people, status: { in: ["PRESENT", "LATE"] }, checkedInAt: { not: null } },
      orderBy: { checkedInAt: "desc" }, take: 3,
      select: { id: true, status: true, checkedInAt: true, student: { select: { name: true } } },
    }),
  ])
  const countsByStatus = new Map(counts.map((row) => [row.status, row._count._all]))
  countsByStatus.set("PENDING", Math.max(0, total - counts.reduce((sum, row) => sum + row._count._all, 0)))

  return (
    <section aria-labelledby="school-overview-attendance" className="min-w-0 space-y-4 rounded-lg border border-[#e3d7c4] bg-[#fdf9f1] p-4 shadow-[inset_4px_0_#E9B97A] sm:p-6 [&_a]:min-h-11">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="school-overview-attendance" className="text-xl font-semibold">{ko ? "오늘의 등교 출석" : "School attendance"}</h2>
          <p className="break-words text-sm text-muted-foreground">{selected.label} · {time.date}</p>
        </div>
        {scopes.length > 1 ? (
          <form action="/admin" className="flex max-w-full flex-wrap items-end gap-2">
            <label className="grid min-w-0 max-w-full gap-1 text-sm">{ko ? "학교 또는 캠퍼스" : "School or campus"}
              <select name="scope" defaultValue={scopeKey} className="h-11 w-full min-w-0 rounded-md border bg-white px-2 text-base">
                {scopes.map((item) => {
                  const key = schoolScopeKey(item.organizationId, item.campusId)
                  return <option value={key} key={key}>{item.label}</option>
                })}
              </select>
            </label>
            <Button type="submit" variant="outline">{ko ? "적용" : "Apply"}</Button>
          </form>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {schoolStatusOrder.map((status) => (
          <Link key={status} href={`${attendancePath}&status=${status}`} className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm font-medium hover:underline ${attendanceStyle[status].surface}`}>
            <span className="font-bold tabular-nums">{countsByStatus.get(status) ?? 0}</span>
            <AttendanceStatusLabel status={status} school ko={ko} />
          </Link>
        ))}
      </div>
      {scannersOpen ? <div className="space-y-2 [&>section]:border-0 [&>section]:bg-transparent [&>section]:p-0 [&>section>h2]:sr-only [&_button]:max-sm:w-full">
        <p>{ko ? "학생이 보여 주는 등교 QR을 찍거나 이름으로 출석을 확인하세요." : "Scan the school QR on the student’s screen or check them in by name."}</p>
        <AttendanceQrScanner key={scopeKey} recordAction={recordSchoolAttendanceQr.bind(null, scope)} manual={{ scope, date: time.date, label: selected.label }} />
      </div> : (
        <div className="text-base">
          {ko ? (canReview ? "등교 출석 시간이 끝났습니다. 미확인 학생을 검토하세요." :
            phase === "before" && schedule ? `${minuteLabel(schedule.opensMinute)}부터 출석할 수 있습니다.` :
              phase === "setup" ? "먼저 등교 출석 일정을 설정하세요." : "지금은 출석 시간이 아닙니다.") :
            canReview ? "Check-in has closed. Review unconfirmed students." :
            phase === "before" && schedule ? `The QR camera opens at ${minuteLabel(schedule.opensMinute)}.` :
              phase === "setup" ? "Set a school attendance schedule to use the QR camera." : "No check-in window is open."}
        </div>
      )}
      {recent.length > 0 && <div>
        <h3 className="font-semibold">{ko ? "최근 출석" : "Recent arrivals"}</h3>
        <ul className="divide-y">{recent.map(row => <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <span className="text-sm tabular-nums">{row.checkedInAt && minuteLabel(schoolTime(row.checkedInAt, selected.timezone).minute)}</span>
          <span className="min-w-0 flex-1 wrap-anywhere">{row.student.name}</span>
          <AttendanceStatusLabel status={row.status} school ko={ko} />
        </li>)}</ul>
      </div>}
      <div className="flex flex-wrap gap-2 border-t pt-4 [&>*]:max-sm:w-full">
        {canReview ? (
          <Button asChild><Link href={`${attendancePath}&status=PENDING`}>{ko ? "미확인 학생 검토" : "Review unconfirmed"}</Link></Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href={phase === "setup" && !scannersOpen ? `${attendancePath}#school-attendance-schedule` : attendancePath}>
            {phase === "setup" && !scannersOpen ? (ko ? "일정 설정" : "Schedule settings") : (ko ? "출석 명단 열기" : "Open attendance roster")}
          </Link>
        </Button>
        <Button asChild variant="outline"><Link href={`${attendancePath}&view=report`}>{ko ? "출석 통계" : "Attendance reports"}</Link></Button>
        <StudentQrRefresh label={ko ? "출석 새로고침" : "Refresh attendance"} />
      </div>
    </section>
  )
}
