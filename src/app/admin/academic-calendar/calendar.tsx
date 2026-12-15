"use client"

import type { AcademicYear, Term } from "@prisma/client"
import { Plus } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { deleteAdminEntity } from "@/modules/admin/actions"
import { ActiveBadge, DeleteStatusBanner, matchesSearch } from "@/modules/admin/components"
import { ConfirmDeleteForm } from "@/modules/admin/delete-button"
import { CalendarEditor, dateString } from "./editor"

export type School = {
  id: string
  name: string
  schoolWide: boolean
  campuses: { id: string; name: string }[]
}
export type Year = Omit<AcademicYear, "createdAt" | "updatedAt"> & { writable: boolean }
export type Semester = Omit<Term, "createdAt" | "updatedAt">
export type Edit = { type: "year"; year?: Year } | { type: "term"; year?: Year; term?: Semester }

const selectStyle = "h-11 min-w-0 rounded-lg border border-input bg-background px-3 sm:max-w-[32%]"
const basePath = "/admin/academic-calendar"

export function AcademicCalendar({ schools, years, terms }: {
  schools: School[]; years: Year[]; terms: Semester[]
}) {
  const params = useSearchParams()
  const [edit, setEdit] = useState<Edit | null>(null)
  const [message, setMessage] = useState("")
  const [q, setQuery] = useState(params.get("q") ?? "")
  const school = schools.length === 1 ? schools[0] : schools.find(s => s.id === params.get("organizationId"))
  const available = years.filter(y => !school || y.organizationId === school.id)
  const selected = available.find(y => y.id === params.get("yearId"))
  const campuses = new Map(schools.flatMap(s => s.campuses).map(c => [c.id, c.name]))
  const campus = (id: string | null) => id ? campuses.get(id) ?? "Check campus" : "School-wide"
  const schoolName = (id: string) => schools.find(s => s.id === id)?.name
  const matches = (item: Year | Semester) => matchesSearch(q, [
    item.name, campus(item.campusId), schoolName(item.organizationId),
  ])
  const byYear = new Map<string, Semester[]>()
  const yearIndex = new Map(available.map(y => [y.id, y]))
  for (const term of terms) {
    if (school && term.organizationId !== school.id) continue
    const year = yearIndex.get(term.academicYearId)
    const key = year && year.organizationId === term.organizationId ? year.id : ""
    const group = byYear.get(key) ?? []
    group.push(term)
    byYear.set(key, group)
  }
  const visible = available.filter(year => (!selected || selected.id === year.id)
    && (matches(year) || byYear.get(year.id)?.some(matches)))
  const unlinked = selected ? [] : (byYear.get("") ?? []).filter(matches)

  function path(query: string, organizationId?: string, yearId?: string) {
    const filters = new URLSearchParams()
    if (query) filters.set("q", query)
    if (organizationId) filters.set("organizationId", organizationId)
    if (yearId) filters.set("yearId", yearId)
    return filters.size ? `${basePath}?${filters}` : basePath
  }
  const returnPath = path(q, school?.id, selected?.id)
  function filter(query: string, organizationId?: string, yearId?: string) {
    setMessage("")
    setQuery(query)
    window.history.replaceState(null, "", path(query, organizationId, yearId))
  }

  function renderTerms(items: Semester[], year?: Year) {
    return <ul className="divide-y">
      {items.map(term => <li key={term.id}
        className="grid min-w-0 gap-3 py-3 sm:grid-cols-2 sm:items-center xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="min-w-0 font-medium">{term.sequence}. {term.name}</h3>
          <ActiveBadge active={term.isActive} />
        </div>
        <div className="text-sm">
          <p>{dateString(term.startsAt)} – {dateString(term.endsAt)}</p>
          <p className="text-muted-foreground">{!year && schoolName(term.organizationId)} {campus(term.campusId)}</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-1">
          <Button size="sm" variant="outline" onClick={() => setEdit({ type: "term", year, term })}>Edit term</Button>
          <ConfirmDeleteForm action={deleteAdminEntity} entity="term" id={term.id} returnPath={returnPath}
            label="Delete term" message={`Delete “${term.name}” from ${year?.name ?? "this year"}?`}
            warning="Classes, grades and documents linked to this term may lose their term information. This cannot be undone." />
        </div>
      </li>)}
    </ul>
  }

  return <div className="mx-auto w-full min-w-0 max-w-[1216px] [overflow-wrap:anywhere]">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-5">
      <h1 className="text-2xl font-semibold sm:text-3xl">Academic Calendar</h1>
      {schools.length > 0 && <Button onClick={() => setEdit({ type: "year" })}>
        <Plus aria-hidden />Add academic year
      </Button>}
    </header>
    <div role="search" className="mb-4 flex flex-col gap-3 sm:flex-row">
      {schools.length > 1 && <select className={selectStyle} aria-label="Filter by school"
        value={school?.id ?? ""} onChange={e => filter(q, e.target.value)}>
        <option value="">All schools</option>
        {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>}
      <select className={selectStyle} aria-label="Filter by academic year" value={selected?.id ?? ""}
        onChange={e => filter(q, school?.id, e.target.value)}>
        <option value="">All academic years</option>
        {available.map(y => <option key={y.id} value={y.id}>
          {y.name} · {school ? "" : schoolName(y.organizationId) + " · "}{campus(y.campusId)}
        </option>)}
      </select>
      <Input type="search" aria-label="Search years and terms" placeholder="Year, term or campus"
        className="min-w-0 flex-1 max-sm:flex-none" value={q} onChange={e => filter(e.target.value, school?.id, selected?.id)} />
      {(q || selected || (school && schools.length > 1)) &&
        <Button variant="outline" onClick={() => filter("")}>Reset</Button>}
    </div>
    {message && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-900" role="status">{message}</p>}
    <DeleteStatusBanner deleted={params.get("deleted") ?? undefined} deleteError={params.get("deleteError") ?? undefined} />
    {!visible.length && !unlinked.length && <p className="py-6 text-muted-foreground">
      {q || selected ? "No matching years or terms." : "No academic years yet. Add an academic year to start scheduling terms."}
    </p>}
    {visible.map(year => {
      const group = byYear.get(year.id) ?? []
      return <section key={year.id} aria-labelledby={`year-${year.id}`} className="border-b py-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div className="min-w-0 flex-1 basis-64">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold" id={`year-${year.id}`}>{year.name}</h2>
              <ActiveBadge active={year.isActive} />
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {schoolName(year.organizationId)} · {campus(year.campusId)} · {year.startsAt.getUTCFullYear()}–{year.endsAt.getUTCFullYear()}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setEdit({ type: "term", year })}>Add term</Button>
            {year.writable && <>
              <Button size="sm" variant="outline" onClick={() => setEdit({ type: "year", year })}>Edit year</Button>
              <ConfirmDeleteForm action={deleteAdminEntity} entity="academicYear" id={year.id}
                label="Delete year" returnPath={path(q, school?.id)}
                message={`Delete “${year.name}” at ${schoolName(year.organizationId)}?`}
                warning="Deleting this year also permanently deletes its terms, homerooms, classes and class records. To keep them, edit the year and turn off Active." />
            </>}
          </div>
        </div>
        {group.length ? renderTerms(matches(year) ? group : group.filter(matches), year)
          : <p className="pt-3 text-sm text-muted-foreground">No terms yet.</p>}
      </section>
    })}
    {unlinked.length > 0 && <section className="py-5">
      <h2 className="text-xl font-semibold">Terms to review</h2>
      <p>Check the school and academic year before editing these terms.</p>
      {renderTerms(unlinked)}
    </section>}
    {edit && <CalendarEditor edit={edit} schools={schools} years={years}
      schoolId={school?.id} terms={byYear.get(edit.year?.id ?? "") ?? []}
      close={() => setEdit(null)}
      saved={(name, organizationId, yearId) => {
        setEdit(null)
        filter("", organizationId, yearId)
        setMessage(`${name} saved.`)
      }} />}
  </div>
}
