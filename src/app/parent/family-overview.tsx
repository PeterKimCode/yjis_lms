import Link from "next/link"
import { CircleAlert, CircleCheck, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { getParentStudentDetail } from "@/modules/dashboards/data"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { getSubmissionStatus } from "@/modules/assignments/status"
import { effectiveSchoolSchedule, studentCampus } from "@/modules/attendance/school-data"
import { minuteLabel, schoolPhase, schoolTime } from "@/modules/attendance/school-rules"
import { AttendanceBadge, attendanceStyle } from "@/modules/attendance/status-display"
import { SchoolNotice } from "@/modules/dashboards/school-notice"
import type { childSummaries } from "./child-summaries"
import { AskTeacher, FamilyContact } from "./family-contact"

export function familyDateTime(value: Date | null | undefined, timeZone: string, ko: boolean) {
  if (!ko || !value) return formatDateTimeInTimeZone(value, timeZone)
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone }).format(value)
}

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
  const current = students.find(student => student.id === studentId)
  const multiple = students.length > 1
  return (
    <div id="children" className="@container min-w-0 scroll-mt-24 space-y-3 wrap-anywhere">
      <nav aria-label={ko ? "자녀 선택" : "Choose student"}
        className={"grid gap-4 " + (multiple ? "@min-[44rem]:grid-cols-2" : "")}>
        {students.map(student => {
          const path = "/parent/students/" + student.id
          const selected = student.id === studentId
          const anchor = (hash: string) => (selected ? "" : path) + hash
          const { missing, exam } = student
          return <section key={student.id} className={"@container/child flex min-w-0 flex-col rounded-lg border bg-white px-4 pb-4 pt-2 " +
            (selected && multiple ? "border-primary" : "")}>
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <h2 className="min-w-0 text-xl font-semibold">
                <Link href={path} aria-current={selected ? "page" : undefined}
                  className="inline-flex min-h-11 items-center gap-2 hover:underline aria-[current=page]:text-primary">
                  {selected && multiple && <CircleCheck aria-hidden className="size-5 shrink-0" />}{student.name}
                </Link>
              </h2>
              <Link href={anchor("#school-attendance")} className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums hover:underline">
                <time dateTime={student.date}>{student.date}</time>
                {student.checkedIn && <strong>{student.checkedIn}</strong>}
                <TodayStatus child={student} ko={ko} />
              </Link>
            </div>
            <div className="mt-1 grid flex-1 items-center gap-3 border-t pt-3 @min-[42rem]/child:grid-cols-[1fr_auto]">
              <div className="grid min-w-0 gap-2 @min-[15.5rem]/child:grid-cols-2 @min-[18rem]/child:gap-4">
                <Link className="group block min-w-0 text-sm" href={anchor("#assignments")}>
                  <span className="block font-semibold text-primary underline-offset-4 group-hover:underline">{ko ? "과제 확인" : <><span className="@max-[18rem]/child:sr-only">View </span>Assignments</>}</span>
                  <span className={missing.length ? "font-semibold text-rose-900" : "text-muted-foreground"}>
                    {ko ? "미제출 " + missing.length + "건" : missing.length + " missing"}
                  </span>
                  {missing.length > 0 && <span className="block text-muted-foreground">{missing[0]}{missing.length > 1 &&
                    (ko ? " 외 " + (missing.length - 1) + "건" : " +" + (missing.length - 1))}</span>}
                </Link>
                <Link className="group block min-w-0 text-sm"
                  href={exam ? path + "/classes/" + exam.classId + "?tab=assessments&view=quizzes&quizId=" + exam.id : anchor("#exams")}>
                  <span className="block font-semibold text-primary underline-offset-4 group-hover:underline">{ko ? "시험 확인" : <><span className="@max-[18rem]/child:sr-only">View </span>Exams</>}</span>
                  {exam ? <>
                    <span className="block font-semibold">{ko ? "다음 시험 · " : "Next · "}{exam.title}</span>
                    <time dateTime={exam.opensAt.toISOString()} className="block text-muted-foreground">
                      {familyDateTime(exam.opensAt, exam.timezone, ko)}
                    </time>
                  </> : <span className="text-muted-foreground">{ko ? "예정된 시험 없음" : "None scheduled"}</span>}
                </Link>
              </div>
              <div className={"grid gap-2 @max-[42rem]/child:self-end " + (student.canContact ? "@min-[15.5rem]/child:grid-cols-2" : "")}>
                <Button asChild variant="outline" className="px-1 text-sm @min-[42rem]/child:px-4">
                  <Link href={anchor("#student-records")}>{ko ? "상세 보기" : "View details"}</Link>
                </Button>
                {student.canContact && <Button asChild variant={selected ? "default" : "outline"} className="px-1 text-sm @min-[42rem]/child:px-4">
                  <Link href={anchor("#contact-teacher")}>{ko ? "교사 문의" : "Contact teacher"}</Link>
                </Button>}
              </div>
            </div>
          </section>
        })}
      </nav>
      <div id="student-records" className="flex scroll-mt-24 flex-wrap items-center justify-between gap-x-4 rounded-md bg-[#F7F8FA] px-3 sm:px-4">
        <h2 className="pt-2 text-base font-semibold @min-[40rem]:py-2">{multiple && current?.name + " · "}{ko ? "상세 기록" : "Student records"}</h2>
        <nav aria-label={ko ? "상세 기록" : "Student records"} className="flex w-full flex-wrap items-center justify-between gap-x-3 @min-[40rem]:w-auto @min-[40rem]:gap-x-5">
          <a className={moreLink} href="#classes">{ko ? "수업과 성적" : "Classes & grades"}</a>
          <a className={moreLink} href="#exams">{ko ? "시험과 퀴즈" : "Exams"}</a>
          <a className={moreLink} href="#documents">{ko ? "증명서" : "Documents"}</a>
          {multiple && <a className={moreLink} href="#family">{ko ? "자녀 비교" : "Compare students"}</a>}
        </nav>
      </div>
    </div>
  )
}

export type FamilyStudent = NonNullable<Awaited<ReturnType<typeof getParentStudentDetail>>>
const sectionTitle = "flex flex-wrap items-center justify-between gap-x-3 border-b"
const moreLink = "inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
const row = "flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b py-2 last:border-0"

export function AssignmentStatus({ value, ko }: { value: ReturnType<typeof getSubmissionStatus>; ko: boolean }) {
  const labels = { Missing: "기한 초과 미제출", "Not submitted": "미제출", Submitted: "제출 완료", Graded: "채점 완료", Late: "지각 제출" }
  const missing = value === "Missing"
  const success = value === "Submitted" || value === "Graded"
  const Icon = missing ? CircleAlert : success ? CircleCheck : Clock
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold ${
      missing ? "bg-rose-50 text-rose-900" : success ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950"
    }`}>
      <Icon className="size-4 shrink-0" aria-hidden />{ko ? labels[value] : value}
    </span>
  )
}

export function FamilyOverview({ student, preferredClass, now, ko }: {
  ko: boolean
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
  const checkedIn = (value: Date | null) => value ? (ko ? "등교 " : "Checked in ") + minuteLabel(schoolTime(value, organization.timezone).minute) : null
  const noSession = phase === "setup" ? (ko ? "학교에서 등교 시간을 설정하기 전입니다." : "School attendance has not been set up yet.")
    : phase === "closed-day" ? (ko ? "오늘은 등교 일정이 없습니다." : "No school check-in scheduled today.")
    : phase === "before" ? (ko ? "아직 등교 시작 전입니다." : "School check-in has not opened yet.") : null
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
    <div className="@container min-w-0 space-y-5 wrap-anywhere">
      <FamilyContact studentId={student.id} key={student.id} studentName={student.name} teachers={teachers} preferredClass={preferredClass} ko={ko}>
        <div className="grid min-w-0 gap-4 @min-[42rem]:grid-cols-2 @min-[42rem]:gap-6">
          <section className="min-w-0 scroll-mt-24" id="school-attendance">
            <div className={sectionTitle}>
              <h2 className="text-xl font-semibold">{ko ? "등교 현황" : "School attendance"}</h2>
              <Link href="#attendance-history" className={moreLink} aria-label={ko ? "등교 기록" : "Attendance history"}>{ko ? "등교 기록" : "History"}</Link>
            </div>
            <div className={row}>
              <div className="flex min-w-0 flex-1 basis-32 flex-wrap items-baseline gap-x-3">
                <strong>{ko ? "오늘" : "Today"}</strong>
                <span className="text-sm text-muted-foreground">{noSession && !today ? noSession : checkedIn(today?.checkedInAt ?? null) ?? date.date}</span>
              </div>
              {today || !noSession ? <AttendanceBadge school ko={ko} status={today?.status ?? "PENDING"} /> : null}
            </div>
            {previous && (
              <div className={row}>
                <div className="flex min-w-0 flex-1 basis-32 flex-wrap items-baseline gap-x-3">
                  <time dateTime={previous.schoolDate} className="font-medium tabular-nums">{previous.schoolDate}</time>
                  {previous.checkedInAt && <span className="text-sm text-muted-foreground">{checkedIn(previous.checkedInAt)}</span>}
                </div>
                <AttendanceBadge status={previous.status} ko={ko} school />
              </div>
            )}
            <h3 className="mt-3 font-semibold">{ko ? "수업 출결" : "Class attendance"}</h3>
            {record && absentClass ? (
              <div className={row}>
                <div className="min-w-0 flex-1 basis-36">
                  <Link className="font-medium text-primary underline underline-offset-4" href={`${path}/classes/${absentClass.id}?tab=attendance`}>{absentClass.name}</Link>
                  <div className="text-sm text-muted-foreground">{familyDateTime(record.attendanceSession.takenAt, absentClass.organization.timezone, ko)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 sm:flex-col sm:items-end">
                  <AttendanceBadge status={record.status} ko={ko} />
                  {absence && enrollment?.status === "ENROLLED" && absentClass.instructors.length > 0 && <AskTeacher ko={ko} classId={absentClass.id} subject={absentClass.name + (ko ? " 출결" : " attendance")} />}
                </div>
              </div>
            ) : <p className="py-2 text-sm text-muted-foreground">{ko ? "아직 수업 출결 기록이 없습니다." : "No class attendance records yet."}</p>}
          </section>
          <section className="min-w-0">
            <div className={sectionTitle}>
              <h2 className="text-xl font-semibold">{ko ? "과제" : "Assignments"}{missing > 0 && <span className="ml-2 text-sm text-rose-900">{ko ? `미제출 ${missing}건` : `${missing} missing`}</span>}</h2>
              <Link href="#assignments" className={moreLink}>{ko ? "과제 전체" : "All assignments"}</Link>
            </div>
            {!assignments.length && <p className="py-2 text-sm text-muted-foreground">{ko ? "아직 등록된 과제가 없습니다." : "No assignments yet."}</p>}
            {assignments.slice(0, 3).map(item => (
              <div className={row} key={item.id}>
                <div className="min-w-0 flex-1 basis-40">
                  <Link href={`${path}/classes/${item.section.id}?tab=assessments&view=assignments`} className="font-semibold hover:underline">{item.title}</Link>
                  <div className="text-sm text-muted-foreground">{item.section.name}</div>
                  {item.dueAt && <div className="text-sm text-muted-foreground">{ko ? "마감 " : "Due "}{familyDateTime(item.dueAt, item.section.organization.timezone, ko)}</div>}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 sm:flex-col sm:items-end">
                  <AssignmentStatus value={item.status} ko={ko} />
                  {item.section.instructors.length > 0 && <AskTeacher ko={ko} classId={item.section.id} subject={item.title} />}
                </div>
              </div>
            ))}
          </section>
        </div>
        <SchoolNotice organizationId={organizationId} />
      </FamilyContact>
    </div>
  )
}
