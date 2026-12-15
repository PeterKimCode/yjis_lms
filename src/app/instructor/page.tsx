import { BentoGrid } from "@/modules/dashboards/bento-grid"
import { Upload } from "lucide-react"
import { TeachingTools } from "@/modules/instructor-tools/teaching-tools"
import { BulkVideoUpload } from "@/modules/learning/bulk-lesson-upload"
import { FormDialog } from "@/components/form-dialog"
import { workspaceLanguage } from "@/lib/workspace-language"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { DashboardPage, MetricCard } from "@/modules/dashboards/components"
import { ClassList, ClassPanels } from "@/modules/dashboards/class-panels"
import { instructorClassHref, resolveInstructorClassSelection } from "@/modules/dashboards/instructor-class-navigation"
import { getInstructorClasses } from "@/modules/dashboards/data"
import { getUnreadMessageCountForCurrentUser } from "@/modules/messages/data"
import { getUnreadNotificationCount } from "@/modules/notifications/service"
import { requireAuth } from "@/modules/auth/permissions"

export const metadata = { title: "Instructor dashboard" }

export default async function InstructorPage() {
  const user = await requireAuth()
  const [{ classSections }, unreadMessages, unreadNotifications] = await Promise.all([
    getInstructorClasses(),
    getUnreadMessageCountForCurrentUser(),
    getUnreadNotificationCount(user.id),
  ])

  const ko = await workspaceLanguage() === "ko"
  const unread = (count: number) => ko
    ? (count ? `안 읽음 ${count}건` : "열기")
    : (count ? `${count} unread` : "Open")
  const classes = <TeachingList ko={ko} classSections={classSections} />
  const widgets = <BentoGrid storageKey={`${user.id}:instructor`} title={ko ? "내 위젯" : "My widgets"} widgets={[
        { id: "classes", title: ko ? "담당 수업" : "Classes", kind: "metric", w: 6, h: 4, accent: "blue", content: (<MetricCard
          href="/instructor#classes"
          label={ko ? "담당 수업" : "Classes"}
          value={classSections.length}
        />) },
        { id: "messages", title: ko ? "메시지" : "Messages", kind: "metric", w: 6, h: 4, accent: "mint", content: (<MetricCard
          href="/messages"
          label={ko ? "메시지" : "Messages"}
          tone={unreadMessages ? "attention" : "default"}
          value={unread(unreadMessages)}
        />) },
        { id: "notifications", title: ko ? "알림" : "Notifications", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          href="/notifications"
          label={ko ? "알림" : "Notifications"}
          tone={unreadNotifications ? "attention" : "default"}
          value={unread(unreadNotifications)}
        />) },
        { id: "class-enrollments", title: ko ? "수강 등록" : "Class enrollments", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label={ko ? "수강 등록" : "Class enrollments"}
          value={classSections.reduce(
            (total, section) => total + section._count.enrollments,
            0
          )}
        />) },
        { id: "assignments-quizzes", title: ko ? "과제와 시험" : "Assignments & quizzes", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label={ko ? "과제와 시험" : "Assignments & quizzes"}
          value={classSections.reduce(
            (total, section) =>
              total + section._count.assignments + section._count.quizzes,
            0
          )}
        />) },
        { id: "class-list", title: ko ? "담당 수업 목록" : "Your classes", w: 12, h: 9, minW: 6, content: classes },
      ]} />

  return (
    <DashboardPage compact title={ko ? "수업 관리" : "Teaching overview"} description={ko ? "담당 수업과 수업 도구" : "Your classes and teaching tools."} tone="instructor">
      <ClassPanels key={user.id} userId={user.id} role="instructor" classes={classes} widgets={widgets} />
    </DashboardPage>
  )
}

type ClassSection = Awaited<ReturnType<typeof getInstructorClasses>>["classSections"][number]

function TeachingList({ classSections, ko }: { ko: boolean; classSections: ClassSection[] }) {
  return <ClassList empty={ko ? "아직 배정된 수업이 없습니다." : "No classes assigned yet."} rows={classSections.map(section => {
    const info = [section.course.title !== section.name && section.course.title, section.organization.name,
      section.campus?.name, section.academicYear.name, section.term?.name].filter(Boolean).join(" · ")
    return {
      id: section.id,
      keywords: `${section.name} ${info}`,
      content: <TeachingRow ko={ko} section={section} info={info} />,
    }
  })} />
}

function TeachingRow({ section, info, ko }: { ko: boolean; section: ClassSection; info: string }) {
  const classUrl = `/instructor/classes/${section.id}`
  const href = (tab: string, view?: string) => instructorClassHref(section.id, resolveInstructorClassSelection(tab, view))
  const assignments = section.assignments.reduce((sum, entry) => sum + entry._count.submissions, 0)
  const quizzes = section.quizzes.reduce((sum, entry) => sum + entry._count.attempts, 0)
  const actions = [
    { label: ko ? "출석" : "Attendance", href: href("attendance") },
    { label: ko ? "과제" : "Assignments", href: href("assessments", "assignments"), pending: assignments },
    { label: ko ? "시험과 퀴즈" : "Exams / Quiz", href: href("assessments", "quizzes"), pending: quizzes },
    { label: ko ? "성적" : "Grades", href: href("grades") },
  ]

  return <div className="@container min-w-0">
    <div className="grid min-w-0 items-center gap-x-6 gap-y-2 @[58rem]:grid-cols-[minmax(0,1fr)_37rem]">
      <div className="min-w-0 wrap-anywhere">
        <h3 className="text-lg font-semibold"><Link className="inline-flex min-h-11 items-center text-primary hover:underline" href={classUrl}>{section.name}</Link></h3>
        <p className="text-sm text-muted-foreground">{info}</p>
        <div className="flex flex-wrap items-center gap-x-3 text-sm">
          <span className="font-medium tabular-nums">{section._count.enrollments}{ko ? "명 수강" : " enrolled"}</span>
          {assignments + quizzes === 0 && <span className="text-muted-foreground">{ko ? "채점 대기 없음" : "Nothing to grade"}</span>}
          <Link href={classUrl} aria-label={`${ko ? "수업 관리" : "Manage class"}: ${section.name}`}
            className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">{ko ? "수업 관리" : "Manage class"}</Link>
        </div>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-2 @[17rem]:grid-cols-2 @[35rem]:grid-cols-4">
        {actions.map(action => <Button key={action.label} asChild
          variant={action.href === href("attendance") && !assignments ? "default" : "outline"}
          className="min-w-0 flex-col gap-0.5 px-1.5 text-center text-sm wrap-anywhere whitespace-normal">
          <Link href={action.href} aria-label={`${action.label}: ${section.name}${action.pending ? `, ${action.pending}${ko ? "건 채점 대기" : " to grade"}` : ""}`}>
            {action.label}
            {action.pending ? <span className="rounded bg-amber-100 px-1.5 text-sm font-semibold text-amber-950 tabular-nums">{action.pending}{ko ? "건 채점 대기" : " to grade"}</span> : null}
          </Link>
        </Button>)}
        {assignments > 0 && <Button asChild className="min-w-0 text-center text-sm whitespace-normal @[17rem]:col-span-2">
          <Link href={href("assessments", "assignments") + "&gradeNext=1"}>{ko ? "다음 학생 채점" : "Grade next student"}</Link>
        </Button>}
        <div className={`grid min-w-0 gap-2 wrap-anywhere @[17rem]:grid-cols-2 [&>button]:min-w-0 [&>button]:gap-1.5 [&>button]:px-1.5 [&>button]:text-sm ${assignments ? "@[17rem]:col-span-2" : "col-span-full"}`}>
          <FormDialog title={ko ? "동영상 일괄 등록" : "Upload videos"} trigger={<><Upload aria-hidden />{ko ? "동영상 일괄 등록" : "Upload videos"}</>} triggerClassName="h-auto min-h-11 py-2 font-semibold whitespace-normal" variant="outline">
            <BulkVideoUpload classSectionId={section.id} />
          </FormDialog>
          <TeachingTools classSectionId={section.id} />
        </div>
      </div>
    </div>
  </div>
}
