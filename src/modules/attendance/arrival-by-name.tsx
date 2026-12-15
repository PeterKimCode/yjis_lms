"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { Search } from "lucide-react"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { recordSchoolArrivalByName, searchSchoolArrivals } from "./school-actions"
import type { SchoolScope } from "./school-data"
import { AttendanceBadge } from "./status-display"

export type ArrivalScope = { scope: SchoolScope; date: string; label: string }
type Results = NonNullable<Awaited<ReturnType<typeof searchSchoolArrivals>>>
type Arrival = Extract<Awaited<ReturnType<typeof recordSchoolArrivalByName>>, { ok: true }>

export function ArrivalByName({ manual, stop, onSaved, primary }: {
  manual: ArrivalScope; stop: () => void; onSaved: (result: Arrival) => void; primary: boolean
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [result, setResult] = useState<Results>()
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const input = useRef<HTMLInputElement>(null)
  const { organizationId, campusId } = manual.scope
  const title = ko ? "이름으로 출석" : "Check in by name"

  useEffect(() => {
    if (!open || !text.trim()) return
    let active = true
    const delay = setTimeout(async () => {
      try {
        const found = await searchSchoolArrivals({ organizationId, campusId }, manual.date, text)
        if (!active) return
        if (found) setResult(found)
        else setError(ko ? "출석 시간과 학교를 확인하고 새로고침하세요." : "Check the school and check-in window, then refresh.")
      } catch {
        if (active) setError(ko ? "연결을 확인하고 다시 검색하세요." : "Check your connection and search again.")
      }
    }, 250)
    return () => { active = false; clearTimeout(delay) }
  }, [open, text, organizationId, campusId, manual.date, ko])

  function save(studentId: string) {
    if (pending) return
    setError("")
    start(async () => {
      try {
        const response = await recordSchoolArrivalByName(manual.scope, manual.date, studentId)
        if ("error" in response) {
          setError(ko ? response.error.includes("already") ? "이미 출석 기록이 있습니다. 명단을 확인하세요." :
            "학생의 소속과 출석 가능 시간을 확인하세요." : response.error)
          return
        }
        onSaved(response)
        setOpen(false)
      } catch {
        setError(ko ? "저장 결과를 확인하지 못했습니다. 출석 명단을 확인하고 다시 시도하세요." :
          "Could not confirm saving. Check the roster before trying again.")
      }
    })
  }

  return <Dialog open={open} onOpenChange={value => {
    if (pending) return
    if (value) stop()
    setText("")
    setResult(undefined)
    setError("")
    setOpen(value)
  }}>
    <DialogTrigger asChild>
      <Button type="button" variant={primary ? "default" : "outline"} className="min-h-11 max-sm:w-full"><Search aria-hidden />{title}</Button>
    </DialogTrigger>
    <DialogContent showCloseButton={!pending} className="text-base sm:max-w-lg" onOpenAutoFocus={event => {
      event.preventDefault()
      input.current?.focus()
    }}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="wrap-anywhere">{manual.label} / {manual.date}</DialogDescription>
      </DialogHeader>
      <label className="grid gap-2 font-medium">{ko ? "학생 이름 또는 학번" : "Student name or number"}
        <Input type="search" ref={input} value={text} readOnly={pending} autoComplete="off" maxLength={120}
          className="h-12 text-base md:text-base" onChange={event => {
            setText(event.target.value)
            setResult(undefined)
            setError("")
          }} />
      </label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {!error && <p role="status">
        {!text.trim() ? (ko ? "학생 본인을 확인하고 출석을 기록하세요." : "Verify the student in person before confirming.") :
          !result ? (ko ? "검색 중…" : "Searching…") :
          !result.students.length ? (ko ? "오늘 명단에서 찾을 수 없습니다." : "No match on today’s roster.") :
          result.more ? (ko ? "처음 20명만 보입니다. 학번으로 검색하세요." : "Showing the first 20. Narrow by student number.") :
          (ko ? "학생 본인을 확인한 후 출석 확인을 누르세요." : "Check the identity before confirming attendance.")}
      </p>}
      {result && <ul className="divide-y">
        {result.students.map(student => <li key={student.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="min-w-0 flex-1 basis-36 wrap-anywhere">
            <p className="font-semibold">{student.name}</p>
            {student.detail && <p className="text-sm text-muted-foreground">{student.detail}</p>}
          </div>
          {student.canRecord ? <Button type="button" disabled={pending} className="min-h-11" onClick={() => save(student.id)}>
            {ko ? "출석 확인" : "Confirm arrival"}<span className="sr-only"> {student.name} {student.detail}</span>
          </Button> : student.status === "PENDING" ?
            <span>{ko ? "출석 시간 외" : "Outside hours"}</span> : <AttendanceBadge status={student.status} school ko={ko} />}
        </li>)}
      </ul>}
      {pending && <p role="status">{ko ? "저장 중…" : "Saving…"}</p>}
    </DialogContent>
  </Dialog>
}
