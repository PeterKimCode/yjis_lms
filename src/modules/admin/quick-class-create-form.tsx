"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useActionState, useEffect, useRef, useState, useTransition } from "react"
import type { DeliveryMode } from "@prisma/client"
import { ExternalLink, Plus, Settings2 } from "lucide-react"

import { yearLabel } from "@/app/admin/academic-calendar/calendar-health"
import { CalendarEditor, dateString } from "@/app/admin/academic-calendar/editor"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { createQuickClass } from "./quick-class-create-actions"
import type { ClassSetup } from "./quick-class-create-data"
import { calendarSelection, campusOptions, normalized, sectionOptions, subjectOptions } from "./quick-class-create-rules"

const control = "h-12 w-full min-w-0 rounded-[7px] border border-input bg-white px-3 text-base font-normal disabled:bg-muted disabled:text-muted-foreground"
const label = "grid min-w-0 gap-1.5 text-[15px] font-semibold"
const modes = { OFFLINE: "Offline", ONLINE: "Online", HYBRID: "Hybrid" }
type Options = { code: string; capacity: string; mode?: DeliveryMode }
const defaults: Options = { code: "", capacity: "" }

function ClassOptions({ code, capacity, mode, apply }: Required<Options> & { apply: (values: Options) => void }) {
  return (
    <DialogContent aria-describedby={undefined} className="sm:max-w-md">
      <DialogTitle>Class options</DialogTitle>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        apply({
          code: String(form.get("code")).trim(),
          capacity: String(form.get("capacity")),
          mode: form.get("delivery") as DeliveryMode,
        })
      }}>
        <label className={label}>Section
          <input id="code" name="code" defaultValue={code} maxLength={12} required pattern=".*\S.*" className={control} />
        </label>
        <label className={label}>Capacity
          <input id="capacity" type="number" name="capacity" min={1} max={9999} placeholder="No limit" defaultValue={capacity} className={control} />
        </label>
        <label className={`${label} sm:col-span-2`}>Delivery mode
          <select id="delivery" name="delivery" defaultValue={mode} className={control}>
            {Object.entries(modes).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
        </label>
        <div className="flex justify-end gap-3 sm:col-span-2">
          <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
          <Button type="submit">Apply</Button>
        </div>
      </form>
    </DialogContent>
  )
}

export function QuickClassForm({ setup, schools, initialCampus, initialYearId, initialTermId, initialSubject, copy, cancelHref }: {
  setup: ClassSetup
  schools: { id: string; name: string; slug: string }[]
  initialCampus?: string
  initialYearId?: string
  initialTermId?: string
  initialSubject?: ClassSetup["courses"][number]
  copy?: { id: string; name: string; instructorId: string; capacity: number | null; mode: DeliveryMode }
  cancelHref: string
}) {
  const router = useRouter()
  const [changing, startChange] = useTransition()
  const [result, action, saving] = useActionState(createQuickClass, { message: "" })
  const error = useRef<HTMLDivElement>(null)
  const submit = useRef<HTMLButtonElement>(null)
  const [campus, setCampus] = useState(() => {
    if (initialCampus && (initialCampus === "all" || setup.campuses.some(c => c.id === initialCampus))) return initialCampus
    return setup.campuses.length === 1 ? setup.campuses[0].id : setup.campuses.length ? "" : "all"
  })
  const [subject, setSubject] = useState(initialSubject?.title ?? "")
  const [department, setDepartment] = useState(() =>
    setup.departments.find(d => d.id === initialSubject?.departmentId)?.name ?? "")
  const [teacher, setTeacher] = useState(copy?.instructorId ?? "")
  const [addingTerm, setAddingTerm] = useState(false)
  const [addedTermId, setAddedTermId] = useState("")
  const [courseChoice, setCourseChoice] = useState(initialSubject?.id ?? "")
  const [departmentChoice, setDepartmentChoice] = useState(initialSubject?.departmentId ?? "")
  const [options, setOptions] = useState<Options>(copy
    ? { code: "", capacity: copy.capacity?.toString() ?? "", mode: copy.mode }
    : defaults)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [additional, setAdditional] = useState(false)
  const campusId = campus === "all" ? null : campus
  const { instructors, years, departments, courses, sections } = campusOptions(setup, campusId)
  const [{ yearId, termId }, setCalendar] = useState(() =>
    calendarSelection(campus ? years : [], initialYearId, initialTermId))
  const year = years.find(y => y.id === yearId)
  const terms = year?.terms ?? []
  const term = terms.find(t => t.id === termId)
  const missingDate = (yearId && !year) || (termId && !term)
  const newYearQuery = new URLSearchParams({ organizationId: setup.id, campusId: campus, addYear: "1" })
  const teacherRecord = instructors.find(i => i.id === teacher)
  const matchingDepartments = departments.filter(d => normalized(d.name) === normalized(department))
  const dep = departmentChoice ? matchingDepartments.find(d => d.id === departmentChoice)
    : matchingDepartments.length === 1 ? matchingDepartments[0] : undefined
  const copiedSchoolWideId = copy && campusId && initialSubject?.campusId === null && courseChoice === initialSubject.id
    ? courseChoice : undefined
  const { scoped, matches } = subjectOptions(courses, campusId, department, dep?.id ?? "", subject, copiedSchoolWideId)
  const course = courseChoice ? matches.find(c => c.id === courseChoice)
    : matches.length === 1 ? matches[0] : undefined
  const unavailable = (departmentChoice && !dep) || (courseChoice && !course)
  const mode = options.mode ?? course?.defaultDeliveryMode ?? "OFFLINE"
  const section = sectionOptions(sections, course?.id ?? "", termId, teacher, options.code)
  const conflict = section.duplicate || (!additional && section.assigned)
  const nextCode = section.duplicate ? section.suggestion : section.code
  const canSave = campus && teacherRecord && term && subject.trim() && (!matches.length || course)
    && !unavailable && (!matchingDepartments.length || dep) && !conflict

  useEffect(() => {
    if (result.message) error.current?.focus()
  }, [result])

  useEffect(() => {
    if (addedTermId && addedTermId === term?.id && !changing) document.getElementById("term")?.focus()
  }, [addedTermId, term?.id, changing])

  function resetSection() {
    setAdditional(false)
    setOptions(previous => ({ ...previous, code: "" }))
  }

  function resetSubjectChoice() {
    setCourseChoice("")
    setAdditional(false)
    setOptions(previous => ({ code: "", capacity: previous.capacity }))
  }

  function campusName(id: string | null) {
    return setup.campuses.find(item => item.id === id)?.name || "Organization-wide"
  }

  return (
    <Dialog open={optionsOpen} onOpenChange={setOptionsOpen}>
      {copy && <p className="mb-5 rounded-lg bg-muted p-4 text-sm [overflow-wrap:anywhere]">
        Using settings from <strong>{copy.name}</strong>. Students and learning materials will not be copied.
      </p>}
      <form action={action} aria-busy={saving || changing}>
        <input type="hidden" name="organizationId" value={setup.id} />
        <input type="hidden" name="courseId" value={course?.id ?? ""} />
        {copiedSchoolWideId && copy && <input type="hidden" name="copyFrom" value={copy.id} />}
        <input type="hidden" name="department" value={department} />
        <input type="hidden" name="departmentId" value={dep?.id ?? ""} />
        <input type="hidden" name="sectionCode" value={section.code} />
        <input type="hidden" name="capacity" value={options.capacity} />
        <input type="hidden" name="deliveryMode" value={mode} />
        <input type="hidden" name="additional" value={additional ? "yes" : "no"} />
        <fieldset disabled={saving || changing} className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] xl:gap-10">
          <div className="grid min-w-0 grid-cols-1 items-end gap-x-4 gap-y-5 sm:grid-cols-2">
            <label className={label}>School
              <select id="school" className={control} value={setup.id} onChange={event => {
                const id = event.target.value
                startChange(() => router.replace(`/admin/classes/new?organizationId=${encodeURIComponent(id)}`, { scroll: false }))
              }}>
                {schools.map(s => <option key={s.id} value={s.id}>
                  {s.name}{schools.some(other => other.id !== s.id && other.name === s.name) ? ` (${s.slug})` : ""}
                </option>)}
              </select>
            </label>
            <label className={label}>Campus
              <select id="site" name="campusId" className={control} required value={campus} onChange={event => {
                const nextCampus = event.target.value
                setCampus(nextCampus)
                setCalendar(calendarSelection(campusOptions(setup, nextCampus === "all" ? null : nextCampus).years))
                setAddedTermId("")
                setTeacher("")
                setDepartment("")
                setSubject("")
                setCourseChoice("")
                setDepartmentChoice("")
                setOptions(defaults)
                setAdditional(false)
              }}>
                <option value="" disabled>Choose campus</option>
                {setup.campuses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="all">Organization-wide</option>
              </select>
            </label>
            <label className={label}>Academic year
              <select id="year" name="academicYearId" className={control} required disabled={!campus || !years.length}
                value={year?.id ?? ""} onChange={event => {
                  setCalendar(calendarSelection(years, event.target.value))
                  setAddedTermId("")
                  resetSection()
                }}>
                <option value="">{campus && !years.length ? "No academic years" : "Choose year"}</option>
                {years.map(y => <option key={y.id} value={y.id}>
                  {yearLabel(y)}{years.some(other => other.id !== y.id && other.name === y.name) ? ` · ${campusName(y.campusId)}` : ""}
                  {!y.isActive ? " (inactive)" : ""}
                </option>)}
              </select>
            </label>
            <div className={label}>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="term">Term</label>
                {year && <Button type="button" variant="link"
                  className="-mt-3 -mb-1 h-10 px-0 text-[#8D472F] underline" onClick={() => setAddingTerm(true)}>
                  <Plus aria-hidden />Add term
                </Button>}
              </div>
              <select id="term" name="termId" value={term?.id ?? ""} className={control} required disabled={!year || !terms.length}
                onChange={event => {
                  setCalendar({ yearId, termId: event.target.value })
                  setAddedTermId("")
                  resetSection()
                }}>
                <option value="">{year && !terms.length ? "No terms yet" : "Choose term"}</option>
                {terms.map(t => <option key={t.id} value={t.id} title={`${dateString(t.startsAt)} – ${dateString(t.endsAt)}`}>
                  {t.name}{!t.isActive ? " (inactive)" : ""}
                  {terms.some(other => other.id !== t.id && other.name === t.name) ? ` · ${campusName(t.campusId)}` : ""}
                </option>)}
              </select>
            </div>
            {campus && !years.length ? <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <Link href={`/admin/academic-calendar?${newYearQuery}`} target="_blank" rel="noopener"
                className="inline-flex min-h-11 items-center gap-1 underline">
                Add academic year <ExternalLink className="size-4" aria-hidden /><span className="sr-only"> (new tab)</span>
              </Link>
              <Button type="button" variant="outline" onClick={() => startChange(() => router.refresh())}>Refresh options</Button>
            </div> : null}
            {campus && !changing && missingDate ? <p role="alert" className="text-destructive sm:col-span-2">
              This academic year or term is unavailable. Choose a year and term for this campus.
            </p> : null}
            {year && (!year.isActive || (term && !term.isActive)) && <p role="status" className="text-amber-950 sm:col-span-2">
              This {year.isActive ? "term" : "academic year"} is inactive. Creating a class will not enable it.
            </p>}
            {term && addedTermId === term.id && <p role="status" className="text-sm text-emerald-900 sm:col-span-2">
              {term.name} saved and selected.
            </p>}
            <label className={label}><span>Department <small className="font-normal text-muted-foreground">(optional)</small></span>
              <input id="department" list="department-list" value={department} className={control} disabled={!campus}
                maxLength={512} autoComplete="off" onChange={event => {
                  setDepartment(event.target.value)
                  setDepartmentChoice("")
                  resetSubjectChoice()
                }} />
              <datalist id="department-list">
                {departments.map(d => <option key={d.id} value={d.name} />)}
              </datalist>
            </label>
            <label className={label}>Subject name
              <input id="subject" name="title" list="course-list" value={subject} className={control} required
                maxLength={512} disabled={!campus} autoComplete="off" onChange={event => {
                  setSubject(event.target.value)
                  resetSubjectChoice()
                }} />
              <datalist id="course-list">
                {scoped.map(c => <option key={c.id} value={c.title} />)}
              </datalist>
            </label>
            {matches.length > 1 ? <label className={`${label} sm:col-span-2`}>Subjects with this name
              <select required className={control} value={courseChoice} onChange={event => {
                setCourseChoice(event.target.value)
                setOptions(defaults)
                setAdditional(false)
              }}>
                <option value="">Choose a subject</option>
                {matches.map(c => <option key={c.id} value={c.id}>{[
                  c.title, departments.find(d => d.id === c.departmentId)?.name, campusName(c.campusId), c.code || c.id.slice(-6),
                ].filter(Boolean).join(" · ")}</option>)}
              </select>
            </label> : null}
            {matchingDepartments.length > 1 ? <label className={`${label} sm:col-span-2`}>Departments with this name
              <select required className={control} value={departmentChoice} onChange={event => {
                setDepartmentChoice(event.target.value)
                resetSubjectChoice()
              }}>
                <option value="">Choose a department</option>
                {matchingDepartments.map(d => <option key={d.id} value={d.id}>{d.name} · {campusName(d.campusId)} · {d.code || d.id.slice(-6)}</option>)}
              </select>
            </label> : null}
            <label className={`${label} sm:col-span-2`}>Instructor
              <select id="teacher" name="instructorId" value={teacherRecord?.id ?? ""} className={control} required disabled={!campus || !instructors.length}
                onChange={event => { setTeacher(event.target.value); resetSection() }}>
                <option value="">{campus && !instructors.length ? "No instructors available" : "Choose instructor"}</option>
                {instructors.map(t => <option key={t.id} value={t.id}>{t.name}
                  {instructors.some(other => other.id !== t.id && other.name === t.name) ? ` (${t.username || t.email || t.id.slice(-6)})` : ""}
                </option>)}
              </select>
            </label>
            {campus && !instructors.length ? <Link href="/admin/users" className="underline sm:col-span-2">Add an instructor for this school or campus</Link> : null}
            {unavailable ? <p className="text-destructive sm:col-span-2" role="alert">The subject or department changed. Select the department and subject again.</p> : null}
            <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
              <span role="status" className={`rounded-md px-2 py-1.5 text-sm font-semibold empty:p-0 ${course ? "bg-emerald-50 text-emerald-900" : "bg-muted text-muted-foreground"}`}>
                {subject.trim() && campus && !unavailable ? matchingDepartments.length > 1 && !dep ? "Choose department"
                  : course ? "Use existing subject" : matches.length ? "Choose subject"
                  : department.trim() && !matchingDepartments.length ? "New department + subject" : "New subject" : ""}
              </span>
              <DialogTrigger asChild>
                <Button type="button" variant="link" className="px-0 text-[#8D472F] underline"><Settings2 aria-hidden />Class options</Button>
              </DialogTrigger>
            </div>
          </div>
          <section className="min-w-0 rounded-lg border-l-4 border-[#E9B97A] bg-[#FDF9F1] p-4 [overflow-wrap:anywhere] sm:p-6" aria-label="Class preview">
            <p className="text-sm text-muted-foreground">Class preview</p>
            <h2 className="mt-3 text-xl font-bold sm:text-2xl">{subject.trim() ? `${course?.title ?? subject.trim()} (${section.code})` : "Subject name"}</h2>
            {department && <p className="mt-1 text-[15px] text-muted-foreground">{department}</p>}
            <dl className="mt-5 divide-y">
              {[
                ["Instructor", teacherRecord?.name ?? "Choose instructor"],
                ["Academic year", year ? yearLabel(year) : "Choose year"],
                ["Term", term?.name ?? "Choose term"],
                ...(term ? [["Dates", `${dateString(term.startsAt)} – ${dateString(term.endsAt)}`]] : []),
                ["Delivery", modes[mode]],
                ["Capacity", options.capacity || "No limit"],
              ].map(([key, value]) => <div key={key} className="flex items-baseline justify-between gap-4 py-3 last:pb-0">
                <dt className="shrink-0 text-sm text-muted-foreground">{key}</dt>
                <dd className="min-w-0 text-right font-semibold">{value}</dd>
              </div>)}
            </dl>
          </section>
        </fieldset>
        {conflict && <div role="alert" className="mt-5 flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 p-4 text-amber-950">
          <p className="mr-auto">{conflict.name} is already open{section.duplicate ? " with this section code" : " with this instructor"}.</p>
          <Button asChild variant="outline"><Link href={`/admin/classes/${conflict.id}`}>View class</Link></Button>
          <Button type="button" variant="outline" onClick={() => {
            setOptions({ ...options, code: nextCode })
            setAdditional(true)
            requestAnimationFrame(() => submit.current?.focus())
          }}>Add section {nextCode}</Button>
        </div>}
        {result.message && !saving && <div ref={error} tabIndex={-1} role="alert" className="mt-5 flex flex-wrap items-center gap-3 text-destructive">
          {result.message}
          <Button type="button" variant="outline" disabled={changing} onClick={() => startChange(() => router.refresh())}>Refresh options</Button>
        </div>}
        <div className="mt-8 flex flex-wrap justify-between gap-3 border-t pt-5">
          <Button asChild variant="outline"><Link href={cancelHref}>Cancel</Link></Button>
          <Button type="submit" className="sm:min-w-[170px]" ref={submit} disabled={!canSave || saving || changing}>
            <Plus aria-hidden />{saving ? "Creating…" : changing ? "Loading…" : "Create class"}
          </Button>
        </div>
      </form>
      {addingTerm && year && <CalendarEditor
        edit={{ type: "term", year: { ...year, writable: true } }}
        years={[{ ...year, writable: true }]}
        terms={terms}
        schools={[{ id: setup.id, name: setup.name, campuses: setup.campuses, schoolWide: true }]}
        fixedScope={{ organizationId: setup.id, campusId }}
        close={() => setAddingTerm(false)}
        saved={(_name, _schoolId, savedYearId, savedTermId) => {
          setAddingTerm(false)
          setCalendar({ yearId: savedYearId, termId: savedTermId ?? "" })
          setAddedTermId(savedTermId ?? "")
          setAdditional(false)
          startChange(() => router.refresh())
        }}
      />}
      <ClassOptions code={section.code} capacity={options.capacity} mode={mode} apply={values => {
        setOptions(values)
        setOptionsOpen(false)
        setAdditional(false)
      }} />
    </Dialog>
  )
}
