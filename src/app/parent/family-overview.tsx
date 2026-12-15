import Link from "next/link"
import { CircleAlert, CircleCheck, Clock } from "lucide-react"
import type { getParentStudentDetail } from "@/modules/dashboards/data"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { getSubmissionStatus } from "@/modules/assignments/status"
import { effectiveSchoolSchedule, studentCampus } from "@/modules/attendance/school-data"
import { minuteLabel, schoolPhase, schoolTime } from "@/modules/attendance/school-rules"
import { AttendanceBadge, attendanceStyle } from "@/modules/attendance/status-display"
import { SchoolNotice } from "@/modules/dashboards/school-notice"
import type { childSummaries } from "./child-summaries"
import { AskTeacher, FamilyContact } from "./family-contact"

type Child = Awaited<ReturnType<typeof childSummaries>>[number]

function TodayStatus({ child, ko }: { child: Child; ko: boolean }) {
  if (!child.status) {
    if (child.phase === "setup") return ko ? "등교 설정 전" : "Check-in not set up"
    if (child.phase === "closed-day") return ko ? "등교 일정 없음" : "No check-in today"
    if (child.phase === "before") return ko ? "등교 시작 전" : "Check-in not open yet"
  }
  const status = child.status ?? "PENDING"
  if (!ko) return <AttendanceBadge school status={status} />
  const Icon = attendanceStyle[status].icon
  const labels = { PRESENT: "등교 완료", LATE: "지각", ABSENT: "결석", EXCUSED: "인정 결석", PENDING: "등교 미확인",
    SICK_LEAVE: "병결", EARLY_LEAVE: "조퇴", OFFICIAL_ABSENCE: "공결" }
  return <span className={"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-semibold " + attendanceStyle[status].surface}>
    <Icon className="size-4" aria-hidden />{labels[status]}
  </span>
}

export function ChildTabs({ students, studentId, ko }: { students: Child[]; studentId: string; ko: boolean }) {
  const action = "inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4"
  const current = students.find(student => student.id === studentId)
  return (
    <div id="children" className="min-w-0 scroll-mt-24 space-y-4 wrap-anywhere">
      <nav aria-label={ko ? "자녀 선택" : "Choose student"}
        className={"grid gap-4 " + (students.length > 1 ? "lg:grid-cols-2" : "")}>
        {students.map(student => {
          const path = "/parent/students/" + student.id
          const selected = student.id === studentId
          const anchor = (hash: string) => (selected ? "" : path) + hash
          const { missing, exam } = student
          return <section key={student.id} className={"flex min-w-0 flex-col rounded-xl border p-4 " +
            (selected && students.length > 1 ? "border-primary" : "")}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h2 className="min-w-0 text-xl font-semibold">
                <Link href={path} aria-current={selected ? "page" : undefined}
                  className="inline-flex min-h-11 items-center hover:underline aria-[current=page]:text-primary">{student.name}</Link>
              </h2>
              <Link href={anchor("#school-attendance")} className="flex min-h-11 flex-wrap items-center gap-2 text-sm hover:underline">
                {student.date} {student.checkedIn}<TodayStatus child={student} ko={ko} />
              </Link>
            </div>
            <dl className="flex-1 divide-y">
              <div className="flex flex-wrap items-center justify-between gap-x-3 py-2">
                <dt className={"min-w-0 flex-1 basis-44 " + (missing.length ? "font-semibold text-rose-900" : "")}>
                  {ko ? "미제출 과제 " + missing.length + "건" : missing.length + " missing assignment" + (missing.length === 1 ? "" : "s")}
                  {missing.length > 0 && <span className="block text-sm font-normal text-muted-foreground">{missing[0]}{missing.length > 1 &&
                    (ko ? " 외 " + (missing.length - 1) + "건" : " +" + (missing.length - 1))}</span>}
                </dt>
                <dd><Link className={action} href={anchor("#assignments")}>{ko ? "과제 확인" : "View assignments"}</Link></dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 py-2">
                <dt className="min-w-0 flex-1 basis-44">
                  {exam ? <>
                    <strong>{ko ? "다음 시험 · " : "Next exam · "}{exam.title}</strong>
                    <time dateTime={exam.opensAt.toISOString()} className="block text-sm text-muted-foreground">
                      {new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: exam.timezone }).format(exam.opensAt)}
                    </time>
                  </> : ko ? "예정된 시험 없음" : "No upcoming exam scheduled"}
                </dt>
                <dd><Link className={action} href={exam ? path + "/classes/" + exam.classId + "?tab=assessments&view=quizzes&quizId=" + exam.id : anchor("#exams")}>
                  {ko ? "시험 확인" : "View exams"}</Link></dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-3 border-t pt-3">
              <Link className="inline-flex min-h-11 items-center rounded-lg border border-input px-4 font-semibold hover:bg-muted"
                href={anchor("#student-records")}>{ko ? "상세 보기" : "View details"}</Link>
              {student.canContact && <Link className={action} href={anchor("#contact-teacher")}>{ko ? "교사 문의" : "Contact teacher"}</Link>}
            </div>
          </section>
        })}
      </nav>
      <div id="student-records" className="flex scroll-mt-24 flex-wrap items-center justify-between gap-x-4 border-b">
        <h2 className="text-lg font-semibold">{current?.name} · {ko ? "상세 기록" : "Student records"}</h2>
        <nav aria-label={ko ? "상세 기록" : "Student records"} className="flex flex-wrap items-center gap-x-5">
          <a className={action} href="#classes">{ko ? "수업과 성적" : "Classes & grades"}</a>
          <a className={action} href="#exams">{ko ? "시험과 퀴즈" : "Exams / Quiz"}</a>
          <a className={action} href="#documents">{ko ? "증명서" : "Documents"}</a>
          {students.length > 1 && <a className={action} href="#family">{ko ? "자녀 비교" : "Compare students"}</a>}
        </nav>
      </div>
    </div>
  )
}

export type FamilyStudent = NonNullable<Awaited<ReturnType<typeof getParentStudentDetail>>>
const sectionTitle = "border-b border-slate-400 pb-3 text-xl font-semibold"
const row = "flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b py-3"

export function AssignmentStatus({ value }: { value: ReturnType<typeof getSubmissionStatus> }) {
  const missing = value === "Missing"
  const success = value === "Submitted" || value === "Graded"
  const Icon = missing ? CircleAlert : success ? CircleCheck : Clock
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold ${
      missing ? "bg-rose-50 text-rose-900" : success ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950"
    }`}>
      <Icon className="size-4" aria-hidden />{value}
    </span>
  )
}

export function FamilyOverview({ student, preferredClass, now }: {
  now: Date
  student: FamilyStudent
  preferredClass?: string
}) {
  const { organizationId, organization } = student
  const path = `/parent/students/${student.id}`
  const date = schoolTime(now, organization.timezone)
  const schedule = effectiveSchoolSchedule(organization.schoolAttendanceSchedules, {
    organizationId, campusId: studentCampus(student, organizationId),
  })
  const phase = organization.isActive ? schoolPhase(schedule, date) : "closed-day"
  const today = organization.schoolAttendanceRecords.find(record => record.schoolDate === date.date)
  const recent = organization.schoolAttendanceRecords.filter(record => record.schoolDate < date.date)
  const previous = recent.find(record => record.status === "ABSENT") ?? recent[0]
  const checkedIn = (value: Date | null) => value ? `Checked in ${minuteLabel(schoolTime(value, organization.timezone).minute)}` : null
  const noSession = phase === "setup" ? "School attendance has not been set up yet."
    : phase === "closed-day" ? "No school check-in scheduled today."
    : phase === "before" ? "School check-in has not opened yet." : null
  const classes = student.enrollments.filter(item => item.status === "ENROLLED").map(item => item.classSection)
  const assignments = classes.flatMap(section => section.assignments.map(item => ({
    ...item, section, status: getSubmissionStatus({ dueAt: item.dueAt, score: item.submissions[0]?.score, submittedAt: item.submissions[0]?.submittedAt }),
  } as const))).sort((a, b) => {
    const rank = (status: string) => status === "Missing" ? 0 : status === "Not submitted" ? 1 : 2
    const delta = (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity)
    return rank(a.status) - rank(b.status) || (a.status === "Not submitted" ? delta : -delta) || a.title.localeCompare(b.title)
  })
  const missing = assignments.filter(item => item.status === "Missing").length
  const teachers = classes.flatMap(section => section.instructors.map(({ instructor }) => ({
    classId: section.id, className: section.name, name: instructor.name, id: instructor.id,
  })))
  const first = preferredClass ?? assignments.find(item => item.status === "Missing" && item.section.instructors.length)?.section.id
  teachers.sort((a, b) => Number(b.classId === first) - Number(a.classId === first))
  const absence = student.attendanceRecords.find(record => record.status === "ABSENT")
  const record = absence ?? student.attendanceRecords[0]
  const enrollment = student.enrollments.find(item => item.classSection.id === record?.attendanceSession.classSectionId)
  const absentClass = enrollment?.classSection

  return (
    <div className="min-w-0 space-y-6 [overflow-wrap:anywhere]">
      <FamilyContact studentId={student.id} key={student.id} studentName={student.name} teachers={teachers} preferredClass={preferredClass}>
        <div className="grid min-w-0 gap-6 md:grid-cols-2">
          <section className="min-w-0 scroll-mt-24" id="school-attendance">
            <h2 className={sectionTitle}>School attendance</h2>
            <div className={row}>
              <div>
                <strong>Today</strong>
                <div className="text-sm text-muted-foreground">{noSession && !today ? noSession : checkedIn(today?.checkedInAt ?? null) ?? date.date}</div>
              </div>
              {today || !noSession ? <AttendanceBadge school status={today?.status ?? "PENDING"} /> : null}
            </div>
            {previous && (
              <div className={row}>
                <div>
                  <strong>{previous.schoolDate}</strong>
                  <div className="text-sm text-muted-foreground">{checkedIn(previous.checkedInAt) ?? "School attendance"}</div>
                </div>
                <AttendanceBadge status={previous.status} school />
              </div>
            )}
            <h3 className="mt-4 font-semibold">Class attendance</h3>
            {record && absentClass ? (
              <div className={row}>
                <div className="min-w-0 flex-1 basis-36">
                  <Link className="font-medium text-primary underline underline-offset-4" href={`${path}/classes/${absentClass.id}?tab=attendance`}>{absentClass.name}</Link>
                  <div className="text-sm text-muted-foreground">{formatDateTimeInTimeZone(record.attendanceSession.takenAt, absentClass.organization.timezone)}</div>
                </div>
                <AttendanceBadge status={record.status} />
                {absence && enrollment?.status === "ENROLLED" && absentClass.instructors.length > 0 && <AskTeacher classId={absentClass.id} subject={`${absentClass.name} attendance`} />}
              </div>
            ) : <p className="py-3 text-muted-foreground">No class attendance records yet.</p>}
            <Link href="#attendance-history" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4">Attendance history</Link>
          </section>
          <section className="min-w-0">
            <h2 className={sectionTitle}>Assignments{missing > 0 ? ` (${missing} missing)` : ""}</h2>
            {!assignments.length && <p className="py-3 text-muted-foreground">No assignments yet.</p>}
            {assignments.slice(0, 3).map(item => (
              <div className={row} key={item.id}>
                <div className="min-w-0 flex-1 basis-40">
                  <Link href={`${path}/classes/${item.section.id}?tab=assessments&view=assignments`} className="font-semibold hover:underline">{item.title}</Link>
                  <div className="text-sm text-muted-foreground">{item.section.name}</div>
                  {item.dueAt && <div className="text-sm text-muted-foreground">Due {formatDateTimeInTimeZone(item.dueAt, item.section.organization.timezone)}</div>}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 sm:flex-col sm:items-end">
                  <AssignmentStatus value={item.status} />
                  {item.section.instructors.length > 0 && <AskTeacher classId={item.section.id} subject={item.title} />}
                </div>
              </div>
            ))}
            <Link href="#assignments" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4">All assignments</Link>
          </section>
        </div>
        <SchoolNotice organizationId={organizationId} />
      </FamilyContact>
    </div>
  )
}
