import type { ClassSection } from "@prisma/client"
import type { Semester, Year } from "./calendar"

export type Section = Pick<ClassSection, "id" | "name" | "organizationId" | "campusId" | "academicYearId" | "termId">

export function yearRange(year: Pick<Year, "startsAt" | "endsAt">) {
  const start = year.startsAt.getUTCFullYear()
  const end = year.endsAt.getUTCFullYear()
  return start === end ? String(start) : `${start}–${end}`
}

// Preserve old names (including program names) without treating them as dates.
export function yearLabel(year: Pick<Year, "name" | "startsAt" | "endsAt">) {
  const range = yearRange(year)
  const name = year.name.trim()
  if (name === String(year.startsAt.getUTCFullYear())) return range
  if (name.replace(/\s*[-–]\s*/g, "–") === range) return name
  if (name.includes(range.replace("–", "-")) || name.includes(range)) return name
  return `${range} · ${name}`
}

export function scheduleStatus(record: Year | Semester, today: string, needsSetup = false) {
  if (!record.isActive) return "Inactive"
  if (needsSetup) return "Setup needed"
  if (today < record.startsAt.toISOString().slice(0, 10)) return "Upcoming"
  if (today > record.endsAt.toISOString().slice(0, 10)) return "Ended"
  return "In progress"
}

export function calendarIndex(years: Year[], terms: Semester[], sections: Section[]) {
  const yearById = new Map(years.map(year => [year.id, year]))
  const termById = new Map<string, Semester>()
  const byYear = new Map<string, Semester[]>()
  const byTerm = new Map<string, Section[]>()
  const review: Semester[] = []
  const missing: Section[] = []
  const inconsistent: Section[] = []
  for (const term of terms) {
    const year = yearById.get(term.academicYearId)
    if (!year || year.organizationId !== term.organizationId ||
        (year.campusId && term.campusId && year.campusId !== term.campusId) ||
        term.startsAt < year.startsAt || term.endsAt > year.endsAt || term.startsAt > term.endsAt) {
      review.push(term)
      continue
    }
    termById.set(term.id, term)
    const items = byYear.get(year.id) ?? []
    items.push(term)
    byYear.set(year.id, items)
  }
  for (const section of sections) {
    const year = yearById.get(section.academicYearId)
    const term = section.termId && termById.get(section.termId)
    if (!year || year.organizationId !== section.organizationId ||
        (year.campusId && year.campusId !== section.campusId)) {
      inconsistent.push(section)
    } else if (!section.termId) {
      missing.push(section)
    } else if (!term || term.academicYearId !== year.id || (term.campusId && term.campusId !== section.campusId)) {
      inconsistent.push(section)
    } else {
      const items = byTerm.get(term.id) ?? []
      items.push(section)
      byTerm.set(term.id, items)
    }
  }
  return { yearById, byYear, byTerm, review, missing, inconsistent }
}
