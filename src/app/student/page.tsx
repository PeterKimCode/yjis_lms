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
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { getStudentTasks } from "@/modules/dashboards/student-task-data"
import { taskSections } from "@/modules/dashboards/student-tasks"
import { ContinueLearning, StudyList } from "@/modules/dashboards/student-overview"
import { ClassPanels } from "@/modules/dashboards/class-panels"
import { studyProgress } from "@/modules/dashboards/study-progress"
import { SchoolNotice } from "@/modules/dashboards/school-notice"
import { StudentTaskPanel } from "@/modules/dashboards/student-task-panel"

export const metadata = { title: "Student dashboard" }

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
    return <main className="mx-auto w-full max-w-[1216px] min-w-0 space-y-6 px-4 py-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">{ko ? "내 학습" : "My learning"}</h1>
        {switcher}
      </div>
      <SimpleStudent classes={classes} ko={ko} pending={tasks.filter(t => t.kind === "Assignment" && !t.submitted).length}
        documents={documents} view={view}>
        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-2">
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
  const widgets = <BentoGrid storageKey={`${user.id}:student`} title="My widgets" widgets={[
        { id: "classes", title: "Classes", kind: "metric", w: 6, h: 4, accent: "blue", content: (<MetricCard
          description="Currently enrolled"
          href="/student#classes"
          label="Classes"
          value={enrollments.filter((item) => item.status === "ENROLLED").length}
        />) },
        { id: "messages", title: "Messages", kind: "metric", w: 6, h: 4, accent: "mint", content: (<MetricCard
          description="Teachers and class groups"
          href="/messages"
          label="Messages"
          tone={unreadMessages ? "attention" : "default"}
          value={unreadMessages ? `${unreadMessages} unread` : "Open"}
        />) },
        { id: "notifications", title: "Notifications", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          description="Coursework and grade alerts"
          href="/notifications"
          label="Notifications"
          tone={unreadNotifications ? "attention" : "default"}
          value={unreadNotifications ? `${unreadNotifications} unread` : "Open"}
        />) },
        { id: "lessons", title: "Lessons", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label="Lessons"
          value={enrollments.reduce(
            (total, item) => total + item.classSection._count.lessons,
            0
          )}
        />) },
        { id: "assignments", title: "Assignments", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label="Assignments"
          value={enrollments.reduce(
            (total, item) => total + item.classSection._count.assignments,
            0
          )}
        />) },
        { id: "class-list", title: "Your classes", w: 8, h: 9, minW: 6, content: classList },
        { id: "documents", title: "Documents", help: <HelpTooltip>Request official grade documents from your school and download approved PDFs.</HelpTooltip>, w: 4, h: 9, content: documents },
      ]} />
  return (
    <main className="mx-auto flex w-full max-w-[1216px] min-w-0 flex-1 flex-col gap-6 px-4 py-6 sm:gap-7 sm:px-6 sm:py-8 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[25px] leading-tight font-semibold tracking-tight sm:text-3xl">{ko ? "학습 홈" : "Overview"}</h1>
        <time className="text-sm text-muted-foreground sm:text-base" dateTime={now.toISOString()}>
          {formatDateTimeInTimeZone(now, student?.organization?.timezone, { dateStyle: "full" })}
        </time>
        <div className="flex flex-wrap items-center gap-2"><CheckIn />{switcher}</div>
      </div>
      <div className="grid min-w-0 items-start gap-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-7">
        <ContinueLearning classes={classes} />
        <StudentTaskPanel groups={taskSections(tasks, now)} />
      </div>
      <SchoolNotice organizationId={user.organizationId} />
      <ClassPanels key={user.id} userId={user.id} role="student" classes={classList}
        widgets={widgets} documents={documents} />
    </main>
  )
}
