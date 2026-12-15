"use client"

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { deleteAdminEntity, saveAcademicYear, saveTerm, saveYearWithTerms } from "@/modules/admin/actions"
import { ConfirmDeleteForm } from "@/modules/admin/delete-button"
import type { Edit, School, Semester, Year } from "./calendar"
import { yearLabel } from "./calendar-health"
import { copyOptions, TermPlan } from "./term-plan"

const field = "grid min-w-0 gap-1.5 font-medium"
const select = "min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2 font-normal"
const input = "h-11 font-normal"
export const dateString = (value: Date) => value.toISOString().slice(0, 10)

function yearTitle(start: string, end: string) {
  if (!/^\d{4}$/.test(start) || !/^\d{4}$/.test(end)) return ""
  return start === end ? start : `${start}-${end}`
}

type EditorProps = {
  edit: Edit
  schools: School[]
  years: Year[]
  schoolId?: string
  initialCampusId?: string
  terms: Semester[]
  returnPath?: string
  fixedScope?: { organizationId: string; campusId: string | null }
  close: () => void
  saved: (name: string, organizationId: string, yearId: string, termId?: string) => void
}

export function CalendarEditor({
  edit, years, schools, schoolId, initialCampusId, terms, fixedScope, close, saved,
  returnPath = "/admin/academic-calendar",
}: EditorProps) {
  const isTerm = edit.type === "term"
  const isCopy = edit.type === "copy"
  const newYear = edit.type === "year" && !edit.year
  const record = isTerm ? edit.term : edit.year
  const title = isCopy ? "Copy previous terms" : isTerm ? record ? "Edit term" : "Add term"
    : record ? "Edit year" : "Add academic year"
  const formId = useId()
  const [organizationId, setSchool] = useState(fixedScope?.organizationId ?? record?.organizationId ??
    edit.year?.organizationId ?? schoolId ?? (schools.length === 1 ? schools[0].id : ""))
  const [yearId, setYear] = useState(edit.year?.id ?? "")
  const [campus, setCampus] = useState((record ? record.campusId : initialCampusId === "all" ? "" : initialCampusId) ?? "")
  const [start, setStart] = useState(edit.year?.startsAt.getUTCFullYear().toString() ?? "")
  const [end, setEnd] = useState(edit.year?.endsAt.getUTCFullYear().toString() ?? "")
  const [yearName, setYearName] = useState(() => {
    const value = edit.year?.name
    const original = yearTitle(start, end)
    return newYear || value === original || value?.startsWith(original + " · ") ? undefined : value
  })
  const [program, setProgram] = useState(() => yearName === undefined && edit.year
    ? edit.year.name.slice(yearTitle(start, end).length + 3) : "")
  const [plan, setPlan] = useState(isCopy ? "copy" : newYear ? "2" : "none")
  const [sourceId, setSourceId] = useState("")
  const [enabled, setEnabled] = useState(record?.isActive ?? true)
  const [error, setError] = useState("")
  const errorRef = useRef<HTMLParagraphElement>(null)
  const [pending, startTransition] = useTransition()
  const school = schools.find(s => s.id === organizationId)
  const available = years.filter(y => y.organizationId === school?.id)
  const parent = (isTerm || isCopy) ? available.find(y => y.id === yearId) : undefined
  const campuses = school?.campuses.filter(c => !parent?.campusId || c.id === parent.campusId) ?? []
  const schoolWide = school?.schoolWide && !parent?.campusId
  const campusId = fixedScope ? fixedScope.campusId ?? "" : parent?.campusId ??
    (campuses.find(c => c.id === campus)?.id ?? (!schoolWide && campuses.length === 1 ? campuses[0].id : ""))
  const campusName = campuses.find(c => c.id === campusId)?.name ?? "School-wide"
  const context = [school?.name, parent && yearLabel(parent), campusId && campusName].filter(Boolean).join(" · ")
  const minDate = parent ? dateString(parent.startsAt) : start.length === 4 ? `${start}-01-01` : undefined
  const maxDate = parent ? dateString(parent.endsAt) : end.length === 4 ? `${end}-12-31` : undefined
  const nextOrder = terms.filter(t => t.academicYearId === yearId && t.organizationId === organizationId &&
    ((t.campusId ?? "") === campusId || (!t.campusId && !!parent?.campusId)))
    .reduce((max, term) => Math.max(max, term.sequence), 0) + 1
  const sources = plan === "copy" ? copyOptions(years, terms, organizationId, campusId, Number(start)) : []
  const source = sources.find(item => item.year.id === sourceId) ?? sources[0]
  const suggested = yearTitle(start, end)
  const name = yearName ?? suggested
  const fullName = [name.trim(), program.trim()].filter(Boolean).join(" · ")
  const saveLabel = isTerm ? "Save term" : isCopy ? "Copy terms" : plan === "none" ? "Save year" : "Save year & terms"

  useEffect(() => {
    if (error) errorRef.current?.focus()
  }, [error])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (pending || !school) return
    const form = new FormData(event.currentTarget)
    if (!isTerm) form.set("name", fullName)
    setError("")
    startTransition(async () => {
      try {
        if (isTerm) {
          const result = await saveTerm(form)
          if ("error" in result) return setError(result.error)
          saved(String(form.get("name")).trim(), school.id, result.yearId, result.termId)
        } else {
          const result = await (plan === "none" ? saveAcademicYear(form) : saveYearWithTerms(form))
          if ("error" in result) return setError(result.error)
          saved(fullName, school.id, result.yearId)
        }
      } catch {
        setError("Could not confirm the save. Check your connection and the calendar before trying again.")
      }
    })
  }

  return <Dialog open onOpenChange={open => { if (!pending && !open) close() }}>
    <DialogContent className={newYear || isCopy ? "sm:max-w-3xl" : "sm:max-w-xl"} showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">
          {isCopy || (isTerm && !record) ? context : record?.name ?? "Set the year and its terms together."}
        </DialogDescription>
      </DialogHeader>
      <form id={formId} onSubmit={submit} aria-busy={pending}>
        <input type="hidden" name="id" value={record?.id ?? ""} />
        {record?.updatedAt && <input type="hidden" name="expectedUpdatedAt" value={record.updatedAt.toISOString()} />}
        <fieldset disabled={pending} className="grid min-w-0 gap-4 sm:grid-cols-2">
          {isCopy || (isTerm && !record) ? <>
            <input type="hidden" name="organizationId" value={organizationId} />
            {isTerm && <input type="hidden" name="academicYearId" value={yearId} />}
          </> : <>
            <label className={field}>School
              <select name="organizationId" required value={school?.id ?? ""} className={select}
                onChange={e => { setSchool(e.target.value); setYear(""); setCampus(""); setSourceId("") }}>
                <option value="" disabled>Select a school</option>
                {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            {isTerm && <label className={field}>Academic year
              <select name="academicYearId" required value={yearId} className={select} onChange={e => setYear(e.target.value)}>
                <option value="" disabled>{available.length ? "Choose year" : "No years at this school"}</option>
                {available.map(y => <option key={y.id} value={y.id}>
                  {yearLabel(y)} · {school?.campuses.find(c => c.id === y.campusId)?.name ?? "School-wide"}
                </option>)}
              </select>
            </label>}
          </>}
          {fixedScope || isCopy ? <input type="hidden" name="campusId" value={campusId} /> :
            <label className={field}>Campus
              <select className={select} name="campusId" value={campusId} onChange={e => {
                setCampus(e.target.value)
                setSourceId("")
              }} required={!schoolWide}>
                {schoolWide ? <option value="">School-wide</option> : <option value="" disabled>Select a campus</option>}
                {campuses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>}
          {isTerm ? <>
            <label className={`${field} ${fixedScope ? "sm:col-span-2" : ""}`}>Name
              <Input name="name" className={input} required maxLength={200} pattern=".*\S.*" defaultValue={record?.name} />
            </label>
            <label className={field}>Starts
              <Input name="startsAt" className={input} type="date" required min={minDate} max={maxDate}
                defaultValue={record && dateString(record.startsAt)} />
            </label>
            <label className={field}>Ends
              <Input name="endsAt" className={input} type="date" required min={minDate} max={maxDate}
                defaultValue={record && dateString(record.endsAt)} />
            </label>
            <label className={field}>Term order
              <Input key={`${yearId}-${campusId}`} name="sequence" className={input} type="number" required min={1}
                defaultValue={edit.term?.sequence ?? nextOrder} />
            </label>
          </> : !isCopy && <>
            <label className={field}>Start year
              <Input name="startsAt" className={input} type="number" required min={1000} max={9999}
                value={start} onChange={e => setStart(e.target.value)} />
            </label>
            <label className={field}>End year
              <Input name="endsAt" className={input} type="number" required min={1000} max={9999}
                value={end} onChange={e => setEnd(e.target.value)} />
            </label>
            <label className={field}>Year name
              <Input name="name" className={input} required maxLength={200} pattern=".*\S.*" placeholder="2027-2028"
                value={name} onChange={e => setYearName(e.target.value)} />
            </label>
            <label className={field}>Program (optional)
              <Input className={input} name="program" maxLength={100} placeholder="e.g. Middle School"
                value={program} onChange={e => setProgram(e.target.value)} />
            </label>
            {program.trim() && <p className="text-muted-foreground sm:col-span-2" role="status">{fullName}</p>}
          </>}
          {!isCopy && <label className="flex min-h-11 items-center gap-2 self-end font-medium">
            <Switch name="isActive" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
            {isTerm ? "Enable term" : plan === "none" ? "Enable year" : "Enable year and terms"}
          </label>}
          {newYear && <label className={field}>Term setup
            <select name="termPlan" value={plan} className={select} onChange={e => setPlan(e.target.value)}>
              <option value="2">2 semesters</option>
              <option value="3">3 terms</option>
              <option value="4">4 quarters</option>
              <option value="custom">Custom terms</option>
              <option value="copy">Copy from a previous year</option>
              <option value="none">Year only (add terms later)</option>
            </select>
          </label>}
          {plan === "copy" && <label className={`${field} sm:col-span-2`}>Copy from
            <select name="copyFromYearId" required value={source?.year.id ?? ""} className={select}
              onChange={e => setSourceId(e.target.value)}>
              {!source && <option value="" disabled>{!school || start.length !== 4 ? "Choose a school, campus and start year" :
                "No earlier terms at this school and campus"}</option>}
              {sources.map(({ year, terms }) => <option key={year.id} value={year.id}>
                {yearLabel(year)} · {terms.length} {terms.length === 1 ? "term" : "terms"}
              </option>)}
            </select>
          </label>}
          {plan !== "none" && (plan !== "copy" || source) && <TermPlan
            key={source ? `${source.year.id}-${start}` : plan} plan={plan} source={source}
            enabled={enabled} start={Number(start)} minDate={minDate} maxDate={maxDate} firstOrder={isCopy ? nextOrder : 1} />}
        </fieldset>
        {error && <p ref={errorRef} tabIndex={-1} className="mt-4 rounded-lg bg-red-50 p-3 text-red-800" role="alert">{error}</p>}
      </form>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 border-t pt-4">
        {record && !isCopy && !pending && <div className="mr-auto" onSubmit={e => e.stopPropagation()}>
          <ConfirmDeleteForm action={async form => {
            if (record.updatedAt) form.set("expectedUpdatedAt", record.updatedAt.toISOString())
            try { await deleteAdminEntity(form) } finally { close() }
          }} entity={isTerm ? "term" : "academicYear"} id={record.id} returnPath={returnPath}
            label={isTerm ? "Delete term" : "Delete year"}
            message={`Delete “${record.name}” at ${schools.find(s => s.id === record.organizationId)?.name}?`}
            warning="Linked records prevent deletion. To keep this entry, turn it off instead. Deletion cannot be undone." />
        </div>}
        <DialogClose asChild><Button variant="outline" type="button" disabled={pending}>Cancel</Button></DialogClose>
        <Button type="submit" form={formId} disabled={pending || (plan === "copy" && !source)}>
          {pending ? "Saving…" : saveLabel}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
}
