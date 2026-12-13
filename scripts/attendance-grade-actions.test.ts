import assert from "node:assert/strict"
import Module from "node:module"
import test, { beforeEach } from "node:test"
import { Prisma } from "@prisma/client"
import { gradeReviewKey } from "../src/modules/grades/status"

// Exercise server actions with in-memory records. No app server, database or user session is needed.
function stub(path: string, exports: object) {
  const filename = require.resolve(path)
  require.cache[filename] = Object.assign(new Module(filename), { filename, exports, loaded: true })
}
let db: object
let canManage = true
const notifications: string[] = []
const audits: { action: string; metadata: { gradeCount?: number } }[] = []
stub("next/cache", { revalidatePath: () => {} })
stub("@/lib/prisma", { getPrismaClient: () => db })
stub("@/modules/auth/permissions", {
  requireAnyRole: async () => ({ id: "teacher" }),
  canManageClassSection: async () => canManage,
})
stub("@/modules/policies/resolve", {
  resolvePolicies: async () => ({ attendance: { allowInstructorOverride: true } }),
})
stub("@/modules/audit/service", { writeAuditLog: async (entry: typeof audits[number]) => audits.push(entry) })
stub("@/modules/notifications/service", {
  createNotification: async ({ userId }: { userId: string }) => notifications.push(userId),
  notifyLinkedParentsForStudent: async (studentId: string) => notifications.push("parent-" + studentId),
})

const section = { id: "class", organizationId: "org", campusId: null, course: { title: "Biology" } }
const session = { id: "sheet", classSectionId: section.id, title: "Monday", qrOpenedAt: null as Date | null }
const now = new Date("2026-12-01T00:00:00Z")
const previous = { ok: false, message: "" }

function form(fields: Record<string, string | string[]>) {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    for (const entry of [value].flat()) data.append(key, entry)
  }
  return data
}

beforeEach(() => {
  canManage = true
  notifications.length = 0
  audits.length = 0
  session.qrOpenedAt = null
})

function transaction(tx: object) {
  return { ...tx, $transaction: async (run: (client: object) => Promise<unknown>) => run({ ...tx, $queryRaw: async () => [] }) }
}

test("manual sheets include active enrollments only, start pending, and never replace QR or existing marks", async () => {
  const { createAttendanceSession } = await import("../src/modules/attendance/actions")
  const writes: object[] = []
  db = transaction({
    classSession: { findFirstOrThrow: async () => ({ ...session, organizationId: "org", campusId: null }) },
    enrollment: {
      findMany: async ({ where }: { where: object }) => {
        assert.deepEqual(where, { classSectionId: "class", studentId: undefined, status: "ENROLLED", student: { isActive: true } })
        return [{ studentId: "active" }]
      },
    },
    attendanceSession: { upsert: async () => session },
    attendanceRecord: { createMany: async (args: object) => writes.push(args) },
  })
  const data = form({ classSectionId: "class", classSessionId: "meeting" })
  assert.ok((await createAttendanceSession(data)).ok)
  assert.deepEqual(writes, [{
    data: [{ organizationId: "org", campusId: null, attendanceSessionId: "sheet", studentId: "active", status: "PENDING" }],
    skipDuplicates: true,
  }])
  session.qrOpenedAt = now
  assert.equal((await createAttendanceSession(data)).ok, false)
  assert.equal(writes.length, 1)
})

test("saving attendance skips pending rows, preserves check-in for notes, and rejects stale or inactive edits", async () => {
  const { saveAttendanceRecords } = await import("../src/modules/attendance/actions")
  const writes: object[] = []
  let active = true
  const rows = [
    { studentId: "a", id: "a", status: "PENDING", note: null, checkedInAt: null, updatedAt: now },
    { studentId: "b", id: "b", status: "PRESENT", note: null, checkedInAt: now, updatedAt: now },
  ]
  db = transaction({
    attendanceSession: { findUniqueOrThrow: async () => session },
    attendanceRecord: {
      findMany: async () => rows,
      update: async ({ where, data }: { where: object; data: object }) => { writes.push({ where, data }); return rows[1] },
    },
    enrollment: { count: async () => active ? 1 : 0 },
  })
  const data = form({
    attendanceSessionId: "sheet", studentId: ["a", "b"], status: ["PENDING", "PRESENT"],
    note: ["", "updated"], recordUpdatedAt: [now.toISOString(), now.toISOString()],
  })
  assert.ok((await saveAttendanceRecords(data)).ok)
  assert.deepEqual(writes, [{ where: { id: "b", updatedAt: now }, data: { note: "updated" } }])
  assert.deepEqual(notifications, ["b", "parent-b"])
  data.set("recordIndex", "0")
  assert.ok((await saveAttendanceRecords(data)).ok)
  data.delete("recordIndex")
  active = false
  assert.equal((await saveAttendanceRecords(data)).ok, false)
  active = true
  rows[0].status = "LATE"
  rows[0].updatedAt = new Date(now.getTime() + 1)
  assert.equal((await saveAttendanceRecords(data)).ok, false)
  session.qrOpenedAt = now
  assert.equal((await saveAttendanceRecords(data)).ok, false)
  assert.equal(writes.length, 1)
})

function gradeDatabase() {
  const grades = ["DRAFT", "PUBLISHED", "FINALIZED", "REVIEWED"].map((status) => ({
    id: status, studentId: status, classSection: section, status, updatedAt: now,
    publishedAt: status === "PUBLISHED" ? now : null,
  }))
  type Filter = { status: string; classSectionId: string; id?: { in: string[] } }
  function find({ where }: { where: Filter }) {
    assert.equal(where.classSectionId, section.id)
    return grades.filter((grade) => grade.status === where.status && (!where.id || where.id.in.includes(grade.id)))
  }
  db = transaction({
    finalGrade: {
      findMany: async (args: { where: Filter }) => find(args),
      updateManyAndReturn: async (args: { where: Filter; data: object }) =>
        find(args).map((grade) => Object.assign(grade, args.data)),
    },
  })
  return grades
}

test("score entry requires a value and an eligible enrollment, but accepts an explicit zero", async () => {
  const { saveGradeScore } = await import("../src/modules/grades/actions")
  const data = form({ gradeItemId: "item", studentId: "a", score: " " })
  let saved = 0
  db = {
    gradeItem: { findUniqueOrThrow: async () => ({ id: "item", classSectionId: "class", pointsPossible: new Prisma.Decimal(10) }) },
    enrollment: {
      findFirst: async ({ where }: { where: { studentId: string } }) => {
        assert.deepEqual(where, { studentId: where.studentId, classSectionId: "class", status: { in: ["ENROLLED", "COMPLETED"] } })
        return where.studentId === "a" ? { id: "enrollment" } : null
      },
    },
    gradeScore: { upsert: async () => ++saved },
  }
  assert.equal((await saveGradeScore(previous, data)).ok, false)
  data.set("score", "0")
  assert.equal((await saveGradeScore(previous, data)).ok, true)
  data.set("studentId", "b")
  assert.equal((await saveGradeScore(previous, data)).ok, false)
  assert.equal(saved, 1)
})

test("concurrent publish requests notify only students with newly published drafts and their parents once", async () => {
  const { publishFinalGrades } = await import("../src/modules/grades/actions")
  const rows = gradeDatabase()
  const data = form({ classSectionId: "class", gradeReview: gradeReviewKey([rows[0]]) })
  const results = await Promise.all([publishFinalGrades(previous, data), publishFinalGrades(previous, data)])
  assert.equal(results.filter((result) => result.ok).length, 1)
  assert.deepEqual(notifications, ["DRAFT", "parent-DRAFT"])
  assert.deepEqual(rows.map((row) => row.status), ["PUBLISHED", "PUBLISHED", "FINALIZED", "REVIEWED"])
  assert.equal(audits.length, 1)
  assert.equal(audits[0].metadata.gradeCount, 1)
  assert.equal((await publishFinalGrades(previous, data)).ok, false)
  assert.equal(notifications.length, 2)
})

test("finalization preserves published time, leaves drafts alone and rejects stale reviews or unauthorized actors", async () => {
  const { finalizeFinalGrades, publishFinalGrades } = await import("../src/modules/grades/actions")
  const rows = gradeDatabase()
  const data = form({ classSectionId: "class", gradeReview: gradeReviewKey([rows[0]]) })
  rows[0].updatedAt = new Date(now.getTime() + 1)
  assert.equal((await publishFinalGrades(previous, data)).ok, false)
  assert.equal((await finalizeFinalGrades(previous, data)).ok, false)
  data.set("gradeReview", gradeReviewKey([rows[1]]))
  canManage = false
  await assert.rejects(finalizeFinalGrades(previous, data), /Forbidden/)
  canManage = true
  assert.ok((await finalizeFinalGrades(previous, data)).ok)
  assert.equal(rows[1].publishedAt, now)
  assert.deepEqual(rows.map((row) => row.status), ["DRAFT", "FINALIZED", "FINALIZED", "REVIEWED"])
  assert.equal(notifications.length, 0)
  assert.equal(audits.length, 1)
  assert.equal(audits[0].metadata.gradeCount, 1)
})
