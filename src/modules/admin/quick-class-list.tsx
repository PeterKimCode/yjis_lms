"use client"

import { CircleCheck, Plus, Search, UserPlus } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useRef, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { QuickClass } from "./quick-enrollment-types"
import { rosterPath } from "./quick-roster-shared"

type Common = {
  id: string; name: string; organizationId: string; organizationName: string; campusName: string
  code: string | null; department?: string; credits?: string; mode: string
}
type Entry = Common & QuickClass & {
  subject: string; status: string; quickEnroll: boolean; sectionCode: string | null
}
type Subject = Common & { count: number; description: string | null }
type School = { id: string; name: string; isActive: boolean }
const pageSize = 25
const filters = [
  ["", "All"], ["open", "Available seats"], ["unassigned", "Instructor needed"],
  ["ended", "Ended"], ["unused", "Not yet offered"], ["subjects", "Subject settings"],
]
const isFull = (c: Entry) => c.capacity !== null && c.enrolled >= c.capacity

export function QuickClassList({ superAdmin, canRegister, schools, classes, subjects, children }: {
  superAdmin: boolean
  canRegister: boolean
  schools: School[]
  classes: Entry[]
  subjects: Subject[]
  children: ReactNode
}) {
  const params = useSearchParams()
  const [query, setQuery] = useState(params.get("q") ?? "")
  const field = useRef<HTMLInputElement>(null)
  const created = superAdmin ? classes.find(c => c.id === params.get("created")) : undefined
  const school = schools.length === 1 ? schools[0] :
    schools.find(s => s.id === (created?.organizationId ?? params.get("organizationId")))
  const filter = filters.find(([value]) => value === params.get("filter"))?.[0] ?? ""
  const needle = query.trim().toLowerCase()
  const matches = (item: Entry | Subject) =>
    (!school || item.organizationId === school.id) &&
    [item.name, item.code, item.department, item.organizationName, item.campusName,
      ...("subject" in item ? [item.subject, item.instructor, item.term, item.sectionCode] : [item.description])]
      .some(text => text?.toLowerCase().includes(needle))
  const filtered: (Entry | Subject)[] = [
    ...classes.filter(c => {
      if (!matches(c)) return false
      if (filter === "open") return !c.status && !isFull(c)
      if (filter === "unassigned") return c.status === "Unassigned" || c.status === "Check instructor"
      if (filter === "ended") return c.status === "Ended"
      return !filter
    }),
    ...subjects.filter(s => matches(s) && (filter === "subjects" || ((!filter || filter === "unused") && !s.count))),
  ]
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1))
  const schoolQuery = school ? `?organizationId=${encodeURIComponent(school.id)}` : ""
  const enrollment = new URLSearchParams(schoolQuery)
  if (needle) enrollment.set("listQ", query.trim())
  if (page > 1) enrollment.set("listPage", String(page))
  if (filter) enrollment.set("listFilter", filter)
  const returnQuery = enrollment.size ? `?${enrollment}` : ""
  const enrolledQuery = new URLSearchParams(enrollment)
  enrolledQuery.set("tab", "enrolled")
  function update(nextQuery: string, schoolId = school?.id, nextPage = 1, nextFilter = filter) {
    const selection = new URLSearchParams()
    if (schoolId) selection.set("organizationId", schoolId)
    if (nextQuery.trim()) selection.set("q", nextQuery)
    if (nextPage > 1) selection.set("page", String(nextPage))
    if (nextFilter) selection.set("filter", nextFilter)
    setQuery(nextQuery)
    window.history.replaceState(null, "", `/admin/classes${selection.size ? `?${selection}` : ""}`)
    if (nextPage !== page) field.current?.focus()
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] [overflow-wrap:anywhere]">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <div className="min-w-0 flex-1 basis-44">
          <h1 className="text-2xl font-semibold sm:text-3xl">Classes</h1>
          {school && <p className="mt-2 text-sm text-muted-foreground">{school.name}</p>}
        </div>
        {schools.length > 0 && <div className="flex flex-wrap items-center gap-2">
          {canRegister && !superAdmin && <Button asChild>
            <Link href={`/admin/classes/student/new${returnQuery}`}><UserPlus aria-hidden />New student</Link>
          </Button>}
          <Button asChild variant={superAdmin || !canRegister ? "default" : "outline"} className="max-sm:px-3 max-sm:text-sm">
            <Link href={`/admin/classes/${superAdmin ? "new" : "setup"}${returnQuery}`}><Plus aria-hidden className="max-sm:hidden" />Create class</Link>
          </Button>
          {(filter === "subjects" || filter === "unused" || !subjects.length) && <Button asChild variant="outline">
            <Link href={`/admin/classes/subjects/new${returnQuery}`}>Add subject</Link>
          </Button>}
        </div>}
      </header>
      <div className="mb-4 space-y-3">
        {children}
        {params.get("unavailable") === "1" && (
          <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-950">
            This class is unavailable. Choose a class you manage from the list below.
          </p>
        )}
        {created && <p role="status" className="flex items-start gap-2 rounded-lg bg-emerald-50 p-4 text-emerald-900">
          <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
          {created.name} created. {created.instructor} assigned as instructor.
        </p>}
      </div>
      <div role="search" className="mb-4 flex flex-col gap-3 sm:flex-row">
        {schools.length > 1 && <select aria-label="School" className="min-h-11 min-w-0 rounded-lg border border-input bg-background px-3 sm:w-1/3"
          value={school?.id ?? ""} onChange={event => update(query, event.target.value)}>
          <option value="">All schools</option>
          {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>}
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" />
          <Input ref={field} type="search" maxLength={150} aria-label="Search by class, subject, instructor or department"
            placeholder="Class, subject, instructor or dept." className="pl-10 md:text-base"
            value={query} onChange={event => update(event.target.value)} />
        </div>
        <select aria-label="Filter classes" className="min-h-11 min-w-0 rounded-lg border border-input bg-background px-3 sm:max-w-[30%]"
          value={filter} onChange={event => update(query, school?.id, 1, event.target.value)}>
          {filters.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </div>
      <p className="text-sm text-muted-foreground" role="status">{filtered.length} {filtered.length === 1 ? "result" : "results"}</p>
      {!filtered.length && <div className="space-y-3 border-b py-6">
        <p>{needle || filter ? "No matching results." : "No classes or subjects yet."}</p>
        {(needle || filter) && <Button variant="outline" onClick={() => { update("", school?.id, 1, ""); field.current?.focus() }}>Clear filters</Button>}
      </div>}
      <ul>
        {filtered.slice((page - 1) * pageSize, page * pageSize).map(c => {
          const section = "subject" in c
          const full = section && isFull(c)
          const detail = `/admin/classes/${section ? "" : "subjects/"}${encodeURIComponent(c.id)}${returnQuery}`
          const activeSchool = schools.find(s => s.id === c.organizationId)?.isActive
          const createQuery = new URLSearchParams(enrollment)
          createQuery.set("organizationId", c.organizationId)
          createQuery.set("subjectId", c.id)
          const create = `/admin/classes/${superAdmin && activeSchool ? "new" : "setup"}?${createQuery}`
          return <li key={`${section ? "class" : "subject"}-${c.id}`} className="grid min-w-0 items-center gap-x-5 gap-y-2 border-b py-5 sm:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_9rem_18rem]">
            <div>
              <h2 className="text-lg font-semibold">
                <Link prefetch={false} className="underline-offset-4 hover:underline" href={detail}>{c.name}</Link>
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{[!school && c.organizationName, c.campusName, c.department].filter(Boolean).join(" · ")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{[
                section && !c.name.includes(c.subject) && c.subject, c.code, c.mode[0] + c.mode.slice(1).toLowerCase(),
                c.credits && `${c.credits} credits`,
              ].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="sm:col-start-1 xl:col-start-auto">
              {section ? <>
                <span className="font-semibold">{c.instructor}</span>
                <p className="mt-1 text-sm text-muted-foreground">{c.term}</p>
              </> : <span className="font-medium">{c.count ? `${c.count} ${c.count === 1 ? "class" : "classes"}` : "Not yet offered"}</span>}
            </div>
            <div className="font-medium tabular-nums sm:col-start-1 xl:col-start-auto">
              {section && <>
                <p>{c.enrolled}{c.capacity !== null && ` / ${c.capacity}`} enrolled{full && " · Full"}</p>
                {c.status && <p className="mt-1 text-sm text-amber-900">{c.status}</p>}
              </>}
            </div>
            <div className="flex flex-wrap items-center gap-2 max-sm:mt-1 sm:col-start-2 sm:row-span-3 sm:row-start-1 sm:justify-end xl:col-auto xl:row-auto">
              <Button asChild variant="outline">
                <Link prefetch={false} href={detail}>{section ? "Manage" : "Edit subject"}<span className="sr-only"> {c.name}</span></Link>
              </Button>
              {section && c.quickEnroll && <Button asChild variant={created?.id === c.id ? "default" : "outline"}>
                <Link prefetch={false} href={rosterPath(c.id) + (full ? `?${enrolledQuery}` : returnQuery)}>
                  <UserPlus aria-hidden />{full ? "View roster" : "Enroll students"}<span className="sr-only"> for {c.name} · {c.instructor}</span>
                </Link>
              </Button>}
              {!section && <Button asChild variant="outline">
                <Link prefetch={false} href={create}>Create class<span className="sr-only"> for {c.name}</span></Link>
              </Button>}
            </div>
          </li>
        })}
      </ul>
      {pages > 1 && <nav className="mt-5 flex flex-wrap items-center justify-between gap-2" aria-label="Class pages">
        <Button variant="outline" disabled={page <= 1} onClick={() => update(query, school?.id, page - 1)}>Previous</Button>
        <span>{page} / {pages}</span>
        <Button variant="outline" disabled={page >= pages} onClick={() => update(query, school?.id, page + 1)}>Next</Button>
      </nav>}
    </div>
  )
}
