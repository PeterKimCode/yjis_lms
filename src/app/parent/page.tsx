import { notFound } from "next/navigation"
import { schoolTime } from "@/modules/attendance/school-rules"
import { ChildTabs, FamilyOverview, getFamilySnapshot } from "./family-overview"
import { BentoGrid } from "@/modules/dashboards/bento-grid"
import {
  DashboardPage,
  MetricCard,
  OpenButton,
  SimpleTable,
  TableCell,
  TableRow,
} from "@/modules/dashboards/components"
import { getParentStudents } from "@/modules/dashboards/data"
import { getUnreadMessageCountForCurrentUser } from "@/modules/messages/data"
import { getUnreadNotificationCount } from "@/modules/notifications/service"
import { requireAuth } from "@/modules/auth/permissions"
import { getPrismaClient } from "@/lib/prisma"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { assessmentAvailability } from "@/modules/quizzes/availability"
import { getQuizAttemptStatus } from "@/modules/quizzes/status"

export const metadata = { title: "Parent dashboard" }

export default async function ParentPage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const user = await requireAuth()
  const [{ relations }, unreadMessages, unreadNotifications] = await Promise.all([
    getParentStudents(),
    getUnreadMessageCountForCurrentUser(),
    getUnreadNotificationCount(user.id),
  ])
  const { student } = await searchParams
  const selected = student ? relations.find(item => item.studentId === student) : relations.find(item => item.isPrimary) ?? relations[0]
  if (student && !selected) notFound()
  const snapshot = selected ? await getFamilySnapshot(user.id, selected.studentId) : null
  if (selected && !snapshot) notFound()
  const studentIds = snapshot ? [snapshot.id] : []
  const exams = studentIds.length ? await getPrismaClient().quiz.findMany({
    where: { isPublished: true, archivedAt: null, classSection: { enrollments: { some: { studentId: { in: studentIds }, status: "ENROLLED" } } } },
    select: {
      id: true, title: true, isPublished: true, opensAt: true, closesAt: true, maxAttempts: true,
      classSectionId: true, classSection: { select: { name: true, organization: { select: { timezone: true } } } },
      _count: { select: { questions: true } },
      attempts: { where: { studentId: { in: studentIds } }, orderBy: { createdAt: "desc" }, select: { studentId: true, submittedAt: true, score: true, answers: { select: { score: true, question: { select: { type: true } } } } } },
    }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10,
  }) : []

  return (
    <DashboardPage
      title="Family overview"
      description="Attendance, assignments and messages for your linked students."
      actions={snapshot && <span className="text-muted-foreground">{schoolTime(new Date(), snapshot.organization.timezone).date}</span>}
      tone="parent"
    >
      {snapshot ? <>
        <ChildTabs studentId={snapshot.id} students={relations.map(item => item.student)} />
        <FamilyOverview student={snapshot} />
      </> : <p>No linked students yet. Please contact your school to link a student.</p>}
      {snapshot && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Exams / Quiz · latest published</h2>
        <SimpleTable empty="No published exams or quizzes yet." headers={["Exams / Quiz", "Class", "Starts", "Ends", "Status", "Open"]} rows={exams.map((exam) => {
          const attempts = exam.attempts
          const zone = exam.classSection.organization.timezone || "Asia/Seoul"
          return <TableRow key={exam.id}><TableCell className="font-medium">{exam.title}</TableCell><TableCell>{exam.classSection.name}</TableCell><TableCell>{formatDateTimeInTimeZone(exam.opensAt, zone)}</TableCell><TableCell>{formatDateTimeInTimeZone(exam.closesAt, zone)}</TableCell><TableCell>{attempts[0] ? getQuizAttemptStatus(attempts[0]) : assessmentAvailability(exam, attempts.length, exam._count.questions)}</TableCell><TableCell><OpenButton href={`/parent/students/${snapshot.id}/classes/${exam.classSectionId}?tab=assessments&view=quizzes`} /></TableCell></TableRow>
        })} />
      </section>}
      <BentoGrid title="Family tools · all students" storageKey={`${user.id}:parent`} widgets={[
        { id: "students", title: "Students", kind: "metric", w: 6, h: 4, accent: "blue", content: (<MetricCard
          description="Linked to your account"
          href="/parent/students"
          label="Students"
          value={relations.length}
        />) },
        { id: "messages", title: "Messages", kind: "metric", w: 6, h: 4, accent: "mint", content: (<MetricCard
          description="Teacher conversations"
          href="/messages"
          label="Messages"
          tone={unreadMessages ? "attention" : "default"}
          value={unreadMessages ? `${unreadMessages} unread` : "Open"}
        />) },
        { id: "notifications", title: "Notifications", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          description="Student activity alerts"
          href="/notifications"
          label="Notifications"
          tone={unreadNotifications ? "attention" : "default"}
          value={unreadNotifications ? `${unreadNotifications} unread` : "Open"}
        />) },
        { id: "classes", title: "Classes", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label="Classes"
          value={relations.reduce(
            (total, relation) => total + relation.student.enrollments.length,
            0
          )}
        />) },
        { id: "primary-links", title: "Primary links", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label="Primary links"
          value={relations.filter((relation) => relation.isPrimary).length}
        />) },
        { id: "student-list", title: "Linked students", w: 12, h: 9, minW: 6, content: <ParentStudentsTable relations={relations} /> },
      ]} />
    </DashboardPage>
  )
}

function ParentStudentsTable({
  relations,
}: {
  relations: Awaited<ReturnType<typeof getParentStudents>>["relations"]
}) {
  return (
    <SimpleTable
      empty="No linked students yet."
      headers={["Student", "Grade", "Campus", "Classes", "Open"]}
      rows={relations.map((relation) => (
        <TableRow key={relation.id}>
          <TableCell className="font-medium">{relation.student.name}</TableCell>
          <TableCell>
            {relation.student.studentProfile?.currentGradeLevel?.name ?? "-"}
          </TableCell>
          <TableCell>
            {relation.student.studentProfile?.campus?.name ?? "Organization-wide"}
          </TableCell>
          <TableCell>{relation.student.enrollments.length}</TableCell>
          <TableCell>
            <OpenButton href={`/parent/students/${relation.studentId}`} />
          </TableCell>
        </TableRow>
      ))}
    />
  )
}
