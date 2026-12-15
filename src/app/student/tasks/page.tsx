import Link from "next/link"
import { UserRole } from "@prisma/client"
import { workspaceLanguage } from "@/lib/workspace-language"
import { requireAnyRole } from "@/modules/auth/permissions"
import { getStudentTasks } from "@/modules/dashboards/student-task-data"
import { StudentTaskPanel } from "@/modules/dashboards/student-task-panel"
import { taskSections } from "@/modules/dashboards/student-tasks"

export async function generateMetadata() {
  return { title: await workspaceLanguage() === "ko" ? "내 할 일" : "My tasks" }
}

const tabs = [
  { value: "all", title: "All tasks", ko: "전체 할 일", href: "/student/tasks" },
  { value: "assignments", title: "Assignments", ko: "과제", href: "/student/tasks?kind=assignments" },
  { value: "quizzes", title: "Exams / Quiz", ko: "시험 / 퀴즈", href: "/student/tasks?kind=quizzes" },
]

export default async function StudentTasksPage({ searchParams }: {
  searchParams: Promise<{ kind?: string | string[] }>
}) {
  const student = await requireAnyRole([UserRole.STUDENT])
  const ko = await workspaceLanguage() === "ko"
  const { kind } = await searchParams
  const selected = tabs.find(tab => kind === tab.value) ?? tabs[0]
  const now = new Date()
  const tasks = await getStudentTasks(student.id, now, true)
  const filtered = tasks.filter(task => selected.value === "all" ||
    task.kind === (selected.value === "assignments" ? "Assignment" : "Exams / Quiz"))
  return <main className="mx-auto w-full max-w-5xl min-w-0 flex-1 space-y-7 px-4 py-6 sm:px-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold sm:text-3xl">{ko ? "내 할 일" : "Tasks"}</h1>
      <Link href="/student" className="inline-flex min-h-11 items-center rounded-md border px-4 font-medium hover:bg-slate-50">{ko ? "학생 홈" : "Overview"}</Link>
    </div>
    <nav aria-label={ko ? "할 일 종류" : "Task types"} className="flex flex-wrap gap-x-2 border-b">
      {tabs.map(tab => <Link key={tab.value} href={tab.href}
        aria-current={selected === tab ? "page" : undefined}
        className="inline-flex min-h-11 items-center border-b-[3px] border-transparent px-3 py-2 font-medium hover:bg-slate-50 aria-[current=page]:border-primary aria-[current=page]:text-primary">
        {ko ? tab.ko : tab.title}
      </Link>)}
    </nav>
    <StudentTaskPanel groups={taskSections(filtered, now)} full />
  </main>
}
