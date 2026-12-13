import { assessmentAvailability } from "@/modules/quizzes/availability"

export type StudentTask = {
  id: string; title: string; className: string; href: string
  dueAt: Date | null; opensAt?: Date | null; timeZone: string; submitted: boolean
  status: string; kind: "Assignment" | "Exams / Quiz"; inProgress?: boolean
}
export type TaskGroups = Record<"today" | "soon" | "overdue" | "undated", StudentTask[]>

export function isAvailableRetake(task: StudentTask) {
  return task.kind === "Exams / Quiz" && task.submitted && task.status === "Available"
}

export function groupStudentTasks(tasks: StudentTask[], now = new Date()): TaskGroups {
  const groups: TaskGroups = { today: [], soon: [], overdue: [], undated: [] }
  const day = (date: Date, zone: string) => {
    const parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone }).formatToParts(date)
    const values = new Map(parts.map((part) => [part.type, part.value]))
    return `${values.get("year")}-${values.get("month")}-${values.get("day")}`
  }
  for (const task of tasks) {
    if (task.submitted && !isAvailableRetake(task)) continue
    if (!task.dueAt) { if (task.status === "Available") groups.undated.push(task); continue }
    if (task.dueAt < now) { if (!task.submitted) groups.overdue.push(task); continue }
    const today = day(now, task.timeZone)
    const due = day(task.dueAt, task.timeZone)
    if (due === today) groups.today.push(task)
    else {
      // Calendar days, rather than 168 elapsed hours, keep DST school dates correct.
      const distance = (Date.parse(due) - Date.parse(today)) / 86400000
      if (distance > 0 && distance <= 7) groups.soon.push(task)
    }
  }
  for (const list of Object.values(groups)) list.sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
  return groups
}

export function quizTaskStatus(quiz: Parameters<typeof assessmentAvailability>[0], attempts: number, questions: number, now: Date) {
  return assessmentAvailability(quiz, attempts, questions, now)
}

export function taskSections(tasks: StudentTask[], now: Date) {
  const grouped = groupStudentTasks(tasks, now)
  const included = new Set(Object.values(grouped).flat())
  const rest = tasks.filter(task => !included.has(task))
  const submitted = rest.filter(task => task.submitted && !isAvailableRetake(task))
  const later = rest.filter(task => !task.submitted || isAvailableRetake(task))
  const date = (task: StudentTask) => task.dueAt?.getTime() ?? task.opensAt?.getTime() ?? Infinity
  return {
    ...grouped,
    later: later.sort((a, b) => date(a) - date(b) || a.title.localeCompare(b.title)),
    submitted: submitted.sort((a, b) => date(b) - date(a) || a.title.localeCompare(b.title)),
  }
}

// A running exam should remain reachable even when other tasks are due sooner.
export function priorityTasks(groups: ReturnType<typeof taskSections>) {
  const today = new Set(groups.today)
  const items = [...groups.today, ...groups.soon, ...groups.overdue.slice().reverse(),
    ...groups.undated, ...groups.later]
  function rank(task: StudentTask) {
    if (task.inProgress) return 0
    if (task.status === "Late submission allowed") return 2
    if (task.status !== "Available" && task.status !== "Not open yet") return 5
    if (isAvailableRetake(task)) return 4
    if (today.has(task)) return 1
    return 3
  }
  return items.sort((a, b) => rank(a) - rank(b)).slice(0, 3)
}
