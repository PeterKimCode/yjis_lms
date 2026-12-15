import { BentoGrid } from "@/modules/dashboards/bento-grid"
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

  const classes = <TeachingList classSections={classSections} />
  const widgets = <BentoGrid storageKey={`${user.id}:instructor`} title="My widgets" widgets={[
        { id: "classes", title: "Classes", kind: "metric", w: 6, h: 4, accent: "blue", content: (<MetricCard
          description="Assigned to you"
          href="/instructor#classes"
          label="Classes"
          value={classSections.length}
        />) },
        { id: "messages", title: "Messages", kind: "metric", w: 6, h: 4, accent: "mint", content: (<MetricCard
          description="Direct and class conversations"
          href="/messages"
          label="Messages"
          tone={unreadMessages ? "attention" : "default"}
          value={unreadMessages ? `${unreadMessages} unread` : "Open"}
        />) },
        { id: "notifications", title: "Notifications", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          description="LMS activity alerts"
          href="/notifications"
          label="Notifications"
          tone={unreadNotifications ? "attention" : "default"}
          value={unreadNotifications ? `${unreadNotifications} unread` : "Open"}
        />) },
        { id: "class-enrollments", title: "Class enrollments", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label="Class enrollments"
          value={classSections.reduce(
            (total, section) => total + section._count.enrollments,
            0
          )}
        />) },
        { id: "assignments-quizzes", title: "Assignments & quizzes", kind: "metric", w: 4, h: 4, accent: "neutral", content: (<MetricCard
          label="Assignments & quizzes"
          value={classSections.reduce(
            (total, section) =>
              total + section._count.assignments + section._count.quizzes,
            0
          )}
        />) },
        { id: "class-list", title: "Your classes", w: 12, h: 9, minW: 6, content: classes },
      ]} />

  return (
    <DashboardPage title="Overview" description="Your classes and teaching tools." tone="instructor">
      <ClassPanels key={user.id} userId={user.id} role="instructor" classes={classes} widgets={widgets} />
    </DashboardPage>
  )
}

type ClassSection = Awaited<ReturnType<typeof getInstructorClasses>>["classSections"][number]

function TeachingList({ classSections }: { classSections: ClassSection[] }) {
  return <ClassList empty="No classes assigned yet." rows={classSections.map(section => {
    const info = [section.course.title !== section.name && section.course.title, section.organization.name,
      section.campus?.name, section.academicYear.name, section.term?.name].filter(Boolean).join(" · ")
    return {
      id: section.id,
      keywords: `${section.name} ${info}`,
      content: <TeachingRow section={section} info={info} />,
    }
  })} />
}

function TeachingRow({ section, info }: { section: ClassSection; info: string }) {
  const classUrl = `/instructor/classes/${section.id}`
  const href = (tab: string, view?: string) => instructorClassHref(section.id, resolveInstructorClassSelection(tab, view))
  const assignments = section.assignments.reduce((sum, entry) => sum + entry._count.submissions, 0)
  const quizzes = section.quizzes.reduce((sum, entry) => sum + entry._count.attempts, 0)
  const actions = [
    { label: "Attendance", href: href("attendance") },
    { label: "Assignments", href: href("assessments", "assignments"), pending: assignments },
    { label: "Exams / Quiz", href: href("assessments", "quizzes"), pending: quizzes },
    { label: "Grades", href: href("grades") },
  ]

  return <div className="@container flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-3">
    <div className="min-w-0 flex-1 basis-64 wrap-anywhere">
      <h3 className="text-lg font-semibold"><Link className="text-primary hover:underline" href={classUrl}>{section.name}</Link></h3>
      <p className="mt-1 text-sm text-muted-foreground">{info}</p>
      <div className="flex flex-wrap items-center gap-x-3 text-sm">
        <span>{section._count.enrollments} enrolled</span>
        <Link href={classUrl} aria-label={`Manage class: ${section.name}`}
          className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">Manage class</Link>
      </div>
    </div>
    <div className="grid w-full min-w-0 grid-cols-1 gap-2 @[16rem]:grid-cols-2 @[33rem]:grid-cols-4 @[53rem]:w-[35rem]">
      {actions.map(action => <Button key={action.label} asChild
        variant={action.label === "Attendance" ? "default" : "outline"}
        className="min-w-0 flex-col gap-0.5 px-1.5 text-sm whitespace-normal">
        <Link href={action.href} aria-label={`${action.label}: ${section.name}${action.pending ? `, ${action.pending} to grade` : ""}`}>
          {action.label}
          {action.pending ? <span className="text-sm font-semibold text-primary">{action.pending} to grade</span> : null}
        </Link>
      </Button>)}
    </div>
  </div>
}
