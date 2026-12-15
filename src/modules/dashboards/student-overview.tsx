import Link from "next/link"
import { CalendarCheck, CirclePlay, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { nextClass, positionLabel, type studyProgress } from "./study-progress"
import { ClassList } from "./class-panels"
import { StatusBadge } from "./components"

type Classes = ReturnType<typeof studyProgress>[]

function Meter({ percent, label }: { percent: number; label: string }) {
  return <div className="h-2 overflow-hidden rounded-full bg-[#e5e7e4]" role="progressbar"
    aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
    <div className="h-full bg-[#22624C]" style={{ width: `${percent}%` }} />
  </div>
}

export function ContinueLearning({ classes }: { classes: Classes }) {
  const item = nextClass(classes)
  const lesson = item?.current
  const hasClasses = classes.length > 0
  const allDone = classes.some(c => c.total) && classes.every(c => c.total === c.completed)
  return <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-[#E3D7C4] bg-[#FDF9F1] p-5 shadow-[inset_4px_0_#e9b97a] sm:p-6">
    <h2 className="flex items-center gap-2 text-base font-semibold text-primary">
      <CirclePlay aria-hidden className="size-5 shrink-0" />
      {lesson?.lastSave ? "Continue learning" : lesson ? "Next lesson" : "My learning"}
    </h2>
    {lesson ? <>
      <div className="wrap-anywhere">
        <p className="mb-1 text-sm text-muted-foreground">{item.name}</p>
        <h3 className="text-xl leading-snug font-semibold tracking-tight sm:text-2xl">{lesson.title}</h3>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap justify-between gap-1 tabular-nums">
          <span>{lesson.duration ? `${positionLabel(lesson.position)} / ${positionLabel(lesson.duration)}`
            : lesson.lastSave ? "Lesson progress" : "Not started"}</span>
          <strong>{lesson.percent}%</strong>
        </div>
        <Meter percent={lesson.percent} label="Lesson progress" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild size="lg" className="w-full text-base sm:w-auto">
          <Link href={lesson.href}><Play aria-hidden />{lesson.lastSave ? "Resume lesson" : "Start lesson"}</Link>
        </Button>
        {lesson.lastSave && <p className="text-sm text-muted-foreground">Progress saved {formatDateTimeInTimeZone(lesson.lastSave, item.timeZone)}</p>}
      </div>
    </> : <>
      <p>{!hasClasses ? "You are not enrolled in a class yet." : allDone
        ? "All available lessons completed." : "No lessons are available to start right now."}</p>
      <Button asChild size="lg" className="self-start"><Link href={hasClasses ? "/student#classes" : "/student/catalog"}>
        {hasClasses ? "My classes" : "Browse classes"}
      </Link></Button>
    </>}
  </section>
}

export function StudyList({ classes }: { classes: Classes }) {
  const ordered = [...classes].sort((a, b) => Number(b.active) - Number(a.active) || b.recent - a.recent)
  return <ClassList
    action={<Link className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4 sm:ml-auto" href="/student/school-attendance">
      <CalendarCheck className="size-4" aria-hidden />School attendance
    </Link>}
    empty="No enrolled classes yet."
    rows={ordered.map(item => {
      const info = [item.subject !== item.name && item.subject, item.school, item.campus, item.year, item.term]
        .filter(Boolean).join(" · ")
      return {
        id: item.id,
        keywords: [item.name, info, item.teachers].join(" "),
        content: <StudyRow item={item} info={info} />,
      }
    })}
  />
}

function StudyRow({ item, info }: { item: Classes[number]; info: string }) {
  const resume = item.active && item.current?.lastSave ? item.current : null
  const review = item.total > 0 && item.total === item.completed
  const action = resume ? "Continue" : review ? "Review" : "Open class"
  return <div className="@container">
    <div className="grid min-w-0 items-center gap-x-4 gap-y-2 @sm:grid-cols-[minmax(0,1fr)_auto] @2xl:grid-cols-[minmax(0,1fr)_26%_auto]">
      <div className="min-w-0 wrap-anywhere">
        <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
          <Link href={item.href} className="text-primary hover:underline">{item.name}</Link>
          <StatusBadge value={item.active ? "ENROLLED" : "COMPLETED"} />
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{info}</p>
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          {item.teachers && <span>{item.teachers}</span>}
          <Link className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
            href={`${item.href}?tab=attendance`} aria-label={`Class attendance: ${item.name}`}>Class attendance</Link>
        </div>
      </div>
      <div className="space-y-1.5 text-sm tabular-nums @sm:col-span-2 @sm:row-start-2 @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-1">
        {item.total ? <>
          <p>{item.completed} / {item.total} lessons completed</p>
          <Meter percent={Math.round(item.completed * 100 / item.total)} label={`${item.name} completion`} />
        </> : <span className="text-muted-foreground">No lessons yet</span>}
      </div>
      <Button variant="outline" size="lg" asChild className="mt-2 px-3 @sm:col-start-2 @sm:row-start-1 @sm:mt-0 @sm:min-w-28 @2xl:col-start-3">
        <Link href={resume?.href ?? item.href} aria-label={`${action}: ${item.name}`}>{action}</Link>
      </Button>
    </div>
  </div>
}
