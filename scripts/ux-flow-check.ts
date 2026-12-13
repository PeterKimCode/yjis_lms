import assert from "node:assert/strict"
import { test } from "node:test"
import { groupStudentTasks, isAvailableRetake, priorityTasks, taskSections, type StudentTask } from "../src/modules/dashboards/student-tasks"
import { nextClass, positionLabel, studyProgress } from "../src/modules/dashboards/study-progress"
import { assessmentAvailability } from "../src/modules/quizzes/availability"
import { createProgressSaver } from "../src/modules/learning/progress-save"

const now = new Date("2026-10-03T15:30:00Z") // Oct 4, 00:30 at school.
function task(id: string, due: string | null, changes: Partial<StudentTask> = {}): StudentTask {
  return { id, title: id, className: "Demo", href: "/student", dueAt: due ? new Date(due) : null, timeZone: "Asia/Seoul", submitted: false, status: "Available", kind: "Assignment", ...changes }
}
test("active exams and today's work take priority, retakes stay separate from finished work", () => {
  const groups = taskSections([
    task("finished", null, { submitted: true }),
    task("later retake", "2026-12-05T00:00:00Z", { submitted: true, kind: "Exams / Quiz" }),
    task("today", "2026-10-04T09:00:00Z"),
    task("late", "2026-10-01T07:00:00Z", { status: "Late submission allowed" }),
    task("exam", null, { kind: "Exams / Quiz", inProgress: true }),
    task("closed", "2026-10-01T00:00:00Z", { status: "Closed" }),
  ], now)
  assert.deepEqual(priorityTasks(groups).map(t => t.id), ["exam", "today", "late"])
  assert.deepEqual(groups.submitted.map(t => t.id), ["finished"])
  assert.deepEqual(groups.later.map(t => t.id), ["later retake"])
  assert.equal(new Set(Object.values(groups).flat().map(t => t.id)).size, 6)
})

test("resume points to the latest available unfinished lesson in an active class", () => {
  const watched = (id: string, ms: number, completed = false) => ({
    id, title: id, videoProgress: [{ lastWatchedAt: new Date(ms), completed, percentComplete: 71, lastPositionSeconds: 3665 }],
  })
  function progress(id: string, lessons: unknown[], status = "ENROLLED") {
    return studyProgress({ status, classSection: {
      id, name: id, organization: { timezone: "Asia/Seoul" }, instructors: [], lessons,
    } } as unknown as Parameters<typeof studyProgress>[0], now)
  }
  const section = progress("class", [
    watched("completed", 60, true), watched("earlier", 10), watched("resume", 20),
    { ...watched("locked", 50), availableFrom: new Date(now.getTime() + 1) },
    { ...watched("ended", 40), availableUntil: new Date(now.getTime() - 1) },
  ])
  assert.equal(section.completed, 1)
  assert.equal(section.total, 4)
  const next = nextClass([progress("old", [watched("previous", 80)], "COMPLETED"),
    progress("other", [watched("recent", 15)]), section])
  assert.equal(next.current?.href, "/student/classes/class/lessons/resume")
  assert.equal(positionLabel(next.current!.position), "1:01:05")
  assert.equal(nextClass([progress("none", []), progress("done", [watched("one", 1, true)])]), undefined)
})

test("today follows the school calendar, and overdue items remain visible as closed", () => {
  const groups = groupStudentTasks([
    task("today", "2026-10-04T14:00:00Z"),
    task("closed", "2026-10-03T15:00:00Z", { status: "Closed" }),
    task("seven", "2026-10-11T14:00:00Z"),
    task("eight", "2026-10-12T14:00:00Z"),
    task("undated", null),
    task("completed", "2026-10-04T14:00:00Z", { kind: "Exams / Quiz", submitted: true, status: "Maximum attempts reached" }),
    task("retake", "2026-10-04T13:00:00Z", { kind: "Exams / Quiz", submitted: true }),
  ], now)
  assert.deepEqual(groups.today.map((item) => item.id), ["retake", "today"])
  assert.deepEqual(groups.soon.map((item) => item.id), ["seven"])
  assert.deepEqual(groups.overdue.map((item) => item.id), ["closed"])
  assert.deepEqual(groups.undated.map((item) => item.id), ["undated"])
})
test("optional assignment resubmission is never a pending task or a quiz retake", () => {
  const submitted = [null, "2026-10-04T12:00:00Z", "2026-10-07T12:00:00Z", "2026-10-03T12:00:00Z"]
    .map((due, index) => task(String(index), due, { submitted: true }))
  const retake = task("retake", null, { kind: "Exams / Quiz", submitted: true })
  assert.equal(submitted.some(isAvailableRetake), false)
  assert.equal(isAvailableRetake(retake), true)
  assert.deepEqual(groupStudentTasks([...submitted, retake], now), { today: [], soon: [], overdue: [], undated: [retake] })
})
test("seven school calendar days include the daylight saving transition", () => {
  const groups = groupStudentTasks([task("DST", "2026-11-08T04:30:00Z", { timeZone: "America/New_York" })], new Date("2026-10-31T16:00:00Z"))
  assert.equal(groups.soon[0]?.id, "DST") // Nov 7, 23:30; >168 elapsed hours.
})
test("assessment availability preserves publication, schedule and attempt gates", () => {
  const quiz = { isPublished: true, opensAt: null, closesAt: null, maxAttempts: 2 }
  assert.equal(assessmentAvailability({ ...quiz, isPublished: false }, 0, 1, now), "Unavailable")
  assert.equal(assessmentAvailability(quiz, 0, 0, now), "Unavailable")
  assert.equal(assessmentAvailability({ ...quiz, archivedAt: now }, 0, 1, now), "Unavailable")
  assert.equal(assessmentAvailability({ ...quiz, opensAt: new Date(now.getTime() + 1) }, 0, 1, now), "Not open yet")
  assert.equal(assessmentAvailability({ ...quiz, closesAt: new Date(now.getTime() - 1) }, 0, 1, now), "Closed")
  assert.equal(assessmentAvailability(quiz, 2, 1, now), "Maximum attempts reached")
  assert.equal(assessmentAvailability(quiz, 1, 1, now), "Available")
  assert.equal(assessmentAvailability({ ...quiz, closesAt: now }, 1, 1, now), "Available")
})

function snapshot(seconds: number) {
  return {
    classSectionId: "section", lessonId: "lesson", watchedSeconds: seconds,
    watchedIntervals: [{ start: 0, end: seconds }], durationSeconds: 60, lastPositionSeconds: seconds,
  }
}

test("progress announces success only after a confirmed write and retries the paused snapshot", async () => {
  const events: string[] = []
  const attempts: unknown[] = []
  const saver = createProgressSaver(async (input) => {
    attempts.push(input)
    if (attempts.length === 1) throw new Error("Offline")
    return { progressRate: 50, completed: false }
  }, (event) => {
    events.push(event.status)
    if (event.status === "saved") assert.ok(event.savedAt instanceof Date)
  })
  await saver.save(snapshot(30))
  assert.deepEqual(events, ["saving", "failed"])
  await saver.retry()
  await saver.retry()
  assert.deepEqual(events, ["saving", "failed", "saving", "saved"])
  assert.deepEqual(attempts, [snapshot(30), snapshot(30)])
})

test("simultaneous progress changes save in order, keeping the latest intervals and position", async () => {
  const writes: unknown[] = []
  let release!: () => void
  const firstWrite = new Promise<void>((resolve) => { release = resolve })
  const saver = createProgressSaver(async (input) => {
    writes.push(input)
    if (writes.length === 1) await firstWrite
    return { progressRate: 50, completed: false }
  }, () => {})
  const pending = saver.save(snapshot(15))
  void saver.save(snapshot(20))
  void saver.save(snapshot(30))
  assert.deepEqual(writes, [snapshot(15)])
  release()
  await pending
  assert.deepEqual(writes, [snapshot(15), snapshot(30)])
})
