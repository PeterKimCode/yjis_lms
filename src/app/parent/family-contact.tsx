"use client"

import { createContext, useContext, useRef, useState, type ReactNode } from "react"
import { ActionFeedback } from "@/components/action-feedback"
import { Button } from "@/components/ui/button"
import { useActionForm } from "@/components/use-action-form"
import { startConversation } from "@/modules/messages/actions"
import { initialMessageActionState, MESSAGE_BODY_MAX_LENGTH } from "@/modules/messages/types"

type Teacher = { classId: string; className: string; id: string; name: string }
const teacherKey = (teacher: Teacher) => `${teacher.classId}:${teacher.id}`
const ContactContext = createContext<(classId: string, subject: string) => void>(() => {})

export function AskTeacher({ classId, subject, ko }: { classId: string; subject: string; ko: boolean }) {
  const ask = useContext(ContactContext)
  return (
    <button type="button" className="min-h-11 text-sm font-semibold text-primary underline underline-offset-4"
      aria-label={ko ? `${subject} 교사 문의` : `Ask teacher about ${subject}`} onClick={() => ask(classId, subject)}>
      {ko ? "교사 문의" : "Ask teacher"}
    </button>
  )
}

export function FamilyContact({
  studentId, studentName, teachers, preferredClass, children, ko,
}: {
  ko: boolean
  studentId: string
  studentName: string
  teachers: Teacher[]
  preferredClass?: string
  children: ReactNode
}) {
  const [key, setKey] = useState(() => {
    const teacher = preferredClass ? teachers.find(item => item.classId === preferredClass) : teachers[0]
    return teacher ? teacherKey(teacher) : ""
  })
  const [body, setBody] = useState("")
  const text = useRef<HTMLTextAreaElement>(null)
  const { state, pending, onSubmit, clearFeedback } = useActionForm(startConversation, initialMessageActionState, {
    failureMessage: ko ? "전송 여부를 확인할 수 없습니다. 다시 보내기 전에 메시지함을 확인하세요. 작성한 내용은 남아 있습니다." : "Delivery could not be confirmed. Check Messages before retrying. Your text is still here.",
  })
  const recipient = teachers.find(item => teacherKey(item) === key)
  function ask(classId: string, subject: string) {
    if (pending) return
    const choice = teachers.findIndex(teacher => teacher.classId === classId)
    if (choice < 0) return
    if (body.trim() && recipient?.classId !== classId) {
      if (!window.confirm(ko ? "수업을 변경하고 작성 중인 메시지를 바꿀까요?" : "Change class and replace the unsent message?")) return
    }
    if (!body.trim() || recipient?.classId !== classId) {
      setBody(ko ? `${studentName} 학생의 ${subject} 관련 문의입니다.\n` : `Regarding ${studentName} — ${subject}\n`)
      if (recipient?.classId !== classId) setKey(teacherKey(teachers[choice]))
    }
    clearFeedback()
    requestAnimationFrame(() => {
      text.current?.focus({ preventScroll: true })
      text.current?.scrollIntoView({ block: "center" })
    })
  }
  return (
    <ContactContext.Provider value={ask}>
      {children}
      <section id="contact-teacher" className="scroll-mt-24 space-y-3">
        <h2 className="border-b pb-2 text-xl font-semibold">{ko ? "교사 문의" : "Contact teacher"}</h2>
        {teachers.length > 0 ? (
          <form className="grid min-w-0 gap-3 @min-[42rem]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @min-[42rem]:gap-x-6" method="post" onSubmit={event => {
            event.preventDefault()
            if (recipient && !pending && window.confirm(ko ? `${recipient.className} 수업의 ${recipient.name} 선생님께 보낼까요?` : `Send this message to ${recipient.name} for ${recipient.className}?`)) {
              void onSubmit(event)
            }
          }}>
            <input name="mode" type="hidden" value="PARENT_TEACHER" />
            <input name="studentId" type="hidden" value={studentId} />
            <input name="classSectionId" type="hidden" value={recipient?.classId ?? ""} />
            <input name="recipientUserId" type="hidden" value={recipient?.id ?? ""} />
            <div className="min-w-0 space-y-2">
              {(teachers.length > 1 || !recipient) && (
                <label className="grid min-w-0 grid-cols-1 gap-1 font-medium">
                  {ko ? "수업 및 담당 교사" : "Class and teacher"}
                  <select className="min-h-11 min-w-0 w-full rounded-md border border-input bg-white px-3 font-normal"
                    value={recipient ? key : ""} disabled={pending} required onChange={event => {
                      const next = teachers.find(item => teacherKey(item) === event.target.value)
                      if (!next) return
                      if (next.classId !== recipient?.classId && body.trim()) {
                        if (!window.confirm(ko ? "수업을 변경하고 작성 중인 메시지를 지울까요?" : "Change class and clear the unsent message?")) return
                        setBody("")
                      }
                      setKey(teacherKey(next))
                      clearFeedback()
                    }}>
                    {!recipient && <option value="">{ko ? "다른 수업 선택" : "Choose a different class"}</option>}
                    {teachers.map(teacher => <option key={teacherKey(teacher)} value={teacherKey(teacher)}>{teacher.className} — {teacher.name}</option>)}
                  </select>
                </label>
              )}
              <p className="text-sm text-muted-foreground wrap-anywhere" role="status">
                {recipient ? <>
                  <span className="block">{ko ? "학생" : "Student"} · {studentName}</span>
                  <span className="block font-semibold text-foreground">{recipient.className} — {recipient.name}</span>
                </> : ko ? "선택한 수업에 문의할 교사가 없습니다." : "No teacher is available for the selected class."}
              </p>
            </div>
            <label className="grid gap-1 font-medium">
              {ko ? "메시지" : "Message"}
              <textarea ref={text} className="min-h-24 scroll-mb-28 rounded-md border border-input p-3 text-base font-normal"
                name="body" rows={3} placeholder={ko ? `${studentName} 학생에 대한 문의를 입력하세요` : `Write about ${studentName}`} maxLength={MESSAGE_BODY_MAX_LENGTH}
                value={body} readOnly={pending} required onChange={event => { setBody(event.target.value); clearFeedback() }} />
            </label>
            <div className="flex flex-wrap items-center justify-end gap-2 @min-[42rem]:col-span-2">
              <ActionFeedback state={state} />
              <Button className="min-h-11 w-full text-base sm:w-auto" type="submit" disabled={!recipient || pending || !body.trim()}>
                {pending ? (ko ? "보내는 중…" : "Sending…") : (ko ? "메시지 보내기" : "Send message")}
              </Button>
            </div>
          </form>
        ) : <p className="text-muted-foreground">{ko ? "현재 수강 중인 수업에 문의할 교사가 없습니다." : "No teacher is available for this student’s current classes."}</p>}
      </section>
    </ContactContext.Provider>
  )
}
