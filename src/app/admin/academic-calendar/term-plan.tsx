"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Semester, Year } from "./calendar"
import { yearLabel } from "./calendar-health"

type TermDraft = { name: string; startsAt: string; endsAt: string }
const names = ["FIRST", "SECOND", "THIRD", "FOURTH"]

// Calendar dates are stored at UTC midnight. Clamp leap day instead of
// silently moving a February end date into March in a non-leap year.
function shiftedDate(date: Date, years: number) {
  const year = date.getUTCFullYear() + years
  const month = date.getUTCMonth()
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(last, date.getUTCDate()))).toISOString().slice(0, 10)
}

export function copyOptions(years: Year[], terms: Semester[], organizationId: string, campusId: string, start: number) {
  const byYear = new Map(years.filter(y => y.organizationId === organizationId &&
    (y.campusId ?? "") === campusId && y.startsAt.getUTCFullYear() < start)
    .map(year => [year.id, { year, terms: [] as Semester[] }]))
  for (const term of terms) {
    const group = byYear.get(term.academicYearId)
    if (!group || term.startsAt < group.year.startsAt || term.endsAt > group.year.endsAt || term.startsAt > term.endsAt) continue
    if (term.organizationId !== organizationId || (term.campusId && term.campusId !== campusId)) continue
    group.terms.push(term)
  }
  return [...byYear.values()].filter(group => group.terms.length)
    .sort((a, b) => b.year.startsAt.getTime() - a.year.startsAt.getTime())
    .map(({ year, terms }) => ({ year, terms: terms.sort((a, b) => a.sequence - b.sequence) }))
}

type Source = ReturnType<typeof copyOptions>[number]

function draftRows(plan: string, start: number, source?: Source): TermDraft[] {
  if (plan === "copy" && source) {
    const offset = start - source.year.startsAt.getUTCFullYear()
    return source.terms.map(term => ({
      name: term.name,
      startsAt: shiftedDate(term.startsAt, offset),
      endsAt: shiftedDate(term.endsAt, offset),
    }))
  }
  return Array.from({ length: Number(plan) || 1 }, (_, i) => ({
    name: plan === "custom" ? "" : names[i] + (plan === "4" ? " QUARTER" : ""),
    startsAt: "",
    endsAt: "",
  }))
}

export function TermPlan({ plan, start, minDate, maxDate, source, firstOrder, enabled }: {
  plan: string
  start: number
  minDate?: string
  maxDate?: string
  source?: Source
  firstOrder: number
  enabled: boolean
}) {
  const [rows, setRows] = useState(() => draftRows(plan, start, source))
  const variable = plan === "custom" || plan === "copy"
  function update(index: number, key: keyof TermDraft, text: string) {
    setRows(previous => previous.map((row, i) => index === i ? { ...row, [key]: text } : row))
  }
  const payload = rows.map((row, i) => ({ ...row, sequence: firstOrder + i, isActive: enabled }))
  return <div className="min-w-0 sm:col-span-2">
    <input type="hidden" name="terms" value={JSON.stringify(payload)} />
    {source && <p className="mb-3 text-muted-foreground" role="status">
      Review the dates shifted from {yearLabel(source.year)}. Only the terms will be copied.
    </p>}
    <div className="divide-y border-y">
      {rows.map((row, i) => <fieldset key={i}
        className="grid min-w-0 items-end gap-3 py-3 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <legend className="sr-only">Term {firstOrder + i}</legend>
        <label className="grid min-w-0 gap-1.5 font-medium">Term {firstOrder + i} name
          <Input name={`terms.${i}.name`} className="h-11 font-normal" required maxLength={200} pattern=".*\S.*"
            value={row.name} onChange={e => update(i, "name", e.target.value)} />
        </label>
        {(["startsAt", "endsAt"] as const).map(key => <label key={key} className="grid min-w-0 gap-1.5 font-medium">
          {key === "startsAt" ? "Starts" : "Ends"}
          <Input name={`terms.${i}.${key}`} className="h-11 px-2 font-normal" required type="date"
            min={minDate} max={maxDate} value={row[key]} onChange={e => update(i, key, e.target.value)} />
        </label>)}
        {variable && rows.length > 1 && <Button variant="ghost" type="button" aria-label={`Remove term ${firstOrder + i}`}
          className="justify-self-end px-2 text-sm text-destructive" onClick={() => setRows(rows.filter((_, n) => i !== n))}>
          Remove
        </Button>}
      </fieldset>)}
    </div>
    {variable && rows.length < 24 && <Button type="button" variant="outline" className="mt-3"
      onClick={() => setRows([...rows, { name: "", startsAt: "", endsAt: "" }])}>Add another term</Button>}
  </div>
}
