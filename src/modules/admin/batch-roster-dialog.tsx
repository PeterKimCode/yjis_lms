"use client"

import { Sheet, X } from "lucide-react"
import { unstable_rethrow } from "next/navigation"
import { useRef, useState } from "react"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  batchLimits, batchStatusLabels, type BatchRosterInput, type BatchRosterOptions, type BatchRosterPreview,
} from "./batch-roster"
import { commitBatchRoster, loadBatchRosterOptions, previewBatchRoster } from "./batch-roster-actions"
import type { QuickClass, QuickStudent } from "./quick-enrollment-types"

type Review = Extract<BatchRosterPreview, { ok: true }>
type Props = {
  section: QuickClass
  selected: QuickStudent[]
  onEnrolled: (message: string, remaining: QuickStudent[]) => void
}

const selectStyle = "block mt-1 min-h-11 w-full min-w-0 rounded-lg border border-input bg-white px-2 font-normal"
const errors: Record<string, string> = {
  "Choose open classes with active instructors at the same school and campus.": "같은 학교와 캠퍼스에서 담당 교수가 있는 수업을 선택하세요.",
  "Select a smaller group or paste up to 100 students at a time.": "반으로 범위를 좁히거나 100명씩 나누어 붙여넣으세요.",
  "Choose an available grade or homeroom at this campus.": "해당 캠퍼스에서 학년이나 반을 선택하세요.",
  "Paste up to 100 students at once.": "한 번에 100명까지 붙여넣을 수 있습니다.",
  "Paste names and login IDs or student numbers.": "이름과 로그인 아이디 또는 학번 목록을 붙여넣으세요.",
  "Select up to 10 classes. Check the roster format and try again.": "최대 10개 수업을 선택하고 명단 형식을 확인해 주세요.",
  "The class or roster changed. Nothing was saved. Review the list again.": "수업이나 명단이 바뀌어 저장되지 않았습니다. 다시 검토해 주세요.",
}

export function BatchRosterDialog({ section, selected, onEnrolled }: Props) {
  const language = useWorkspaceLanguage()
  const ko = language === "ko"
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState<BatchRosterInput["source"]>("paste")
  const [options, setOptions] = useState<BatchRosterOptions>()
  const [text, setText] = useState("")
  const [create, setCreate] = useState(false)
  const [grade, setGrade] = useState("")
  const [room, setRoom] = useState("")
  const [sectionIds, setSections] = useState<string[]>([section.id])
  const [preview, setPreview] = useState<Review>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const title = useRef<HTMLHeadingElement>(null)
  const busy = useRef(false)
  const latest = useRef(0)
  const group = source === "group"
  const rooms = options?.homerooms.filter(item => !grade || !item.gradeId || item.gradeId === grade)
  const otherClasses = options?.classes.filter(c => !sectionIds.includes(c.id))
  const invalid = group ? !grade && !room : !text.trim()
  const loadError = ko ? "명단을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요." : "Could not load the roster. Check your connection and try again."
  const saveError = ko ? "저장 여부를 확인할 수 없습니다. 등록 명단을 확인한 뒤 다시 시도하세요." : "Could not confirm the save. Check Enrolled before trying again."
  const people = preview?.rows.filter(row => row.statuses.some(pair => pair.status === "ready")).length ?? 0
  const target = preview?.sections[0] ?? section

  async function getOptions() {
    const request = ++latest.current
    setError("")
    try {
      const result = await loadBatchRosterOptions(section.id)
      if (request !== latest.current) return
      if (!result || !result.classes.some(c => c.id === section.id)) {
        setError(ko ? "등록할 수 없는 수업입니다. 수업 목록을 새로고침하세요." : "This class is unavailable. Refresh Classes.")
      } else setOptions(result)
    } catch (cause) {
      unstable_rethrow(cause)
      if (request === latest.current) setError(loadError)
    }
  }

  function changeOpen(next: boolean) {
    if (busy.current) return
    latest.current++
    setPreview(undefined)
    setSource("paste")
    setGrade("")
    setRoom("")
    setOptions(undefined)
    setSections([section.id])
    setText(next ? selected.map(s => s.loginId ? [s.name, s.loginId, s.studentNumber].join("\t") : s.studentNumber).join("\n") : "")
    setCreate(false)
    setError("")
    setOpen(next)
    if (next) void getOptions()
  }

  function edit() {
    setPreview(undefined)
    setError("")
    requestAnimationFrame(() => title.current?.focus())
  }

  async function submit() {
    if (busy.current || !options || invalid) return
    const input: BatchRosterInput = group
      ? { sectionIds, source, gradeId: grade || undefined, homeroomId: room || undefined }
      : { sectionIds, source, text, createMissing: create }
    busy.current = true
    setPending(true)
    setError("")
    try {
      if (!preview) {
        const result = await previewBatchRoster(input)
        if (result.ok) setPreview(result)
        else setError(ko ? errors[result.message] ?? loadError : result.message)
        requestAnimationFrame(() => title.current?.focus())
        return
      }
      const result = await commitBatchRoster(input, preview.version)
      if (!result.ok) {
        setError(ko ? errors[result.message] ?? saveError : result.message)
        return
      }
      const first = preview.rows.filter(row => row.statuses[0].status === "ready")
      const remaining = selected.filter(s => !first.some(row =>
        (s.loginId && s.loginId === row.loginId) || (s.studentNumber && s.studentNumber === row.studentNumber)))
      const message = ko ? `수강 등록 ${result.count}건 완료${result.created ? ". 신규 학생 " + result.created + "명은 사용자 관리에서 본인 확인 후 비밀번호 설정 코드를 발급하세요." : ""}`
        : `${result.count} enrollment(s) saved.${result.created ? " Verify each of the " + result.created + " new students in Users and issue their password setup codes." : ""}`
      setOpen(false)
      setText("")
      setPreview(undefined)
      onEnrolled(message, remaining)
    } catch (cause) {
      unstable_rethrow(cause)
      setError(preview ? saveError : loadError)
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="whitespace-normal px-3 text-sm">
          <Sheet aria-hidden />{ko ? "학생 일괄 등록" : "Bulk enrollment"}
        </Button>
      </DialogTrigger>
      <DialogContent className="wrap-anywhere text-base sm:max-w-2xl" showCloseButton={!pending}
        onInteractOutside={event => { if (text || grade || room) event.preventDefault() }}>
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="focus:outline-none">
            {preview ? (ko ? "등록 전 확인" : "Review enrollment") : (ko ? "학생 일괄 등록" : "Bulk enrollment")}
          </DialogTitle>
          <DialogDescription>{target.organizationName} / {target.campusName}</DialogDescription>
        </DialogHeader>

        {preview ? (
          <>
            <div className="space-y-1 rounded-lg bg-[#FDF9F1] p-3">
              <p className="font-semibold">{ko ? `${people}명 등록 예정, 수강 ${preview.count}건`
                : `${people} student(s), ${preview.count} enrollment(s) to save`}</p>
              {preview.created > 0 && <p>{ko
                ? `신규 계정 ${preview.created}개를 만듭니다. 본인 확인 후 사용자 관리에서 비밀번호 설정 코드를 발급하세요.`
                : `${preview.created} new account(s). Verify identity and issue a password setup code in Users for each.`}</p>}
              <p className="text-sm">{ko ? "‘등록 가능’만 저장합니다. 정원은 아래 순서대로 배정합니다."
                : "Only Ready entries are saved. Seats are allocated in the order shown."}</p>
            </div>
            {preview.rows.length ? (
              <ol aria-label={ko ? "학생별 등록 상태" : "Enrollment by student"} tabIndex={0}
                className="max-h-[42dvh] divide-y overflow-y-auto overscroll-contain border-y">
                {preview.rows.map(row => (
                  <li key={row.line} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[2fr_3fr] sm:gap-4">
                    <div className="min-w-0">
                      <strong className="font-semibold">{row.name || (ko ? `${row.line}번째 줄` : `Row ${row.line}`)}</strong>
                      {row.create && <span className="ml-2 text-sm font-medium text-primary">{ko ? "신규 계정" : "New account"}</span>}
                      <p className="text-sm text-muted-foreground">{[row.loginId, row.studentNumber].filter(Boolean).join(" / ")}</p>
                    </div>
                    <ul className="min-w-0 space-y-2">
                      {row.statuses.map(({ sectionId, status }, index) => {
                        const c = preview.sections[index]
                        return <li key={sectionId} className="flex flex-wrap items-start justify-between gap-1 text-sm">
                          <div className="min-w-0 flex-1 basis-32">
                            <p>{c.name}</p>
                            <p className="text-muted-foreground">{[c.department, c.term, c.instructor].filter(Boolean).join(" / ")}</p>
                          </div>
                          <strong className={status === "ready" ? "font-semibold text-emerald-800" : "font-medium text-amber-900"}>
                            {batchStatusLabels[status][language]}
                          </strong>
                        </li>
                      })}
                    </ul>
                  </li>
                ))}
              </ol>
            ) : <p role="status">{ko ? "선택한 학년이나 반에 등록할 학생이 없습니다." : "No students in this group."}</p>}
          </>
        ) : !options ? !error && <p role="status">{ko ? "수업을 불러오는 중…" : "Loading classes…"}</p> : (
          <fieldset className="grid min-w-0 gap-4" disabled={pending}>
            <div className="min-w-0">
              <p className="font-semibold">{section.name}</p>
              <p className="text-sm text-muted-foreground">{[section.department, section.term, section.instructor].filter(Boolean).join(" / ")}</p>
              {sectionIds.slice(1).map(id => {
                const item = options.classes.find(c => c.id === id)
                return item && <div key={id} className="mt-2 flex items-center justify-between gap-2 border-t">
                  <p className="min-w-0">{[item.name, item.department, item.term, item.instructor].filter(Boolean).join(" / ")}</p>
                  <Button type="button" aria-label={(ko ? "수업 제외 " : "Remove class ") + item.name}
                    variant="ghost" size="icon-lg" onClick={() => setSections(sectionIds.filter(value => value !== id))}>
                    <X aria-hidden />
                  </Button>
                </div>
              })}
              {!!otherClasses?.length && sectionIds.length < batchLimits.sections && (
                <select aria-label={ko ? "수업 추가" : "Add another class"} className={selectStyle} value=""
                  onChange={event => { if (event.target.value) setSections([...sectionIds, event.target.value]) }}>
                  <option value="">{ko ? "다른 수업도 함께 등록하기 (선택)" : "Add another class (optional)"}</option>
                  {otherClasses.map(item => <option key={item.id} value={item.id}>
                    {[item.name, item.department, item.term, item.instructor].filter(Boolean).join(" / ")}
                  </option>)}
                </select>
              )}
            </div>
            <div role="group" aria-label={ko ? "명단 선택 방법" : "Roster source"} className="flex flex-wrap gap-x-4 border-b">
              {(["paste", "group"] as const).map(value => (
                <button key={value} type="button" aria-pressed={source === value}
                  onClick={() => { setSource(value); setError("") }}
                  className="min-h-11 cursor-pointer border-b-[3px] border-transparent py-2 font-medium aria-pressed:border-primary aria-pressed:text-primary">
                  {value === "paste" ? (ko ? "엑셀 붙여넣기" : "Paste from Excel") : (ko ? "학년과 반으로 선택" : "Grade or homeroom")}
                </button>
              ))}
            </div>
            {group ? (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <label className="min-w-0 font-medium">{ko ? "학년" : "Grade"}
                  <select className={selectStyle} value={grade} onChange={e => { setGrade(e.target.value); setRoom("") }}>
                    <option value="">{ko ? "학년 선택" : "Choose a grade"}</option>
                    {options.grades.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className="min-w-0 font-medium">{ko ? "반" : "Homeroom"}
                  <select className={selectStyle} value={room} onChange={e => setRoom(e.target.value)}>
                    <option value="">{grade ? (ko ? "전체 반" : "All homerooms") : (ko ? "반 선택" : "Choose a homeroom")}</option>
                    {rooms?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                {!options.grades.length && !rooms?.length && <p className="sm:col-span-2">
                  {ko ? "등록된 학년이나 반이 없습니다. 엑셀에서 붙여넣어 주세요." : "No grades or homerooms. Paste a list instead."}
                </p>}
              </div>
            ) : (
              <>
                <label className="grid min-w-0 gap-2 font-medium">
                  {ko ? "이름, 로그인 아이디, 학번(선택) 순으로 붙여넣기" : "Paste name, login ID and optional student number"}
                  <Textarea rows={4} autoComplete="off" spellCheck={false} value={text} onChange={event => setText(event.target.value)}
                    className="max-h-52 min-h-28 font-normal md:text-base" aria-describedby="batch-format"
                    placeholder={ko ? "김학생    student01    2026001" : "Name    Login ID    Student number"} />
                </label>
                <p id="batch-format" className="-mt-2 text-sm text-muted-foreground">{ko
                  ? "탭으로 구분하세요. 기존 학생은 학번만 한 줄에 하나씩 입력해도 됩니다. 최대 100명."
                  : "Use tabs between columns or one existing student number per line. Up to 100 students."}</p>
                <label className="flex min-h-11 items-center gap-3">
                  <Switch checked={create} onChange={event => setCreate(event.target.checked)} />
                  {ko ? "신규 학생 계정도 만들기" : "Create accounts for new students"}
                </label>
              </>
            )}
          </fieldset>
        )}
        {error && <p role="alert" className="font-medium text-red-800">{error}</p>}
        <DialogFooter className="flex-wrap bg-white">
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={pending}>{ko ? "취소" : "Cancel"}</Button>
          </DialogClose>
          {preview && <Button type="button" variant="outline" disabled={pending} onClick={edit}>{ko ? "명단 수정" : "Edit list"}</Button>}
          {!options && error && <Button type="button" onClick={getOptions}>{ko ? "다시 시도" : "Retry"}</Button>}
          {options && <Button type="button" className="whitespace-normal" onClick={submit}
            disabled={pending || invalid || !!preview && (!preview.count || !!error)}>
            {pending ? (ko ? "처리 중…" : "Working…") : preview
              ? (ko ? `${people}명 등록` : `Enroll ${people} ${people === 1 ? "student" : "students"}`)
              : (ko ? "등록 전 확인" : "Preview enrollment")}
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
