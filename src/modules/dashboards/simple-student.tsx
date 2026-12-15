import Link from "next/link"
import { BookOpen, BookPlus, CalendarCheck, ChartColumn, CirclePlay, ClipboardList, FileText, MessageCircle, PencilLine } from "lucide-react"
import type { ReactNode } from "react"
import { getPrismaClient } from "@/lib/prisma"
import { workspaceLanguage } from "@/lib/workspace-language"
import { Button } from "@/components/ui/button"
import { Dialog, DialogTrigger, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { getDailyStudentContext } from "@/modules/attendance/school-data"
import { schoolPhase, schoolTime, minuteLabel } from "@/modules/attendance/school-rules"
import { nextClass, positionLabel, type studyProgress } from "./study-progress"
import { LessonMeter } from "./components"
import { SchoolQrShortcut } from "./student-controls"

const tile = "flex min-h-14 min-w-0 flex-col items-center gap-2 rounded-lg border border-input bg-white px-2 py-3 text-center text-base leading-snug font-semibold text-balance wrap-anywhere break-keep hover:border-primary hover:bg-[#F7F8FA] @min-[29rem]:flex-row @min-[29rem]:gap-3 @min-[29rem]:px-4 @min-[29rem]:text-left [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-primary"

export async function CheckIn({simple=false}:{simple?:boolean}) {
  const ko=await workspaceLanguage()==="ko"
  const context=await getDailyStudentContext()
  const time=context && schoolTime(new Date(),context.school.timezone)
  const record=context && time && await getPrismaClient().schoolAttendanceRecord.findUnique({
    where:{organizationId_studentId_schoolDate:{organizationId:context.school.id,studentId:context.student.id,schoolDate:time.date}},
    select:{status:true,checkedInAt:true},
  })
  const arrived=context && record?.checkedInAt && ["PRESENT","LATE","EARLY_LEAVE"].includes(record.status)
  const style=simple?tile:"inline-flex min-h-11 items-center gap-2 rounded-lg border border-input bg-white px-4 py-2 font-semibold hover:bg-[#F7F8FA] [&_svg]:size-4 [&_svg]:shrink-0"
  if(context && time && (!record || record.status==="PENDING") && schoolPhase(context.schedule,time)==="open") {
    return <SchoolQrShortcut className={style} date={time.date}/>
  }
  if(!simple && !arrived) return null
  return <Link href="/student/school-attendance" className={style}><CalendarCheck aria-hidden/>
    {arrived && context && record?.checkedInAt ? <span className="text-emerald-800">{ko?"등교 완료":"Checked in"} {minuteLabel(schoolTime(record.checkedInAt,context.school.timezone).minute)}</span>
      : ko?"학교 출석":"School attendance"}
  </Link>
}

export function SimpleStudent({classes,ko,pending,documents,view,children}:{
  classes: ReturnType<typeof studyProgress>[]; ko:boolean;pending:number;documents:ReactNode;view:string;children:ReactNode
}){
  const current=nextClass(classes)
  const lesson=current?.current
  const grades=<Dialog><DialogTrigger asChild>
    <button type="button" className={tile}><ChartColumn aria-hidden/>{ko?"성적 확인":"My grades"}</button>
  </DialogTrigger><DialogContent aria-describedby={undefined}><DialogTitle>{ko?"수업별 성적 확인":"Grades by class"}</DialogTitle>
    {classes.map(c=><Link key={c.id} href={c.href+"?tab=grades#grades"} className="block min-h-11 border-b py-3 wrap-anywhere text-primary hover:underline">{c.name}</Link>)}
    {!classes.length && <p>{ko?"등록된 수업이 없습니다.":"No classes yet."}</p>}
  </DialogContent></Dialog>
  const admission=<Link className={tile} href="/student/catalog"><BookPlus aria-hidden/>{ko?"수강 신청":"Browse classes"}</Link>
  const documentLink=<Link href="#documents" className={tile}><FileText aria-hidden/>{ko?"성적표와 증명서":"Documents"}</Link>
  return <>
    {current && lesson?<section className="grid min-w-0 items-center gap-4 rounded-lg bg-[#F7F8FA] p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_minmax(13rem,30%)] md:gap-6">
      <div className="min-w-0 wrap-anywhere">
        <h2 className="text-xl font-semibold sm:text-2xl">{current.name}</h2>
        <p className="mt-1 text-lg">{lesson.title}</p>
        <div className="mt-4"><LessonMeter percent={Math.round(current.completed * 100 / Math.max(1, current.total))} label={ko?"수업 진도":"Class progress"}/></div>
        <p className="mt-1 font-semibold">{ko?`${current.total}강 중 ${current.completed}강 완료`:`${current.completed} / ${current.total} lessons completed`}</p>
      </div>
      <div>
        <Button asChild className="min-h-14 w-full text-lg"><Link prefetch={false} href={lesson.href}><CirclePlay aria-hidden/>{lesson.lastSave?(ko?"강의 이어보기":"Resume lesson"):(ko?"강의 시작":"Start lesson")}</Link></Button>
        {lesson.position>0 && <p className="mt-2 text-center text-sm text-muted-foreground tabular-nums">{ko?"저장한 위치":"Saved position"} {positionLabel(lesson.position)}</p>}
      </div>
    </section>:<p className="flex items-center gap-2 rounded-lg bg-[#F7F8FA] px-4 py-3 text-muted-foreground">
      <CirclePlay className="size-5 shrink-0" aria-hidden/>{ko?"지금 이어볼 강의가 없습니다.":"No lessons to continue right now."}
    </p>}
    <div className="@container">
      <nav className={`grid auto-rows-fr grid-cols-2 gap-2 @min-[29rem]:gap-3 ${view==="university"?"@min-[58rem]:grid-cols-4":"@min-[43rem]:grid-cols-3"}`}
        aria-label={ko?"학습 바로가기":"Student shortcuts"}>
        {view==="campus" && <CheckIn simple/>}
        {view==="university" && <>{admission}{documentLink}</>}
        <Link className={tile} href="#classes"><BookOpen aria-hidden/>{ko?"내 강의":"My classes"}</Link>
        <Link className={tile} href="/student/tasks?kind=assignments"><ClipboardList aria-hidden/>{ko?"과제 "+pending+"건":"Assignments ("+pending+")"}</Link>
        <Link className={tile} href="/student/tasks?kind=quizzes"><PencilLine aria-hidden/>{ko?"시험 보기":"Exams / Quiz"}</Link>
        {grades}
        {view!=="campus" && <CheckIn simple/>}
        <Link className={tile} href="/messages"><MessageCircle aria-hidden/>{ko?"교수님께 문의":"Messages"}</Link>
      </nav>
    </div>
    {children}
    <section id="documents" className="min-w-0 scroll-mt-24 [&_button]:min-h-11">
      <h2 className="mb-4 border-b pb-3 text-xl font-semibold">{ko?"성적표와 증명서":"Documents"}</h2>
      <div className="max-w-2xl">{documents}</div>
    </section>
  </>
}
