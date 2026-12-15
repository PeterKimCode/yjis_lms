import Link from "next/link"
import { CalendarDays, CircleAlert, CircleCheck, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { workspaceLanguage } from "@/lib/workspace-language"
import { isAvailableRetake, priorityTasks, type StudentTask, type taskSections } from "./student-tasks"

type Sections = ReturnType<typeof taskSections>

const statusKo: Record<string, string> = {
  "Submitted": "제출 완료", "Retake available": "재응시 가능", "In progress": "응시 중",
  "Closed": "마감", "Unavailable": "응시 불가", "Maximum attempts reached": "응시 횟수 소진",
  "Late submission allowed": "지각 제출 가능",
}

function TaskLine({ task, today, overdue, ko }: { task: StudentTask; today: boolean; overdue: boolean; ko: boolean }) {
  const quiz = task.kind === "Exams / Quiz"
  const retake = isAvailableRetake(task)
  const done = task.submitted && !retake
  const closed = !done && !retake && !["Available", "Late submission allowed", "Not open yet"].includes(task.status)
  const action = done ? (ko ? "제출 내역" : "Review") : closed ? (ko ? "확인" : "Check")
    : task.inProgress ? (ko ? "이어서 응시" : "Resume exam") : retake ? (ko ? "결과 확인 / 재응시" : "Review / retake")
    : quiz ? (ko ? "시험 열기" : "Open exam") : (ko ? "과제 열기" : "Open task")
  function format(date: Date, short = false) {
    const options: Intl.DateTimeFormatOptions = short ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" }
    return ko ? new Intl.DateTimeFormat("ko-KR", { ...options, timeZone: task.timeZone || "Asia/Seoul" }).format(date)
      : formatDateTimeInTimeZone(date, task.timeZone, options)
  }
  const due = task.dueAt ? today
    ? `${ko ? "오늘" : "Today"} ${format(task.dueAt, true)}`
    : format(task.dueAt)
    : ko ? "마감 없음" : "No deadline"
  const when = task.status === "Not open yet" && task.opensAt
    ? (ko ? format(task.opensAt) + " 시작" : "Opens " + format(task.opensAt)) : due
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
        {state ? <span className="font-medium">{ko ? statusKo[state] ?? state : state}</span> : null}
        <span>{task.className}</span>
      </div>
    </div>
    <Button asChild variant="outline" className="h-auto min-h-11 max-w-full md:min-w-26">
      <Link href={task.href} aria-label={`${action}: ${task.title}, ${task.className}`}>{action}</Link>
    </Button>
  </li>
}

export async function StudentTaskPanel({ groups, full = false }: { groups: Sections; full?: boolean }) {
  const ko = await workspaceLanguage() === "ko"
  function list(tasks: StudentTask[]) {
    return <ul>{tasks.map(task => <TaskLine key={task.id} task={task} ko={ko}
      today={groups.today.includes(task)} overdue={groups.overdue.includes(task)} />)}</ul>
  }
  if (!full) {
    const tasks = priorityTasks(groups)
    return <section className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b pb-1">
        <h2 className="text-xl font-semibold">{ko ? "내 할 일" : "Your tasks"}</h2>
        <Link className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-primary underline underline-offset-4" href="/student/tasks">{ko ? "전체 할 일" : "All tasks"}</Link>
      </div>
      {tasks.length ? list(tasks) : <p className="flex items-center gap-2 py-4 text-muted-foreground">
        <CircleCheck className="size-5 shrink-0 text-[#22624C]" aria-hidden />
        {ko ? "남은 할 일이 없습니다." : "All caught up. No pending tasks."}
      </p>}
      {groups.overdue.length > 0 && <Link href="/student/tasks#overdue" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[#973328] underline underline-offset-4">
        <CircleAlert aria-hidden className="size-4" />{ko ? "마감 지난 할 일" : "Past deadline"} ({groups.overdue.length})
      </Link>}
    </section>
  }
  const headings = [
    ["today", ko ? "오늘" : "Today"], ["soon", ko ? "7일 이내 마감" : "Due in the next 7 days"],
    ["overdue", ko ? "미제출 · 마감 지남" : "Not submitted · past deadline"],
    ["undated", ko ? "마감 없음" : "No deadline"], ["later", ko ? "그 외 과제·시험" : "Other assessments"],
    ["submitted", ko ? "제출 완료" : "Submitted"],
  ] as const
  if (!headings.some(([key]) => groups[key].length)) {
    return <p className="text-muted-foreground">{ko ? "수강 중인 수업에 해당하는 할 일이 없습니다." : "No tasks in your current classes."}</p>
  }
  return <>{headings.map(([key, title]) => groups[key].length > 0 &&
    <section key={key} id={key} className="min-w-0 scroll-mt-24">
      <h2 className="border-b border-slate-400 pb-3 text-xl font-semibold">{title} ({groups[key].length})</h2>
      {list(groups[key])}
    </section>)}</>
}
