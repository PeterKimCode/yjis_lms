import Link from "next/link"
import { CircleAlert, CircleCheck, Clock } from "lucide-react"
import { getPrismaClient } from "@/lib/prisma"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { Button } from "@/components/ui/button"
import { getSubmissionStatus } from "@/modules/assignments/status"
import { effectiveSchoolSchedule, studentCampus } from "@/modules/attendance/school-data"
import { dailyStatuses, minuteLabel, schoolPhase, schoolTime } from "@/modules/attendance/school-rules"
import { AttendanceBadge } from "@/modules/attendance/status-display"
import { SchoolNotice } from "@/modules/dashboards/school-notice"
import { AskTeacher, FamilyContact } from "./family-contact"

export function ChildTabs({ students, studentId, detail = false }: {
  students: { id: string; name: string }[]
  studentId: string
  detail?: boolean
}) {
  return (
    <nav className="flex flex-wrap gap-x-3 border-b" aria-label="Choose student">
      {students.map(student => (
        <Link key={student.id} href={detail ? `/parent/students/${student.id}` : `/parent?student=${student.id}`}
          aria-current={student.id === studentId ? "page" : undefined}
          className="flex min-h-11 min-w-0 items-center border-b-[3px] border-transparent px-3 py-2 font-semibold [overflow-wrap:anywhere] hover:bg-slate-50 aria-[current=page]:border-primary aria-[current=page]:text-primary">
          {student.name}
        </Link>
      ))}
    </nav>
  )
}

// A small, parent-scoped selection keeps full exams, grade records and files off the overview.
export async function getFamilySnapshot(parentId: string, studentId: string) {
  return getPrismaClient().user.findFirst({
    where: { id: studentId, studentParentRelations: { some: { parentId } } },
    select: {
      id: true, name: true, organizationId: true,
      organization: {
        select: {
          timezone: true, isActive: true, schoolAttendanceSchedules: true,
          schoolAttendanceRecords: {
            where: { studentId, status: { in: [...dailyStatuses] } },
            orderBy: { schoolDate: "desc" }, take: 11,
            select: { schoolDate: true, status: true, checkedInAt: true },
          },
        },
      },
      studentProfile: { select: {
        campusId: true, organizationId: true, campus: { select: { organizationId: true, isActive: true } },
      } },
      attendanceRecords: {
        where: { attendanceSession: { classSection: { enrollments: { some: { studentId, status: "ENROLLED" } } } } },
        orderBy: { attendanceSession: { takenAt: "desc" } }, take: 10,
        select: { id: true, status: true, attendanceSession: { select: { takenAt: true, classSectionId: true } } },
      },
      enrollments: {
        where: { status: "ENROLLED" }, orderBy: { classSection: { name: "asc" } },
        select: { classSection: { select: {
          id: true, name: true, organization: { select: { timezone: true } },
          instructors: {
            where: { instructor: { isActive: true } }, orderBy: [{ isPrimary: "desc" }, { instructorId: "asc" }],
            select: { instructor: { select: { id: true, name: true } } },
          },
          assignments: { select: {
            id: true, title: true, dueAt: true,
            submissions: { where: { studentId }, select: { submittedAt: true } },
          } },
          _count: { select: { lessons: { where: { isPublished: true } } } },
          lessons: {
            where: { isPublished: true, videoProgress: { some: { studentId, completed: true } } },
            select: { id: true },
          },
        } } },
      },
    },
  })
}

type Snapshot = NonNullable<Awaited<ReturnType<typeof getFamilySnapshot>>>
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

export function FamilyOverview({ student, detail = false, preferredClass }: {
  student: Snapshot
  detail?: boolean
  preferredClass?: string
}) {
  const { organizationId, organization } = student
  const path = `/parent/students/${student.id}`
  const date = schoolTime(new Date(), organization.timezone)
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
  const classes = student.enrollments.map(item => item.classSection)
  const assignments = classes.flatMap(section => section.assignments.map(item => ({
    ...item, section, status: getSubmissionStatus({ dueAt: item.dueAt, submittedAt: item.submissions[0]?.submittedAt }),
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
  const absentClass = classes.find(section => section.id === record?.attendanceSession.classSectionId)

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
                {absence && absentClass.instructors.length > 0 && <AskTeacher classId={absentClass.id} subject={`${absentClass.name} attendance`} />}
              </div>
            ) : <p className="py-3 text-muted-foreground">No class attendance records yet.</p>}
            <Link href={`${detail ? "" : path}#attendance-history`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4">Attendance history</Link>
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
            <Link href={`${detail ? "" : path}#assignments`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4">All assignments</Link>
          </section>
        </div>
        <SchoolNotice organizationId={organizationId} />
      </FamilyContact>
      {!detail && (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400 pb-2">
            <h2 className="text-xl font-semibold">Classes</h2>
            <Button asChild size="lg" variant="outline"><Link href={`${path}#documents`}>Grades &amp; documents</Link></Button>
          </div>
          {!classes.length && <p className="py-3 text-muted-foreground">No current classes.</p>}
          {classes.map(section => (
            <div className={row} key={section.id}>
              <div className="min-w-0 flex-1 basis-44">
                <strong>{section.name}</strong>
                <div className="text-sm text-muted-foreground">{section.instructors.map(item => item.instructor.name).join(", ")}</div>
              </div>
              <div className="w-full text-sm sm:w-52">
                {section._count.lessons ? <>
                  {section.lessons.length} / {section._count.lessons} lessons completed
                  <progress aria-label={`${section.name} lessons completed`} className="block h-2 w-full accent-emerald-700"
                    max={section._count.lessons} value={section.lessons.length} />
                </> : "No published lessons"}
              </div>
              <Button asChild variant="outline" size="lg"><Link href={`${path}/classes/${section.id}`}>Open class</Link></Button>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
