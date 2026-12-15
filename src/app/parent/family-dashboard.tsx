import Link from "next/link"
import StudentNotFound from "./students/[studentId]/not-found"
import { workspaceLanguage } from "@/lib/workspace-language"
import { childSummaries } from "./child-summaries"
import { BentoGrid } from "@/modules/dashboards/bento-grid"
import { Button } from "@/components/ui/button"
import { DashboardPage, MetricCard, SimpleTable, TableCell, TableRow } from "@/modules/dashboards/components"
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
  const unread = (count: number) => count
    ? ko ? `안 읽음 ${count}건` : `${count} unread`
    : ko ? "열기" : "Open"
  const now = new Date()
  const summaries = student ? await childSummaries(user.id, relations.map(item => item.studentId), student, now) : []

  return (
    <DashboardPage
      compact
      title={ko ? "우리 아이 학교생활" : "Family overview"}
      description={ko ? "자녀별 등교와 과제, 시험 일정을 확인하세요." : "Attendance, assignments and messages for your linked students."}
      tone="parent"
    >
      {student ? <>
        <ChildTabs studentId={student.id} students={summaries} ko={ko} />
        <FamilyOverview student={student} preferredClass={classId} now={now} ko={ko} />
        <FamilyRecords student={student} ko={ko} />
      </> : <p>{ko ? "연결된 학생이 없습니다. 학교에 자녀 연결을 요청하세요." : "No linked students yet. Please contact your school to link a student."}</p>}
      <div id="family" className="scroll-mt-24">
        <BentoGrid title={ko ? "전체 자녀 현황" : "Family tools · all students"} storageKey={`${user.id}:parent`} widgets={[
          { id: "student-list", title: ko ? "연결된 학생" : "Linked students", w: 12, h: 9, minW: 6, content: <ParentStudentsTable relations={relations} ko={ko} /> },
          { id: "students", title: ko ? "학생" : "Students", kind: "metric", w: 6, h: 4, accent: "blue", content: (<MetricCard
            description={ko ? "내 계정에 연결된 학생" : "Linked to your account"}
            href={student ? "#children" : undefined}
            label={ko ? "학생" : "Students"}
            value={relations.length}
          />) },
          { id: "messages", title: ko ? "메시지" : "Messages", kind: "metric", w: 6, h: 4, accent: "mint", content: (<MetricCard
            description={ko ? "교사와 나눈 대화" : "Teacher conversations"}
            href="/messages"
            label={ko ? "메시지" : "Messages"}
            tone={unreadMessages ? "attention" : "default"}
            value={unread(unreadMessages)}
          />) },
          { id: "notifications", title: ko ? "알림" : "Notifications", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
            description={ko ? "학생 활동 알림" : "Student activity alerts"}
            href="/notifications"
            label={ko ? "알림" : "Notifications"}
            tone={unreadNotifications ? "attention" : "default"}
            value={unread(unreadNotifications)}
          />) },
          { id: "classes", title: ko ? "수업" : "Classes", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
            label={ko ? "수업" : "Classes"}
            value={relations.reduce(
              (total, relation) => total + relation.student._count.enrollments,
              0
            )}
          />) },
          { id: "primary-links", title: ko ? "주 보호자 지정" : "Primary links", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
            label={ko ? "주 보호자 지정" : "Primary links"}
            value={relations.filter((relation) => relation.isPrimary).length}
          />) },
        ]} />
      </div>
    </DashboardPage>
  )
}

function ParentStudentsTable({
  relations, ko,
}: {
  relations: Awaited<ReturnType<typeof getParentStudents>>["relations"]
  ko: boolean
}) {
  if (!relations.length) return <p className="text-sm text-muted-foreground">{ko ? "연결된 학생이 없습니다." : "No linked students yet."}</p>
  return (
    <SimpleTable
      empty={null}
      headers={ko ? ["학생", "관계", "학년", "캠퍼스", "수업", "열기"] : ["Student", "Relation", "Grade", "Campus", "Classes", "Open"]}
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
            {relation.student.studentProfile?.campus?.name ?? (ko ? "학교 전체" : "Organization-wide")}
          </TableCell>
          <TableCell>{relation.student._count.enrollments}</TableCell>
          <TableCell>
            <Button asChild size="sm" variant="outline">
              <Link href={`/parent/students/${relation.studentId}#children`}>{ko ? "열기" : "Open"}</Link>
            </Button>
          </TableCell>
        </TableRow>
      ))}
    />
  )
}
