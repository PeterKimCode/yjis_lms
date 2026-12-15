"use client"

import { Switch } from "@/components/ui/switch"
import { HelpTooltip } from "@/components/help-tooltip"

import Link from "next/link"
import { useEffect, useState, useTransition } from "react"
import { useRouter, unstable_rethrow } from "next/navigation"
import { Check, ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { DataTable, TableCell, TableRow } from "./components"
import { updateEnrollment } from "./actions"
import { enrollFromUserPage } from "./user-enrollment-actions"
import { loadUserEnrollmentPage } from "./user-enrollment-query"
import type { getUserEnrollmentData } from "./user-enrollment-data"

type EnrollmentData = NonNullable<Awaited<ReturnType<typeof getUserEnrollmentData>>>
type Query = Parameters<typeof loadUserEnrollmentPage>[0]
const tabs = ["All", "Enrolled", "Not enrolled", "Other status"] as const

export function UserEnrollmentPanel({ userId, userName = "this student", data: initialData }: { userId: string; userName?: string; data: EnrollmentData }) {
  const router = useRouter()
  const [data, setData] = useState(initialData)
  const [search, setSearch] = useState(initialData.q)
  const [selected, setSelected] = useState<string[]>([])
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState("")
  const section = data.sections.find((item) => item.id === data.sectionId)
  const rows = data.mode === "student" ? data.sections.map((item) => ({
    id: item.id, name: item.name, detail: `${item.course} · ${item.teachers}`,
    campus: item.campus, extra: [item.grade, item.term, item.code].filter(value => value !== "-").join(" · "),
    enrollmentId: item.enrollments.find((enrollment) => enrollment.studentId === userId)?.id,
    status: item.enrollments.find((enrollment) => enrollment.studentId === userId)?.status ?? "NOT_ENROLLED",
    active: data.subjectActive, issue: item.issue, places: `${item.enrolled}/${item.capacity ?? "Unlimited"}`,
    lessonCompletion: `${item.completedLessonCount}/${item.lessonCount}`,
    href: `/admin/classes/${item.id}`,
  })) : data.students.map((student) => ({
    id: student.id, name: student.name, detail: student.email ?? "-", campus: "", extra: "", enrollmentId: undefined,
    status: section?.enrollments.find((enrollment) => enrollment.studentId === student.id)?.status ?? "NOT_ENROLLED",
    active: student.isActive, issue: student.issue, places: "", lessonCompletion: "", href: `/admin/users/${student.id}`,
  }))
  const eligible = rows.filter((row) => row.status === "NOT_ENROLLED" && row.active && !row.issue).map((row) => row.id)
  const selectedHere = eligible.filter((id) => selected.includes(id))
  const offPageCount = selected.length - selectedHere.length
  const maxSelections = 100
  const currentQuery: Query = { userId, page: data.page, q: data.q, tab: data.tab, sectionId: data.sectionId }

  useEffect(() => {
    if (!selected.length) return
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }
    function onLink(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download") ||
        link.origin !== window.location.origin || link.pathname === window.location.pathname ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return
      if (!window.confirm(`Leave without enrolling ${selected.length} selection(s)?`)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    document.addEventListener("click", onLink, true)
    window.addEventListener("beforeunload", beforeUnload)
    return () => {
      document.removeEventListener("click", onLink, true)
      window.removeEventListener("beforeunload", beforeUnload)
    }
  }, [selected.length])

  async function reload(overrides: Partial<Query> = {}, clearSelection = false) {
    const result = await loadUserEnrollmentPage({ ...currentQuery, ...overrides })
    if (!result) throw new Error("Unavailable")
    setData(result)
    if (clearSelection) {
      setSelected([])
    } else if (result.sectionId !== data.sectionId || result.mode !== data.mode) {
      setSelected([])
      if (selected.length) setMessage("The class or role changed. Review the new list and select again.")
    } else {
      // Never carry a selection whose enrollment or active status changed while paging.
      const changedIds = result.mode === "student"
        ? result.sections.filter(item => !result.subjectActive || item.enrollments.length).map(item => item.id)
        : result.students.filter(student => !student.isActive ||
            result.sections[0]?.enrollments.some(enrollment => enrollment.studentId === student.id)).map(student => student.id)
      if (selected.some(id => changedIds.includes(id))) {
        setSelected(selected.filter(id => !changedIds.includes(id)))
        setMessage("Some selections are no longer available and were removed. Check the count before enrolling.")
      }
    }
  }
  function navigate(overrides: Partial<Query>) {
    const next = { ...currentQuery, ...overrides }
    const scopeChanged = next.sectionId !== data.sectionId || next.tab !== data.tab || next.q.trim() !== data.q
    if (selected.length && scopeChanged &&
      !window.confirm(`Changing the class or filters clears ${selected.length} enrollment selection(s). Continue?`)) return
    startTransition(async () => {
      setMessage("")
      try { await reload(overrides, scopeChanged) }
      catch { setMessage("Unable to load results. Please try again.") }
    })
  }
  function enroll() {
    if (pending || !selected.length) return
    const subject = data.mode === "student" ? `Enroll ${userName} in ${selected.length} class(es)?` :
      `Enroll ${selected.length} student(s) in ${section?.name}?`
    const selectedNames = rows.filter(row => selectedHere.includes(row.id)).map(row => row.name).join("\n")
    const otherPages = offPageCount ? `\nPlus ${offPageCount} selection(s) on other pages.` : ""
    if (!window.confirm(`${subject}\n${selectedNames}${otherPages}`)) return
    startTransition(async () => {
      try {
        const result = await enrollFromUserPage({ userId, mode: data.mode, sectionId: data.sectionId, selectedIds: selected })
        setMessage(result.message)
        window.dispatchEvent(new CustomEvent("lms-toast", { detail: { message: result.message, tone: result.ok ? "success" : "error" } }))
        if (result.ok) {
          setSelected([])
          try { await reload({}, true) } catch { setMessage("Enrollment saved. Refresh to see the updated list.") }
          router.refresh()
        }
      } catch { setMessage("Could not confirm enrollment. Check the class list before trying again.") }
    })
  }
  function checkbox(row: typeof rows[number]) {
    return <Switch aria-label={`Select ${row.name} for enrollment`} checked={selectedHere.includes(row.id)}
      disabled={pending || !eligible.includes(row.id) || (selected.length >= maxSelections && !selectedHere.includes(row.id))}
      onChange={(event) => setSelected((values) => event.target.checked ? [...values, row.id] : values.filter((id) => id !== row.id))} />
  }
  function status(row: typeof rows[number]) {
    return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium ${row.status === "ENROLLED" ? "bg-emerald-50 text-emerald-800" : "bg-muted text-muted-foreground"}`}>
      {row.status === "ENROLLED" ? <Check className="size-4" aria-hidden /> : null}
      {row.status === "NOT_ENROLLED" ? "Not enrolled" : row.status}{!row.active ? " · Inactive" : ""}
    </span>
  }
  function edit(row: typeof rows[number]) {
    if (!row.enrollmentId) return null
    return <EditEnrollment userId={userId} userName={userName} sectionId={row.id} sectionName={row.name}
      enrollmentId={row.enrollmentId} status={row.status} disabled={pending || selected.length > 0}
      onSaved={(value) => {
        startTransition(async () => {
          const text = `${userName} · ${row.name} · ${value} saved.`
          setMessage(text)
          window.dispatchEvent(new CustomEvent("lms-toast", { detail: { message: text, tone: "success" } }))
          try { await reload() } catch { setMessage(text + " Refresh to see the updated list.") }
          router.refresh()
        })
      }} />
  }
  return <section className="min-w-0 space-y-4" aria-busy={pending}>
    {data.mode === "instructor" ? <label className="grid gap-2 text-sm"><span>Assigned class</span>
      <select disabled={pending} className="h-10 w-full rounded-md border bg-background px-3" value={data.sectionId}
        onChange={(event) => navigate({ sectionId: event.target.value, page: 1 })}>
        {!data.sectionOptions.length ? <option value="">No assigned classes in this organization</option> : null}
        {data.sectionOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label> : null}
    {data.mode === "student" || section ? <>
      {section && data.mode === "instructor" ? <Link className="text-sm text-primary underline" href={`/admin/classes/${section.id}`}>
        {section.course} · {section.campus} · {section.term} ({section.enrolled}/{section.capacity ?? "Unlimited"})
      </Link> : null}
      <div role="group" aria-label="Enrollment status" className="flex flex-wrap gap-2">
        {tabs.map((value) => <button type="button" aria-pressed={data.tab === value} key={value} disabled={pending}
          onClick={() => navigate({ tab: value, page: 1 })}
          className={`min-h-11 rounded-md px-3 py-2 text-sm ${data.tab === value ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
          {value} ({data.tabCounts[value]})
        </button>)}
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); navigate({ q: search, page: 1 }) }}>
        <Input disabled={pending} maxLength={200} className="min-h-11 min-w-0 flex-1 basis-56" aria-label="Search classes or students"
          placeholder={data.mode === "student" ? "Search class, course, teacher or code" : "Search student name or login ID"}
          value={search} onChange={(event) => setSearch(event.target.value)} />
        <Button disabled={pending} type="submit" variant="outline" className="min-h-11">Search</Button>
      </form>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span aria-live="polite">{selected.length} selected for enrollment{offPageCount ? ` · ${offPageCount} on other pages` : ""}</span>
        {selected.length ? <Button asChild variant="outline" className="min-h-11"><a href="#review-selection">Review selection</a></Button> : null}
        {selected.length ? <Button disabled={pending} variant="outline" onClick={() => setSelected([])}>Clear all selections</Button> : null}
        {selected.length && data.mode === "student" ? <span>Enroll or clear selections before editing a status.</span> : null}
        <span className="text-muted-foreground" role="status">{pending ? "Updating..." : `${rows.length} of ${data.total} shown`}</span>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Switch disabled={pending || !eligible.length || offPageCount + eligible.length > maxSelections}
          checked={eligible.length > 0 && selectedHere.length === eligible.length}
          onChange={(event) => setSelected(event.target.checked ? [...new Set([...selected, ...eligible])] : selected.filter(id => !eligible.includes(id)))} />
        Select all available results on this page
        <HelpTooltip>Selections are kept across pages for the same class and filters. Enroll up to 100 at a time.</HelpTooltip>
      </label>
      {offPageCount + eligible.length > maxSelections || selected.length >= maxSelections ? (
        <p role="status" className="text-sm">Select up to {maxSelections} at a time. {maxSelections - selected.length} more available.</p>
      ) : null}
      <div className="divide-y border-y 2xl:hidden">
        {!rows.length ? <p className="py-4 text-sm text-muted-foreground">No matching results.</p> : null}
        {rows.map((row) => <article key={row.id} className="flex min-w-0 flex-wrap items-center gap-3 py-4">
          <div className="min-w-0 grow basis-64 space-y-1 [overflow-wrap:anywhere]">
            <Link className="block font-semibold text-primary underline-offset-4 hover:underline" href={row.href}>{row.name}</Link>
            <p className="text-sm text-muted-foreground">{row.detail}</p>
            {row.status === "NOT_ENROLLED" && row.issue && <p className="text-sm text-amber-900">{row.issue}</p>}
            {data.mode === "student" ? <><p className="text-sm">{[row.campus, row.extra].filter(Boolean).join(" · ")}</p><p className="text-sm tabular-nums">
              {row.status !== "NOT_ENROLLED" ? <strong>{row.lessonCompletion} lessons completed · </strong> : null}
              {row.places} seats filled</p></> : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {status(row)}
            {edit(row)}
            {eligible.includes(row.id) ? <label className="flex min-h-11 items-center gap-2 text-sm">{checkbox(row)}Select for enrollment</label> : null}
          </div>
        </article>)}
      </div>
      <div className="hidden 2xl:block">
        <DataTable minWidth="min-w-[760px]" empty="No matching results."
          headers={data.mode === "student" ? ["Status", "Class / Course / Teachers", "Campus", "Grade / Term / Code", <span key="lesson-completion" className="inline-flex items-center gap-1">Lesson completion<HelpTooltip label="Help: Lesson completion">Completed lessons / published lessons for this student. For example, 3/4 means 3 of 4 lessons completed. Draft lessons are excluded.</HelpTooltip></span>, "Enrolled / Capacity", "Select for enrollment", "Open"] : ["Status", "Student / Login ID", "Select for enrollment", "Open"]}
          rows={rows.map((row) => <TableRow key={row.id}>
            <TableCell>{status(row)}</TableCell>
            <TableCell><div className="font-medium whitespace-normal">{row.name}</div><div className="text-sm text-muted-foreground whitespace-normal">{row.detail}</div></TableCell>
            {data.mode === "student" ? <><TableCell>{row.campus}</TableCell><TableCell>{row.extra}</TableCell><TableCell className="font-semibold tabular-nums">{row.status === "NOT_ENROLLED" ? "—" : row.lessonCompletion}</TableCell><TableCell>{row.places}</TableCell></> : null}
            <TableCell className="max-w-56 whitespace-normal">{eligible.includes(row.id) ? checkbox(row) : row.status === "NOT_ENROLLED" ? row.issue : "—"}</TableCell>
            <TableCell><div className="flex flex-wrap gap-2">{edit(row)}<Button asChild className="min-h-11" variant="outline"><Link href={row.href}>View<span className="sr-only"> {row.name}</span></Link></Button></div></TableCell>
          </TableRow>)} />
      </div>
      {data.pageCount > 1 ? <nav aria-label="Enrollment pages" className="flex flex-wrap items-center justify-end gap-3 [&_button]:size-11">
        <Button size="icon" variant="outline" aria-label="Previous page" title="Previous page" disabled={pending || data.page <= 1}
          onClick={() => navigate({ page: data.page - 1 })}><ChevronLeft /></Button>
        <span className="text-sm">Page {data.page} of {data.pageCount}</span>
        <Button size="icon" variant="outline" aria-label="Next page" title="Next page" disabled={pending || data.page >= data.pageCount}
          onClick={() => navigate({ page: data.page + 1 })}><ChevronRight /></Button>
      </nav> : null}
      <div id="review-selection" tabIndex={-1} className="flex scroll-mt-20 flex-wrap items-center justify-between gap-3 rounded-lg bg-muted p-4">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h3 className="font-semibold">Review selection</h3>
          <p className="text-sm">{data.mode === "student" ? userName : section?.name} · {selected.length} selected
            {offPageCount ? ` · ${offPageCount} on other pages` : ""}</p>
        </div>
        <Button className="min-h-11" disabled={pending || !selected.length} onClick={enroll}>Enroll selected</Button>
      </div>
      {message ? <p role="status" className="text-base font-medium [overflow-wrap:anywhere]">{message}</p> : null}
    </> : null}
  </section>
}

function EditEnrollment({ userId, userName, sectionId, sectionName, enrollmentId, status, disabled, onSaved }: {
  userId: string; userName: string; sectionId: string; sectionName: string; enrollmentId: string
  status: string; disabled: boolean; onSaved: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(status)
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  return <Dialog open={open} onOpenChange={(next) => {
    if (pending) return
    setError("")
    setValue(status)
    setOpen(next)
  }}>
    <DialogTrigger asChild>
      <Button type="button" disabled={disabled} className="min-h-11" variant="outline">Edit<span className="sr-only"> enrollment for {sectionName}</span></Button>
    </DialogTrigger>
    <DialogContent className="max-h-[85dvh] overflow-y-auto [overflow-wrap:anywhere]">
      <DialogHeader>
        <DialogTitle>Edit enrollment</DialogTitle>
        <DialogDescription>{userName} · {sectionName}</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault()
        if (disabled || pending || value === status) return
        const data = new FormData(event.currentTarget)
        startTransition(async () => {
          setError("")
          try {
            const result = await updateEnrollment(data)
            if (!result.ok) {
              setError(result.message)
              return
            }
            setOpen(false)
            onSaved(value)
          } catch (cause) {
            unstable_rethrow(cause)
            setError("Unable to confirm the change. Check the enrollment status before trying again.")
          }
        })
      }}>
        <input type="hidden" name="studentId" value={userId} />
        <input type="hidden" name="classSectionId" value={sectionId} />
        <input type="hidden" name="enrollmentId" value={enrollmentId} />
        <label className="grid gap-2 text-sm">Enrollment status
          <select className="min-h-11 rounded-md border bg-white px-3 text-base" name="status" value={value} disabled={pending}
            onChange={(event) => setValue(event.target.value)}>
            <option value="ENROLLED">Enrolled</option>
            <option value="COMPLETED">Completed</option>
            <option value="DROPPED">Dropped</option>
            <option value="WITHDRAWN">Withdrawn</option>
          </select>
        </label>
        {value === "WITHDRAWN" || value === "DROPPED" ? (
          <p role="status" className="text-sm text-amber-900">The student will lose class access. Grades and enrollment history are kept.</p>
        ) : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-wrap justify-end gap-2 [&_button]:min-h-11">
          <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Cancel</Button></DialogClose>
          <Button type="submit" disabled={disabled || pending || status === value}>{pending ? "Saving…" : "Save status"}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
}
