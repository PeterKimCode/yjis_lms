import Link from "next/link"
import type { ComponentProps } from "react"
import { HelpTooltip } from "@/components/help-tooltip"
import { getSubmissionStatus } from "@/modules/assignments/status"
import { minuteLabel, schoolTime } from "@/modules/attendance/school-rules"
import { AttendanceBadge } from "@/modules/attendance/status-display"
import { getAttendanceSummary } from "@/modules/attendance/summary"
import { LessonMeter, SimpleTable, TableCell, TableRow } from "@/modules/dashboards/components"
import { getAttendancePolicyForOrganization } from "@/modules/dashboards/data"
import { StudentDocuments } from "@/modules/documents/student-documents"
import { resolvePolicies } from "@/modules/policies/resolve"
import { assessmentAvailability } from "@/modules/quizzes/availability"
import { getQuizAttemptStatus, shouldShowQuizResults } from "@/modules/quizzes/status"
import { AssignmentStatus, familyDateTime, type FamilyStudent } from "./family-overview"

const emptyText = "text-sm text-muted-foreground"

function RecordTable(props: ComponentProps<typeof SimpleTable>) {
  return props.rows.length ? <SimpleTable {...props} /> : <p className={emptyText}>{props.empty}</p>
}

const examStatus = {
  "In progress": "응시 중", "Needs manual grading": "교사 채점 대기", Graded: "채점 완료", Submitted: "제출 완료",
  Unavailable: "응시 불가", "Not open yet": "시작 전", Closed: "종료", "Maximum attempts reached": "응시 횟수 소진", Available: "응시 가능",
}

export async function FamilyRecords({ student, ko }: { student: FamilyStudent; ko: boolean }) {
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
  const gradeCount = student.enrollments.reduce((total, item) => total + item.classSection.finalGrades.length, 0)
  return (
    <div className="@container min-w-0 space-y-6 wrap-anywhere">
      <section id="classes" className="scroll-mt-24 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 className="text-xl font-semibold">{ko ? "수업과 성적" : "Classes & grades"}</h2>
          <p className="text-sm text-muted-foreground">{ko
            ? `수업 ${student.enrollments.length}개 · 최종 성적 ${gradeCount}건`
            : `${student.enrollments.length} ${student.enrollments.length === 1 ? "class" : "classes"} · ${gradeCount} final grade${gradeCount === 1 ? "" : "s"}`}</p>
        </div>
        <RecordTable
          empty={ko ? "수강 중인 수업이 없습니다." : "No enrolled classes yet."}
          headers={ko ? ["수업", "학기", "강의", "최종 점수", "등급", "평점", "학점", "게시판", "성적 상태"] : ["Class", "Term", "Lessons", "Final score", "Letter", "Grade point", "Credit", "Boards", "Grade status"]}
          rows={student.enrollments.map(item => classGradeRow(item, ko))}
        />
      </section>

      <div className={exams.length ? "space-y-6" : "grid gap-4 @min-[42rem]:grid-cols-2 @min-[42rem]:gap-6"}>
        <section id="exams" className="min-w-0 scroll-mt-24 space-y-2">
          <h2 className="text-xl font-semibold">{ko ? "시험과 퀴즈" : "Exams / Quiz"}</h2>
          <RecordTable
            empty={ko ? "아직 공개된 시험이나 퀴즈가 없습니다." : "No published exams or quizzes yet."}
            headers={ko ? ["수업", "시험과 퀴즈", "시작", "종료", "상태", "점수"] : ["Class", "Exams / Quiz", "Starts", "Ends", "Status", "Score"]}
            rows={exams.map(({ enrollment, quiz }) => {
              const attempt = quiz.attempts[0]
              const status = attempt ? getQuizAttemptStatus(attempt) : assessmentAvailability(quiz, 0, quiz.questions.length)
              const showResults = resultPolicies.get(enrollment.classSectionId) && shouldShowQuizResults(quiz)

              return (
                <TableRow key={quiz.id}>
                  <TableCell className="font-medium">
                    <Link className="text-primary hover:underline" href={`/parent/students/${enrollment.studentId}/classes/${enrollment.classSectionId}?tab=assessments&view=quizzes`}>{enrollment.classSection.name}</Link>
                  </TableCell>
                  <TableCell>{quiz.title}</TableCell>
                  <TableCell>{familyDateTime(quiz.opensAt, enrollment.classSection.organization.timezone, ko)}</TableCell>
                  <TableCell>{familyDateTime(quiz.closesAt, enrollment.classSection.organization.timezone, ko)}</TableCell>

                  <TableCell>
                    {ko ? examStatus[status] : status}
                  </TableCell>
                  <TableCell>
                    {attempt && showResults && status === "Graded"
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
                        ? showResults ? (ko ? "결과 대기 중" : "Results are not available yet") : (ko ? "결과 비공개" : "Results hidden")
                        : "-"}
                  </TableCell>
                </TableRow>
              )
            })}
          />
        </section>
        <section className="min-w-0 scroll-mt-24 space-y-2" id="documents">
          <h2 className="lms-help-heading text-xl font-semibold">{ko ? "증명서" : "Documents"}
            <HelpTooltip label={ko ? "증명서 안내" : "Document help"}>
              {ko ? "학교에서 승인한 자녀의 증명서를 내려받을 수 있습니다." : "Download documents approved by the school for this linked student."}
            </HelpTooltip>
          </h2>
          <StudentDocuments studentId={student.id} canRequest={false} />
        </section>
      </div>

      <div className="grid gap-5 @min-[48rem]:grid-cols-2 @min-[48rem]:gap-6">
        <SchoolAttendance student={student} ko={ko} />
        <section className="min-w-0 space-y-2">
          <h2 className="text-xl font-semibold">{ko ? "수업 출결 · 최근 10건" : "Class attendance · last 10 records"}</h2>
          {student.attendanceRecords.length ? <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
              <span>{ko ? "출석률" : "Attendance rate"} <strong>{attendanceSummary.totalSessions ? attendanceSummary.attendanceRate.toFixed(1) + "%" : ko ? "기록 없음" : "No records"}</strong></span>
              <span>{ko ? "출석" : "Present"} <strong>{attendanceSummary.presentCount}</strong></span>
              <span>{ko ? "지각" : "Late"} <strong>{attendanceSummary.lateCount}</strong></span>
              <span>{ko ? "결석" : "Absent"} <strong>{attendanceSummary.absentCount}</strong></span>
            </div>
            <ul className="divide-y border-y">
              {student.attendanceRecords.map(({ id, attendanceSession: session, status }) => (
                <li key={id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm">
                  <div className="min-w-0 flex-1 basis-36">
                    <p className="font-semibold">{session.classSection.name}</p>
                    <p className="text-muted-foreground">
                      {session.classSection.term?.name ?? (ko ? "학기 없음" : "No term")} · {session.classSection.campus?.name ?? (ko ? "학교 전체" : "Organization-wide")}
                    </p>
                    <time dateTime={session.takenAt.toISOString()}>{familyDateTime(session.takenAt, session.organization.timezone, ko)}</time>
                  </div>
                  <AttendanceBadge status={status} ko={ko} />
                </li>
              ))}
            </ul>
          </> : <p className={emptyText}>{ko ? "아직 수업 출결 기록이 없습니다." : "No class attendance records yet."}</p>}
        </section>
      </div>

      <section id="assignments" className="min-w-0 scroll-mt-24 space-y-2">
        <h2 className="text-xl font-semibold">{ko ? "과제 전체" : "All assignments"}</h2>
        <RecordTable
          empty={ko ? "아직 등록된 과제가 없습니다." : "No assignments yet."}
          headers={ko ? ["수업", "과제", "마감", "상태", "제출일", "첨부", "점수"] : [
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
                  <TableCell>{familyDateTime(assignment.dueAt, enrollment.classSection.organization.timezone, ko)}</TableCell>
                  <TableCell>
                    <AssignmentStatus ko={ko} value={getSubmissionStatus({
                      dueAt: assignment.dueAt,
                      score: submission?.score,
                      submittedAt: submission?.submittedAt,
                    })} />
                  </TableCell>
                  <TableCell>{familyDateTime(submission?.submittedAt ?? null, enrollment.classSection.organization.timezone, ko)}</TableCell>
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
      </section>
    </div>
  )
}

function SchoolAttendance({ student, ko }: { student: FamilyStudent; ko: boolean }) {
  const { timezone, schoolAttendanceRecords } = student.organization
  const time = schoolTime(new Date(), timezone)
  const recent = schoolAttendanceRecords.filter((record) => record.schoolDate <= time.date).slice(0, 11)
  const checkInTime = (value: Date) => minuteLabel(schoolTime(value, timezone).minute)

  return (
    <section id="attendance-history" className="@container/history min-w-0 scroll-mt-24 space-y-2">
      <h2 id="school-history-title" className="text-xl font-semibold">{ko ? "최근 등교 기록" : "Recent school attendance"}</h2>
      {recent.length ? (
        <table aria-labelledby="school-history-title" className="w-full border-b text-left text-sm tabular-nums">
          <thead className="bg-[#F7F8FA] text-muted-foreground">
            <tr className="border-y">
              <th scope="col" className="py-2 pl-2 font-medium">{ko ? "날짜" : "School date"}</th>
              <th scope="col" className="py-2 text-center font-medium">{ko ? "상태" : "Status"}</th>
              <th scope="col" className="py-2 pr-2 text-right font-medium">{ko ? "등교 시간" : "Check-in"}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {recent.map(record => (
              <tr key={record.id}>
                <th scope="row" className="py-2 pl-2 font-medium whitespace-nowrap">
                  <time dateTime={record.schoolDate}>{record.schoolDate}</time>
                </th>
                <td className="px-1 py-2 text-center @max-[18rem]/history:[&_svg]:hidden @max-[18rem]/history:[&>span]:px-1">
                  <AttendanceBadge status={record.status} school ko={ko} />
                </td>
                <td className="py-2 pr-2 text-right">{record.checkedInAt ? checkInTime(record.checkedInAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className={emptyText}>{ko ? "아직 등교 기록이 없습니다." : "No school attendance records yet."}</p>}
    </section>
  )
}

function classGradeRow(enrollment: FamilyStudent["enrollments"][number], ko: boolean) {
  const section = enrollment.classSection
  const grade = section.finalGrades[0]
  const path = `/parent/students/${enrollment.studentId}/classes/${section.id}`

  return (
    <TableRow key={enrollment.id}>
      <TableCell className="min-w-40 max-w-80 whitespace-normal [overflow-wrap:anywhere]">
        <Link className="font-semibold text-primary underline underline-offset-4" href={path}>{section.name}</Link>
        {section.course.title !== section.name && <span className="block text-sm">{section.course.title}</span>}
        <span className="block text-sm text-muted-foreground">{section.instructors.map(item => item.instructor.name).join(", ")}</span>
        <span className="block text-sm text-muted-foreground">{section.campus?.name ?? (ko ? "학교 전체" : "Organization-wide")}</span>
      </TableCell>
      <TableCell>{section.term?.name ?? (ko ? "학기 없음" : "No term")}</TableCell>
      <TableCell>
        {section._count.lessons ? <>
          {section.lessons.length} / {section._count.lessons} {ko ? "완료" : "completed"}
          <div className="mt-1"><LessonMeter label={ko ? `${section.name} 완료한 강의` : `${section.name} lessons completed`}
            percent={Math.round(section.lessons.length * 100 / section._count.lessons)} /></div>
        </> : ko ? "공개된 강의 없음" : "No published lessons"}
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
      <TableCell>{ko ? (grade ? (grade.status === "FINALIZED" ? "확정" : "공개") : "미공개") : grade?.status ?? "Not published"}</TableCell>
    </TableRow>
  )
}
