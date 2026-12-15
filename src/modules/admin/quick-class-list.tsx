"use client"

import { CircleCheck, Plus, Search, UserPlus } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { QuickClass } from "./quick-enrollment-types"
import { rosterPath } from "./quick-roster-shared"

type Entry = QuickClass & { course: string; department?: string }
type School = { id: string; name: string }
const pageSize = 25

export function QuickClassList({ superAdmin, schools, classes }: {
  superAdmin: boolean
  schools: School[]
  classes: Entry[]
}) {
  const params = useSearchParams()
  const [query, setQuery] = useState(params.get("q") ?? "")
  const field = useRef<HTMLInputElement>(null)
  const created = superAdmin ? classes.find(c => c.id === params.get("created")) : undefined
  const school = schools.length === 1 ? schools[0] :
    schools.find(s => s.id === (created?.organizationId ?? params.get("organizationId")))
  const needle = query.trim().toLowerCase()
  const filtered = classes.filter(item =>
    (!school || item.organizationId === school.id) &&
    [item.name, item.course, item.department, item.instructor, item.campusName, item.term]
      .some(text => text?.toLowerCase().includes(needle))
  )
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1))
  const schoolQuery = school ? `?organizationId=${encodeURIComponent(school.id)}` : ""
  const enrollment = new URLSearchParams(schoolQuery)
  if (needle) enrollment.set("listQ", query.trim())
  if (page > 1) enrollment.set("listPage", String(page))
  const returnQuery = enrollment.size ? `?${enrollment}` : ""
  const enrolledQuery = new URLSearchParams(enrollment)
  enrolledQuery.set("tab", "enrolled")
  function update(nextQuery: string, schoolId = school?.id, nextPage = 1) {
    const filters = new URLSearchParams()
    if (schoolId) filters.set("organizationId", schoolId)
    if (nextQuery.trim()) filters.set("q", nextQuery)
    if (nextPage > 1) filters.set("page", String(nextPage))
    setQuery(nextQuery)
    window.history.replaceState(null, "", `/admin/classes${filters.size ? `?${filters}` : ""}`)
    if (nextPage !== page) field.current?.focus()
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] [overflow-wrap:anywhere]">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold sm:text-3xl">Classes</h1>
          {school && <p className="mt-2 text-sm text-muted-foreground">{school.name}</p>}
        </div>
        {schools.length > 0 && (superAdmin ? (
          <Button asChild className="px-3 max-sm:text-sm">
            <Link href={`/admin/classes/new${schoolQuery}`}><Plus aria-hidden />Create class</Link>
          </Button>
        ) : (
          <Button asChild variant="outline" className="px-3 max-sm:text-sm">
            <Link href={`/admin/classes/student/new${returnQuery}`}><UserPlus aria-hidden />New student</Link>
          </Button>
        ))}
      </header>
      {params.get("unavailable") === "1" && (
        <p role="alert" className="mb-5 rounded-lg bg-amber-50 p-4 text-amber-950">
          This class is unavailable. Choose a class you manage from the list below.
        </p>
      )}
      {created && <p role="status" className="mb-5 flex items-start gap-2 rounded-lg bg-emerald-50 p-4 text-emerald-900">
        <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
        {created.name} created. {created.instructor} assigned as instructor.
      </p>}
      <div role="search" className="mb-4 flex flex-col gap-3 sm:flex-row">
        {schools.length > 1 && <select aria-label="School" className="min-h-11 min-w-0 rounded-lg border border-input bg-background px-3 sm:w-1/3"
          value={school?.id ?? ""} onChange={event => update(query, event.target.value)}>
          <option value="">All schools</option>
          {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>}
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" />
          <Input ref={field} type="search" maxLength={150} aria-label="Search by course, instructor or department"
            placeholder="Course, instructor or dept." className="pl-10 md:text-base"
            value={query} onChange={event => update(event.target.value)} />
        </div>
      </div>
      <p className="sr-only" role="status">{filtered.length} classes</p>
      {!filtered.length && <div className="space-y-3 border-b py-6">
        <p>{needle ? "No matching classes." : "No classes with an assigned instructor are open for enrollment."}</p>
        {needle && <Button variant="outline" onClick={() => { update(""); field.current?.focus() }}>Clear search</Button>}
      </div>}
      <ul>
        {filtered.slice((page - 1) * pageSize, page * pageSize).map(c => {
          const full = c.capacity !== null && c.enrolled >= c.capacity
          return <li key={c.id} className="grid min-w-0 items-center gap-x-5 gap-y-2 border-b py-5 sm:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto_auto]">
            <div>
              <h2 className="text-lg font-semibold">
                <Link className="underline-offset-4 hover:underline" href={`/admin/class-sections/${c.id}`}>{c.name}</Link>
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{[!school && c.organizationName, c.campusName, c.department].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="sm:col-start-1 xl:col-start-auto">
              <span className="font-semibold">{c.instructor}</span>
              <p className="mt-1 text-sm text-muted-foreground">{c.term}</p>
            </div>
            <p className="font-medium tabular-nums sm:col-start-1 xl:col-start-auto">
              {c.enrolled}{c.capacity !== null && ` / ${c.capacity}`} enrolled{full && " · Full"}
            </p>
            <Button asChild variant={created?.id === c.id ? "default" : "outline"}
              className="max-sm:mt-2 sm:col-start-2 sm:row-span-3 sm:row-start-1 xl:col-auto xl:row-auto">
              <Link prefetch={false} href={rosterPath(c.id) + (full ? `?${enrolledQuery}` : returnQuery)}>
                <UserPlus aria-hidden />{full ? "View roster" : "Enroll students"}<span className="sr-only"> for {c.name} · {c.instructor}</span>
              </Link>
            </Button>
          </li>
        })}
      </ul>
      {pages > 1 && <nav className="mt-5 flex flex-wrap items-center justify-between gap-2" aria-label="Class pages">
        <Button variant="outline" disabled={page <= 1} onClick={() => update(query, school?.id, page - 1)}>Previous</Button>
        <span>{page} / {pages}</span>
        <Button variant="outline" disabled={page >= pages} onClick={() => update(query, school?.id, page + 1)}>Next</Button>
      </nav>}
      <nav aria-label="Detailed class management" className="mt-6 flex flex-wrap gap-x-6 text-sm font-medium text-primary">
        <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href={`/admin/courses${schoolQuery}`}>Courses</Link>
        <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href={`/admin/class-sections${schoolQuery}`}>Class Sections</Link>
      </nav>
    </div>
  )
}
