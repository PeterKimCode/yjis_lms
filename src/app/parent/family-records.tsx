import Link from "next/link"
import { HelpTooltip } from "@/components/help-tooltip"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { getSubmissionStatus } from "@/modules/assignments/status"
import { minuteLabel, schoolTime } from "@/modules/attendance/school-rules"
import { AttendanceBadge } from "@/modules/attendance/status-display"
import { getAttendanceSummary } from "@/modules/attendance/summary"
import { SimpleTable, TableCell, TableRow } from "@/modules/dashboards/components"
import { getAttendancePolicyForOrganization } from "@/modules/dashboards/data"
import { StudentDocuments } from "@/modules/documents/student-documents"
import { resolvePolicies } from "@/modules/policies/resolve"
import { assessmentAvailability } from "@/modules/quizzes/availability"
import { getQuizAttemptStatus, shouldShowQuizResults } from "@/modules/quizzes/status"
import { AssignmentStatus, type FamilyStudent } from "./family-overview"

export async function FamilyRecords({ student }: { student: FamilyStudent }) {
  const exams = student.enrollments.flatMap(enrollment =>
    enrollment.classSection.quizzes.map(quiz => ({ enrollment, quiz }))
  ).sort((a, b) => b.quiz.createdAt.getTime() - a.quiz.createdAt.getTime() || b.quiz.id.localeCompare(a.quiz.id))
  const [attendancePolicy, policies] = await Promise.all([
    getAttendancePolicyForOrganization(student.organizationId),
    Promise.all(student.enrollments.filter(({ classSection }) => classSection.quizzes.some(quiz => quiz.attempts.length)).map(async ({ classSection }) => {
      const { gradeVisibility } = await resolvePolicies({
        organizationId: classSection.organizationId, campusId: classSection.campusId, classSectionId: classSection.id,
      })
      return [classSection.id, gradeVisibility.showQuizResultsImmediately] as const
    })),
  ])
  const resultPolicies = new Map(policies)
  const attendanceSummary = getAttendanceSummary(student.attendanceRecords, attendancePolicy)
  return (
    <>
      <section id="classes" className="scroll-mt-24 space-y-3">
        <h2 className="text-xl font-semibold">Classes &amp; grades</h2>
        <p>{student.enrollments.length} classes · {student.enrollments.reduce((total, item) => total + item.classSection.finalGrades.length, 0)} final grades</p>
        <SimpleTable
          empty="No enrolled classes yet."
          headers={["Class", "Term", "Lessons", "Final score", "Letter", "Grade point", "Credit", "Boards", "Grade status"]}
          rows={student.enrollments.map(classGradeRow)}
        />
      </section>

      <h2 id="exams" className="scroll-mt-24 text-xl font-semibold">Exams / Quiz</h2>
      <SimpleTable
        empty="No published exams or quizzes yet."
        headers={["Class", "Exams / Quiz", "Starts", "Ends", "Status", "Score"]}
        rows={exams.map(({ enrollment, quiz }) => {
          const attempt = quiz.attempts[0]
          const showResults = resultPolicies.get(enrollment.classSectionId) && shouldShowQuizResults(quiz)

          return (
            <TableRow key={quiz.id}>
              <TableCell className="font-medium">
                <Link className="text-primary hover:underline" href={`/parent/students/${enrollment.studentId}/classes/${enrollment.classSectionId}?tab=assessments&view=quizzes`}>{enrollment.classSection.name}</Link>
              </TableCell>
              <TableCell>{quiz.title}</TableCell>
              <TableCell>{formatDateTimeInTimeZone(quiz.opensAt, enrollment.classSection.organization.timezone)}</TableCell>
              <TableCell>{formatDateTimeInTimeZone(quiz.closesAt, enrollment.classSection.organization.timezone)}</TableCell>

              <TableCell>
                {attempt ? getQuizAttemptStatus(attempt) : assessmentAvailability(quiz, 0, quiz.questions.length)}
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
        })}
      />

      <div className="scroll-mt-24 space-y-3 rounded-lg border bg-white p-4" id="documents">
        <h2 className="text-lg font-semibold lms-help-heading">Documents<HelpTooltip>Download documents approved by the school for this linked student.</HelpTooltip></h2>
        <StudentDocuments studentId={student.id} canRequest={false} />
      </div>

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
              {record.attendanceSession.classSection.name}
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
              {formatDateTimeInTimeZone(record.attendanceSession.takenAt, record.attendanceSession.organization.timezone)}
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
                  <Link className="text-primary hover:underline" href={`/parent/students/${enrollment.studentId}/classes/${enrollment.classSectionId}?tab=assessments&view=assignments`}>{enrollment.classSection.name}</Link>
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
    </>
  )
}

function SchoolAttendance({ student }: { student: FamilyStudent }) {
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

function classGradeRow(enrollment: FamilyStudent["enrollments"][number]) {
  const section = enrollment.classSection
  const grade = section.finalGrades[0]
  const path = `/parent/students/${enrollment.studentId}/classes/${section.id}`

  return (
    <TableRow key={enrollment.id}>
      <TableCell className="min-w-40 max-w-80 whitespace-normal [overflow-wrap:anywhere]">
        <Link className="font-semibold text-primary underline underline-offset-4" href={path}>{section.name}</Link>
        {section.course.title !== section.name && <span className="block text-sm">{section.course.title}</span>}
        <span className="block text-sm text-muted-foreground">{section.instructors.map(item => item.instructor.name).join(", ")}</span>
        <span className="block text-sm text-muted-foreground">{section.campus?.name ?? "Organization-wide"}</span>
      </TableCell>
      <TableCell>{section.term?.name ?? "No term"}</TableCell>
      <TableCell>
        {section._count.lessons ? <>
          {section.lessons.length} / {section._count.lessons} completed
          <progress aria-label={`${section.name} lessons completed`} className="mt-1 block h-2 w-full accent-emerald-700"
            max={section._count.lessons} value={section.lessons.length} />
        </> : "No published lessons"}
      </TableCell>
      <TableCell>{grade?.percentage?.toString() ?? grade?.numericScore?.toString() ?? "-"}</TableCell>
      <TableCell>{grade?.letterGrade ?? "-"}</TableCell>
      <TableCell>{grade?.gradePoint?.toString() ?? "-"}</TableCell>
      <TableCell>{grade?.creditsEarned?.toString() ?? "0"}</TableCell>
      <TableCell className="max-w-72 whitespace-normal [overflow-wrap:anywhere]">
        {section.boards.length ? (
          <div className="flex flex-col gap-1">
            {section.boards.map(board => (
              <Link className="text-primary underline-offset-4 hover:underline" href={`${path}/boards/${board.id}`} key={board.id}>
                {board.name}
              </Link>
            ))}
          </div>
        ) : "-"}
      </TableCell>
      <TableCell>{grade?.status ?? "Not published"}</TableCell>
    </TableRow>
  )
}
