import "server-only"

import { Prisma } from "@prisma/client"
import { z } from "zod"
import { getPrismaClient } from "@/lib/prisma"
import { canAccessAdminScope } from "./scope-rules"
import { getScopedWhereForAdmin, type requireAdmin } from "./access"

type Admin = Awaited<ReturnType<typeof requireAdmin>>
type Tx = Prisma.TransactionClient
type Scope = { organizationId: string; campusId: string | null }
type Dates = { startsAt: Date; endsAt: Date }

const id = z.string().trim().min(1).max(128)
const optionalId = z.string().trim().max(128).nullish().transform(value => value || null)
const name = z.string().trim().min(1).max(200)
const yearNumber = z.string().regex(/^[1-9]\d{3}$/)
const fields = z.object({
  organizationId: id,
  campusId: optionalId,
  id: optionalId,
  expectedUpdatedAt: z.iso.datetime().optional(),
})
const yearFields = z.object({ name, startsAt: yearNumber, endsAt: yearNumber })
const termFields = z.object({
  name, startsAt: z.iso.date(), endsAt: z.iso.date(),
  sequence: z.coerce.number().int().min(1).max(2147483647),
  isActive: z.boolean(),
})
const batchFields = z.object({
  copyFromYearId: optionalId,
  terms: z.array(termFields).min(1).max(24),
})
type Draft = z.infer<typeof termFields>
const unavailable = "This calendar selection is no longer available. Refresh and check the school and campus."
const linked = "This record is in use. Keep its school, campus and academic year or create a new record."
const stale = "The calendar changed. Refresh and review the dates before saving again."
export class CalendarConflict extends Error {}

function sameScope(a: Scope, b: Scope) {
  return a.organizationId === b.organizationId && a.campusId === b.campusId
}

// All calendar writers and class creation serialize on the same school.
// On a move, lock both schools in a stable order before checking references.
export async function lockCalendarScope(tx: Tx, admin: Admin, target: Scope, source?: Scope | null) {
  if (!canAccessAdminScope(admin.roleAssignments, target) ||
      (source && !canAccessAdminScope(admin.roleAssignments, source))) throw new CalendarConflict(unavailable)
  const schools = [...new Set([target.organizationId, source?.organizationId ?? target.organizationId])]
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Organization" WHERE "id" IN (${Prisma.join(schools)}) ORDER BY "id" FOR NO KEY UPDATE
  `
  if (rows.length !== schools.length) throw new CalendarConflict(unavailable)
  if (target.campusId) {
    const campus = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Campus" WHERE "id" = ${target.campusId} AND "organizationId" = ${target.organizationId} FOR SHARE
    `
    if (!campus.length) throw new CalendarConflict(unavailable)
  }
}

async function calendarTransaction<T>(write: (tx: Tx) => Promise<T>): Promise<T | { error: string }> {
  try {
    return await getPrismaClient().$transaction(write, { timeout: 15000 })
  } catch (error) {
    if (error instanceof CalendarConflict) return { error: error.message }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034"].includes(error.code)) {
      return { error: stale }
    }
    console.error("Calendar transaction failed", error instanceof Error ? error.name : "unknown")
    return { error: "Could not save the calendar. Review your entries and try again." }
  }
}

async function existingRecord(
  tx: Tx, admin: Admin, kind: "academicYear" | "term", input: z.infer<typeof fields>,
) {
  if (!input.id) {
    await lockCalendarScope(tx, admin, input)
    return null
  }
  const where = { ...getScopedWhereForAdmin(admin), id: input.id }
  const source = kind === "term"
    ? await tx.term.findFirst({ where })
    : await tx.academicYear.findFirst({ where })
  if (!source) throw new CalendarConflict(unavailable)
  await lockCalendarScope(tx, admin, input, source)
  // Lock before checking dependents so a concurrent FK insert cannot be
  // silently detached or cascaded by a move or deletion.
  if (kind === "term") await tx.$queryRaw`SELECT "id" FROM "Term" WHERE "id" = ${input.id} FOR UPDATE`
  else await tx.$queryRaw`SELECT "id" FROM "AcademicYear" WHERE "id" = ${input.id} FOR UPDATE`
  const record = kind === "term"
    ? await tx.term.findFirst({ where, include: { _count: true } })
    : await tx.academicYear.findFirst({ where, include: { _count: true } })
  if (!record || !sameScope(source, record) ||
      record.updatedAt.toISOString() !== (input.expectedUpdatedAt ?? source.updatedAt.toISOString())) {
    throw new CalendarConflict(stale)
  }
  return record
}

function hasLinks(record: { _count: Record<string, number> }) {
  return Object.values(record._count).some(count => count > 0)
}

const key = (text: string) => text.trim().normalize().toLowerCase()

export function datesInYear(term: Dates, year: Dates) {
  return year.startsAt <= term.startsAt && term.startsAt <= term.endsAt && term.endsAt <= year.endsAt
}

async function checkedTerms(
  tx: Tx, scope: Scope, year: Dates & { id: string; campusId: string | null },
  drafts: Draft[], previous?: Dates & { id: string } | null,
) {
  const existing = await tx.term.findMany({
    where: {
      organizationId: scope.organizationId, academicYearId: year.id,
      // Legacy school-wide terms under a campus year also apply to that campus.
      OR: year.campusId ? [{ campusId: year.campusId }, { campusId: null }] : [{ campusId: scope.campusId }],
      ...(previous ? { id: { not: previous.id } } : {}),
    },
    select: { name: true, sequence: true },
  })
  const names = new Set(existing.map(row => key(row.name)))
  const positions = new Set(existing.map(row => row.sequence))
  return drafts.map(row => {
    // The form sends calendar days only. Keep any existing time on an unchanged day.
    const dates = {
      startsAt: previous?.startsAt.toISOString().slice(0, 10) === row.startsAt ? previous.startsAt : new Date(row.startsAt),
      endsAt: previous?.endsAt.toISOString().slice(0, 10) === row.endsAt ? previous.endsAt : new Date(row.endsAt),
    }
    if (dates.startsAt > dates.endsAt) throw new CalendarConflict(`“${row.name}” must end on or after its start date.`)
    if (!datesInYear(dates, year)) throw new CalendarConflict(`Check the dates for “${row.name}”. Use dates within this academic year.`)
    if (names.has(key(row.name))) throw new CalendarConflict(`“${row.name}” already exists for this year and campus. Use a different term name.`)
    if (positions.has(row.sequence)) throw new CalendarConflict(`Term order ${row.sequence} is already in use. Choose a different order.`)
    names.add(key(row.name))
    positions.add(row.sequence)
    return { ...scope, ...row, ...dates, academicYearId: year.id }
  })
}

async function saveYearRow(
  tx: Tx, admin: Admin, scope: Scope, previous: Awaited<ReturnType<typeof existingRecord>>, form: FormData,
) {
  const parsed = yearFields.safeParse(Object.fromEntries(form))
  if (!parsed.success) throw new CalendarConflict("Enter a name, school and two four-digit years.")
  const { name, startsAt, endsAt } = parsed.data
  if (startsAt > endsAt) throw new CalendarConflict("End year must be the same as or later than start year.")
  if (previous && !sameScope(previous, scope) && hasLinks(previous)) throw new CalendarConflict(linked)
  const data = {
    ...scope, name, isActive: form.get("isActive") === "on",
    // Keep precise legacy dates on unrelated edits.
    startsAt: previous?.startsAt.getUTCFullYear() === Number(startsAt) ? previous.startsAt : new Date(`${startsAt}-01-01T00:00:00Z`),
    endsAt: previous?.endsAt.getUTCFullYear() === Number(endsAt) ? previous.endsAt : new Date(`${endsAt}-12-31T00:00:00Z`),
  }
  const siblings = await tx.academicYear.findMany({
    where: { ...scope, ...(previous && { id: { not: previous.id } }) },
    select: { name: true, startsAt: true, endsAt: true },
  })
  if (siblings.some(y => key(y.name) === key(name) && y.startsAt.getUTCFullYear() === Number(startsAt) &&
      y.endsAt.getUTCFullYear() === Number(endsAt))) throw new CalendarConflict("This academic year already exists. Open it to add terms.")
  if (previous && (previous.startsAt.getTime() !== data.startsAt.getTime() || previous.endsAt.getTime() !== data.endsAt.getTime())) {
    const terms = await tx.term.findMany({
      where: { academicYearId: previous.id }, select: { startsAt: true, endsAt: true },
    })
    if (terms.some(term => !datesInYear(term, data))) throw new CalendarConflict("The new year range would exclude an existing term.")
  }
  const year = previous
    ? await tx.academicYear.update({ where: { id: previous.id }, data })
    : await tx.academicYear.create({ data })
  await tx.auditLog.create({ data: {
    ...scope, actorUserId: admin.id, entityType: "AcademicYear", entityId: year.id,
    action: previous ? "academic_year.update" : "academic_year.create",
    summary: previous ? "Updated academic year." : "Created academic year.",
  } })
  return year
}

export async function writeAcademicYear(admin: Admin, form: FormData, withTerms: boolean) {
  const parsed = fields.safeParse(Object.fromEntries(form))
  if (!parsed.success) return { error: unavailable }
  const input = parsed.data
  const scope = { organizationId: input.organizationId, campusId: input.campusId }
  return calendarTransaction(async tx => {
    const previous = await existingRecord(tx, admin, "academicYear", input)
    // An append only reads the year, even if a stale client submits year fields.
    const year = withTerms && previous ? previous : await saveYearRow(tx, admin, scope, previous, form)
    if (!withTerms) return { yearId: year.id }
    if (!sameScope(year, scope)) throw new CalendarConflict(stale)
    let terms: unknown
    try { terms = JSON.parse(String(form.get("terms"))) } catch { throw new CalendarConflict("Check the term list.") }
    const batch = batchFields.safeParse({ copyFromYearId: form.get("copyFromYearId"), terms })
    if (!batch.success) throw new CalendarConflict("Enter 1–24 terms with names, dates and valid order numbers.")
    const { copyFromYearId } = batch.data
    if (copyFromYearId) {
      const source = await tx.academicYear.findFirst({
        where: {
          ...scope, id: copyFromYearId, terms: { some: {
            organizationId: scope.organizationId, OR: [{ campusId: scope.campusId }, { campusId: null }],
          } },
        },
        select: { startsAt: true },
      })
      if (!source || source.startsAt.getUTCFullYear() >= year.startsAt.getUTCFullYear()) {
        throw new CalendarConflict("Select an earlier academic year with terms at this school and campus.")
      }
    }
    const data = await checkedTerms(tx, scope, year, batch.data.terms)
    const created = await tx.term.createManyAndReturn({ data, select: { id: true } })
    await tx.auditLog.createMany({ data: created.map(term => ({
      ...scope, actorUserId: admin.id, entityType: "Term", entityId: term.id, action: "term.create",
      summary: "Created term.", metadata: { academicYearId: year.id, copyFromYearId },
    })) })
    return { yearId: year.id }
  })
}

const singleTerm = fields.extend({ ...termFields.shape, academicYearId: id })

export async function writeTerm(admin: Admin, form: FormData) {
  const parsed = singleTerm.safeParse({ ...Object.fromEntries(form), isActive: form.get("isActive") === "on" })
  if (!parsed.success) return { error: "Check the school, year, name, dates and term order." }
  const { organizationId, campusId, academicYearId, name, startsAt, endsAt, sequence, isActive } = parsed.data
  return calendarTransaction(async tx => {
    const previous = await existingRecord(tx, admin, "term", parsed.data)
    const year = await tx.academicYear.findFirst({
      where: { id: academicYearId, organizationId, OR: [{ campusId }, { campusId: null }] },
    })
    if (!year) throw new CalendarConflict(unavailable)
    // The editor shows the inherited campus on older records. Keep the
    // original null scope for a linked term so its consumers do not change.
    const inherited = previous && "academicYearId" in previous && previous.academicYearId === year.id &&
      previous.organizationId === organizationId && !previous.campusId && year.campusId && hasLinks(previous)
    const scope = { organizationId, campusId: inherited ? null : campusId }
    if (previous && (!sameScope(previous, scope) ||
        !("academicYearId" in previous) || previous.academicYearId !== academicYearId) && hasLinks(previous)) {
      throw new CalendarConflict(linked)
    }
    const [data] = await checkedTerms(tx, scope, year, [{ name, startsAt, endsAt, sequence, isActive }], previous)
    const saved = previous
      ? await tx.term.update({ where: { id: previous.id }, data })
      : await tx.term.create({ data })
    await tx.auditLog.create({ data: {
      ...scope, actorUserId: admin.id, entityType: "Term", entityId: saved.id,
      action: previous ? "term.update" : "term.create", metadata: { academicYearId },
      summary: previous ? "Updated term." : "Created term.",
    } })
    return { yearId: academicYearId, termId: saved.id }
  })
}

export async function deleteCalendarRecord(admin: Admin, kind: "academicYear" | "term", recordId: string, expectedUpdatedAt: string) {
  if (!expectedUpdatedAt) throw new CalendarConflict(stale)
  return getPrismaClient().$transaction(async tx => {
    const where = { ...getScopedWhereForAdmin(admin), id: recordId }
    const scope = kind === "term" ? await tx.term.findFirst({ where }) : await tx.academicYear.findFirst({ where })
    if (!scope) throw new CalendarConflict(unavailable)
    const record = await existingRecord(tx, admin, kind, { ...scope, expectedUpdatedAt })
    if (!record || hasLinks(record)) throw new CalendarConflict(linked)
    if (kind === "term") await tx.term.delete({ where: { id: record.id } })
    else await tx.academicYear.delete({ where: { id: record.id } })
    await tx.auditLog.create({ data: {
      organizationId: record.organizationId, campusId: record.campusId, actorUserId: admin.id,
      entityType: kind === "term" ? "Term" : "AcademicYear", entityId: record.id,
      action: kind === "term" ? "term.delete" : "academic_year.delete",
      summary: "Deleted an unused calendar record.",
    } })
  })
}
