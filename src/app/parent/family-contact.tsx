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

export function AskTeacher({ classId, subject }: { classId: string; subject: string }) {
  const ask = useContext(ContactContext)
  return (
    <button type="button" className="min-h-11 text-sm font-semibold text-primary underline underline-offset-4"
      aria-label={`Ask teacher about ${subject}`} onClick={() => ask(classId, subject)}>
      Ask teacher
    </button>
  )
}

export function FamilyContact({
  studentId, studentName, teachers, preferredClass, children,
}: {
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
    failureMessage: "Delivery could not be confirmed. Check Messages before retrying. Your text is still here.",
  })
  const recipient = teachers.find(item => teacherKey(item) === key)
  function ask(classId: string, subject: string) {
    if (pending) return
    const choice = teachers.findIndex(teacher => teacher.classId === classId)
    if (choice < 0) return
    if (body.trim() && recipient?.classId !== classId) {
      if (!window.confirm("Change class and replace the unsent message?")) return
    }
    if (!body.trim() || recipient?.classId !== classId) {
      setBody(`Regarding ${studentName} — ${subject}\n`)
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
      <section id="contact-teacher" className="scroll-mt-24 space-y-4">
        <h2 className="border-b border-slate-400 pb-3 text-xl font-semibold">Contact teacher</h2>
        {teachers.length > 0 ? (
          <form className="space-y-4" method="post" onSubmit={event => {
            event.preventDefault()
            if (recipient && !pending && window.confirm(`Send this message to ${recipient.name} for ${recipient.className}?`)) {
              void onSubmit(event)
            }
          }}>
            <input name="mode" type="hidden" value="PARENT_TEACHER" />
            <input name="studentId" type="hidden" value={studentId} />
            <input name="classSectionId" type="hidden" value={recipient?.classId ?? ""} />
            <input name="recipientUserId" type="hidden" value={recipient?.id ?? ""} />
            {(teachers.length > 1 || !recipient) && (
              <label className="grid min-w-0 grid-cols-1 gap-1 font-medium">
                Class and teacher
                <select className="min-h-11 min-w-0 w-full rounded-md border border-input bg-white px-3 font-normal"
                  value={recipient ? key : ""} disabled={pending} required onChange={event => {
                    const next = teachers.find(item => teacherKey(item) === event.target.value)
                    if (!next) return
                    if (next.classId !== recipient?.classId && body.trim()) {
                      if (!window.confirm("Change class and clear the unsent message?")) return
                      setBody("")
                    }
                    setKey(teacherKey(next))
                    clearFeedback()
                  }}>
                  {!recipient && <option value="">Choose a different class</option>}
                  {teachers.map(teacher => <option key={teacherKey(teacher)} value={teacherKey(teacher)}>{teacher.className} — {teacher.name}</option>)}
                </select>
              </label>
            )}
            <p className="font-semibold [overflow-wrap:anywhere]" role="status">{recipient ? `${recipient.className} — ${recipient.name}` : "No teacher is available for the selected class."}</p>
            <label className="grid gap-2 font-medium">
              Message
              <textarea ref={text} className="min-h-32 scroll-mb-28 rounded-md border border-input p-3 text-base font-normal"
                name="body" rows={4} placeholder={`Write about ${studentName}`} maxLength={MESSAGE_BODY_MAX_LENGTH}
                value={body} readOnly={pending} required onChange={event => { setBody(event.target.value); clearFeedback() }} />
            </label>
            <ActionFeedback state={state} />
            <Button className="min-h-11 w-full text-base sm:w-auto" type="submit" disabled={!recipient || pending || !body.trim()}>
              {pending ? "Sending…" : "Send message"}
            </Button>
          </form>
        ) : <p className="text-muted-foreground">No teacher is available for this student’s current classes.</p>}
      </section>
    </ContactContext.Provider>
  )
}
