import "server-only"

import { createHash } from "node:crypto"
import { Prisma } from "@prisma/client"
import { z } from "zod"
import type { requireAnyRole } from "@/modules/auth/permissions"
import { reviewScope } from "@/modules/catalog/rules"
import { reserveLoginId } from "./login-availability"
import {
  availableStudentWhere, getQuickClassWhere, hasQuickInstructor, quickClassSelect, toQuickClass,
} from "./quick-enrollment-data"
import type { QuickClass } from "./quick-enrollment-types"
import {
  batchLimits, BatchRosterError, parseBatchPaste, planBatchRoster,
  type BatchRosterInput, type BatchRosterOptions, type RosterStudent,
} from "./batch-roster"

type Tx = Prisma.TransactionClient
type Admin = Awaited<ReturnType<typeof requireAnyRole>>
const id = z.string().trim().min(1).max(191)
const schema = z.object({
  sectionIds: z.array(id).min(1).max(batchLimits.sections).refine(ids => new Set(ids).size === ids.length),
  source: z.enum(["group", "paste"]),
  text: z.string().max(65_536).optional(),
  createMissing: z.boolean().optional(),
  gradeId: id.optional(),
  homeroomId: id.optional(),
})
const unavailable = "Choose open classes with active instructors at the same school and campus."
const changed = "The class or roster changed. Nothing was saved. Review the list again."

function groupScope(admin: Admin, section: QuickClass) {
  const { organizationId, campusId } = section
  return {
    organizationId,
    AND: [
      reviewScope(admin.roleAssignments),
      ...(campusId ? [{ OR: [{ campusId }, { campusId: null }] }] : []),
    ],
  }
}

export async function batchOptions(db: Tx, admin: Admin, sectionId: string): Promise<BatchRosterOptions | null> {
  if (!id.safeParse(sectionId).success) return null
  const scope = getQuickClassWhere(admin)
  const row = await db.classSection.findFirst({ where: { ...scope, id: sectionId }, select: quickClassSelect })
  if (!row || !hasQuickInstructor(row)) return null
  const { organizationId, campusId } = row
  const where = groupScope(admin, toQuickClass(row))
  const select = { id: true, name: true, academicYear: { select: { name: true } } } as const
  const [classes, grades, rooms] = await Promise.all([
    db.classSection.findMany({
      where: { ...scope, organizationId, campusId },
      select: quickClassSelect, orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    db.gradeLevel.findMany({ where, select, orderBy: [{ sequence: "asc" }, { name: "asc" }] }),
    db.homeroom.findMany({ where, select: { ...select, gradeLevelId: true }, orderBy: { name: "asc" } }),
  ])
  const label = (item: { id: string; name: string; academicYear: { name: string } | null }) => ({
    id: item.id, name: [item.name, item.academicYear?.name].filter(Boolean).join(" · "),
  })
  return {
    classes: classes.filter(hasQuickInstructor).map(toQuickClass),
    grades: grades.map(label),
    homerooms: rooms.map(room => ({ ...label(room), gradeId: room.gradeLevelId })),
  }
}

async function loadSections(tx: Tx, admin: Admin, ids: string[], lock: boolean) {
  const id = { in: ids }
  if (lock) {
    // Match the application's lock for admission approvals, direct enrollment
    // and campus transfers. Sort multi-class locks to avoid lock inversion.
    const allowed = await tx.classSection.count({ where: { id, ...getQuickClassWhere(admin) } })
    if (allowed !== ids.length) throw new BatchRosterError(unavailable)
    await tx.$queryRaw`SELECT "id" FROM "ClassSection" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`
  }
  const rows = await tx.classSection.findMany({
    where: { id, ...getQuickClassWhere(admin) },
    select: { ...quickClassSelect, campus: { select: { name: true, organizationId: true } } },
  })
  const base = rows[0]
  if (rows.length !== ids.length || rows.some(row =>
    row.organizationId !== base.organizationId || row.campusId !== base.campusId ||
    (row.campus && row.campus.organizationId !== base.organizationId) || !hasQuickInstructor(row))) {
    throw new BatchRosterError(unavailable)
  }
  return rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map(toQuickClass)
}

async function loadStudents(tx: Tx, section: QuickClass, sectionIds: string[], filter: Prisma.UserWhereInput, lock: boolean) {
  // Retrieve history and pending applications to show exactly why these
  // pairs are skipped. Keep the normal roster's student/role/campus checks.
  const eligibility = availableStudentWhere(section)
  const { campusId, organizationId } = section
  const where: Prisma.UserWhereInput = {
    ...eligibility, enrollments: undefined, enrollmentRequests: undefined,
    AND: [filter, { OR: [
      { studentProfile: null },
      { studentProfile: { is: { organizationId, ...(campusId ? { OR: [{ campusId }, { campusId: null }] } : {}) } } },
    ] }],
  }
  const limit = batchLimits.rows
  const opts = { where, take: limit + 1, orderBy: [{ name: "asc" }, { id: "asc" }] } satisfies Prisma.UserFindManyArgs
  const tooMany = "Select a smaller group or paste up to 100 students at a time."
  let lockedIds: string[] | undefined
  if (lock) {
    lockedIds = (await tx.user.findMany({ ...opts, select: { id: true } })).map(u => u.id)
    if (lockedIds.length > limit) throw new BatchRosterError(tooMany)
    if (lockedIds.length) {
      const list = Prisma.join(lockedIds)
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" IN (${list}) ORDER BY "id" FOR UPDATE`
      await tx.$queryRaw`SELECT "id" FROM "UserRoleAssignment" WHERE "userId" IN (${list}) ORDER BY "id" FOR UPDATE`
      await tx.$queryRaw`SELECT "id" FROM "StudentProfile" WHERE "userId" IN (${list}) ORDER BY "id" FOR UPDATE`
    }
  }
  const classSectionId = { in: sectionIds }
  const users = await tx.user.findMany({
    ...opts, select: {
      id: true, name: true, email: true, studentProfile: { select: { studentNumber: true } },
      enrollments: { where: { classSectionId }, select: { classSectionId: true, status: true } },
      enrollmentRequests: { where: { classSectionId, status: "PENDING" }, select: { classSectionId: true } },
    },
  })
  if (users.length > limit) throw new BatchRosterError(tooMany)
  if (lockedIds && (users.length !== lockedIds.length || users.some(u => !lockedIds.includes(u.id)))) {
    throw new BatchRosterError(changed)
  }
  return users.map(({ id, name, email, studentProfile, enrollments, enrollmentRequests }): RosterStudent => ({
    id, name, loginId: email ?? "", studentNumber: studentProfile?.studentNumber ?? "", enrollments, enrollmentRequests,
  }))
}

async function resolveRows(tx: Tx, admin: Admin, input: BatchRosterInput, sections: QuickClass[], lock: boolean) {
  const { sectionIds, gradeId, homeroomId } = input
  const target = sections[0]
  const { organizationId } = target
  if (input.source === "group") {
    const where = groupScope(admin, target)
    if ((!gradeId && !homeroomId) ||
      (gradeId && !await tx.gradeLevel.count({ where: { ...where, id: gradeId } })) ||
      (homeroomId && !await tx.homeroom.count({ where: {
        ...where, id: homeroomId, ...(gradeId ? { OR: [{ gradeLevelId: gradeId }, { gradeLevelId: null }] } : {}),
      } }))) throw new BatchRosterError("Choose an available grade or homeroom at this campus.")
    const students = await loadStudents(tx, target, sectionIds, {
      studentProfile: { is: { organizationId, currentGradeLevelId: gradeId, homeroomId } },
    }, lock)
    return planBatchRoster(sections, students)
  }

  const rows = parseBatchPaste(input.text ?? "")
  const logins = rows.map(r => r.loginId).filter(Boolean)
  const numbers = rows.map(r => r.studentNumber).filter(Boolean)
  const email = { in: logins, mode: "insensitive" } as const
  const studentNumber = { in: numbers }
  const students = await loadStudents(tx, target, sectionIds, {
    OR: [{ email }, { studentProfile: { is: { organizationId, studentNumber } } }],
  }, lock)
  const createMissing = input.createMissing === true
  // Login IDs are unique across schools. A collision can only prevent
  // account creation. It cannot introduce a student into the eligible set.
  const occupied = createMissing ? await tx.user.findMany({ where: { email }, select: { email: true } }) : []
  const taken = createMissing ? await tx.studentProfile.findMany({
    where: { organizationId, studentNumber }, select: { studentNumber: true },
  }) : []
  return planBatchRoster(sections, students, {
    rows, createMissing,
    unavailableIds: new Set(occupied.map(u => u.email?.toLowerCase() ?? "")),
    unavailableNumbers: new Set(taken.map(p => p.studentNumber ?? "")),
  })
}

export async function reviewBatch(tx: Tx, admin: Admin, input: BatchRosterInput, lock = false) {
  const request = schema.safeParse(input)
  if (!request.success) throw new BatchRosterError("Select up to 10 classes. Check the roster format and try again.")
  const sections = await loadSections(tx, admin, request.data.sectionIds, lock)
  const plan = await resolveRows(tx, admin, request.data, sections, lock)
  // This detects a stale review, it never grants permission. Commit re-runs all
  // scope, role, eligibility, placement and seat checks from server-side rows.
  const version = createHash("sha256").update(JSON.stringify([admin.id, request.data, sections, plan])).digest("hex")
  return { sections, version, ...plan }
}

export async function saveBatch(tx: Tx, admin: Admin, input: BatchRosterInput, version: string) {
  if (typeof version !== "string" || !/^[a-f0-9]{64}$/.test(version)) throw new BatchRosterError(changed)
  const plan = await reviewBatch(tx, admin, input, true)
  if (plan.version !== version || !plan.count) throw new BatchRosterError(changed)

  const { organizationId, campusId } = plan.sections[0]
  const scope = { organizationId, campusId }
  const log = { ...scope, actorUserId: admin.id }
  const create = plan.rows.filter(row => row.create)
  const createdIds = new Map<string, string>()
  if (create.length) {
    for (const login of create.map(r => r.loginId.toLowerCase()).sort()) {
      if (!await reserveLoginId(tx, login)) throw new BatchRosterError(changed)
    }
    // No shared password. Until individual identity verification and setup,
    // the existing login provider refuses an account with a null password.
    const accounts = await tx.user.createManyAndReturn({
      data: create.map(row => ({ organizationId, name: row.name, email: row.loginId, passwordHash: null, isActive: true })),
      select: { id: true, email: true },
    })
    for (const account of accounts) if (account.email) createdIds.set(account.email, account.id)
    await tx.userRoleAssignment.createMany({
      data: accounts.map(account => ({ ...scope, userId: account.id, role: "STUDENT" as const })),
    })
    await tx.studentProfile.createMany({
      data: create.map(row => {
        const userId = createdIds.get(row.loginId)
        if (!userId) throw new BatchRosterError(changed)
        return { ...scope, userId, studentNumber: row.studentNumber || null }
      }),
    })
    await tx.auditLog.createMany({
      data: accounts.map(account => ({
        ...log, action: "user.create", entityType: "User", entityId: account.id,
        metadata: { role: "STUDENT", source: "batch-roster" }, summary: "Created student account. Password setup required.",
      })),
    })
  }
  for (const [column, section] of plan.sections.entries()) {
    const studentIds = plan.rows.flatMap((row, i) => {
      if (row.statuses[column].status !== "ready") return []
      const studentId = plan.studentIds[i] ?? createdIds.get(row.loginId)
      if (!studentId) throw new BatchRosterError(changed)
      return [studentId]
    })
    if (!studentIds.length) continue
    await tx.enrollment.createMany({
      data: studentIds.map(studentId => ({
        ...scope, classSectionId: section.id, studentId, status: "ENROLLED" as const,
      })),
    })
    await tx.auditLog.create({
      data: {
        ...log, action: "class_section.student.enroll", entityType: "ClassSection", entityId: section.id,
        metadata: { studentIds, status: "ENROLLED", source: "batch-roster" },
        summary: "Enrolled students from a reviewed roster.",
      },
    })
  }
  return { count: plan.count, created: plan.created }
}
