import Link from "next/link"
import { UserRole } from "@prisma/client"
import { requireAnyRole } from "@/modules/auth/permissions"
import { getStudentTasks } from "@/modules/dashboards/student-task-data"
import { StudentTaskPanel } from "@/modules/dashboards/student-task-panel"
import { taskSections } from "@/modules/dashboards/student-tasks"

export const metadata = { title: "My tasks" }

const tabs = [
  { value: "all", title: "All tasks", href: "/student/tasks" },
  { value: "assignments", title: "Assignments", href: "/student/tasks?kind=assignments" },
  { value: "quizzes", title: "Exams / Quiz", href: "/student/tasks?kind=quizzes" },
]

export default async function StudentTasksPage({ searchParams }: {
  searchParams: Promise<{ kind?: string | string[] }>
}) {
  const student = await requireAnyRole([UserRole.STUDENT])
  const { kind } = await searchParams
  const selected = tabs.find(tab => kind === tab.value) ?? tabs[0]
  const now = new Date()
  const tasks = await getStudentTasks(student.id, now, true)
  const filtered = tasks.filter(task => selected.value === "all" ||
    task.kind === (selected.value === "assignments" ? "Assignment" : "Exams / Quiz"))
  return <main className="mx-auto w-full max-w-5xl min-w-0 flex-1 space-y-7 px-4 py-6 sm:px-8">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold sm:text-3xl">Tasks</h1>
      <Link href="/student" className="inline-flex min-h-11 items-center rounded-md border px-4 font-medium hover:bg-slate-50">Overview</Link>
    </div>
    <nav aria-label="Task types" className="flex flex-wrap gap-x-2 border-b">
      {tabs.map(tab => <Link key={tab.value} href={tab.href}
        aria-current={selected === tab ? "page" : undefined}
        className="inline-flex min-h-11 items-center border-b-[3px] border-transparent px-3 py-2 font-medium hover:bg-slate-50 aria-[current=page]:border-primary aria-[current=page]:text-primary">
        {tab.title}
      </Link>)}
    </nav>
    <StudentTaskPanel groups={taskSections(filtered, now)} full />
  </main>
}
