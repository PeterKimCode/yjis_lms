"use client"

import { useState, useTransition, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { koreanStatus } from "./status-display"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { confirmSchoolAbsences, resetCampusAttendanceSchedule, reviseSchoolAttendance, saveSchoolAttendanceSchedule } from "./school-actions"
import type { SchoolScope } from "./school-data"
import { dailyLabels, dailyStatuses, minuteLabel, type DailyStatus, type SchoolSchedule } from "./school-rules"

function schoolError(message: string) {
  if (message.includes("closure dates")) return "휴교일은 YYYY-MM-DD 형식으로 200개까지 입력할 수 있습니다."
  if (message.includes("at least one")) return "등교 요일을 하나 이상 선택하세요."
  if (message.includes("Opening")) return "시작 시각은 지각 기준보다 늦을 수 없고 마감 시각은 그 이후여야 합니다."
  if (message.includes("another staff") || message.includes("different date")) return "출석 명단이 변경되었습니다. 새로고침 후 다시 확인하세요."
  if (message.includes("reason")) return "상태를 선택하고 사유를 500자 이내로 입력하세요."
  if (message.includes("absences")) return "출석 시간이 끝나면 결석 처리할 수 있습니다."
  if (message.includes("scheduled")) return "오늘은 이 학생의 등교 출석 일정이 없습니다."
  return "선택된 학교와 캠퍼스, 담당 학생 및 관리 권한을 확인하세요."
}

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const selectClass = "h-10 min-w-0 rounded-md border bg-white px-2 text-sm"

function useSchoolAction() {
  const ko = useWorkspaceLanguage() === "ko"
  const router = useRouter()
  const [pending, start] = useTransition()
  const [message, setMessage] = useState("")
  function run(action: () => Promise<{ error?: string; count?: number }>, success = ko ? "저장했습니다." : "Saved.") {
    start(async () => {
      try {
        const result = await action()
        if (result.error) {
          setMessage(ko ? schoolError(result.error) : result.error)
          return
        }
        setMessage(result.count === undefined ? success : ko ? `${result.count}명 결석 처리 완료` : `${result.count} absences confirmed.`)
        router.refresh()
      } catch {
        setMessage(ko ? "저장 결과를 확인하지 못했습니다. 새로고침하여 결과를 확인한 뒤 다시 시도하세요." : "Could not save. Refresh the page to check the latest result and try again.")
      }
    })
  }
  return { ko, pending, message, run }
}

export function SchoolScheduleForm({ scope, schedule, hasOverride }: {
  scope: SchoolScope
  schedule: SchoolSchedule | null
  hasOverride: boolean
}) {
  const [weekdays, setWeekdays] = useState(schedule?.weekdays ?? [1, 2, 3, 4, 5])
  const { ko, pending, message, run } = useSchoolAction()

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    run(() => saveSchoolAttendanceSchedule(scope, form))
  }

  return (
    <form onSubmit={save} className="space-y-4 rounded-lg border bg-white p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { name: "opens", label: ko ? "출석 시작" : "Opens at", fallback: 420, value: schedule?.opensMinute },
          { name: "late", label: ko ? "지각 기준" : "Late from", fallback: 480, value: schedule?.lateMinute },
          { name: "closes", label: ko ? "출석 마감" : "Closes at", fallback: 540, value: schedule?.closesMinute },
        ].map(({ name, label, fallback, value }) => (
          <label key={name} className="grid min-w-0 gap-1 text-sm font-medium">{label}
            <Input type="time" name={name} defaultValue={minuteLabel(value ?? fallback)} required className="min-w-0 bg-white" />
          </label>
        ))}
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{ko ? "등교 요일" : "School days"}</legend>
        <div className="flex flex-wrap gap-3">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <div key={day}>
              <label className="flex min-h-10 items-center gap-2 rounded-md border px-2 text-sm">
                <Switch checked={weekdays.includes(day)} onChange={(event) => {
                  const checked = event.currentTarget.checked
                  setWeekdays((current) => checked ? [...current, day] : current.filter((value) => value !== day))
                }} />
                {ko ? "일월화수목금토"[day] : dayNames[day]}
              </label>
              {weekdays.includes(day) ? <input type="hidden" name="weekday" value={day} /> : null}
            </div>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1 text-sm font-medium">{ko ? "휴교일" : "School closure dates"}
        <Textarea name="closedDates" defaultValue={schedule?.closedDates.join("\n") ?? ""} placeholder={ko ? "YYYY-MM-DD 형식으로 한 줄에 하루씩 입력" : "YYYY-MM-DD, one date per line"} maxLength={3000} className="bg-white" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>{ko ? "일정 저장" : "Save schedule"}</Button>
        {scope.campusId && hasOverride ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => resetCampusAttendanceSchedule(scope))}>{ko ? "학교 공통 일정 사용" : "Use school schedule"}</Button>
        ) : null}
      </div>
      {pending || message ? <p className="text-sm" role="status">{pending ? (ko ? "저장 중…" : "Saving…") : message}</p> : null}
    </form>
  )
}

export function DailyAttendanceEdit({ scope, schoolDate, studentId, studentName, status, note, canConfirmAbsence }: {
  scope: SchoolScope
  schoolDate: string
  studentId: string
  studentName: string
  status: DailyStatus | "PENDING"
  note: string | null
  canConfirmAbsence: boolean
}) {
  const { ko, pending, message, run } = useSchoolAction()
  const [editing, setEditing] = useState(false)
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    run(() => reviseSchoolAttendance(scope, {
      schoolDate, studentId, expectedStatus: status, expectedNote: note,
      status: String(data.get("status")) as DailyStatus | "PENDING", note: String(data.get("note") ?? ""),
    }))
  }
  if (!editing) return <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
    {status === "PENDING" ? (ko ? "직접 기록" : "Record manually") : (ko ? "출석 정정" : "Correct attendance")}
  </Button>
  return (
    <form onSubmit={save} className="space-y-2" aria-label={ko ? `${studentName} 등교 출석 변경` : `Edit school attendance for ${studentName}`}>
      <label className="grid gap-1 text-sm">{ko ? "상태" : "Status"}
        <select className={selectClass} name="status" defaultValue={status}>
          {(["PENDING", ...dailyStatuses] as const).filter((value) => value !== "ABSENT" || canConfirmAbsence || status === "ABSENT")
            .map((value) => <option key={value} value={value}>{ko ? koreanStatus[value] : dailyLabels[value]}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">{ko ? "사유" : "Reason"}
        <Input name="note" required maxLength={500} className="bg-white" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} type="submit">{ko ? "출석 저장" : "Save attendance"}</Button>
        <Button size="sm" disabled={pending} type="button" variant="outline" onClick={() => setEditing(false)}>{ko ? "취소" : "Cancel"}</Button>
      </div>
      {pending || message ? <p className="text-sm" role="status">{pending ? (ko ? "저장 중…" : "Saving…") : message}</p> : null}
    </form>
  )
}

export function DailyAbsenceReview({ scope, schoolDate, studentIds }: { scope: SchoolScope; schoolDate: string; studentIds: string[] }) {
  const [confirm, setConfirm] = useState(false)
  const { ko, pending, message, run } = useSchoolAction()
  if (!studentIds.length && !message) return null
  return (
    <div className="space-y-2">
      {studentIds.length ? confirm ? (
        <>
          <p className="text-sm">{ko ? `이 페이지의 미확인 학생 ${studentIds.length}명을 결석 처리하고 연결된 학부모에게 알릴까요?` : `Confirm ${studentIds.length} unconfirmed students on this page as absent and notify linked parents?`}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => run(() => confirmSchoolAbsences(scope, schoolDate, studentIds))}>{ko ? "결석 확정 및 알림" : "Confirm and notify"}</Button>
            <Button disabled={pending} variant="outline" onClick={() => setConfirm(false)}>{ko ? "취소" : "Cancel"}</Button>
          </div>
        </>
      ) : <Button variant="outline" onClick={() => setConfirm(true)}>{ko ? `이 페이지의 미확인 학생 ${studentIds.length}명 검토` : `Review ${studentIds.length} unconfirmed on this page`}</Button> : null}
      {pending || message ? <p className="text-sm" role="status">{pending ? (ko ? "저장 중…" : "Saving…") : message}</p> : null}
    </div>
  )
}
