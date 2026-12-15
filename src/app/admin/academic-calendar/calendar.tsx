"use client"

import type { AcademicYear, Term } from "@prisma/client"
import { CalendarPlus, CircleAlert, Copy, Plus, Search } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { DeleteStatusBanner, matchesSearch } from "@/modules/admin/components"
import { calendarIndex, scheduleStatus, yearLabel, yearRange, type Section } from "./calendar-health"
import { CalendarEditor, dateString } from "./editor"

export type School = {
  id: string
  name: string
  schoolWide: boolean
  today?: string
  campuses: { id: string; name: string }[]
}
export type Year = Omit<AcademicYear, "createdAt" | "updatedAt"> & { writable: boolean; updatedAt?: Date }
export type Semester = Omit<Term, "createdAt" | "updatedAt"> & { updatedAt?: Date }
export type Edit = { type: "year"; year?: Year } | { type: "term"; year?: Year; term?: Semester } | { type: "copy"; year: Year }

const selectStyle = "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 sm:w-auto sm:max-w-[42%]"
const basePath = "/admin/academic-calendar"
const statusStyle = {
  "Setup needed": "bg-amber-100 text-amber-950",
  "Upcoming": "bg-sky-50 text-sky-900",
  "In progress": "bg-emerald-50 text-emerald-900",
  "Ended": "bg-slate-100 text-slate-700",
  "Inactive": "bg-stone-100 text-stone-700",
}

function CalendarStatus({ status }: { status: keyof typeof statusStyle }) {
  return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ${statusStyle[status]}`}>
    {status === "Setup needed" && <CircleAlert className="size-3.5" aria-hidden />}{status}
  </span>
}

type ClassList = { title: string; items: Section[] }

export function AcademicCalendar({ schools, years, terms, sections, superAdmin }: {
  schools: School[]; years: Year[]; terms: Semester[]; sections: Section[]; superAdmin: boolean
}) {
  const params = useSearchParams()
  const [edit, setEdit] = useState<Edit | null>(() => params.get("addYear") === "1" ? { type: "year" } : null)
  const [classList, setClassList] = useState<ClassList | null>(null)
  const [message, setMessage] = useState("")
  const [q, setQuery] = useState(params.get("q") ?? "")
  const school = schools.length === 1 ? schools[0] : schools.find(s => s.id === params.get("organizationId"))
  const available = years.filter(y => !school || y.organizationId === school.id)
  const selected = available.find(y => y.id === params.get("yearId"))
  const setupOnly = params.get("review") === "setup"
  const campuses = new Map(schools.flatMap(s => s.campuses).map(c => [c.id, c.name]))
  const campus = (id: string | null) => id ? campuses.get(id) ?? "Check campus" : "School-wide"
  const schoolName = (id: string) => schools.find(s => s.id === id)?.name
  const matches = (item: Year | Semester) => matchesSearch(q, [
    item.name, campus(item.campusId), schoolName(item.organizationId),
    "writable" in item ? yearRange(item).replace("–", "-") : null,
  ])
  const inSchool = (item: { organizationId: string }) => !school || school.id === item.organizationId
  const index = calendarIndex(available, terms.filter(inSchool), sections.filter(inSchool))
  const missingYears = available.filter(y => y.isActive && !index.byYear.has(y.id))
  const visible = available.filter(year => (!selected || selected.id === year.id)
    && (!setupOnly || missingYears.includes(year))
    && (matches(year) || index.byYear.get(year.id)?.some(matches)))
  const groups = schools.map(s => ({ school: s, years: visible.filter(y => y.organizationId === s.id) }))
    .filter(group => group.years.length > 0)
  const hasAlerts = missingYears.length || index.review.length || index.inconsistent.length || index.missing.length

  function path(query: string, organizationId?: string, yearId?: string, setup = false) {
    const filters = new URLSearchParams()
    if (query) filters.set("q", query)
    if (organizationId) filters.set("organizationId", organizationId)
    if (yearId) filters.set("yearId", yearId)
    if (setup) filters.set("review", "setup")
    return filters.size ? `${basePath}?${filters}` : basePath
  }
  const returnPath = path(q, school?.id, selected?.id, setupOnly)
  function filter(query: string, organizationId?: string, yearId?: string, setup = false) {
    setMessage("")
    setQuery(query)
    window.history.replaceState(null, "", path(query, organizationId, yearId, setup))
  }
  function closeEditor() {
    setEdit(null)
    if (params.has("addYear")) window.history.replaceState(null, "", returnPath)
  }
  function renderTerms(items: Semester[], today: string, year?: Year) {
    return <ul className="divide-y">
      {items.map(term => {
        const classes = index.byTerm.get(term.id) ?? []
        const campusId = term.campusId ?? year?.campusId ?? null
        const create = new URLSearchParams({
          organizationId: term.organizationId, campusId: campusId ?? "all",
          yearId: term.academicYearId, termId: term.id,
        })
        return <li key={term.id}
          className="grid min-w-0 gap-x-4 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_minmax(12rem,1fr)_auto] md:items-center">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h4 className="min-w-0 font-semibold">{term.sequence}. {term.name}</h4>
            {year && <CalendarStatus status={scheduleStatus(term, today)} />}
          </div>
          <div className="text-sm">
            <p>{dateString(term.startsAt)} – {dateString(term.endsAt)}</p>
            <p className="text-muted-foreground">{!year && schoolName(term.organizationId) + " ·"} {campus(campusId)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            {year && (classes.length > 0
              ? <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => setClassList({
                  title: `${yearLabel(year)} · ${term.name}`, items: classes,
                })}>View classes ({classes.length})</Button>
              : superAdmin && year.isActive && term.isActive
                ? <Button size="sm" variant="outline" asChild className="min-h-10"><Link href={`/admin/classes/new?${create}`}>Create class</Link></Button>
                : <span className="text-sm text-muted-foreground">0 classes</span>)}
            <Button size="sm" variant="outline" className="min-h-10" onClick={() => setEdit({ type: "term", year, term })}>Edit term</Button>
          </div>
        </li>
      })}
    </ul>
  }

  return <div className="mx-auto w-full min-w-0 max-w-[1216px] [overflow-wrap:anywhere]">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-5">
      <h1 className="text-2xl font-semibold sm:text-3xl">Academic Calendar</h1>
      {schools.length > 0 && <Button onClick={() => setEdit({ type: "year" })}>
        <Plus aria-hidden />Add academic year
      </Button>}
    </header>
    {message && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-900" role="status">{message}</p>}
    {params.has("deleteError") ? <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">
      Could not delete this entry. It may have changed or have linked records. Refresh and check the calendar.
    </p> : <DeleteStatusBanner deleted={params.get("deleted") ?? undefined} />}
    {!!hasAlerts && <div className="mb-5 rounded-md border-l-4 border-amber-500 bg-amber-50 px-4 py-3 text-amber-950">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <h2 className="flex items-center gap-2 font-semibold"><CircleAlert aria-hidden className="size-5" />Needs attention</h2>
        {missingYears.length > 0 && <button className="min-h-10 text-left text-sm font-semibold underline underline-offset-4"
          aria-pressed={setupOnly} onClick={() => filter("", school?.id, undefined, !setupOnly)}>
          {setupOnly ? "Show all years" : `${missingYears.length} ${missingYears.length === 1 ? "year needs" : "years need"} terms`}
        </button>}
        {[{ title: "Classes without a term", items: index.missing }, { title: "Check class schedule", items: index.inconsistent }].map(({title, items}) =>
          items.length > 0 ?
            <button key={title} className="min-h-10 text-left text-sm font-semibold underline underline-offset-4"
              onClick={() => setClassList({title, items})}>{title} ({items.length})</button> : null)}
      </div>
      {index.review.length > 0 && <div className="mt-2 border-t border-amber-300 pt-3">
        <h3 className="font-semibold">Terms to review ({index.review.length})</h3>
        <p className="text-sm">Check the school, campus and year dates before using these terms.</p>
        {renderTerms(index.review, "")}
      </div>}
    </div>}
    <div role="search" className="mb-6 flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap">
      {!superAdmin && schools.length > 1 && <select className={selectStyle} aria-label="Filter by school"
        value={school?.id ?? ""} onChange={e => filter(q, e.target.value)}>
        <option value="">All schools</option>
        {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>}
      <select className={selectStyle} aria-label="Filter by academic year" value={selected?.id ?? ""}
        onChange={e => filter(q, school?.id, e.target.value)}>
        <option value="">All academic years</option>
        {available.map(y => <option key={y.id} value={y.id}>
          {yearLabel(y)} · {school ? "" : schoolName(y.organizationId) + " · "}{campus(y.campusId)}
        </option>)}
      </select>
      <div className="relative min-w-0 flex-1 sm:min-w-52">
        <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" />
        <Input type="search" aria-label="Search years and terms" placeholder="Year, term or campus"
          className="min-h-11 pl-10" value={q} onChange={e => filter(e.target.value, school?.id, selected?.id, setupOnly)} />
      </div>
      {(q || selected || setupOnly || (school && schools.length > 1)) &&
        <Button variant="outline" onClick={() => filter("")}>Reset</Button>}
    </div>
    {!visible.length && <p className="py-6 text-muted-foreground">
      {setupOnly ? "No more years need terms." : q || selected ? "No matching years or terms." : "No academic years yet. Add an academic year to start scheduling terms."}
    </p>}
    {groups.map(({ school: currentSchool, years: schoolYears }) =>
      <div key={currentSchool.id} className="mb-8">
        <h2 className="border-b-2 border-[#2F3A3F] pb-2 text-xl font-bold">{currentSchool.name}</h2>
        {schoolYears.map(year => {
          const group = index.byYear.get(year.id) ?? []
          const today = currentSchool.today ?? ""
          const canCopy = available.some(y => y.organizationId === year.organizationId && y.campusId === year.campusId
            && y.startsAt.getUTCFullYear() < year.startsAt.getUTCFullYear()
            && index.byYear.get(y.id)?.some(term => !term.campusId || term.campusId === year.campusId))
          const add = <Button size="sm" className="min-h-10" onClick={() => setEdit({ type: "term", year })}>
            <CalendarPlus aria-hidden />Add term
          </Button>
          return <section key={year.id} aria-labelledby={`year-${year.id}`} className="border-b py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 basis-56">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold" id={`year-${year.id}`}>{yearLabel(year)}</h3>
                  <CalendarStatus status={scheduleStatus(year, today, !group.length)} />
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{campus(year.campusId)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {group.length > 0 && add}
                {year.writable && <Button size="sm" variant="outline" className="min-h-10"
                  onClick={() => setEdit({ type: "year", year })}>Edit year</Button>}
              </div>
            </div>
            {group.length > 0 ?
              <div className="mt-3 border-t">{renderTerms(matches(year) ? group : group.filter(matches), today, year)}</div> :
              <div className={`mt-3 flex flex-wrap items-center gap-2 rounded-md px-3 py-2 ${year.isActive ? "bg-amber-50 text-amber-950" : "bg-muted text-muted-foreground"}`}>
                <p className="mr-auto text-sm font-medium">No terms scheduled.</p>
                {add}
                {canCopy && year.writable && <Button variant="outline" size="sm" className="min-h-10"
                  onClick={() => setEdit({ type: "copy", year })}><Copy aria-hidden />Copy terms</Button>}
              </div>}
          </section>
        })}
      </div>)}
    {classList && <Dialog open onOpenChange={open => { if (!open) setClassList(null) }}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{classList.title} ({classList.items.length})</DialogTitle>
          <DialogDescription>Open a class to check its schedule.</DialogDescription>
        </DialogHeader>
        <ul className="min-w-0 divide-y">{classList.items.map(item => {
          const year = index.yearById.get(item.academicYearId)
          return <li key={item.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3">
            <div className="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]">
              <p className="font-semibold">{item.name}</p>
              <p className="text-sm text-muted-foreground">{[schoolName(item.organizationId), campus(item.campusId), year && yearLabel(year)].filter(Boolean).join(" · ")}</p>
            </div>
            <Button variant="outline" asChild>
              <Link href={`/admin/classes/${encodeURIComponent(item.id)}`}>Manage<span className="sr-only"> {item.name}</span></Link>
            </Button>
          </li>
        })}</ul>
      </DialogContent>
    </Dialog>}
    {edit && <CalendarEditor edit={edit} schools={schools} years={years} terms={terms}
      schoolId={school?.id ?? selected?.organizationId} returnPath={returnPath}
      initialCampusId={params.get("campusId") ?? undefined}
      close={closeEditor}
      saved={(name, organizationId, yearId) => {
        setEdit(null)
        filter("", organizationId, yearId)
        setMessage(`${name} saved.`)
      }} />}
  </div>
}
