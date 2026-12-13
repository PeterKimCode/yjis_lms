import Link from "next/link"
import { CalendarCheck, CirclePlay, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { nextClass, positionLabel, type studyProgress } from "./study-progress"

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
      <Button asChild size="lg" className="self-start"><Link href={hasClasses ? "/student/classes" : "/student/catalog"}>
        {hasClasses ? "My classes" : "Browse classes"}
      </Link></Button>
    </>}
  </section>
}

export function StudyList({ classes }: { classes: Classes }) {
  return <section className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-slate-400 pb-1">
      <h2 className="text-xl font-semibold">My classes</h2>
      <Link className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4" href="/student/school-attendance">
        <CalendarCheck className="size-4" aria-hidden />School attendance
      </Link>
    </div>
    {!classes.length ? <p className="py-4 text-muted-foreground">No enrolled classes yet.</p> :
    <ul>{classes.map(item => {
      const resume = item.active && item.current?.lastSave ? item.current : null
      const review = item.total > 0 && item.total === item.completed
      return <li key={item.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b py-4 md:grid-cols-[minmax(0,1fr)_26%_auto]">
        <div className="min-w-0 wrap-anywhere">
          <h3 className="text-base font-semibold"><Link href={item.href} className="hover:underline">{item.name}</Link></h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {item.teachers && <span>{item.teachers}</span>}
            {!item.active && <span>Completed class</span>}
            <Link className="text-primary underline underline-offset-4" href={`${item.href}?tab=attendance`}>Class attendance</Link>
          </div>
        </div>
        <div className="col-span-2 row-start-2 space-y-1.5 text-sm tabular-nums md:col-span-1 md:col-start-2 md:row-start-1">
          {item.total ? <>
            <p>{item.completed} / {item.total} lessons completed</p>
            <Meter percent={Math.round(item.completed * 100 / item.total)} label={`${item.name} completion`} />
          </> : <span className="text-muted-foreground">No lessons yet</span>}
        </div>
        <Button variant="outline" size="lg" asChild className="col-start-2 row-start-1 px-3 sm:min-w-28 md:col-start-3">
          <Link href={resume?.href ?? item.href} aria-label={`${resume ? "Continue" : review ? "Review" : "Open class"}: ${item.name}`}>
            {resume ? "Continue" : review ? "Review" : "Open class"}
          </Link>
        </Button>
      </li>
    })}</ul>}
  </section>
}
