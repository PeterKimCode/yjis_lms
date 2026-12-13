import Link from "next/link"
import { CalendarDays, CircleAlert, CircleCheck, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { isAvailableRetake, priorityTasks, type StudentTask, type taskSections } from "./student-tasks"

type Sections = ReturnType<typeof taskSections>

function TaskLine({ task, today, overdue }: { task: StudentTask; today: boolean; overdue: boolean }) {
  const quiz = task.kind === "Exams / Quiz"
  const retake = isAvailableRetake(task)
  const done = task.submitted && !retake
  const closed = !done && !retake && !["Available", "Late submission allowed", "Not open yet"].includes(task.status)
  const action = done ? "Review" : closed ? "Check" : task.inProgress ? "Resume exam"
    : retake ? "Review / retake" : quiz ? "Open exam" : "Open task"
  const due = task.dueAt ? today
    ? `Today ${formatDateTimeInTimeZone(task.dueAt, task.timeZone, { timeStyle: "short" })}`
    : formatDateTimeInTimeZone(task.dueAt, task.timeZone)
    : "No deadline"
  const when = task.status === "Not open yet" && task.opensAt
    ? `Opens ${formatDateTimeInTimeZone(task.opensAt, task.timeZone)}` : due
  const Icon = done ? CircleCheck : overdue ? CircleAlert : today || task.inProgress ? Clock : CalendarDays
  const color = done ? "bg-[#E5F3E9] text-[#22624C]" : today || overdue
    ? "bg-[#FCECE8] text-[#973328]" : closed ? "bg-slate-100 text-slate-800" : "bg-[#FFF2D9] text-[#794B12]"
  const state = done ? "Submitted" : retake ? "Retake available" : task.inProgress ? "In progress"
    : ["Available", "Not open yet"].includes(task.status) ? "" : task.status
  return <li className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b py-3.5">
    <div className="min-w-0 flex-1 basis-36 wrap-anywhere">
      <h3 className="text-base leading-snug font-semibold">{task.title}</h3>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-5 text-muted-foreground">
        <span className={`inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-1 font-semibold ${color}`}>
          <Icon className="size-4 shrink-0" aria-hidden />{when}
        </span>
        {state ? <span className="font-medium">{state}</span> : null}
        <span>{task.className}</span>
      </div>
    </div>
    <Button asChild variant="outline" className="h-auto min-h-11 max-w-full md:min-w-26">
      <Link href={task.href} aria-label={`${action}: ${task.title}, ${task.className}`}>{action}</Link>
    </Button>
  </li>
}

export function StudentTaskPanel({ groups, full = false }: { groups: Sections; full?: boolean }) {
  function list(tasks: StudentTask[]) {
    return <ul>{tasks.map(task => <TaskLine key={task.id} task={task}
      today={groups.today.includes(task)} overdue={groups.overdue.includes(task)} />)}</ul>
  }
  if (!full) {
    const tasks = priorityTasks(groups)
    return <section className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-400 pb-1">
        <h2 className="text-xl font-semibold">Your tasks</h2>
        <Link className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-primary underline underline-offset-4" href="/student/tasks">All tasks</Link>
      </div>
      {tasks.length ? list(tasks) : <p className="py-5 text-muted-foreground">All caught up. No pending tasks.</p>}
      {groups.overdue.length > 0 && <Link href="/student/tasks#overdue" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#973328] underline underline-offset-4">
        <CircleAlert aria-hidden className="size-4" />Past deadline ({groups.overdue.length})
      </Link>}
    </section>
  }
  const headings = [
    ["today", "Today"], ["soon", "Due in the next 7 days"], ["overdue", "Not submitted · past deadline"],
    ["undated", "No deadline"], ["later", "Other assessments"], ["submitted", "Submitted"],
  ] as const
  if (!headings.some(([key]) => groups[key].length)) {
    return <p className="text-muted-foreground">No tasks in your current classes.</p>
  }
  return <>{headings.map(([key, title]) => groups[key].length > 0 &&
    <section key={key} id={key} className="min-w-0 scroll-mt-24">
      <h2 className="border-b border-slate-400 pb-3 text-xl font-semibold">{title} ({groups[key].length})</h2>
      {list(groups[key])}
    </section>)}</>
}
