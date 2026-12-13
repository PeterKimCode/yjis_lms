import { HelpTooltip } from "@/components/help-tooltip"
import { Switch } from "@/components/ui/switch"
import { notFound } from "next/navigation"
import Link from "next/link"
import { Fragment, type ReactNode } from "react"
import { CheckCircle2 } from "lucide-react"
import { AttendanceStatus, DeliveryMode } from "@prisma/client"
import { AttendanceBadge } from "@/modules/attendance/status-display"
import { attendanceLabels } from "@/modules/attendance/smart-shared"

import { Button } from "@/components/ui/button"
import { FormDialog } from "@/components/form-dialog"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import {
  DashboardPage,
  EmptyState,
  OpenButton,
  SectionBlock,
  SimpleTable,
  TableCell,
  TableRow,
} from "@/modules/dashboards/components"
import {
  formatDateTime,
  getClassSectionDetail,
  getLessonFileOptionsForClassSection,
  getVideoFileOptionsForClassSection,
} from "@/modules/dashboards/data"
import {
  AssignmentPanel,
  type AssignmentPanelValue,
} from "@/modules/assignments/assignment-panel"
import { StudentListDialog } from "@/modules/dashboards/student-list-dialog"
import {
  QuizPanel,
  type QuizPanelValue,
} from "@/modules/quizzes/quiz-panel"
import { LessonForm, type LessonFormValue } from "@/modules/learning/lesson-form"
import { LessonOrderTable } from "@/modules/learning/lesson-order-table"
import { InstructorClassTabs } from "@/modules/dashboards/instructor-class-tabs"
import { resolveInstructorClassSelection, type InstructorClassSelection } from "@/modules/dashboards/instructor-class-navigation"
import { LessonActionsMenu } from "@/modules/learning/lesson-actions-menu"
import { LessonQuickActions } from "@/modules/learning/lesson-quick-actions"
import { BulkLessonUpload } from "@/modules/learning/bulk-lesson-upload"
import { LessonCompletionList } from "@/modules/learning/lesson-completion-list"
import { parseYouTubeVideoId } from "@/modules/learning/video"
import {
  createAttendanceSession,
  createClassSession,
  saveAttendanceRecords,
} from "@/modules/attendance/actions"
import { ManualAttendanceForm } from "@/modules/attendance/manual-form"
import { createClassBoard } from "@/modules/boards/actions"
import { openClassConversation } from "@/modules/messages/actions"
import {
  BOARD_KIND_OPTIONS,
  boardKindHelp,
  boardKindLabel,
  getBoardSettings,
} from "@/modules/boards/constants"
import { getAttendanceSummary } from "@/modules/attendance/summary"
import {
  GradebookPanel,
  type ModuleGradeWeights,
  type GradebookPanelValue,
} from "@/modules/grades/gradebook-panel"
import { calculateModuleScores } from "@/modules/grades/module-scores"
import { assessmentAttemptDeadline } from "@/modules/quizzes/availability"
import type { AttendancePolicyValue } from "@/modules/policies/types"
import { resolvePolicies } from "@/modules/policies/resolve"

type ClassSectionDetailMode = "instructor" | "student"

export async function ClassSectionDetail({
  userId,
  classSectionId,
  mode = "student",
  selectedLessonId,
  instructorSelection = resolveInstructorClassSelection(),
}: {
  userId: string
  classSectionId: string
  mode?: ClassSectionDetailMode
  selectedLessonId?: string
  instructorSelection?: InstructorClassSelection
}) {
  const section = await getClassSectionDetail(userId, classSectionId, {
    publishedLessonsOnly: mode === "student",
  })

  if (!section) {
    notFound()
  }

  const classTime = (value: Date | null) => formatDateTimeInTimeZone(value, section.organization.timezone)
  const enrollmentCount = section.enrollments.length
  const policies = await resolvePolicies({
    organizationId: section.organizationId,
    campusId: section.campusId,
    classSectionId: section.id,
  })
  const visibleAttendanceRecords =
    mode === "student"
      ? section.attendanceSessions.flatMap((session) =>
          session.records.filter((record) => record.studentId === userId)
        )
      : section.attendanceSessions.flatMap((session) => session.records)
  const attendanceSummary = getAttendanceSummary(
    visibleAttendanceRecords,
    policies.attendance
  )
  const selectedLesson =
    mode === "instructor" && selectedLessonId
      ? section.lessons.find((lesson) => lesson.id === selectedLessonId)
      : null
  const showLessons = mode === "instructor" && instructorSelection.section === "lessons"
  const videoFileOptions =
    showLessons
      ? await getVideoFileOptionsForClassSection({
          classSectionId: section.id,
          organizationId: section.organizationId,
          campusId: section.campusId,
        })
      : []
  const lessonFileOptions =
    showLessons
      ? await getLessonFileOptionsForClassSection({
          classSectionId: section.id,
          organizationId: section.organizationId,
          campusId: section.campusId,
        })
      : []
  const instructorNames = formatInstructorNames(section.instructors)
  const showSection = (id: string) => instructorSelection.section === id

  const instructorLessonContent = showLessons ? section.lessons.map((lesson) => {
    const completedCount = lesson.videoProgress.filter((progress) => progress.completed).length
    const completion = <FormDialog title={`Completion: ${lesson.title}`} trigger={`${completedCount}/${enrollmentCount}`} variant="outline">
      <LessonCompletionList students={getLessonProgressRows(section, lesson.id).map((student) => ({ studentId: student.studentId, name: student.name, status: student.status, progressRate: student.progressRate, lastViewed: formatDateTime(student.lastWatchedAt) }))} />
    </FormDialog>
    const actions = <LessonActionsMenu classSectionId={section.id} lessonId={lesson.id} title={lesson.title}
      edit={<LessonForm classSectionId={section.id} fileAssetOptions={lessonFileOptions} lesson={toLessonFormValue(lesson)} videoFileOptions={videoFileOptions} />}
      preview={<div className="space-y-3">
        <p className="whitespace-pre-wrap">{lesson.description}</p>
        <LessonPreviewLink lesson={lesson} />
        {lesson.contentType === "VIDEO" && lesson.videoProvider === "YOUTUBE" && lesson.videoUrl && parseYouTubeVideoId(lesson.videoUrl) ? <iframe title={lesson.title} className="aspect-video w-full" src={`https://www.youtube.com/embed/${parseYouTubeVideoId(lesson.videoUrl)}`} allowFullScreen /> : null}
        {lesson.contentType === "VIDEO" && lesson.videoProvider === "HTML5" && lesson.videoFileAssetId ? <video controls preload="metadata" className="w-full" src={`/api/files/${lesson.videoFileAssetId}/download`} /> : null}
      </div>}
    />
    const card = <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="font-medium">{lesson.title}</h3><p className="text-xs text-muted-foreground">{lesson.contentType === "VIDEO" ? (lesson.videoProvider === "YOUTUBE" ? "YouTube" : "Uploaded video") : lesson.contentType === "FILE" ? (lesson.videoFileAsset?.originalName.split(".").pop()?.toUpperCase() ?? "File") : "Text"}</p></div>{actions}</div>
      <div className="flex flex-wrap items-center justify-between gap-3"><LessonQuickActions classSectionId={section.id} lessonId={lesson.id} published={lesson.isPublished} /><div className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">Completion</span>{completion}</div></div>
    </div>
    return { completion, actions, card }
  }) : []

  return (
    <DashboardPage
      title={section.name}
      description={`${section.course.title} - ${
        section.campus?.name ?? "Organization-wide"
      } - ${section.term?.name ?? "No term"}${
        instructorNames ? ` · Instructor: ${instructorNames}` : ""
      }`}
    >
      <InstructorClassTabs classSectionId={section.id} selection={instructorSelection}
        basePath={mode === "student" ? `/student/classes/${section.id}` : undefined}
        actions={mode === "instructor" ? <>
        <StudentListDialog compact count={section._count.enrollments} students={section.enrollments.map((enrollment) => ({ email: enrollment.student.email ?? "-", id: enrollment.studentId, name: enrollment.student.name, status: enrollment.status }))} />
        <form action={openClassConversation}><input name="classSectionId" type="hidden" value={section.id} /><Button size="sm" type="submit" variant="outline">Class conversation</Button></form>
      </> : <form action={openClassConversation}><input name="classSectionId" type="hidden" value={section.id} /><Button size="sm" type="submit" variant="outline">Class conversation</Button></form>}
      />

      <div className="flex flex-col gap-6">
        {showSection("lessons") ? (<SectionBlock
          description="Create, publish, and review lesson completion."
          id="lessons"
          meta={<SectionBadge>{section.lessons.length} lessons</SectionBadge>}
          title="Lessons"
        >
          <div className="space-y-4">
            {mode === "instructor" ? <div className="flex flex-wrap gap-2">
              <FormDialog
                title="Create lesson"

                trigger="Create lesson"
              >
                <LessonForm
                  classSectionId={section.id}
                  fileAssetOptions={lessonFileOptions}
                  videoFileOptions={videoFileOptions}
                />
              </FormDialog>
              <FormDialog title="Upload lesson files" trigger="Upload files" variant="outline"><BulkLessonUpload classSectionId={section.id} /></FormDialog>
            </div> : null}
            <LessonOrderTable
              key={section.lessons.map((lesson) => `${lesson.id}:${lesson.week}`).sort().join(",")}
              classSectionId={section.id}
              groupTitles={section.lessonGroupTitles as Record<string, string> | null}
              editable={mode === "instructor"}
              lessons={section.lessons.map(({ id, sequence, week }) => ({ id, sequence, week }))}
              empty={
                mode === "instructor"
                  ? "No lessons yet."
                  : "No published lessons yet."
              }
              headers={
                mode === "instructor"
                  ? [
                      "Order",
                      "Title",
                      "Content",
                      "Published",
                      "Completion",
                      "More",
                    ]
                  : ["Order", "Title", "Type", "Progress", "Open"]
              }
              mobileCards={mode === "instructor" ? instructorLessonContent.map((item) => item.card) : undefined}
              rows={section.lessons.map((lesson, index) => {
                return (
                  <Fragment key={lesson.id}>
                    <TableCell className="min-w-[220px] whitespace-normal font-medium">{lesson.title}</TableCell>
                    <TableCell>{lesson.contentType === "VIDEO" ? (lesson.videoProvider === "YOUTUBE" ? "YouTube" : "Uploaded video") : lesson.contentType === "FILE" ? (lesson.videoFileAsset?.originalName.split(".").pop()?.toUpperCase() ?? "File") : "Text"}</TableCell>
                    {mode === "instructor" ? (
                      <>
                        <TableCell>
                          <LessonQuickActions classSectionId={section.id} lessonId={lesson.id} published={lesson.isPublished} />
                        </TableCell>
                        <TableCell>
                          {instructorLessonContent[index]?.completion}
                        </TableCell>
                        <TableCell>{instructorLessonContent[index]?.actions}</TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell>
                          <LessonProgressBadge
                            progress={lesson.videoProgress.find(
                              (progress) => progress.studentId === userId
                            )}
                          />
                        </TableCell>
                        <TableCell>
                          <OpenButton
                            href={`/student/classes/${section.id}/lessons/${lesson.id}`}
                          />
                        </TableCell>
                      </>
                    )}
                  </Fragment>
                )
              })}
            />
            {mode === "instructor" && selectedLesson ? (
              <div className="space-y-3" id="lesson-progress">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-medium lms-help-heading">
                      Completion detail: {selectedLesson.title}
                    <HelpTooltip>All enrolled students are shown, including students who
                      have not started.</HelpTooltip></h3>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/instructor/classes/${section.id}`}>
                      Close
                    </Link>
                  </Button>
                </div>
                <SimpleTable
                  empty="No students are enrolled in this class section."
                  headers={[
                    "Student",
                    "Email",
                    "Status",
                    "Watched",
                    "Duration",
                    "Progress",
                    "Last position",
                    "Last watched",
                    "Completed at",
                  ]}
                  rows={getLessonProgressRows(section, selectedLesson.id).map(
                    (item) => (
                      <TableRow key={item.studentId}>
                        <TableCell className="font-medium">
                          {item.name}
                        </TableCell>
                        <TableCell>{item.email}</TableCell>
                        <TableCell>{item.status}</TableCell>
                        <TableCell>{item.watchedSeconds}s</TableCell>
                        <TableCell>{item.durationSeconds}s</TableCell>
                        <TableCell>{item.progressRate.toFixed(1)}%</TableCell>
                        <TableCell>{item.lastPositionSeconds}s</TableCell>
                        <TableCell>{formatDateTime(item.lastWatchedAt)}</TableCell>
                        <TableCell>{formatDateTime(item.completedAt)}</TableCell>
                      </TableRow>
                    )
                  )}
                />
              </div>
            ) : null}
          </div>
        </SectionBlock>) : null}

        {showSection("sessions") ? (<SectionBlock
          description="Scheduled class meetings and attendance setup."
          id="sessions"
          meta={<SectionBadge>{section.sessions.length} sessions</SectionBadge>}
          title="Sessions"
        >
          {mode === "instructor" ? (
            <div className="mb-4">
              <FormDialog
                title="Create session"
                description="Schedule a class meeting. Attendance can be created from the session list after saving."
                trigger="Create session"
              >
              <form
                action={createClassSession}
                className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
              >
                <input name="classSectionId" type="hidden" value={section.id} />
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Title</span>
                  <Input name="title" placeholder="Class meeting" />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Starts at (school time)</span>
                  <Input name="startsAt" required type="datetime-local" />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Ends at (school time)</span>
                  <Input name="endsAt" type="datetime-local" />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Location</span>
                  <Input name="location" placeholder="Room 101 or online" />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Delivery mode</span>
                  <select
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                    name="deliveryMode"
                    defaultValue={DeliveryMode.OFFLINE}
                  >
                    {Object.values(DeliveryMode).map((modeValue) => (
                      <option key={modeValue} value={modeValue}>
                        {modeValue}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="font-medium">Meeting URL</span>
                  <Input name="meetingUrl" placeholder="Optional online link" />
                </label>
                <div className="flex items-end">
                  <Button size="sm" type="submit">
                    Create session
                  </Button>
                </div>
              </form>
              </FormDialog>
            </div>
          ) : null}
          <SimpleTable
            empty="No class sessions yet."
            headers={
              mode === "instructor"
                ? ["Title", "Starts", "Ends", "Mode", "Location", "Attendance"]
                : ["Title", "Starts", "Mode", "Location"]
            }
            rows={section.sessions.map((session) => (
              <TableRow key={session.id}>
                <TableCell className="font-medium">
                  {session.title ?? "Class session"}
                </TableCell>
                <TableCell>{classTime(session.startsAt)}</TableCell>
                {mode === "instructor" ? (
                  <TableCell>{classTime(session.endsAt)}</TableCell>
                ) : null}
                <TableCell>{session.deliveryMode}</TableCell>
                <TableCell>{session.location ?? "-"}</TableCell>
                {mode === "instructor" ? (
                  <TableCell>
                    {session.attendanceSession?.qrOpenedAt ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/attendance/${session.id}`}>QR attendance</Link>
                      </Button>
                    ) : session.attendanceSession ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/instructor/classes/${section.id}?tab=attendance#attendance-${session.attendanceSession.id}`}>Manage attendance</Link>
                      </Button>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {session.deliveryMode !== DeliveryMode.ONLINE ? (
                          <Button asChild size="sm">
                            <Link href={`/attendance/${session.id}`}>QR attendance</Link>
                          </Button>
                        ) : null}
                        <ManualAttendanceForm action={createAttendanceSession}>
                          <input
                            name="classSectionId"
                            type="hidden"
                            value={section.id}
                          />
                          <input
                            name="classSessionId"
                            type="hidden"
                            value={session.id}
                          />
                          <input
                            name="title"
                            type="hidden"
                            value={session.title ?? "Attendance"}
                          />
                          <Button size="sm" type="submit" variant="outline">
                            Take attendance
                          </Button>
                        </ManualAttendanceForm>
                      </div>
                    )}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          />
        </SectionBlock>) : null}

        {showSection("attendance") ? (<SectionBlock
          description="Attendance summaries use the active school attendance policy."
          id="attendance"
          meta={
            <SectionBadge>
              {attendanceSummary.totalSessions ? `${attendanceSummary.attendanceRate.toFixed(1)}% rate` : "No records"}
            </SectionBadge>
          }
          title="Attendance"
        >
          <div className="space-y-4">
            {mode === "student" ? (
              <Button asChild variant="outline"><Link href="/student/school-attendance#class-qr">Show attendance QR</Link></Button>
            ) : null}
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
              <AttendanceStat
                label="Total sessions"
                value={attendanceSummary.totalSessions}
              />
              <AttendanceStat
                label="Present"
                value={attendanceSummary.presentCount}
              />
              <AttendanceStat label="Late" value={attendanceSummary.lateCount} />
              <AttendanceStat
                label="Absent"
                value={attendanceSummary.absentCount}
              />
              <AttendanceStat
                label="Attendance rate"
                value={attendanceSummary.totalSessions ? `${attendanceSummary.attendanceRate.toFixed(1)}%` : "No records"}
              />
            </div>
            {mode === "instructor" ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="lms-help-heading text-xl font-semibold">Manage attendance
                <HelpTooltip>
                  Policy: late after{" "}
                  {policies.attendance.lateThresholdMinutes ?? "not set"} minutes,
                  late counts as absence:{" "}
                  {policies.attendance.countLateAsAbsence ? "yes" : "no"}, override:{" "}
                  {policies.attendance.allowInstructorOverride ? "allowed" : "blocked"},
                  absence fail threshold:{" "}
                  {policies.attendance.absenceFailThresholdRate
                    ? `${policies.attendance.absenceFailThresholdRate}%`
                    : "not set"}.
                </HelpTooltip></h3>
                <span className="rounded-md bg-amber-50 px-3 py-2 font-medium text-amber-950">
                  {visibleAttendanceRecords.filter((record) => record.status === AttendanceStatus.PENDING).length} unconfirmed records
                </span>
              </div>
            ) : null}
            {mode === "instructor" ? (
              section.attendanceSessions.length ? (
                <div className="space-y-5">
                  {section.attendanceSessions.map((attendance) => attendance.qrOpenedAt ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-white p-3" key={attendance.id}>
                      <span className="font-medium">{attendance.title ?? "Attendance"} · {classTime(attendance.takenAt)}</span>
                      <span className="text-sm">{attendance.records.filter((item) => item.status === AttendanceStatus.PENDING).length} unconfirmed</span>
                      {attendance.classSessionId ? (
                        <Button asChild size="lg" variant="outline"><Link href={`/attendance/${attendance.classSessionId}`}>Review QR attendance</Link></Button>
                      ) : null}
                    </div>
                  ) : (
                    <section
                      id={`attendance-${attendance.id}`}
                      className="scroll-mt-24 border-t pt-4"
                      key={attendance.id}
                    >
                      <h4 className="lms-help-heading font-semibold">
                        {attendance.title ?? attendance.classSession?.title ?? "Attendance"} ·{" "}
                        {classTime(attendance.takenAt)}
                        <HelpTooltip>Choose a status for each student you have checked. Unconfirmed records do not affect attendance rates.</HelpTooltip>
                      </h4>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {attendance.records.length} students · {attendance.records.filter((item) => item.status === AttendanceStatus.PENDING).length} unconfirmed
                      </p>
                      <div className="pt-3">
                        <ManualAttendanceForm action={saveAttendanceRecords}>
                          <input
                            name="attendanceSessionId"
                            type="hidden"
                            value={attendance.id}
                          />
                          {attendance.records.length ? (
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <p className="text-sm text-muted-foreground">Unconfirmed students stay unconfirmed when you save.</p>
                              <Button size="lg" type="submit">Save attendance</Button>
                            </div>
                          ) : <EmptyState>No attendance records were created.</EmptyState>}
                          <div className="min-w-0 divide-y">
                            {attendance.records.map((record, index) => (
                              <div className="grid min-w-0 items-end gap-3 py-4 wrap-anywhere md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_12rem_minmax(0,1fr)_auto]" key={`${record.id}-${record.updatedAt.toISOString()}`}>
                                <div className="min-w-0 self-center font-medium">
                                  <input
                                    name="studentId"
                                    type="hidden"
                                    value={record.studentId}
                                  />
                                  <input name="recordUpdatedAt" type="hidden" value={record.updatedAt.toISOString()} />
                                  {record.student.name}
                                  <span className="block text-sm font-normal text-muted-foreground">{record.student.email}</span>
                                </div>
                                <label className="grid min-w-0 gap-1 text-sm">
                                    Status
                                    <select
                                      aria-label={`Attendance status for ${record.student.name}`}
                                      className="min-h-11 w-full min-w-0 rounded-md border bg-background px-2"
                                      name="status"
                                      defaultValue={record.status}
                                    >
                                      {Object.values(AttendanceStatus).map(
                                        (status) => (
                                          <option key={status} value={status}>
                                            {status === AttendanceStatus.PENDING ? "Unconfirmed" : attendanceLabels[status]}
                                          </option>
                                        )
                                      )}
                                    </select>
                                </label>
                                <label className="grid min-w-0 gap-1 text-sm">
                                  Note
                                  <Input
                                    name="note"
                                    aria-label={`Attendance note for ${record.student.name}`}
                                    className="min-h-11 scroll-my-24"
                                    defaultValue={record.note ?? ""}
                                    placeholder="Optional"
                                  />
                                </label>
                                  <Button
                                    name="recordIndex"
                                    aria-label={`Save attendance for ${record.student.name}`}
                                    size="lg"
                                    type="submit"
                                    value={index}
                                    variant="outline"
                                  >
                                    Save
                                  </Button>
                              </div>
                            ))}
                          </div>
                          {attendance.records.length > 4 && (
                            <div className="flex flex-wrap justify-end">
                              <Button size="lg" type="submit">Save attendance</Button>
                            </div>
                          )}
                        </ManualAttendanceForm>
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <EmptyState>
                  Create a class session, then click Take attendance.
                </EmptyState>
              )
            ) : (
              <SimpleTable
                empty="No attendance records yet."
                headers={["Session", "Date", "Status", "Note"]}
                rows={section.attendanceSessions.flatMap((attendance) =>
                  attendance.records
                    .filter((record) => record.studentId === userId)
                    .map((record) => (
                      <TableRow key={record.id}>
                        <TableCell className="font-medium">
                          {attendance.title ??
                            attendance.classSession?.title ??
                            "Attendance"}
                        </TableCell>
                        <TableCell>{classTime(attendance.takenAt)}</TableCell>
                        <TableCell>
                          <AttendanceBadge status={record.status} />
                        </TableCell>
                        <TableCell>{record.note ?? "-"}</TableCell>
                      </TableRow>
                    ))
                )}
              />
            )}
          </div>
        </SectionBlock>) : null}

        {showSection("assignments") ? (<SectionBlock
          description="Manage assignments, student submissions, and grading feedback."
          id="assignments"
          meta={<SectionBadge>{section.assignments.length} assignments</SectionBadge>}
          title="Assignments"
        >
          <AssignmentPanel
            assignments={section.assignments.map(assignment=>toAssignmentPanelValue(assignment,section.organization.timezone))}
            classSectionId={section.id}
            policy={policies.assignment}
            mode={mode}
            now={new Date().toISOString()}
            userId={userId}
          />
        </SectionBlock>) : null}

        {showSection("quizzes") ? (<SectionBlock
          description="Create assessments, review answers, and manage grading."
          id="quizzes"
          meta={<SectionBadge>{section.quizzes.length} assessments</SectionBadge>}
          title="Exams / Quiz"
        >
          <QuizPanel
            classSectionId={section.id}
            mode={mode}
            now={new Date().toISOString()}
            quizzes={section.quizzes.map((quiz) => {
              const value = toQuizPanelValue(quiz, section.organization.timezone)
              if (mode === "instructor") return value
              const schoolAllowsResults = policies.gradeVisibility.showQuizResultsImmediately
              value.showResultsToStudents = value.showResultsToStudents && schoolAllowsResults
              const current = value.attempts[0]?.submittedAt ? null : value.attempts[0]
              const now = new Date()
              const deadline = current ? assessmentAttemptDeadline(quiz, current.startedAt) : null
              const active = current && (!deadline || now <= deadline)
              const beforeOpening = quiz.opensAt && now < quiz.opensAt
              value.questionCount = value.questions.length
              value.questionPoints = value.questions.reduce((total, question) => total + Number(question.points), 0)
              if (beforeOpening || (quiz.timeLimitMinutes && !active)) {
                value.attachments = []
                value.questions = []
              } else {
                value.questions = value.questions.map((question) => ({
                  ...question, answerKey: null, explanation: null,
                  options: question.options.map((option) => ({ ...option, isCorrect: false })),
                }))
                const draft = quiz.responseDrafts?.[0]
                const attemptNumber = current?.attemptNumber ?? (value.attempts[0]?.attemptNumber ?? 0) + 1
                if (draft?.attemptNumber === attemptNumber && draft.answers && typeof draft.answers === "object") {
                  value.draft = {
                    answers: draft.answers as Record<string, string>,
                    revision: draft.revision,
                    savedAt: draft.updatedAt.toISOString(),
                  }
                }
              }
              value.attempts = value.attempts.map((attempt) =>
                value.showResultsToStudents && attempt.gradedAt ? attempt :
                  { ...attempt, score: null, answers: [], gradedAt: null }
              )
              if (value.showResultsToStudents) {
                const legacyItems = section.gradeItems.filter((item) =>
                  section.exams.some((exam) => exam.id === item.examId && exam.quizId === quiz.id)
                )
                const own = legacyItems.flatMap((item) => item.scores.filter((score) => score.studentId === userId).map((score) => ({
                  score: Number(score.score), possible: Number(item.pointsPossible),
                })))
                if (own.length) value.legacyScore = {
                  score: String(own.reduce((sum, entry) => sum + entry.score, 0)),
                  possible: String(own.reduce((sum, entry) => sum + entry.possible, 0)),
                }
              }
              return value
            })}
            userId={userId}
          />
        </SectionBlock>) : null}

        {showSection("grades") ? (<SectionBlock
          description="Set module weights, calculate final grades, and publish results."
          id="grades"
          meta={<SectionBadge>{section.finalGrades.length} final grades</SectionBadge>}
          title="Grades"
        >
          <GradebookPanel
            classSectionId={section.id}
            mode={mode}
            userId={userId}
            value={toGradebookPanelValue(section, policies.attendance)}
          />
        </SectionBlock>) : null}

        {showSection("boards") ? (<SectionBlock
          description="Class announcements, Q&A, resources, and discussion spaces."
          id="boards"
          meta={<SectionBadge>{section.boards.length} boards</SectionBadge>}
          title="Boards"
        >
          <div className="space-y-4">
            {mode === "instructor" ? (
              <details className="rounded-md border bg-white p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  Create class board
                <HelpTooltip>Attachments will be enabled after file storage
                    stabilization.</HelpTooltip></summary>
                <form
                  action={createClassBoard}
                  className="grid gap-3 pt-3 md:grid-cols-2 xl:grid-cols-4"
                >
                  <input name="classSectionId" type="hidden" value={section.id} />
                  <label className="grid gap-1 text-sm">
                    <span className="font-medium">Board type</span>
                    <select
                      className="h-9 rounded-md border bg-background px-3 text-sm"
                      name="boardKind"
                      defaultValue="CLASS_ANNOUNCEMENTS"
                    >
                      {BOARD_KIND_OPTIONS.filter(
                        (kind) => kind !== "SCHOOL_ANNOUNCEMENTS"
                      ).map((kind) => (
                        <option key={kind} value={kind}>
                          {boardKindLabel(kind)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">
                    <span className="font-medium">Title</span>
                    <Input
                      name="name"
                      placeholder="Example: Class Q&A"
                      required
                    />
                  </label>
                  <label className="grid gap-1 text-sm md:col-span-2">
                    <span className="font-medium">Description</span>
                    <Input
                      name="description"
                      placeholder="How students and parents should use this board."
                    />
                  </label>
                  <label className="flex items-end gap-2 text-sm">
                    <Switch name="allowStudentPosts"  />
                    Allow student posts
                  </label>
                  <label className="flex items-end gap-2 text-sm">
                    <Switch name="allowParentPosts"  />
                    Allow parent posts
                  </label>
                  <label className="flex items-end gap-2 text-sm">
                    <Switch name="allowComments"  defaultChecked />
                    Allow comments
                  </label>
                  <div className="flex items-end">
                    <Button size="sm" type="submit">
                      Create board
                    </Button>
                  </div>
                </form>
              </details>
            ) : null}
            {section.boards.length ? (
              <SimpleTable
                empty="No boards yet."
                headers={["Board", "Type", "Posts", "Open"]}
                rows={section.boards.map((board) => {
                  const settings = getBoardSettings(board.settings)
                  const href =
                    mode === "instructor"
                      ? `/instructor/classes/${section.id}/boards/${board.id}`
                      : `/student/classes/${section.id}/boards/${board.id}`

                  return (
                    <TableRow key={board.id}>
                      <TableCell className="font-medium">
                        <div>{board.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {board.description ?? boardKindHelp(settings.boardKind)}
                        </div>
                      </TableCell>
                      <TableCell>{boardKindLabel(settings.boardKind)}</TableCell>
                      <TableCell>{board._count.posts}</TableCell>
                      <TableCell>
                        <OpenButton href={href} />
                      </TableCell>
                    </TableRow>
                  )
                })}
              />
            ) : (
              <EmptyState>No boards yet.</EmptyState>
            )}
            </div>
        </SectionBlock>) : null}
      </div>
    </DashboardPage>
  )
}

function LessonPreviewLink({
  lesson,
}: {
  lesson: {
    contentType: string
    videoFileAsset?: { originalName: string } | null
    videoFileAssetId: string | null
    videoUrl: string | null
  }
}) {
  const href = lesson.videoFileAssetId
    ? `/api/files/${lesson.videoFileAssetId}/download?disposition=inline`
    : lesson.videoUrl

  if (lesson.contentType === "FILE") {
    return href ? (
      <Button asChild size="sm" variant="outline">
        <Link href={href} target="_blank">
          Download file
        </Link>
      </Button>
    ) : (
      <span className="text-sm text-muted-foreground">No file</span>
    )
  }

  if (lesson.contentType !== "VIDEO") {
    return <span className="text-sm text-muted-foreground">-</span>
  }

  return href ? (
    <Button asChild size="sm" variant="outline">
      <Link href={href} target="_blank">
        View video
      </Link>
    </Button>
  ) : (
    <span className="text-sm text-muted-foreground">No video</span>
  )
}

function LessonProgressBadge({
  progress,
}: {
  progress?: {
    completed: boolean
    percentComplete: unknown
    progressRate: unknown
  }
}) {
  const percent = Math.round(
    Number(progress?.percentComplete ?? progress?.progressRate ?? 0)
  )
  const complete = progress?.completed || percent >= 100

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${
        complete
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-red-200 bg-red-50 text-red-700"
      }`}
    >
      {complete ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
      {complete ? "100%" : `${Math.min(99, Math.max(0, percent))}%`}
    </span>
  )
}

function getLessonProgressRows(
  section: NonNullable<Awaited<ReturnType<typeof getClassSectionDetail>>>,
  lessonId: string
) {
  const lesson = section.lessons.find((item) => item.id === lessonId)
  const progressByStudentId = new Map(
    (lesson?.videoProgress ?? []).map((progress) => [progress.studentId, progress])
  )

  return section.enrollments
    .map((enrollment) => {
      const progress = progressByStudentId.get(enrollment.studentId)
      const progressRate = Number(progress?.progressRate ?? 0)
      const status = progress?.completed
        ? "Completed"
        : progress
          ? "In progress"
          : "Not started"

      return {
        studentId: enrollment.studentId,
        name: enrollment.student.name,
        email: enrollment.student.email ?? "-",
        status,
        statusOrder:
          status === "Completed" ? 0 : status === "In progress" ? 1 : 2,
        watchedSeconds: progress?.watchedSeconds ?? 0,
        durationSeconds:
          progress?.durationSeconds ?? lesson?.durationSeconds ?? 0,
        progressRate,
        lastPositionSeconds: progress?.lastPositionSeconds ?? 0,
        lastWatchedAt: progress?.lastWatchedAt,
        completedAt: progress?.completedAt,
      }
    })
    .sort(
      (left, right) =>
        left.statusOrder - right.statusOrder ||
        left.name.localeCompare(right.name)
    )
}

function AttendanceStat({
  label,
  value,
}: {
  label: string
  value: string | number
}) {
  return (
    <div className="rounded-md border bg-white p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
    </div>
  )
}

function SectionBadge({ children }: { children: ReactNode }) {
  return <Badge variant="secondary">{children}</Badge>
}

function formatInstructorNames(
  instructors: NonNullable<
    Awaited<ReturnType<typeof getClassSectionDetail>>
  >["instructors"]
) {
  const names = instructors
    .map((assignment) => assignment.instructor.name ?? assignment.instructor.email)
    .filter((name): name is string => Boolean(name))

  return names.join(", ")
}

function toAssignmentPanelValue(
  assignment: NonNullable<
    Awaited<ReturnType<typeof getClassSectionDetail>>
  >["assignments"][number]
, timeZone: string = "Asia/Seoul"): AssignmentPanelValue {
  return {
    id: assignment.id,
    timeZone,
    title: assignment.title,
    description: assignment.description,
    dueAt: assignment.dueAt?.toISOString() ?? null,
    pointsPossible: assignment.pointsPossible?.toString() ?? null,
    acceptsLate: assignment.acceptsLate,
    attachments: assignment.attachments.map((attachment) => ({
      id: attachment.fileAsset.id,
      name: attachment.fileAsset.originalName,
    })),
    submissions: assignment.submissions.map((submission) => ({
      id: submission.id,
      studentId: submission.studentId,
      studentName: submission.student.name,
      studentEmail: submission.student.email,
      content: submission.content,
      submittedAt: submission.submittedAt?.toISOString() ?? null,
      score: submission.score?.toString() ?? null,
      feedback: submission.feedback,
      gradedAt: submission.gradedAt?.toISOString() ?? null,
      attachments: submission.attachments.map((attachment) => ({
        id: attachment.id,
        name: attachment.originalName,
      })),
    })),
  }
}

function toLessonFormValue(
  lesson: NonNullable<
    Awaited<ReturnType<typeof getClassSectionDetail>>
  >["lessons"][number]
): LessonFormValue {
  return {
    id: lesson.id,
    title: lesson.title,
    description: lesson.description,
    sequence: lesson.sequence,
    week: lesson.week,
    contentType: lesson.contentType,
    videoProvider: lesson.videoProvider,
    videoUrl: lesson.videoUrl,
    videoFileAssetId: lesson.videoFileAssetId,
    durationSeconds: lesson.durationSeconds,
    isPublished: lesson.isPublished,
  }
}

function toQuizPanelValue(
  quiz: NonNullable<
    Awaited<ReturnType<typeof getClassSectionDetail>>
  >["quizzes"][number]
, timeZone: string = "Asia/Seoul"): QuizPanelValue {
  return {
    id: quiz.id,
    assessmentType: quiz.assessmentType,
    location: quiz.location,
    timeZone,
    title: quiz.title,
    description: quiz.description,
    opensAt: quiz.opensAt?.toISOString() ?? null,
    closesAt: quiz.closesAt?.toISOString() ?? null,
    timeLimitMinutes: quiz.timeLimitMinutes,
    maxAttempts: quiz.maxAttempts,
    pointsPossible: quiz.pointsPossible?.toString() ?? null,
    isPublished: quiz.isPublished,
    showResultsToStudents: quiz.showResultsToStudents,
    shuffleQuestions: quiz.shuffleQuestions,
    attachments: quiz.attachments.map((attachment) => ({
      id: attachment.fileAsset.id,
      name: attachment.fileAsset.originalName,
    })),
    questions: quiz.questions.map((question) => ({
      id: question.id,
      type: question.type,
      prompt: question.prompt,
      points: question.points.toString(),
      sequence: question.sequence,
      explanation: getQuestionExplanation(question.rubric),
      answerKey: question.answerKey,
      options: question.options.map((option) => ({
        id: option.id,
        text: option.text,
        isCorrect: option.isCorrect,
        sequence: option.sequence,
      })),
    })),
    attempts: quiz.attempts.map((attempt) => ({
      id: attempt.id,
      studentId: attempt.studentId,
      studentName: attempt.student.name,
      studentEmail: attempt.student.email,
      attemptNumber: attempt.attemptNumber,
      startedAt: attempt.startedAt.toISOString(),
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      score: attempt.score?.toString() ?? null,
      gradedAt: attempt.gradedAt?.toISOString() ?? null,
      answers: attempt.answers.map((answer) => ({
        id: answer.id,
        questionId: answer.questionId,
        questionPrompt: answer.question.prompt,
        questionType: answer.question.type,
        questionPoints: answer.question.points.toString(),
        answerText: answer.answerText,
        selectedOptionText: answer.selectedOption?.text ?? null,
        score: answer.score?.toString() ?? null,
        feedback: answer.feedback,
      })),
    })),
  }
}

function getQuestionExplanation(rubric: unknown) {
  if (!rubric || typeof rubric !== "object" || Array.isArray(rubric)) {
    return null
  }

  const explanation = (rubric as { explanation?: unknown }).explanation
  return typeof explanation === "string" && explanation.length ? explanation : null
}

function toGradebookPanelValue(
  section: NonNullable<Awaited<ReturnType<typeof getClassSectionDetail>>>,
  attendancePolicy: AttendancePolicyValue
): GradebookPanelValue {
  return {
    categories: section.gradeCategories.map((category) => ({
      id: category.id,
      name: category.name,
      weight: category.weight?.toString() ?? null,
      sequence: category.sequence,
    })),
    enrollments: section.enrollments.map((enrollment) => ({
      id: enrollment.studentId,
      name: enrollment.student.name,
      email: enrollment.student.email,
    })),
    finalGrades: section.finalGrades.map((grade) => ({
      id: grade.id,
      updatedAt: grade.updatedAt.toISOString(),
      studentId: grade.studentId,
      numericScore: grade.numericScore?.toString() ?? null,
      percentage: grade.percentage?.toString() ?? null,
      letterGrade: grade.letterGrade,
      gradePoint: grade.gradePoint?.toString() ?? null,
      creditsEarned: grade.creditsEarned?.toString() ?? null,
      status: grade.status,
    })),
    gradeItems: section.gradeItems.map((item) => ({
      id: item.id,
      categoryId: item.categoryId,
      title: item.title,
      pointsPossible: item.pointsPossible.toString(),
      weight: item.weight?.toString() ?? null,
      dueAt: item.dueAt?.toISOString() ?? null,
      assignmentId: item.assignmentId,
      quizId: item.quizId,
      examId: item.examId,
      scores: item.scores.map((score) => ({
        id: score.id,
        studentId: score.studentId,
        score: score.score?.toString() ?? null,
        percentage: score.percentage?.toString() ?? null,
        feedback: score.feedback,
        gradedAt: score.gradedAt?.toISOString() ?? null,
      })),
    })),
    moduleBreakdowns: getModuleBreakdowns(section, attendancePolicy),
    moduleWeights: getModuleWeights(section.gradingConfig),
    sourceOptions: {
      assignments: section.assignments.map((assignment) => ({
        id: assignment.id,
        title: assignment.title,
      })),
      quizzes: section.quizzes.map((quiz) => ({
        id: quiz.id,
        title: quiz.title,
      })),
      exams: section.exams.map((exam) => ({
        id: exam.id,
        title: exam.title,
      })),
    },
  }
}

function getModuleWeights(
  config: NonNullable<
    Awaited<ReturnType<typeof getClassSectionDetail>>
  >["gradingConfig"]
): ModuleGradeWeights {
  return {
    lessonsWeight: config?.lessonsWeight.toString() ?? "10",
    attendanceWeight: config?.attendanceWeight.toString() ?? "20",
    assignmentsWeight: config?.assignmentsWeight.toString() ?? "30",
    quizzesWeight: config?.quizzesWeight.toString() ?? "20",
    examsWeight: config?.examsWeight.toString() ?? "20",
  }
}

function getModuleBreakdowns(
  section: NonNullable<Awaited<ReturnType<typeof getClassSectionDetail>>>,
  attendancePolicy: AttendancePolicyValue
) {
  const weights = getModuleWeights(section.gradingConfig)

  return section.enrollments.map((enrollment) => {
    const moduleScores = calculateModuleScores(section, enrollment.studentId, attendancePolicy)
    const scores = {
      lessonsScore: moduleScores.lessonsScore.toNumber(),
      attendanceScore: moduleScores.attendanceScore.toNumber(),
      assignmentsScore: moduleScores.assignmentsScore.toNumber(),
      quizzesScore: moduleScores.quizzesScore.toNumber(),
      examsScore: moduleScores.examsScore.toNumber(),
    }
    const contributions = {
      lessonsContribution: (scores.lessonsScore * Number(weights.lessonsWeight)) / 100,
      attendanceContribution:
        (scores.attendanceScore * Number(weights.attendanceWeight)) / 100,
      assignmentsContribution:
        (scores.assignmentsScore * Number(weights.assignmentsWeight)) / 100,
      quizzesContribution: (scores.quizzesScore * Number(weights.quizzesWeight)) / 100,
      examsContribution: (scores.examsScore * Number(weights.examsWeight)) / 100,
    }
    const totalScore = Object.values(contributions).reduce(
      (total, value) => total + value,
      0
    )

    return {
      studentId: enrollment.studentId,
      lessonsScore: formatPercent(scores.lessonsScore),
      lessonsContribution: formatPercent(contributions.lessonsContribution),
      attendanceScore: formatPercent(scores.attendanceScore),
      attendanceContribution: formatPercent(contributions.attendanceContribution),
      assignmentsScore: formatPercent(scores.assignmentsScore),
      assignmentsContribution: formatPercent(contributions.assignmentsContribution),
      quizzesScore: formatPercent(scores.quizzesScore),
      quizzesContribution: formatPercent(contributions.quizzesContribution),
      examsScore: formatPercent(scores.examsScore),
      examsContribution: formatPercent(contributions.examsContribution),
      totalScore: formatPercent(totalScore),
    }
  })
}

function formatPercent(value: number) {
  return value.toFixed(1)
}
