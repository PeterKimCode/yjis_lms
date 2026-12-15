import Link from "next/link"
import StudentNotFound from "./students/[studentId]/not-found"
import { workspaceLanguage } from "@/lib/workspace-language"
import { childSummaries } from "./child-summaries"
import { BentoGrid } from "@/modules/dashboards/bento-grid"
import { DashboardPage, MetricCard, OpenButton, SimpleTable, TableCell, TableRow } from "@/modules/dashboards/components"
import { getParentStudentDetail, getParentStudents } from "@/modules/dashboards/data"
import { getUnreadMessageCountForCurrentUser } from "@/modules/messages/data"
import { getUnreadNotificationCount } from "@/modules/notifications/service"
import { ChildTabs, FamilyOverview } from "./family-overview"
import { FamilyRecords } from "./family-records"

export async function FamilyDashboard({ studentId, classId }: { studentId?: string; classId?: string }) {
  const { user, relations } = await getParentStudents()
  const selected = studentId
    ? relations.find(item => item.studentId === studentId)
    : relations.find(item => item.isPrimary) ?? relations[0]
  // This view has already streamed its shell. Keep inaccessible and unknown
  // students indistinguishable and never request details for either.
  if (studentId && !selected) return <StudentNotFound />

  const [student, unreadMessages, unreadNotifications, language] = await Promise.all([
    selected ? getParentStudentDetail(user.id, selected.studentId) : null,
    getUnreadMessageCountForCurrentUser(),
    getUnreadNotificationCount(user.id),
    workspaceLanguage(),
  ])
  if (selected && !student) return <StudentNotFound />
  const ko = language === "ko"
  const now = new Date()
  const summaries = student ? await childSummaries(user.id, relations.map(item => item.studentId), student, now) : []

  return (
    <DashboardPage
      title={ko ? "우리 아이 학교생활" : "Family overview"}
      description={ko ? "자녀별 등교와 과제, 시험 일정을 확인하세요." : "Attendance, assignments and messages for your linked students."}
      tone="parent"
    >
      {student ? <>
        <ChildTabs studentId={student.id} students={summaries} ko={ko} />
        <FamilyOverview student={student} preferredClass={classId} now={now} />
        <FamilyRecords student={student} />
      </> : <p>{ko ? "연결된 학생이 없습니다. 학교에 자녀 연결을 요청하세요." : "No linked students yet. Please contact your school to link a student."}</p>}
      <div id="family" className="scroll-mt-24">
        <BentoGrid title="Family tools · all students" storageKey={`${user.id}:parent`} widgets={[
          { id: "student-list", title: "Linked students", w: 12, h: 9, minW: 6, content: <ParentStudentsTable relations={relations} /> },
          { id: "students", title: "Students", kind: "metric", w: 6, h: 4, accent: "blue", content: (<MetricCard
            description="Linked to your account"
            href={student ? "#children" : undefined}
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
              (total, relation) => total + relation.student._count.enrollments,
              0
            )}
          />) },
          { id: "primary-links", title: "Primary links", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
            label="Primary links"
            value={relations.filter((relation) => relation.isPrimary).length}
          />) },
        ]} />
      </div>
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
      headers={["Student", "Relation", "Grade", "Campus", "Classes", "Open"]}
      rows={relations.map((relation) => (
        <TableRow key={relation.id}>
          <TableCell className="font-medium">
            <Link href={`/parent/students/${relation.studentId}#children`} className="text-primary underline underline-offset-4">
              {relation.student.name}
            </Link>
          </TableCell>
          <TableCell>{relation.relation}</TableCell>
          <TableCell>
            {relation.student.studentProfile?.currentGradeLevel?.name ?? "-"}
          </TableCell>
          <TableCell>
            {relation.student.studentProfile?.campus?.name ?? "Organization-wide"}
          </TableCell>
          <TableCell>{relation.student._count.enrollments}</TableCell>
          <TableCell>
            <OpenButton href={`/parent/students/${relation.studentId}#children`} />
          </TableCell>
        </TableRow>
      ))}
    />
  )
}
