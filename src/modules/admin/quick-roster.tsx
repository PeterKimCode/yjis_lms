"use client"

import { Check, Search, UserPlus } from "lucide-react"
import Link from "next/link"
import { unstable_rethrow } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { BatchRosterDialog } from "./batch-roster-dialog"
import { CampusEnrollmentDialog } from "./campus-enrollment-dialog"
import { enrollQuickStudents, loadQuickRoster } from "./quick-enrollment-actions"
import type { QuickEnrollmentData, QuickStudent } from "./quick-enrollment-types"
import { RosterContext, RosterHeading, rosterPath, type rosterNavigation } from "./quick-roster-shared"

type Tab = "available" | "enrolled"
const maxBatch = 100

export function QuickRoster({ initialData, initialTab, navigation }: {
  initialData: QuickEnrollmentData
  initialTab: Tab
  navigation: ReturnType<typeof rosterNavigation>
}) {
  const [data, setData] = useState(initialData)
  const [tab, setTab] = useState(initialTab)
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<QuickStudent[]>([])
  const [reviewing, setReviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef(0)
  const status = useRef<HTMLParagraphElement>(null)
  const { section, students, page, pageSize, total } = data
  const available = tab === "available"
  const seats = section.capacity === null ? Infinity : Math.max(0, section.capacity - section.enrolled)
  const limit = Math.min(maxBatch, seats)
  const count = selected.length
  const maxPage = Math.ceil(total / pageSize)
  const noun = count === 1 ? "student" : "students"

  useEffect(() => () => clearTimeout(debounce.current), [])

  // Search terms stay out of URLs. A late server reply must not replace a newer search.
  function load(nextTab: Tab, q = "", nextPage = 1, delay = 0) {
    const request = ++latest.current
    clearTimeout(debounce.current)
    setLoading(true)
    setError("")
    setQuery(q)
    setTab(nextTab)
    debounce.current = setTimeout(async () => {
      try {
        const result = await loadQuickRoster(section.id, { tab: nextTab, q, page: nextPage })
        if (request !== latest.current) return
        if (!result) {
          setError("This class is no longer available. Return to Classes to choose another class.")
          return
        }
        setData(result)
      } catch (cause) {
        unstable_rethrow(cause)
        if (request === latest.current) setError("Could not refresh the student list. Check your connection and try again.")
      } finally {
        if (request === latest.current) setLoading(false)
      }
    }, delay)
  }

  async function confirmEnrollment() {
    if (saving || loading || !count || count > limit) return
    setSaving(true)
    setError("")
    setMessage("")
    try {
      const result = await enrollQuickStudents({ sectionId: section.id, studentIds: selected.map(s => s.id) })
      if (!result.ok) {
        setError(result.message)
        return
      }
      setSelected([])
      setReviewing(false)
      setMessage(`${count} ${noun} enrolled in ${section.name}.`)
      load("enrolled")
      requestAnimationFrame(() => status.current?.focus())
    } catch (cause) {
      unstable_rethrow(cause)
      setError("Could not confirm the save. Check Enrolled before trying again.")
    } finally {
      setSaving(false)
    }
  }

  const selectedIds = new Set(selected.map(student => student.id))
  const offPage = count - students.filter(student => selectedIds.has(student.id)).length
  return (
    <div className="group/roster mx-auto w-full max-w-[1000px] min-w-0 wrap-anywhere">
      <RosterHeading title="Enroll students" subtitle={`${section.organizationName} / ${section.campusName}`} href={navigation.classes} />
      <RosterContext section={section} />
      {message && <p className="mb-3 rounded-md bg-emerald-50 p-3 font-medium text-emerald-900" tabIndex={-1} role="status" ref={status}>{message}</p>}
      <div role="group" aria-label="Enrollment status" className="mb-5 flex flex-wrap gap-x-3 border-b">
        {(["available", "enrolled"] as const).map(value => (
          <button key={value} type="button" disabled={saving} aria-pressed={value === tab}
            className="min-h-11 cursor-pointer border-b-[3px] border-transparent px-0.5 py-2 text-sm font-medium hover:text-primary aria-pressed:border-primary aria-pressed:text-primary sm:px-1 sm:text-base"
            onClick={() => { setMessage(""); load(value) }}>
            {value === "available" ? "Available students" : `Enrolled (${section.enrolled})`}
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <label className="relative min-w-0 flex-1 sm:basis-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id="finder" aria-label="Search by student name, login ID or student number"
            type="search" maxLength={200} autoComplete="off" placeholder="Name, ID or student no."
            value={query} onChange={event => load(tab, event.target.value, 1, 300)}
            className="h-[46px] pl-10 md:text-base" />
        </label>
        {available && <BatchRosterDialog section={section} selected={selected} onEnrolled={(text, remaining) => {
          setMessage(text)
          setSelected(remaining)
          load(remaining.length ? "available" : "enrolled")
          requestAnimationFrame(() => status.current?.focus())
        }} />}
        {available && seats > 0 && data.canReviewOtherStudents &&
          <CampusEnrollmentDialog section={section} initialQuery={query} onEnrolled={text => {
            setMessage(text)
            load("available", query, page)
            requestAnimationFrame(() => status.current?.focus())
          }} />}
        {available && seats > 0 && (
          <Button asChild variant="outline">
            <Link href={`${rosterPath(section.id)}/new${navigation.query}`}
              onNavigate={event => { if (count && !window.confirm("Leave this list and clear your student selection?")) event.preventDefault() }}>
              <UserPlus aria-hidden />New student
            </Link>
          </Button>
        )}
      </div>
      {error && !reviewing ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-red-50 p-3 text-red-800" role="alert">
          {error}<Button variant="outline" onClick={() => load(tab, query)}>Refresh list</Button>
        </div>
      ) : loading ? (
        <p className="py-5 text-muted-foreground" role="status">Loading students…</p>
      ) : !students.length ? (
        <p className="py-5 text-muted-foreground" role="status">
          {query ? "No matching students." : available ? "No eligible students found." : "No students enrolled yet."}
          {available && data.canReviewOtherStudents && seats > 0 && " Use Other campuses & schools to check a different campus or school."}
          {available && <> Check pending applications in <Link className="text-primary underline" href="/admin/enrollment-requests">Enrollment requests</Link>.</>}
        </p>
      ) : (
        <>
          <ul className="divide-y">
            {students.map(student => {
              const checked = selectedIds.has(student.id)
              const Row = available ? "label" : "div"
              return (
                <li key={student.id}>
                  <Row className={`flex min-h-[72px] min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2 sm:gap-x-4 sm:px-3 ${available ? "cursor-pointer hover:bg-slate-50 has-checked:bg-[#EAF5EF]" : ""}`}>
                    {available && <Switch aria-label={`Select ${student.name} (${student.loginId})`}
                      className="scroll-mb-44" checked={checked} disabled={saving || (!checked && count >= limit)}
                      onChange={event => setSelected(event.target.checked ? [...selected, student] : selected.filter(item => item.id !== student.id))} />}
                    <span className="min-w-0 flex-1 basis-24">
                      <span className="block font-medium">{student.name}</span>
                      <span className="block text-sm text-muted-foreground">{student.loginId}</span>
                    </span>
                    {student.studentNumber && <span className="max-w-[40%] text-sm text-muted-foreground">{student.studentNumber}</span>}
                    {!available && <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-sm font-medium text-emerald-800"><Check className="size-4" aria-hidden />Enrolled</span>}
                  </Row>
                </li>
              )
            })}
          </ul>
          {maxPage > 1 && <div className="flex flex-wrap items-center justify-between gap-2 border-t py-3">
            <Button variant="outline" disabled={page <= 1} onClick={() => load(tab, query, page - 1)}>Previous</Button>
            <span className="text-sm" role="status">{page} / {maxPage}</span>
            <Button variant="outline" disabled={page >= maxPage} onClick={() => load(tab, query, page + 1)}>Next</Button>
          </div>}
        </>
      )}
      {available && (
        <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center justify-between gap-2 border-t border-input bg-white py-3 max-md:group-has-[#finder:focus]/roster:static md:bottom-0">
          <div className="text-sm font-semibold sm:text-base" role="status">
            {count} selected
            {count >= limit && <p className="text-sm font-normal text-muted-foreground">
              {!seats ? "Class full" : seats > maxBatch ? "Batch limit reached" : `${seats} seat${seats === 1 ? "" : "s"} left`}
            </p>}
          </div>
          {count > 0 && (count > limit || error || offPage > 0) && (
            <Button variant="link" disabled={saving} onClick={() => setSelected([])}>Clear selection</Button>
          )}
          <Dialog open={reviewing} onOpenChange={open => { if (!saving) setReviewing(open) }}>
            <DialogTrigger asChild>
              <Button className="px-3 text-sm sm:px-4 sm:text-base" disabled={!!error || loading || saving || !count || count > limit}>
                {count ? `Enroll ${count} ${noun}` : "Enroll selected"}
              </Button>
            </DialogTrigger>
            <DialogContent className="wrap-anywhere sm:max-w-lg" showCloseButton={!saving}>
              <DialogHeader>
                <DialogTitle>Enroll {count} {noun}?</DialogTitle>
                <DialogDescription>{section.name} / {section.instructor} / {section.term}</DialogDescription>
              </DialogHeader>
              <ul className="max-h-[40dvh] divide-y overflow-y-auto overscroll-contain" aria-label="Selected students" tabIndex={0}>
                {selected.map(student => <li key={student.id} className="py-2 text-base">
                  {student.name} <span className="text-sm text-muted-foreground">{student.loginId}</span>
                </li>)}
              </ul>
              {error && <p role="alert" className="text-red-800">{error}</p>}
              <DialogFooter>
                <DialogClose asChild><Button variant="outline" disabled={saving}>Cancel</Button></DialogClose>
                <Button disabled={saving || !!error} onClick={confirmEnrollment}>
                  {saving ? "Enrolling…" : "Confirm enrollment"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
  )
}
