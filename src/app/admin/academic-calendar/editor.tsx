"use client"

import { useState, useTransition, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { saveAcademicYear, saveTerm } from "@/modules/admin/actions"
import type { Edit, School, Semester, Year } from "./calendar"

const field = "grid min-w-0 gap-1.5 font-medium"
const select = "min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2 font-normal"
export const dateString = (value: Date) => value.toISOString().slice(0, 10)

export function CalendarEditor({ edit, years, schools, schoolId, terms, close, saved }: {
  edit: Edit
  schools: School[]
  years: Year[]
  schoolId?: string
  terms: Semester[]
  close: () => void
  saved: (name: string, organizationId: string, yearId: string) => void
}) {
  const isTerm = edit.type === "term"
  const record = isTerm ? edit.term : edit.year
  const title = isTerm ? record ? "Edit term" : "Add term" : record ? "Edit year" : "Add academic year"
  const [organizationId, setSchool] = useState(record?.organizationId ?? edit.year?.organizationId
    ?? schoolId ?? (schools.length === 1 ? schools[0].id : ""))
  const [yearId, setYear] = useState(edit.year?.id ?? "")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const school = schools.find(s => s.id === organizationId)
  const available = years.filter(y => y.organizationId === school?.id)
  const year = isTerm ? available.find(y => y.id === yearId) : undefined
  const campuses = school?.campuses.filter(c => !year?.campusId || c.id === year.campusId) ?? []
  const allowSchoolWide = school?.schoolWide && !year?.campusId
  const originalCampus = record?.organizationId === school?.id && (!year?.campusId || year.campusId === record?.campusId)
    ? record?.campusId : undefined
  const defaultCampus = year?.campusId ?? originalCampus ?? (!allowSchoolWide && campuses.length === 1 ? campuses[0].id : "")
  const order = terms.reduce((max, term) => Math.max(max, term.sequence), 0) + 1

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !school) return
    const form = new FormData(event.currentTarget)
    setError("")
    startTransition(async () => {
      try {
        const result = await (isTerm ? saveTerm(form) : saveAcademicYear(form))
        if (!("yearId" in result)) {
          setError(result.error)
          return
        }
        saved(String(form.get("name")).trim(), school.id, result.yearId)
      } catch {
        setError("Could not confirm the save. Check your connection and the calendar before trying again.")
      }
    })
  }

  return <Dialog open onOpenChange={open => { if (!pending && !open) close() }}>
    <DialogContent className="sm:max-w-xl" showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">
          {isTerm && !record ? `${school?.name} · ${year?.name}` : record?.name ?? "Choose the school and years covered."}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="id" value={record?.id ?? ""} />
        <fieldset disabled={pending} className="grid min-w-0 gap-4 sm:grid-cols-2">
          {isTerm && !record ? <>
            <input type="hidden" name="organizationId" value={organizationId} />
            <input type="hidden" name="academicYearId" value={yearId} />
          </> : <>
            <label className={field}>School
              <select name="organizationId" required value={school?.id ?? ""} className={select}
                onChange={e => { setSchool(e.target.value); setYear("") }}>
                <option value="" disabled>Select a school</option>
                {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            {isTerm && <label className={field}>Academic year
              <select name="academicYearId" required value={yearId} className={select} onChange={e => setYear(e.target.value)}>
                <option value="" disabled>{available.length ? "Choose year" : "No years at this school"}</option>
                {available.map(y => <option key={y.id} value={y.id}>
                  {y.name} · {school?.campuses.find(c => c.id === y.campusId)?.name ?? "School-wide"}
                </option>)}
              </select>
            </label>}
          </>}
          <label className={field}>Campus
            <select key={`${school?.id}-${yearId}`} className={select} name="campusId" defaultValue={defaultCampus}
              required={!allowSchoolWide}>
              {allowSchoolWide ? <option value="">School-wide</option>
                : <option value="" disabled>Select a campus</option>}
              {campuses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className={`${field} ${isTerm ? "" : "sm:col-span-2"}`}>Name
            <Input name="name" required pattern=".*\S.*" defaultValue={record?.name} />
          </label>
          {isTerm ? <>
            <label className={field}>Starts
              <Input name="startsAt" type="date" required defaultValue={record && dateString(record.startsAt)} />
            </label>
            <label className={field}>Ends
              <Input name="endsAt" type="date" required defaultValue={record && dateString(record.endsAt)} />
            </label>
            <label className={field}>Term order
              <Input name="sequence" type="number" required min={1} defaultValue={edit.term?.sequence ?? order} />
            </label>
          </> : <>
            <label className={field}>Start year
              <Input name="startsAt" type="number" required min={1000} max={9999} defaultValue={record?.startsAt.getUTCFullYear()} />
            </label>
            <label className={field}>End year
              <Input name="endsAt" type="number" required min={1000} max={9999} defaultValue={record?.endsAt.getUTCFullYear()} />
            </label>
          </>}
          <label className="flex min-h-11 items-center gap-2 self-end font-medium">
            <Switch name="isActive" defaultChecked={record?.isActive ?? false} />Active
          </label>
        </fieldset>
        {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <DialogClose asChild><Button variant="outline" type="button" disabled={pending}>Cancel</Button></DialogClose>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : isTerm ? "Save term" : "Save year"}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
}
