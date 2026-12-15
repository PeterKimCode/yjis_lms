import Link from "next/link"
import { notFound } from "next/navigation"
import type { Prisma } from "@prisma/client"
import { BookOpen, CalendarDays, Clock, Mail, Users, type LucideIcon } from "lucide-react"
import { HelpTooltip } from "@/components/help-tooltip"
import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { workspaceLanguage } from "@/lib/workspace-language"
import { AttendanceQrScanner } from "@/modules/attendance/qr-scanner"
import { recordSchoolAttendanceQr } from "@/modules/attendance/school-actions"
import { getSchoolAttendanceDay, getSchoolAttendanceScopes, getSchoolSchedules, schoolStudents } from "@/modules/attendance/school-data"
import { dailyLabels, minuteLabel, schoolScopeKey, schoolTime } from "@/modules/attendance/school-rules"
import { AttendanceStatusLabel, attendanceStyle, koreanStatus, schoolStatusOrder } from "@/modules/attendance/status-display"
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
    <div className="@container/school mx-auto w-full min-w-0 max-w-[1216px] space-y-5 text-[#2F3A3F] wrap-anywhere [&_button]:min-h-11">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{ko ? "학교 현황" : "School overview"}</h1>
        {selected ? <span className="text-sm text-muted-foreground">{new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US", {
          dateStyle: "full", timeZone: selected.timezone,
        }).format(new Date())}</span> : null}
      </header>
      <div className="grid items-start gap-6 @min-[60rem]/school:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] @min-[60rem]/school:gap-8">
        {selected ? <SchoolAttendanceOverview selected={selected} scopes={scopes} ko={ko} /> : (
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">{ko ? "등교 출석" : "School attendance"}</h2>
            <p className="rounded-lg bg-[#F7F8FA] p-4">{ko ? "관리할 수 있는 활성 학교 또는 캠퍼스가 없습니다." : "No active schools or campuses are in your scope."}</p>
          </section>
        )}
        <section aria-labelledby="school-overview-queue" className="min-w-0">
          <h2 id="school-overview-queue" className="border-b border-input pb-3 text-xl font-semibold">{ko ? "처리할 일" : "Needs attention"}</h2>
          <QueueRow ko={ko} label={ko ? "수강 신청" : "Enrollment requests"} count={enrollments} href="/admin/enrollment-requests?status=PENDING" />
          <QueueRow ko={ko} label={ko ? "성적표 발급" : "Grade documents"} count={documents} href="/admin/grades-documents?tab=requests&status=PENDING" />
          <QueueRow ko={ko} label={ko ? "메시지" : "Messages"} count={messages} href="/messages" inbox />
          <QueueRow ko={ko} label={ko ? "알림" : "Notifications"} count={notifications} href="/notifications" inbox />
        </section>
      </div>
      <section aria-labelledby="school-overview-totals" className="space-y-3">
        <h2 id="school-overview-totals" className="text-xl font-semibold">{ko ? "학교 정보" : "School records"}</h2>
        <div className="grid divide-y rounded-lg bg-[#F7F8FA] px-4 @min-[48rem]/school:grid-cols-[1.1fr_1.3fr_0.75fr] @min-[48rem]/school:divide-x @min-[48rem]/school:divide-y-0 @min-[48rem]/school:px-0 @min-[48rem]/school:py-4">
          <RecordTotal icon={Users} label={ko ? "사용자" : "Users"} count={users} href="/admin/users?role=STUDENT" action={ko ? "학생 찾기" : "Find student"} />
          <RecordTotal icon={BookOpen} label={ko ? "수업" : "Classes"} count={classes} detail={ko ? `과목 ${courses}개` : subjectTotal(courses)} href="/admin/classes" action={ko ? "학생 등록" : "Enroll students"} />
          <RecordTotal icon={CalendarDays} label={ko ? "학년도" : "Academic years"} count={yearCount} />
        </div>
      </section>
    </div>
  )
}

function QueueRow({ ko, label, href, count, inbox = false }: {
  ko: boolean; label: string; href: string; count: number; inbox?: boolean
}) {
  const action = inbox ? (ko ? "열기" : "Open") : (ko ? "검토" : "Review")
  const detail = inbox ? (ko ? `읽지 않음 ${count}건` : `${count} unread`) : (ko ? `대기 ${count}건` : `${count} pending`)
  const Icon = inbox ? Mail : Clock
  const badge = inbox ? "bg-sky-50 text-sky-900" : "bg-[#FFEDCD] text-[#783B0B]"
  return (
    <div className="flex items-center justify-between gap-2 border-b py-3">
      <div className="min-w-0 space-y-1">
        <h3 className="text-base font-semibold">{label}</h3>
        <p className={`flex min-h-6 w-fit items-center gap-1.5 text-sm tabular-nums ${count ? `rounded-md px-2 font-medium ${badge}` : "text-muted-foreground"}`}>
          {count > 0 && <Icon aria-hidden className="size-4" />}{detail}
        </p>
      </div>
      <Button asChild variant="outline" className="min-w-22 px-3">
        <Link href={href} aria-label={`${action} · ${label}`}>{action}</Link>
      </Button>
    </div>
  )
}

function RecordTotal({ icon: Icon, label, count, detail, href, action }: {
  icon: LucideIcon; label: string; count: number; detail?: string; href?: string; action?: string
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-3 @min-[48rem]/school:px-4 @min-[48rem]/school:py-0">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Icon aria-hidden className="size-4" />{label}</h3>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 tabular-nums">
          <strong className="text-2xl font-semibold">{count}</strong>
          {detail && <span className="text-sm text-muted-foreground">{detail}</span>}
        </p>
      </div>
      {href ? <Button asChild variant="outline" className="px-3 text-sm">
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
    <section aria-labelledby="school-overview-attendance" className="@container/checkin min-w-0 space-y-4 [&_a]:min-h-11">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <h2 id="school-overview-attendance" className="text-xl font-semibold">{ko ? "오늘의 등교 출석" : "School attendance"}</h2>
            <HelpTooltip label={ko ? "등교 출석 방법" : "How to check in students"}>
              {ko ? "학생 화면의 QR을 찍거나 이름으로 출석을 확인하세요. 출석 상태를 누르면 해당 학생 명단이 열립니다." :
                "Scan the QR on the student’s screen or check them in by name. Select a status to open the filtered roster."}
            </HelpTooltip>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{selected.label}</p>
        </div>
        {scopes.length > 1 ? (
          <form action="/admin" className="flex w-full max-w-full items-end gap-2 @min-[34rem]/checkin:w-72">
            <label className="grid min-w-0 flex-1 gap-1 text-sm">{ko ? "학교 또는 캠퍼스" : "School or campus"}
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
      <div className="grid grid-cols-2 gap-2 @min-[33rem]/checkin:grid-cols-5">
        {schoolStatusOrder.map((status) => {
          const { icon: Icon, surface } = attendanceStyle[status]
          return <Link key={status} href={`${attendancePath}&status=${status}`}
            className={`group flex min-w-0 items-center justify-between gap-1 rounded-md border px-2 py-1.5 text-sm font-medium @min-[33rem]/checkin:flex-col-reverse @min-[33rem]/checkin:px-0 @min-[33rem]/checkin:py-2 ${status === "PENDING" ? "col-span-2 @min-[33rem]/checkin:col-span-1" : ""} ${surface}`}>
            <span className="group-hover:underline">{ko ? koreanStatus[status] : dailyLabels[status]}</span>
            <span className="flex items-center gap-1 text-lg font-semibold tabular-nums @min-[33rem]/checkin:text-xl">
              <Icon aria-hidden className="size-4 shrink-0" />{countsByStatus.get(status) ?? 0}
            </span>
          </Link>
        })}
      </div>
      {scannersOpen ? <div className="[&>section]:border-0 [&>section]:p-0 [&>section>h2]:sr-only [&_button]:flex-auto [&_button]:whitespace-normal [&_button]:px-2 [&_button[aria-pressed]]:text-sm @min-[19rem]/checkin:[&_button]:w-auto @max-[30rem]/checkin:[&_button:first-child]:basis-full @min-[30rem]/checkin:[&_button[aria-pressed]]:flex-none">
        <AttendanceQrScanner key={scopeKey} recordAction={recordSchoolAttendanceQr.bind(null, scope)} manual={{ scope, date: time.date, label: selected.label }} />
      </div> : (
        <div className="rounded-lg bg-[#F7F8FA] p-4 text-base">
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
      <div className="grid gap-2 border-t pt-4 @min-[20rem]/checkin:grid-cols-2 @min-[33rem]/checkin:grid-cols-3 [&>*]:px-2 [&>*]:text-sm [&>*]:whitespace-normal">
        {canReview ? (
          <Button asChild className="col-span-full"><Link href={`${attendancePath}&status=PENDING`}>{ko ? "미확인 학생 검토" : "Review unconfirmed"}</Link></Button>
        ) : null}
        <Button asChild variant="outline" className="col-span-full @min-[33rem]/checkin:col-span-1">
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
