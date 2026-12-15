"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useActionState, useEffect, useRef, useState, useTransition } from "react"
import type { DeliveryMode } from "@prisma/client"
import { Plus, Settings2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { createQuickClass } from "./quick-class-create-actions"
import type { ClassSetup } from "./quick-class-create-data"
import { campusOptions, normalized, sectionOptions } from "./quick-class-create-rules"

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

export function QuickClassForm({ setup, schools, initialCampus, initialSubject, copy, cancelHref }: {
  setup: ClassSetup
  schools: { id: string; name: string; slug: string }[]
  initialCampus?: string
  initialSubject?: ClassSetup["courses"][number]
  copy?: { name: string; instructorId: string; termId: string; capacity: number | null; mode: DeliveryMode }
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
  const [department, setDepartment] = useState("")
  const [teacher, setTeacher] = useState(copy?.instructorId ?? "")
  const [termChoice, setTermChoice] = useState<string | null>(copy?.termId ?? null)
  const [courseChoice, setCourseChoice] = useState(initialSubject?.id ?? "")
  const [departmentChoice, setDepartmentChoice] = useState("")
  const [options, setOptions] = useState<Options>(copy
    ? { code: "", capacity: copy.capacity?.toString() ?? "", mode: copy.mode }
    : defaults)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [additional, setAdditional] = useState(false)
  const { instructors, terms, departments, courses, sections } = campusOptions(setup, campus === "all" ? null : campus)
  const current = terms.filter(t => t.current)
  const termId = termChoice ?? (current.length === 1 ? current[0].id : "")
  const term = terms.find(t => t.id === termId)
  const teacherRecord = instructors.find(i => i.id === teacher)
  const matches = courses.filter(c => normalized(c.title) === normalized(subject))
  const candidate = matches.length === 1 ? matches[0] : matches.find(c => c.id === courseChoice)
  const courseDepartment = departments.find(d => d.id === candidate?.departmentId)
  const matchingDepartments = departments.filter(d => normalized(d.name) === normalized(department))
  const unavailable = candidate?.departmentId && !courseDepartment
  const departmentConflict = matches.length === 1 && candidate && !unavailable && department.trim()
    && (normalized(courseDepartment?.name ?? "") !== normalized(department)
      || (departmentChoice && departmentChoice !== candidate.departmentId))
  const course = departmentConflict ? undefined : candidate
  const dep = course ? courseDepartment
    : matchingDepartments.length === 1 ? matchingDepartments[0] : matchingDepartments.find(d => d.id === departmentChoice)
  const depName = course ? dep?.name ?? "" : department
  const mode = options.mode ?? course?.defaultDeliveryMode ?? "OFFLINE"
  const section = sectionOptions(sections, course?.id ?? "", termId, teacher, options.code)
  const conflict = section.duplicate || (!additional && section.assigned)
  const nextCode = section.duplicate ? section.suggestion : section.code
  const canSave = campus && teacherRecord && term && subject.trim() && (!matches.length || course)
    && !unavailable && (course || !matchingDepartments.length || dep) && !conflict

  useEffect(() => {
    if (result.message) error.current?.focus()
  }, [result])

  function resetSection() {
    setAdditional(false)
    setOptions(previous => ({ ...previous, code: "" }))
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
        <input type="hidden" name="department" value={depName} />
        <input type="hidden" name="departmentId" value={dep?.id ?? ""} />
        <input type="hidden" name="sectionCode" value={section.code} />
        <input type="hidden" name="capacity" value={options.capacity} />
        <input type="hidden" name="deliveryMode" value={mode} />
        <input type="hidden" name="additional" value={additional ? "yes" : "no"} />
        <fieldset disabled={saving || changing} className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] xl:gap-10">
          <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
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
                setTermChoice(null)
                setTeacher("")
                setDepartment("")
                if (course?.campusId && course.campusId !== nextCampus) setSubject("")
                setCourseChoice(course && !course.campusId ? course.id : "")
                setDepartmentChoice("")
                setOptions(defaults)
                setAdditional(false)
              }}>
                <option value="" disabled>Choose campus</option>
                {setup.campuses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="all">Organization-wide</option>
              </select>
            </label>
            <label className={label}><span>Department <small className="font-normal text-muted-foreground">(optional)</small></span>
              <input id="department" list="department-list" value={depName} className={control} disabled={!campus || !!course}
                maxLength={512} autoComplete="off" onChange={event => { setDepartment(event.target.value); setDepartmentChoice("") }} />
              <datalist id="department-list">
                {departments.map(d => <option key={d.id} value={d.name} />)}
              </datalist>
            </label>
            <label className={label}>Subject name
              <input id="subject" name="title" list="course-list" value={subject} className={control} required
                maxLength={512} disabled={!campus} autoComplete="off" onChange={event => {
                  setSubject(event.target.value)
                  setCourseChoice("")
                  resetSection()
                  setOptions(prev => ({ ...prev, mode: undefined }))
                }} />
              <datalist id="course-list">
                {courses.map(c => <option key={c.id} value={c.title} />)}
              </datalist>
            </label>
            {departmentConflict && candidate ? <div className="space-y-3 rounded-lg bg-amber-50 p-4 text-amber-950 sm:col-span-2" role="alert">
              <p><strong>{candidate.title}</strong> {courseDepartment ? <>belongs to <strong>{courseDepartment.name}</strong></> : "has no department"}. Use this subject or change the subject name to keep your department.</p>
              <Button type="button" variant="outline" onClick={() => {
                setDepartment(courseDepartment?.name ?? "")
                setDepartmentChoice(courseDepartment?.id ?? "")
              }}>Use existing subject</Button>
            </div> : null}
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
            {!course && matchingDepartments.length > 1 ? <label className={`${label} sm:col-span-2`}>Departments with this name
              <select required className={control} value={departmentChoice} onChange={event => setDepartmentChoice(event.target.value)}>
                <option value="">Choose a department</option>
                {matchingDepartments.map(d => <option key={d.id} value={d.id}>{d.name} · {campusName(d.campusId)} · {d.code || d.id.slice(-6)}</option>)}
              </select>
            </label> : null}
            <label className={label}>Term
              <select id="term" name="termId" value={term?.id ?? ""} className={control} required disabled={!campus || !terms.length}
                onChange={event => { setTermChoice(event.target.value); resetSection() }}>
                <option value="">{campus && !terms.length ? "No terms available" : "Choose term"}</option>
                {terms.map(t => <option key={t.id} value={t.id}>{t.academicYear.name} · {t.name}</option>)}
              </select>
            </label>
            <label className={label}>Instructor
              <select id="teacher" name="instructorId" value={teacherRecord?.id ?? ""} className={control} required disabled={!campus || !instructors.length}
                onChange={event => { setTeacher(event.target.value); resetSection() }}>
                <option value="">{campus && !instructors.length ? "No instructors available" : "Choose instructor"}</option>
                {instructors.map(t => <option key={t.id} value={t.id}>{t.name}
                  {instructors.some(other => other.id !== t.id && other.name === t.name) ? ` (${t.username || t.email || t.id.slice(-6)})` : ""}
                </option>)}
              </select>
            </label>
            {campus && !terms.length ? <Link href={`/admin/academic-calendar?organizationId=${encodeURIComponent(setup.id)}`} className="underline sm:col-span-2">Add a term for this school or campus</Link> : null}
            {campus && !instructors.length ? <Link href="/admin/users" className="underline sm:col-span-2">Add an instructor for this school or campus</Link> : null}
            {unavailable ? <p className="text-destructive sm:col-span-2" role="alert">Check the department in <Link className="underline" href={`/admin/classes/subjects/${candidate.id}`}>Subject settings</Link>.</p> : null}
            <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
              <span role="status" className={`rounded-md px-2 py-1.5 text-sm font-semibold empty:p-0 ${course ? "bg-emerald-50 text-emerald-900" : "bg-muted text-muted-foreground"}`}>
                {subject.trim() && campus ? course ? "Use existing subject" : matches.length ? "Choose subject"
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
            {depName && <p className="mt-1 text-[15px] text-muted-foreground">{depName}</p>}
            <dl className="mt-5 divide-y">
              {[
                ["Instructor", teacherRecord?.name ?? "Choose instructor"],
                ["Term", term ? `${term.academicYear.name} · ${term.name}` : "Choose term"],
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
      <ClassOptions code={section.code} capacity={options.capacity} mode={mode} apply={values => {
        setOptions(values)
        setOptionsOpen(false)
        setAdditional(false)
      }} />
    </Dialog>
  )
}
