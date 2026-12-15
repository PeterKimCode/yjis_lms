"use client"

import { useEffect, useRef, useState } from "react"
import { unstable_rethrow } from "next/navigation"
import { Building2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { confirmOtherStudent, findOtherStudents } from "./quick-enrollment-actions"
import type { CampusCandidate, CampusSearch, QuickClass } from "./quick-enrollment-types"

type Props = {
  section: Pick<QuickClass, "id" | "name" | "organizationId" | "organizationName" | "campusId" | "campusName">
  initialQuery?: string
  onEnrolled?: (message: string) => void
}

export function CampusEnrollmentDialog({ section, initialQuery = "", onEnrolled }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [result, setResult] = useState<CampusSearch>()
  const [selected, setSelected] = useState<CampusCandidate>()
  const [gradeId, setGrade] = useState("")
  const [roomId, setRoom] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [retry, setRetry] = useState(0)
  const busy = useRef(false)
  const title = useRef<HTMLHeadingElement>(null)
  const queryInput = useRef<HTMLInputElement>(null)
  const { id, organizationId, campusId } = section
  const target = [section.organizationName, section.campusName].join(" · ")

  useEffect(() => {
    if (!open || selected) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const next = await findOtherStudents({ id, organizationId, campusId }, query)
        if (active) setResult(next)
      } catch (cause) {
        unstable_rethrow(cause)
        if (active) setError("Could not load students. Check your connection and try again.")
      }
    }, query ? 250 : 0)
    return () => { active = false; clearTimeout(timer) }
  }, [open, selected, id, organizationId, campusId, query, retry])

  function search(text: string) {
    setError("")
    setResult(undefined)
    setQuery(text)
  }

  function changeOpen(next: boolean) {
    if (busy.current) return
    if (next) {
      search(initialQuery)
      setSuccess("")
      setSelected(undefined)
    }
    setOpen(next)
  }

  function review(student?: CampusCandidate) {
    setError("")
    setSelected(student)
    setGrade("")
    setRoom("")
    if (!student) setResult(undefined)
    requestAnimationFrame(() => (student ? title : queryInput).current?.focus())
  }

  async function confirm() {
    if (busy.current || !selected) return
    busy.current = true
    setSaving(true)
    setError("")
    try {
      const saved = await confirmOtherStudent({
        sectionId: id, studentId: selected.id, version: selected.version,
        decision: selected.external ? "CLASS_ONLY" : "CHANGE_CAMPUS",
        gradeId: gradeId || undefined, roomId: roomId || undefined,
      })
      if (!saved.ok) {
        setError(saved.message)
        return
      }
      setOpen(false)
      if (onEnrolled) onEnrolled(saved.message)
      else setSuccess(saved.message)
    } catch (cause) {
      unstable_rethrow(cause)
      setError("Could not confirm the save. Refresh the class roster before trying again.")
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const grade = gradeId || selected?.retainedGradeId
  const rooms = result?.rooms.filter(room => !grade || !room.gradeId || grade === room.gradeId) ?? []
  const missingPlacement = (selected?.gradeToReplace && !gradeId) || (selected?.roomToReplace && !roomId)
  const selectClass = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-input bg-white px-2 text-base font-normal"
  return <>
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11 whitespace-normal px-3 text-sm">
          <Building2 aria-hidden />Other campuses &amp; schools
        </Button>
      </DialogTrigger>
      <DialogContent className="gap-3 wrap-anywhere sm:max-w-xl sm:gap-4" showCloseButton={!saving}>
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="focus:outline-none">
            {!selected ? "Other campuses & schools" : selected.external ? "Enroll visiting student?" : "Change campus?"}
          </DialogTitle>
          <DialogDescription>
            <span className="block font-semibold text-foreground">{section.name}</span>
            {target}
          </DialogDescription>
        </DialogHeader>
        {!selected ? <>
          <label className="grid gap-2 font-medium">
            Find a student
            <Input ref={queryInput} type="search" value={query} maxLength={200} autoComplete="off"
              className="h-11 text-base" placeholder="Name, ID or school"
              onChange={event => search(event.target.value)} />
          </label>
          {!result && !error && <p role="status">Loading students…</p>}
          {result?.error && <p role="alert" className="text-red-800">{result.error}</p>}
          {result && !result.error && <>
            {!query.trim() && <p className="text-muted-foreground">Search by name or ID to include students from other schools.</p>}
            {!result.students.length ? <p role="status">
              {query.trim() ? "No matching students. Check current enrollments and pending requests." :
                campusId ? "No students need a campus change." : "This class accepts students from all campuses at this school."}
            </p> : <ul className="max-h-[46dvh] divide-y overflow-y-auto overscroll-contain">
              {result.students.map(student => <li key={student.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 basis-40">
                  <strong className="block text-base">{student.name}</strong>
                  <p className="text-muted-foreground">{[student.loginId, student.studentNumber].filter(Boolean).join(" · ")}</p>
                  <p>{student.school} · {student.campus}</p>
                  <span className="font-semibold text-primary">{student.external ? "Other school" : "Campus change"}</span>
                </div>
                <Button type="button" variant="outline" onClick={() => review(student)}>Review</Button>
              </li>)}
            </ul>}
            {result.more && <p>First 20 results. Enter a name or ID to narrow the list.</p>}
          </>}
        </> : <>
          <div className="space-y-1 border-y py-2">
            <p className="text-lg font-semibold">{selected.name}</p>
            <p>{[selected.loginId, selected.studentNumber].filter(Boolean).join(" · ")}</p>
            <p className="text-muted-foreground">Current school and campus</p>
            <p className="font-medium">{selected.school} · {selected.campus}</p>
          </div>
          <p className="rounded-md bg-[#FDF9F1] p-3 text-base">
            {selected.external
              ? "Enroll in this class only. The student keeps their current school and campus."
              : <>Set the home campus to <strong>{section.campusName}</strong> for enrollment and school attendance. Existing classes stay unchanged.</>}
          </p>
          {selected.gradeToReplace && <label className="min-w-0 font-semibold">Replace grade · {selected.gradeToReplace}
            <select className={selectClass} disabled={saving} value={gradeId} onChange={event => { setGrade(event.target.value); setRoom("") }}>
              <option value="">{result?.grades.length ? "Choose new grade" : "No grade available"}</option>
              {result?.grades.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
          {selected.roomToReplace && <label className="min-w-0 font-semibold">Replace homeroom · {selected.roomToReplace}
            <select className={selectClass} disabled={saving} value={roomId} onChange={event => setRoom(event.target.value)}>
              <option value="">{rooms.length ? "Choose new homeroom" : "No homeroom available"}</option>
              {rooms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
        </>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <DialogFooter>
          {selected ? <>
            <Button type="button" variant="outline" disabled={saving} onClick={() => review()}>Cancel</Button>
            <Button type="button" className="min-h-11 whitespace-normal" disabled={saving || !!missingPlacement || !!error} onClick={confirm}>
              {saving ? "Saving…" : selected.external ? "Enroll in this class" : "Change campus & enroll"}
            </Button>
          </> : <>
            <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
            {error && <Button type="button" onClick={() => { setError(""); setRetry(value => value + 1) }}>Retry</Button>}
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {success && <p role="status" className="mt-2 text-sm text-emerald-800">{success}</p>}
  </>
}
