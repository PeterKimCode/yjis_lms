import { cookies } from "next/headers"
import { workspaceLanguage } from "@/lib/workspace-language"
import { schoolView } from "@/lib/school-workspace"
import { SimpleStudent, CheckIn } from "@/modules/dashboards/simple-student"
import { HomeMode } from "@/modules/dashboards/student-controls"
import { HelpTooltip } from "@/components/help-tooltip"
import { BentoGrid } from "@/modules/dashboards/bento-grid"
import { MetricCard } from "@/modules/dashboards/components"
import { getStudentClasses } from "@/modules/dashboards/data"
import { StudentDocuments } from "@/modules/documents/student-documents"
import { getUnreadMessageCountForCurrentUser } from "@/modules/messages/data"
import { getUnreadNotificationCount } from "@/modules/notifications/service"
import { getPrismaClient } from "@/lib/prisma"
import { getStudentTasks } from "@/modules/dashboards/student-task-data"
import { taskSections } from "@/modules/dashboards/student-tasks"
import { ContinueLearning, StudyList } from "@/modules/dashboards/student-overview"
import { ClassPanels } from "@/modules/dashboards/class-panels"
import { studyProgress } from "@/modules/dashboards/study-progress"
import { SchoolNotice } from "@/modules/dashboards/school-notice"
import { StudentTaskPanel } from "@/modules/dashboards/student-task-panel"

export const metadata = { title: "Student dashboard" }

const pageStyle = "mx-auto flex w-full max-w-[1216px] min-w-0 flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-10"
const headingStyle = "text-2xl leading-tight font-semibold tracking-tight sm:text-3xl"

export default async function StudentPage() {
  const { enrollments, user } = await getStudentClasses()
  const now = new Date()
  const [tasks, unreadMessages, unreadNotifications, student, view, jar, language] = await Promise.all([
    getStudentTasks(user.id, now),
    getUnreadMessageCountForCurrentUser(),
    getUnreadNotificationCount(user.id),
    getPrismaClient().user.findUnique({
      where: { id: user.id }, select: { organization: { select: { timezone: true } } },
    }),
    schoolView(user.organizationId), cookies(), workspaceLanguage(),
  ])
  const ko = language === "ko"
  const choice = jar.get("lms-view-" + user.id)?.value
  const simple = choice ? choice === "simple" : view !== "standard"
  const switcher = <HomeMode simple={simple} userId={user.id} />
  const classes = enrollments.map(item => studyProgress(item, now))
  const classList = <StudyList classes={classes} />
  const documents = <StudentDocuments studentId={user.id} canRequest />
  if (simple) {
    return <main className={pageStyle}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className={headingStyle}>{ko ? "내 학습" : "My learning"}</h1>
        {switcher}
      </div>
      <SimpleStudent classes={classes} ko={ko} pending={tasks.filter(t => t.kind === "Assignment" && !t.submitted).length}
        documents={documents} view={view}>
        <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))] items-start gap-6">
          <StudentTaskPanel groups={taskSections(tasks, now)} />
          <SchoolNotice organizationId={user.organizationId} />
        </div>
        <section id="classes" className="scroll-mt-24">
          <h2 className="mb-3 text-xl font-semibold">{ko ? "내 강의" : "My classes"}</h2>
          {classList}
        </section>
      </SimpleStudent>
    </main>
  }
  const labels = ko
    ? { classes: "수업", messages: "메시지", notifications: "알림", lessons: "강의", assignments: "과제" }
    : { classes: "Classes", messages: "Messages", notifications: "Notifications", lessons: "Lessons", assignments: "Assignments" }
  const unread = (count: number) => count ? (ko ? `안 읽음 ${count}건` : `${count} unread`) : (ko ? "열기" : "Open")
  const widgets = <BentoGrid storageKey={`${user.id}:student`} title={ko ? "내 위젯" : "My widgets"} widgets={[
        { id: "classes", title: labels.classes, kind: "metric", w: 6, h: 4, accent: "blue", content: (<MetricCard
          description={ko ? "수강 중인 수업" : "Currently enrolled"}
          href="/student#classes"
          label={labels.classes}
          value={enrollments.filter((item) => item.status === "ENROLLED").length}
        />) },
        { id: "messages", title: labels.messages, kind: "metric", w: 6, h: 4, accent: "mint", content: (<MetricCard
          description={ko ? "담당 교수와 수업 그룹" : "Teachers and class groups"}
          href="/messages"
          label={labels.messages}
          tone={unreadMessages ? "attention" : "default"}
          value={unread(unreadMessages)}
        />) },
        { id: "notifications", title: labels.notifications, kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          description={ko ? "과제와 성적 알림" : "Coursework and grade alerts"}
          href="/notifications"
          label={labels.notifications}
          tone={unreadNotifications ? "attention" : "default"}
          value={unread(unreadNotifications)}
        />) },
        { id: "lessons", title: labels.lessons, kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label={labels.lessons}
          value={enrollments.reduce(
            (total, item) => total + item.classSection._count.lessons,
            0
          )}
        />) },
        { id: "assignments", title: labels.assignments, kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label={labels.assignments}
          value={enrollments.reduce(
            (total, item) => total + item.classSection._count.assignments,
            0
          )}
        />) },
        { id: "class-list", title: ko ? "내 강의" : "Your classes", w: 8, h: 9, minW: 6, content: classList },
        { id: "documents", title: ko ? "성적표와 증명서" : "Documents", help: <HelpTooltip>{ko ? "학교에 성적 서류를 신청하고 승인된 PDF를 내려받습니다." : "Request official grade documents from your school and download approved PDFs."}</HelpTooltip>, w: 4, h: 9, content: documents },
      ]} />
  return (
    <main className={pageStyle}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className={headingStyle}>{ko ? "학습 홈" : "Overview"}</h1>
          <time className="block text-sm text-muted-foreground" dateTime={now.toISOString()}>
            {new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US", {
              dateStyle: "full", timeZone: student?.organization?.timezone || "Asia/Seoul",
            }).format(now)}
          </time>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2"><CheckIn />{switcher}</div>
      </div>
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] items-start gap-6">
        <ContinueLearning classes={classes} />
        <StudentTaskPanel groups={taskSections(tasks, now)} />
      </div>
      <SchoolNotice organizationId={user.organizationId} />
      <ClassPanels key={user.id} userId={user.id} role="student" classes={classList}
        widgets={widgets} documents={documents} />
    </main>
  )
}
