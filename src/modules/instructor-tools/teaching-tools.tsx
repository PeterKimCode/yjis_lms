"use client"

import { useRef, useState } from "react"
import { useRouter, unstable_rethrow } from "next/navigation"
import { Bell, BookCopy, Download, FileSpreadsheet, Files, Settings2 } from "lucide-react"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { confirmTeachingAction, exportGradeSheet, getTeachingTools, reviewTeachingAction } from "./actions"
import type { TeachingInput, TeachingOptions, TeachingReview, ToolItem } from "./types"
import { toolMessage } from "./messages"

type Mode = TeachingInput["kind"]
const field = "mt-1 block w-full min-w-0 max-w-full rounded-lg border border-input bg-white px-2 py-2 text-base font-normal"
const control = "h-auto min-h-11 max-w-full gap-2 whitespace-normal"
const tools = [
  ["copy", "Copy lessons and assessments", "강의 및 시험 복사", BookCopy],
  ["assignments", "Copy and publish assignments", "과제 복사 및 공개", Files],
  ["reminder", "Send reminders", "미완료 학생 알림", Bell],
  ["grades", "Grade spreadsheet", "성적 가져오기 및 내보내기", FileSpreadsheet],
] as const

export function TeachingTools({ classSectionId }: { classSectionId: string }) {
  const ko = useWorkspaceLanguage() === "ko"
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<TeachingOptions>()
  const [mode, setMode] = useState<Mode>()
  const [targetId, setTarget] = useState("")
  const [lessons, setLessons] = useState<string[]>([])
  const [quizzes, setQuizzes] = useState<string[]>([])
  const [assignments, setAssignments] = useState<string[]>([])
  const [deadlines, setDeadlines] = useState<Record<string, string>>({})
  const [reminder, setReminder] = useState("")
  const [sheet, setSheet] = useState("")
  const [check, setCheck] = useState<{ input: TeachingInput; review: TeachingReview }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const working = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLParagraphElement>(null)
  const name = ko ? "수업 도구" : "Teaching tools"
  const pair = (en: string, korean: string) => ko ? korean : en
  const titles = {
    copy: pair("Copy drafts", "초안으로 복사"),
    assignments: pair("Publish assignments now", "지금 과제 공개"),
    reminder: pair("Send reminders", "알림 보내기"),
    grades: pair("Save draft grades", "성적 초안 저장"),
  }
  const goTop = () => requestAnimationFrame(() => {
    heading.current?.focus()
    heading.current?.scrollIntoView({ block: "nearest" })
  })
  const fail = (message: string) => {
    setError(message)
    requestAnimationFrame(() => feedback.current?.focus())
  }

  async function run(action: () => Promise<void>) {
    if (working.current) return
    working.current = true
    setBusy(true)
    setError("")
    try {
      await action()
    } catch (cause) {
      unstable_rethrow(cause)
      fail(pair("Connection lost. Check the class before retrying.", "연결이 끊겼습니다. 수업에 반영됐는지 확인 후 재시도하세요."))
    } finally {
      setBusy(false)
      working.current = false
    }
  }

  function reset() {
    if (!success && (sheet.trim() || assignments.length || lessons.length || quizzes.length) &&
        !window.confirm(pair("Discard unsaved selections and scores?", "저장하지 않은 선택과 점수 입력을 버릴까요?"))) return false
    setMode(undefined)
    setCheck(undefined)
    setTarget("")
    setLessons([])
    setQuizzes([])
    setAssignments([])
    setDeadlines({})
    setSheet("")
    setReminder("")
    setSuccess("")
    setError("")
    return true
  }

  function show(value: boolean) {
    if (working.current || !reset()) return
    setOpen(value)
    setOptions(undefined)
    if (value) void run(async () => {
      const result = await getTeachingTools(classSectionId)
      if (result.ok) setOptions(result.options)
      else fail(toolMessage(result.message, ko))
    })
  }

  async function download() {
    const result = await exportGradeSheet(classSectionId)
    if (!result.ok) return fail(toolMessage(result.message, ko))
    const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `grades-${classSectionId}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  function input(): TeachingInput | undefined {
    if (mode === "copy" && targetId && lessons.length + quizzes.length) {
      return { kind: mode, classSectionId, targetId, lessonIds: lessons, quizIds: quizzes }
    }
    if (mode === "assignments" && targetId && assignments.length) {
      return { kind: mode, classSectionId, targetId, publish: true,
        assignments: assignments.map(id => ({ id, dueAt: deadlines[id] ?? "" })) }
    }
    if (mode === "grades" && sheet.trim()) return { kind: mode, classSectionId, sheet }
    if (mode === "reminder" && reminder) {
      const [type, itemId] = reminder.split(":")
      return { kind: mode, classSectionId, itemType: type === "lesson" ? "lesson" : "assignment", itemId }
    }
  }

  async function review() {
    const value = input()
    if (!value) return
    const result = await reviewTeachingAction(value)
    if (!result.ok) return fail(toolMessage(result.message, ko))
    setCheck({ input: value, review: result })
    goTop()
  }

  async function confirm() {
    if (!check || !mode) return
    const result = await confirmTeachingAction(check.input, check.review.reviewKey)
    if (!result.ok) {
      setCheck(undefined)
      fail(toolMessage(result.message, ko))
      return
    }
    const saved = { copy: "초안을 복사했습니다.", assignments: "과제를 공개했습니다.", reminder: "알림을 보냈습니다.", grades: "성적 초안을 저장했습니다." }
    setSuccess(ko ? saved[mode] : result.message)
    setCheck(undefined)
    setSheet("")
    goTop()
    router.refresh()
  }

  function choose(label: string, items: ToolItem[], selected: string[], update: (ids: string[]) => void, dates = false) {
    return <fieldset className="grid min-w-0 divide-y">
      <legend className="mb-2 font-semibold">{label} ({selected.length} / {items.length})</legend>
      {!items.length && <p className="text-muted-foreground">{pair("No items available.", "선택할 항목이 없습니다.")}</p>}
      {items.map(({ id, title }) => <div key={id}>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
          <Switch checked={selected.includes(id)} disabled={selected.length >= 100 && !selected.includes(id)}
            onChange={event => update(event.target.checked ? [...selected, id] : selected.filter(key => key !== id))} />
          {title}
        </label>
        {dates && selected.includes(id) && <label className="mb-3 block text-sm">
          {pair("New deadline (optional)", "새 마감일 (선택)")}
          <input className={field} type="datetime-local" aria-label={title + " " + pair("deadline", "마감일")}
            value={deadlines[id] ?? ""} onChange={e => setDeadlines({ ...deadlines, [id]: e.target.value })} />
        </label>}
      </div>)}
    </fieldset>
  }

  const active = tools.find(item => item[0] === mode)
  const canCopy = !!options?.destinations.length
  return <Dialog open={open} onOpenChange={show}>
    <DialogTrigger asChild>
      <Button type="button" variant="outline" className={control}><Settings2 aria-hidden />{name}</Button>
    </DialogTrigger>
    <DialogContent showCloseButton={!busy} className="gap-5 wrap-anywhere text-base sm:max-w-xl">
      <DialogHeader>
        <DialogTitle ref={heading} tabIndex={-1}>{active ? pair(active[1], active[2]) : name}</DialogTitle>
        <DialogDescription>{options?.className || pair("Choose a tool for your class.", "이 수업에서 사용할 도구를 선택하세요.")}</DialogDescription>
      </DialogHeader>

      {success ? <p role="status" className="text-emerald-800">{success}</p> : check ?
        <div className="grid min-w-0 gap-3">
          <p className="font-semibold">{ko ? check.review.summaryKo : check.review.summary}</p>
          <ul className="divide-y border-y">
            {(ko && check.review.detailsKo || check.review.details).map((row, index) =>
              <li key={index} className="py-2">{row}</li>)}
          </ul>
        </div> : options && <fieldset disabled={busy} className="grid min-w-0 gap-4">
          {!mode && tools.map(([key, en, korean, Icon]) =>
            <Button key={key} type="button" variant="outline" className={control + " justify-start text-left text-base"}
              onClick={() => { setMode(key); setError(""); goTop() }}><Icon aria-hidden />{pair(en, korean)}</Button>)}
          {(mode === "copy" || mode === "assignments") && (canCopy ?
            <label className="block font-medium">{pair("Copy to", "복사할 대상 수업")}
              <select className={field} value={targetId} onChange={e => setTarget(e.target.value)}>
                <option value="">{pair("Select another class", "다른 수업 선택")}</option>
                {options.destinations.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </label> : <p>{pair("No other classes you teach at this school and campus are open.",
              "이 학교와 캠퍼스에 복사할 수 있는 다른 담당 수업이 없습니다.")}</p>)}
          {mode === "copy" && canCopy && <>
            <p>{pair("Copies unpublished drafts without dates or grades. Assignments are copied separately.",
              "강의와 시험을 일정과 성적 없이 초안으로 복사합니다. 과제는 별도로 복사하세요.")}</p>
            {choose(pair("Lessons", "강의"), options.lessons, lessons, setLessons)}
            {choose(pair("Exams and quizzes", "시험과 퀴즈"), options.quizzes, quizzes, setQuizzes)}
          </>}
          {mode === "assignments" && canCopy && <>
            <p>{pair("After confirmation, students will see the assignments immediately. Blank dates mean no deadline. Use school time.",
              "최종 확인하면 학생에게 과제가 바로 공개됩니다. 마감일은 학교 시간으로 입력하세요. 비우면 마감이 없습니다.")}</p>
            {choose(pair("Assignments", "과제"), options.assignments, assignments, setAssignments, true)}
          </>}
          {mode === "reminder" && <>
            <label>{pair("Lesson or assignment", "강의 또는 과제")}
              <select className={field} value={reminder} onChange={e => setReminder(e.target.value)}>
                <option value="">{pair("Choose an item", "항목 선택")}</option>
                {options.lessons.filter(item => item.canRemind).map(item =>
                  <option key={item.id} value={"lesson:" + item.id}>{pair("Lesson", "강의")} / {item.title}</option>)}
                {options.assignments.filter(item => item.canRemind).map(item =>
                  <option key={item.id} value={"assignment:" + item.id}>{pair("Assignment", "과제")} / {item.title}</option>)}
              </select>
            </label>
            <p>{pair("Check the recipients before sending. Completed work and students already reminded today are excluded.",
              "공개된 강의와 제출 가능한 과제만 표시합니다. 완료했거나 오늘 이미 알림을 받은 학생은 제외됩니다.")}</p>
          </>}
          {mode === "grades" && <>
            <Button type="button" variant="outline" className={control} onClick={() => void run(download)}>
              <Download aria-hidden />{pair("Download grades (CSV)", "성적표 양식 받기 (CSV)")}
            </Button>
            <p>{pair("Edit only Score (0–100) in Excel. Paste the rows here or select the UTF-8 CSV. Empty cells keep existing grades.",
              "엑셀에서 Score 열만 수정한 후 전체 행을 붙여넣거나 CSV(UTF-8)를 선택하세요. 점수는 0~100, 빈칸은 기존 성적을 유지합니다.")}</p>
            <label>{pair("Upload CSV", "CSV 선택")}
              <input className={field} type="file" accept=".csv,text/csv" onChange={event => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (file) void run(async () => {
                  if (file.size > 500_000) return fail(pair("Use a CSV up to 500 KB.", "500KB 이하의 CSV를 선택하세요."))
                  setSheet(await file.text())
                })
              }} />
            </label>
            <label>{pair("Paste Excel rows", "엑셀 내용 붙여넣기")}
              <textarea rows={6} className={field} value={sheet} maxLength={500_000}
                onChange={e => setSheet(e.target.value)} spellCheck={false} autoComplete="off" />
            </label>
          </>}
        </fieldset>}
      {busy && <p role="status">{pair("Working…", "처리 중…")}</p>}
      {error && <p role="alert" className="text-red-800" tabIndex={-1} ref={feedback}>{error}</p>}
      <DialogFooter>
        {!options && !busy && <Button type="button" className={control} onClick={() => show(true)}>{pair("Retry", "다시 시도")}</Button>}
        <Button type="button" className={control} variant="outline" disabled={busy} onClick={() => {
          if (!mode || success) return show(false)
          if (check) setCheck(undefined)
          else if (!reset()) return
          setError("")
          goTop()
        }}>{mode && !success ? pair("Back", "뒤로") : pair("Close", "닫기")}</Button>
        {mode && !success && <Button type="button" className={control} disabled={busy || !input()}
          onClick={() => void run(check ? confirm : review)}>{check ? titles[mode] : pair("Review", "검토하기")}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
