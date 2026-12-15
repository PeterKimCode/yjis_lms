import type { getStudentClasses } from "./data"

type Enrollment = Awaited<ReturnType<typeof getStudentClasses>>["enrollments"][number]
type Lesson = Enrollment["classSection"]["lessons"][number]

function toLesson(lesson: Lesson, sectionId: string) {
  const progress = lesson.videoProgress[0]
  return {
    title: lesson.title,
    href: `/student/classes/${sectionId}/lessons/${lesson.id}`,
    duration: progress?.durationSeconds || lesson.durationSeconds,
    position: progress?.lastPositionSeconds ?? 0,
    percent: Math.max(0, Math.min(100, Math.round(Number(progress?.percentComplete ?? 0)))),
    completed: Boolean(progress?.completed),
    lastSave: progress?.lastWatchedAt ?? progress?.updatedAt ?? null,
  }
}

export function studyProgress(enrollment: Enrollment, now: Date) {
  const section = enrollment.classSection
  const published = section.lessons.filter(lesson => !lesson.availableFrom || lesson.availableFrom <= now)
  const lessons = published.map(lesson => toLesson(lesson, section.id))
  const available = lessons.filter((_, index) => {
    const end = published[index].availableUntil
    return !end || end >= now
  })
  const pending = available.filter(lesson => !lesson.completed)
  const current = pending.reduce<(typeof pending)[number] | null>((latest, lesson) =>
    !latest || (lesson.lastSave?.getTime() ?? 0) > (latest.lastSave?.getTime() ?? 0) ? lesson : latest, null)
  const completed = lessons.filter(lesson => lesson.completed).length
  return {
    id: section.id, name: section.name, timeZone: section.organization.timezone,
    active: enrollment.status === "ENROLLED",
    subject: section.course?.title,
    year: section.academicYear?.name,
    term: section.term?.name,
    school: section.organization.name,
    campus: section.campus?.name,
    teachers: section.instructors.map(({ instructor }) => instructor.name || instructor.email).filter(Boolean).join(", "),
    href: `/student/classes/${section.id}`,
    current, completed, total: lessons.length,
    recent: lessons.reduce((ms, lesson) => Math.max(ms, lesson.lastSave?.getTime() ?? 0), 0),
  }
}

export function nextClass(classes: ReturnType<typeof studyProgress>[]) {
  return classes.filter(item => item.active && item.current)
    .sort((a, b) => (b.current?.lastSave?.getTime() ?? 0) - (a.current?.lastSave?.getTime() ?? 0)
      || b.recent - a.recent)[0]
}

export function positionLabel(seconds: number) {
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, "0"))
  if (seconds >= 3600) parts.unshift(String(Math.floor(seconds / 3600)))
  return parts.join(":")
}
