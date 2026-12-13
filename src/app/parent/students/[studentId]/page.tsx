import { HelpTooltip } from "@/components/help-tooltip"
import Link from "next/link"
import { notFound } from "next/navigation"
import { UserRole } from "@prisma/client"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { assessmentAvailability } from "@/modules/quizzes/availability"
import { resolvePolicies } from "@/modules/policies/resolve"

import { requireAnyRole } from "@/modules/auth/permissions"
import {
  DashboardPage,
  SimpleTable,
  TableCell,
  TableRow,
} from "@/modules/dashboards/components"
import {
  getAttendancePolicyForOrganization,
  getParentStudentDetail,
} from "@/modules/dashboards/data"
import { StudentDocuments } from "@/modules/documents/student-documents"
import { getPrismaClient } from "@/lib/prisma"
import { AssignmentStatus, ChildTabs, FamilyOverview, getFamilySnapshot } from "../../family-overview"
import { minuteLabel, schoolTime } from "@/modules/attendance/school-rules"
import { AttendanceBadge } from "@/modules/attendance/status-display"
import {
  getAttendanceSummary,
} from "@/modules/attendance/summary"
import { getSubmissionStatus } from "@/modules/assignments/status"
import {
  getQuizAttemptStatus,
  shouldShowQuizResults,
} from "@/modules/quizzes/status"

export default async function ParentStudentDetailPage({
  params, searchParams,
}: {
  searchParams: Promise<{ classId?: string }>
  params: Promise<{ studentId: string }>
}) {
  const parent = await requireAnyRole([UserRole.PARENT])
  const { studentId } = await params
  const [student, snapshot, tabs, query] = await Promise.all([
    getParentStudentDetail(parent.id, studentId),
    getFamilySnapshot(parent.id, studentId),
    getPrismaClient().parentStudentRelation.findMany({
      where: { parentId: parent.id }, select: { student: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    searchParams,
  ])
  if (!student || !snapshot) {
    notFound()
  }
  const attendancePolicy = await getAttendancePolicyForOrganization(student.organizationId)
  const attendanceSummary = getAttendanceSummary(
    student.attendanceRecords,
    attendancePolicy
  )
  const resultPolicies = new Map(await Promise.all(student.enrollments.map(async ({ classSection }) => {
    const { gradeVisibility } = await resolvePolicies({
      organizationId: classSection.organizationId, campusId: classSection.campusId, classSectionId: classSection.id,
    })
    return [classSection.id, gradeVisibility.showQuizResultsImmediately] as const
  })))
  return (
    <DashboardPage
      title={student.name}
      actions={<Link className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4" href={`/parent?student=${studentId}`}>Family overview</Link>}
      description={`${student.studentProfile?.currentGradeLevel?.name ?? "No grade"} · ${
        student.studentProfile?.campus?.name ?? "Organization-wide"
      }`}
    >
      <ChildTabs students={tabs.map(item => item.student)} studentId={student.id} detail />
      <FamilyOverview student={snapshot} preferredClass={query.classId} detail />
      <div className="scroll-mt-24 space-y-3 rounded-lg border bg-white p-4" id="documents">
        <h2 className="text-lg font-semibold lms-help-heading">Documents<HelpTooltip>Download documents approved by the school for this linked student.</HelpTooltip></h2>
        <StudentDocuments studentId={student.id} canRequest={false} />
      </div>

      <h2 className="text-xl font-semibold">Classes &amp; grades</h2>
      <p>{student.enrollments.length} classes · {student.enrollments.reduce((total, item) => total + item.classSection.finalGrades.length, 0)} final grades</p>
      <SimpleTable
        empty="No enrolled classes yet."
        headers={[
          "Class",
          "Course",
          "Term",
          "Campus",
          "Final score",
          "Letter",
          "Grade point",
          "Credit",
          "Boards",
          "Status",
        ]}
        rows={student.enrollments.map((enrollment) => (
          <ParentClassGradeRow enrollment={enrollment} key={enrollment.id} />
        ))}
      />

      <SchoolAttendance student={student} />
      <h2 className="text-xl font-semibold">Class attendance · last 10 records</h2>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <span>Attendance rate <strong>{attendanceSummary.totalSessions ? attendanceSummary.attendanceRate.toFixed(1) + "%" : "No records"}</strong></span>
        <span>Present <strong>{attendanceSummary.presentCount}</strong></span>
        <span>Late <strong>{attendanceSummary.lateCount}</strong></span>
        <span>Absent <strong>{attendanceSummary.absentCount}</strong></span>
      </div>
      <SimpleTable
        empty="No class attendance records yet."
        headers={["Class", "Term", "Campus", "Status", "Date"]}
        rows={student.attendanceRecords.map((record) => (
          <TableRow key={record.id}>
            <TableCell className="font-medium">
              {record.attendanceSession.classSection.course.title}
            </TableCell>
            <TableCell>
              {record.attendanceSession.classSection.term?.name ?? "No term"}
            </TableCell>
            <TableCell>
              {record.attendanceSession.classSection.campus?.name ??
                "Organization-wide"}
            </TableCell>
            <TableCell><AttendanceBadge status={record.status} /></TableCell>
            <TableCell>
              {formatDateTimeInTimeZone(record.checkedInAt ?? record.createdAt, record.attendanceSession.organization.timezone)}
            </TableCell>
          </TableRow>
        ))}
      />

      <h2 id="assignments" className="scroll-mt-24 text-xl font-semibold">All assignments</h2>
      <SimpleTable
        empty="No assignments yet."
        headers={[
          "Class",
          "Assignment",
          "Due",
          "Status",
          "Submitted",
          "Attachment",
          "Score",
        ]}
        rows={student.enrollments.flatMap((enrollment) =>
          enrollment.classSection.assignments.map((assignment) => {
            const submission = assignment.submissions[0]

            return (
              <TableRow key={assignment.id}>
                <TableCell className="font-medium">
                  <Link className="text-primary hover:underline" href={`/parent/students/${enrollment.studentId}/classes/${enrollment.classSectionId}`}>{enrollment.classSection.name}</Link>
                </TableCell>
                <TableCell>{assignment.title}</TableCell>
                <TableCell>{formatDateTimeInTimeZone(assignment.dueAt, enrollment.classSection.organization.timezone)}</TableCell>
                <TableCell>
                  <AssignmentStatus value={getSubmissionStatus({
                    dueAt: assignment.dueAt,
                    score: submission?.score,
                    submittedAt: submission?.submittedAt,
                  })} />
                </TableCell>
                <TableCell>{formatDateTimeInTimeZone(submission?.submittedAt ?? null, enrollment.classSection.organization.timezone)}</TableCell>
                <TableCell>
                  {submission?.attachments.length
                    ? submission.attachments.map((attachment) => (
                        <a
                          className="block max-w-[220px] truncate text-primary underline-offset-4 hover:underline"
                          href={`/api/files/${attachment.id}/download`}
                          key={attachment.id}
                          title={attachment.originalName}
                        >
                          {attachment.originalName}
                        </a>
                      ))
                    : "-"}
                </TableCell>
                <TableCell>
                  {submission?.score
                    ? `${submission.score.toString()}/${
                        assignment.pointsPossible?.toString() ?? "-"
                      }`
                    : "-"}
                </TableCell>
              </TableRow>
            )
          })
        )}
      />

      <h2 className="text-xl font-semibold">Exams / Quiz</h2>
      <SimpleTable
        empty="No published exams or quizzes yet."
        headers={["Class", "Exams / Quiz", "Starts", "Ends", "Status", "Score"]}
        rows={student.enrollments.flatMap((enrollment) =>
          enrollment.classSection.quizzes.map((quiz) => {
            const attempt = quiz.attempts[0]
            const showResults = resultPolicies.get(enrollment.classSectionId) && shouldShowQuizResults(quiz)

            return (
              <TableRow key={quiz.id}>
                <TableCell className="font-medium">
                  <Link className="text-primary hover:underline" href={`/parent/students/${enrollment.studentId}/classes/${enrollment.classSectionId}`}>{enrollment.classSection.name}</Link>
                </TableCell>
                <TableCell>{quiz.title}</TableCell>
                <TableCell>{formatDateTimeInTimeZone(quiz.opensAt, enrollment.classSection.organization.timezone)}</TableCell>
                <TableCell>{formatDateTimeInTimeZone(quiz.closesAt, enrollment.classSection.organization.timezone)}</TableCell>

                <TableCell>
                  {attempt ? getQuizAttemptStatus(attempt) : assessmentAvailability(quiz, quiz.attempts.length, quiz.questions.length)}
                </TableCell>
                <TableCell>
                  {attempt && showResults && getQuizAttemptStatus(attempt) === "Graded"
                    ? `${attempt.score?.toString() ?? "0"}/${
                        quiz.pointsPossible?.toString() ??
                        quiz.questions
                          .reduce(
                            (total, question) => total + Number(question.points),
                            0
                          )
                          .toFixed(2)
                      }`
                    : attempt
                      ? showResults ? "Results are not available yet" : "Results hidden"
                      : "-"}
                </TableCell>
              </TableRow>
            )
          })
        )}
      />
    </DashboardPage>
  )
}

function SchoolAttendance({ student }: { student: NonNullable<Awaited<ReturnType<typeof getParentStudentDetail>>> }) {
  const { timezone, schoolAttendanceRecords } = student.organization
  const time = schoolTime(new Date(), timezone)
  const recent = schoolAttendanceRecords.filter((record) => record.schoolDate <= time.date).slice(0, 11)
  const checkInTime = (value: Date) => minuteLabel(schoolTime(value, timezone).minute)

  return (
    <section id="attendance-history" className="scroll-mt-24 space-y-3">
      <h2 className="text-xl font-semibold">Recent school attendance</h2>
      <SimpleTable
        empty="No school attendance records yet."
        headers={["School date", "Status", "Check-in time"]}
        rows={recent.map((record) => (
          <TableRow key={record.id}>
            <TableCell>{record.schoolDate}</TableCell>
            <TableCell><AttendanceBadge status={record.status} school /></TableCell>
            <TableCell>{record.checkedInAt ? checkInTime(record.checkedInAt) : "-"}</TableCell>
          </TableRow>
        ))}
      />
    </section>
  )
}

function ParentClassGradeRow({
  enrollment,
}: {
  enrollment: NonNullable<
    Awaited<ReturnType<typeof getParentStudentDetail>>
  >["enrollments"][number]
}) {
  const grade = enrollment.classSection.finalGrades[0]

  return (
    <TableRow>
      <TableCell className="font-medium">
        <Link className="text-primary hover:underline" href={`/parent/students/${enrollment.studentId}/classes/${enrollment.classSectionId}`}>{enrollment.classSection.name}</Link>
      </TableCell>
      <TableCell>{enrollment.classSection.course.title}</TableCell>
      <TableCell>{enrollment.classSection.term?.name ?? "No term"}</TableCell>
      <TableCell>
        {enrollment.classSection.campus?.name ?? "Organization-wide"}
      </TableCell>
      <TableCell>
        {grade?.percentage?.toString() ?? grade?.numericScore?.toString() ?? "-"}
      </TableCell>
      <TableCell>{grade?.letterGrade ?? "-"}</TableCell>
      <TableCell>{grade?.gradePoint?.toString() ?? "-"}</TableCell>
      <TableCell>{grade?.creditsEarned?.toString() ?? "0"}</TableCell>
      <TableCell>
        {enrollment.classSection.boards.length ? (
          <div className="flex flex-col gap-1">
            {enrollment.classSection.boards.map((board) => (
              <Link
                className="text-primary underline-offset-4 hover:underline"
                href={`/parent/students/${enrollment.studentId}/classes/${enrollment.classSectionId}/boards/${board.id}`}
                key={board.id}
              >
                {board.name}
              </Link>
            ))}
          </div>
        ) : (
          "-"
        )}
      </TableCell>
      <TableCell>{grade?.status ?? "Not published"}</TableCell>
    </TableRow>
  )
}
