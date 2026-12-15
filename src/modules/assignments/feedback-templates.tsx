"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"

const control = "h-auto min-h-11 max-w-full whitespace-normal"
const limit = 30
const maxLength = 1000

export function FeedbackTemplates({ userId, disabled, onInsert }: {
  userId: string
  disabled: boolean
  onInsert: (item: string) => void
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const key = "lms:feedback-templates:v1:" + userId
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<string[]>([])
  const [draft, setDraft] = useState("")
  const [error, setError] = useState("")
  const [saved, setSaved] = useState(false)
  const name = ko ? "자주 쓰는 피드백" : "Feedback templates"

  // Store only reusable wording that the instructor explicitly adds. Never
  // persist the submission, score or contents of the grading form.
  function update(change?: (list: string[]) => string[]) {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(key) || "[]")
      if (!Array.isArray(stored) || !stored.every(item => typeof item === "string" && item.length <= maxLength)) {
        throw new Error("Invalid templates")
      }
      const next = change ? change(stored) : stored
      if (next.length > limit) {
        setError(ko ? "문구는 30개까지 저장할 수 있습니다." : "You can save up to 30 templates.")
        return false
      }
      if (change) localStorage.setItem(key, JSON.stringify(next))
      setItems(next)
      setError("")
      setSaved(Boolean(change))
      return true
    } catch {
      setError(ko ? "이 브라우저에서 문구를 불러오거나 저장할 수 없습니다." : "Cannot read or save templates in this browser.")
      return false
    }
  }

  function toggle(value: boolean) {
    if (value) {
      setItems([])
      update()
    } else if (draft.trim() && !window.confirm(ko ? "작성하던 새 문구를 버릴까요?" : "Discard your new template?")) {
      return false
    }
    setDraft("")
    setSaved(false)
    setOpen(value)
    return true
  }

  function insert(item: string) {
    if (!disabled && toggle(false)) onInsert(item)
  }

  return <Dialog open={open} onOpenChange={toggle}>
    <DialogTrigger asChild>
      <Button type="button" variant="outline" className={control} disabled={disabled}>{name}</Button>
    </DialogTrigger>
    <DialogContent className="wrap-anywhere">
      <DialogHeader>
        <DialogTitle>{name}</DialogTitle>
        <DialogDescription>{ko
          ? "이 브라우저에서 이 계정으로만 사용합니다. 학생의 개인정보는 넣지 마세요."
          : "Saved for your account in this browser. Leave out personal details."}</DialogDescription>
      </DialogHeader>
      <div className="divide-y">
        {items.map(item => <div key={item} className="grid gap-2 py-2">
          <p className="whitespace-pre-wrap text-base">{item}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className={control} onClick={() => insert(item)}>{ko ? "입력란에 추가" : "Insert feedback"}</Button>
            <Button type="button" variant="outline" className={control + " text-red-800"} onClick={() => {
              if (window.confirm(ko ? "이 문구를 삭제할까요?" : "Delete this template?")) update(list => list.filter(text => text !== item))
            }}>{ko ? "문구 삭제" : "Delete template"}</Button>
          </div>
        </div>)}
      </div>
      <label className="grid gap-2 text-base font-medium">
        {ko ? "새 피드백 문구" : "New feedback template"}
        <Textarea maxLength={maxLength} value={draft} onChange={event => {
          event.stopPropagation()
          setDraft(event.target.value)
          setSaved(false)
        }} />
      </label>
      <Button type="button" variant="outline" className={control}
        disabled={!draft.trim() || items.includes(draft.trim())} onClick={() => {
          if (update(list => Array.from(new Set([draft.trim(), ...list])))) setDraft("")
        }}>{ko ? "문구 저장" : "Save template"}</Button>
      {error ? <p className="text-red-800" role="alert">{error}</p>
        : saved && <p className="text-emerald-800" role="status">{ko ? "문구 목록을 저장했습니다." : "Templates saved."}</p>}
    </DialogContent>
  </Dialog>
}
