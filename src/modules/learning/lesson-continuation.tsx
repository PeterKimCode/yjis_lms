"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CircleCheck, CirclePlay } from "lucide-react"
import { Button } from "@/components/ui/button"
import { savePreference, useWorkspaceLanguage } from "@/components/workspace-preferences"
import { positionLabel } from "@/modules/dashboards/study-progress"

export type LessonSequence = {
  preference: string
  auto: boolean
  next: { id: string; href: string; title: string; video: boolean } | null
}

// Only the next video reached through an explicit, completed countdown may start.
export function consumeAutoPlay(sequence: LessonSequence, lessonId: string) {
  try {
    const key = sequence.preference + "-next"
    const target = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    return sequence.auto && target === lessonId && document.visibilityState === "visible"
  } catch { return false }
}

export function LessonContinuation({ sequence, ended, completed, saved, rate, position, duration, children }: {
  sequence: LessonSequence; ended: boolean; completed: boolean; saved: boolean
  rate: number; position: number; duration: number; children: ReactNode
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const router = useRouter()
  const { next, preference } = sequence
  const [auto, setAuto] = useState(sequence.auto)
  const [cancelled, setCancelled] = useState(false)
  const waiting = auto && ended && saved && completed && next?.video && !cancelled

  useEffect(() => {
    if (!waiting || !next || document.hidden) return
    const cancel = () => setCancelled(true)
    const timeout = window.setTimeout(() => {
      if (document.hidden) return
      try { sessionStorage.setItem(preference + "-next", next.id) } catch { /* Offer manual playback. */ }
      router.push(next.href)
    }, 5000)
    document.addEventListener("visibilitychange", cancel)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener("visibilitychange", cancel)
    }
  }, [waiting, next, preference, router])

  return <section className="space-y-3" aria-label={ko ? "시청 진도" : "Viewing progress"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className={completed ? "inline-flex items-center gap-2 text-emerald-800" : ""}>
        {completed ? <><CircleCheck className="size-5" />{ko ? "시청 완료" : "Completed"}</> : ko ? "시청 중" : "In progress"}
        {" · "}{completed ? 100 : Math.min(99.9, rate).toFixed(1)}%
      </strong>
      {duration > 0 && <span className="tabular-nums">{positionLabel(Math.max(0, duration - position))} {ko ? "남음" : "remaining"}</span>}
    </div>
    <progress className="block h-2.5 w-full accent-primary" max="100" value={rate} aria-label={ko ? "저장한 진도" : "Saved progress"} />
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{children}</div>
    {ended && saved && !completed && <p role="status" className="rounded-md bg-amber-50 p-3 text-amber-950">
      {ko ? "끝까지 재생했지만 미시청 구간이 있습니다. 건너뛴 부분을 시청하면 완료됩니다." : "Some parts are still unwatched. Replay the skipped sections to complete this lesson."}
    </p>}
    {next && <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
      <Button asChild variant={completed ? "default" : "outline"} className="h-auto min-h-11 max-w-full whitespace-normal">
        <Link href={next.href} prefetch={false}><CirclePlay /><span className="min-w-0 wrap-anywhere">{ko ? "다음 강의" : "Next lesson"} · {next.title}</span></Link>
      </Button>
      {next.video && <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" role="switch" checked={auto} onChange={event => {
          setAuto(event.target.checked)
          setCancelled(false)
          savePreference(preference, event.target.checked ? "1" : "0")
        }} />
        {ko ? "완료 후 다음 영상 자동 재생" : "Auto-play next video after completion"}
      </label>}
    </div>}
    {waiting && <div className="flex flex-wrap items-center gap-3" role="status">
      {ko ? "5초 후 다음 영상으로 넘어갑니다." : "Opening the next video in 5 seconds."}
      <Button variant="outline" onClick={() => setCancelled(true)}>{ko ? "취소" : "Cancel"}</Button>
    </div>}
  </section>
}
