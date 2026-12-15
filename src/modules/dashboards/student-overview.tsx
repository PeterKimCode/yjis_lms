import Link from "next/link"
import { CalendarCheck, CirclePlay, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { workspaceLanguage } from "@/lib/workspace-language"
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

export async function ContinueLearning({ classes }: { classes: Classes }) {
  const ko = await workspaceLanguage() === "ko"
  const item = nextClass(classes)
  const lesson = item?.current
  const hasClasses = classes.length > 0
  const allDone = classes.some(c => c.total) && classes.every(c => c.total === c.completed)
  return <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-[#E3D7C4] bg-[#FDF9F1] p-5 shadow-[inset_4px_0_#e9b97a] sm:p-6">
    <h2 className="flex items-center gap-2 text-base font-semibold text-primary">
      <CirclePlay aria-hidden className="size-5 shrink-0" />
      {lesson?.lastSave ? (ko ? "강의 이어보기" : "Continue learning") : lesson ? (ko ? "다음 강의" : "Next lesson") : (ko ? "내 학습" : "My learning")}
    </h2>
    {lesson ? <>
      <div className="wrap-anywhere">
        <p className="mb-1 text-sm text-muted-foreground">{item.name}</p>
        <h3 className="text-xl leading-snug font-semibold tracking-tight sm:text-2xl">{lesson.title}</h3>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap justify-between gap-1 tabular-nums">
          <span>{lesson.duration ? `${positionLabel(lesson.position)} / ${positionLabel(lesson.duration)}`
            : lesson.lastSave ? (ko ? "강의 진도" : "Lesson progress") : (ko ? "시작 전" : "Not started")}</span>
          <strong>{lesson.percent}%</strong>
        </div>
        <Meter percent={lesson.percent} label={ko ? "강의 진도" : "Lesson progress"} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild size="lg" className="w-full text-base sm:w-auto">
          <Link href={lesson.href}><Play aria-hidden />{lesson.lastSave ? (ko ? "강의 이어보기" : "Resume lesson") : (ko ? "강의 시작" : "Start lesson")}</Link>
        </Button>
        {lesson.lastSave && <p className="text-sm text-muted-foreground">{ko
          ? "진도 저장 " + new Intl.DateTimeFormat("ko-KR", { timeZone: item.timeZone || "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }).format(lesson.lastSave)
          : "Progress saved " + formatDateTimeInTimeZone(lesson.lastSave, item.timeZone)}</p>}
      </div>
    </> : <>
      <p>{!hasClasses ? (ko ? "아직 등록된 수업이 없습니다." : "You are not enrolled in a class yet.") : allDone
        ? (ko ? "공개된 강의를 모두 완료했습니다." : "All available lessons completed.")
        : (ko ? "지금 시작할 수 있는 강의가 없습니다." : "No lessons are available to start right now.")}</p>
      <Button asChild size="lg" className="self-start"><Link href={hasClasses ? "/student#classes" : "/student/catalog"}>
        {hasClasses ? (ko ? "내 강의" : "My classes") : (ko ? "수강 신청" : "Browse classes")}
      </Link></Button>
    </>}
  </section>
}

export async function StudyList({ classes }: { classes: Classes }) {
  const ko = await workspaceLanguage() === "ko"
  const ordered = [...classes].sort((a, b) => Number(b.active) - Number(a.active) || b.recent - a.recent)
  return <ClassList
    action={<Link className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4 sm:ml-auto" href="/student/school-attendance">
      <CalendarCheck className="size-4" aria-hidden />{ko ? "학교 출석" : "School attendance"}
    </Link>}
    empty={ko ? "등록된 수업이 없습니다." : "No enrolled classes yet."}
    rows={ordered.map(item => {
      const info = [item.subject !== item.name && item.subject, item.school, item.campus, item.year, item.term]
        .filter(Boolean).join(" · ")
      return {
        id: item.id,
        keywords: [item.name, info, item.teachers].join(" "),
        content: <StudyRow item={item} info={info} ko={ko} />,
      }
    })}
  />
}

function StudyRow({ item, info, ko }: { item: Classes[number]; info: string; ko: boolean }) {
  const resume = item.active && item.current?.lastSave ? item.current : null
  const review = item.total > 0 && item.total === item.completed
  const action = resume ? (ko ? "이어보기" : "Continue") : review ? (ko ? "복습하기" : "Review") : (ko ? "수업 열기" : "Open class")
  const attendance = ko ? "수업 출석" : "Class attendance"
  return <div className="@container">
    <div className="grid min-w-0 items-center gap-x-4 gap-y-2 @sm:grid-cols-[minmax(0,1fr)_auto] @2xl:grid-cols-[minmax(0,1fr)_26%_auto]">
      <div className="min-w-0 wrap-anywhere">
        <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold">
          <Link href={item.href} className="text-primary hover:underline">{item.name}</Link>
          <StatusBadge value={item.active ? "ENROLLED" : "COMPLETED"} label={ko ? (item.active ? "수강 중" : "이수") : undefined} />
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{info}</p>
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          {item.teachers && <span>{item.teachers}</span>}
          <Link className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
            href={`${item.href}?tab=attendance`} aria-label={`${attendance}: ${item.name}`}>{attendance}</Link>
        </div>
      </div>
      <div className="space-y-1.5 text-sm tabular-nums @sm:col-span-2 @sm:row-start-2 @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-1">
        {item.total ? <>
          <p>{ko ? `${item.total}강 중 ${item.completed}강 완료` : `${item.completed} / ${item.total} lessons completed`}</p>
          <Meter percent={Math.round(item.completed * 100 / item.total)} label={`${item.name} ${ko ? "진도" : "completion"}`} />
        </> : <span className="text-muted-foreground">{ko ? "공개된 강의가 없습니다" : "No lessons yet"}</span>}
      </div>
      <Button variant="outline" size="lg" asChild className="mt-2 px-3 @sm:col-start-2 @sm:row-start-1 @sm:mt-0 @sm:min-w-28 @2xl:col-start-3">
        <Link href={resume?.href ?? item.href} aria-label={`${action}: ${item.name}`}>{action}</Link>
      </Button>
    </div>
  </div>
}
