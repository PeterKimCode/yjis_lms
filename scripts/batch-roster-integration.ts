// node --import tsx scripts/batch-roster-integration.ts
// Disposable seed only. Every fixture is created inside a rolled-back transaction.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@prisma/client"
import type { BatchRosterInput } from "../src/modules/admin/batch-roster"

async function main() {
  const db = new URL(process.env.DATABASE_URL ?? "about:blank")
  assert.equal(db.protocol, "postgresql:")
  assert.equal(db.hostname, "127.0.0.1")
  assert.equal(db.port, "15489")
  assert.equal(db.pathname, "/classes_demo")
  assert.equal(db.search, "")
  assert.equal(db.hash, "")
  // Match Next's server build marker in Node without the React client alias.
  const load = createRequire(import.meta.url)
  const marker = pathToFileURL(load.resolve("next/dist/compiled/server-only/empty.js")).href
  const hook = load("node:module").registerHooks({
    resolve(id: string, context: unknown, next: (id: string, context: unknown) => unknown) {
      return id === "server-only" ? { url: marker, shortCircuit: true } : next(id, context)
    },
  })
  const { reviewBatch, saveBatch, batchOptions } = await import("../src/modules/admin/batch-roster-server")
  hook.deregister()

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.href }) })
  const run = randomUUID().slice(0, 8)
  const done = new Error("Intentional rollback")
  try {
    await prisma.$transaction(async tx => {
      const seed = await tx.classSection.findFirstOrThrow({
        where: { sectionCode: "LMS-101-A", organization: { slug: "demo-education-organization" } },
        include: { instructors: true },
      })
      assert(seed.campusId)
      const { organizationId, campusId, academicYearId } = seed
      const home = { organizationId, campusId }
      const admin = await tx.user.findFirstOrThrow({
        where: { email: "school.admin@demo.local", organizationId }, include: { roleAssignments: true },
      })
      const away = await tx.campus.create({ data: { organizationId, name: run } })
      const foreign = await tx.organization.create({ data: { name: run, slug: run, institutionType: "ONLINE_SCHOOL" } })
      const grade = await tx.gradeLevel.create({ data: { ...home, academicYearId, name: run } })
      const room = await tx.homeroom.create({ data: { ...home, academicYearId, name: run, gradeLevelId: grade.id } })
      const section = (suffix: string, capacity: number) => tx.classSection.create({ data: {
        ...home, name: run + suffix, capacity, academicYearId, courseId: seed.courseId,
        instructors: { create: { organizationId, instructorId: seed.instructors[0].instructorId } },
      } })
      const student = (name: string, scope: { organizationId: string; campusId: string | null }) =>
        tx.user.create({ data: {
          name, organizationId: scope.organizationId, email: name + run,
          roleAssignments: { create: { ...scope, role: "STUDENT" } },
          studentProfile: { create: {
            ...scope, studentNumber: name + run,
            ...(scope === home ? { currentGradeLevelId: grade.id, homeroomId: room.id } : {}),
          } },
        } })
      const first = await section("A", 1)
      const second = await section("B", 3)
      const studentA = await student("Alpha", home)
      const studentB = await student("Beta", home)
      await student("West", { organizationId, campusId: away.id })
      await student("Remote", { organizationId: foreign.id, campusId: null })
      const classes = [first.id, second.id]
      const options = await batchOptions(tx, admin, first.id)
      assert(options)
      assert(options.classes.some(c => c.id === second.id))
      assert(options.homerooms.some(h => h.id === room.id))
      const group: BatchRosterInput = { source: "group", gradeId: grade.id, homeroomId: room.id, sectionIds: classes }
      const initial = await reviewBatch(tx, admin, group)
      assert.equal(initial.count, 3)
      assert.equal(initial.rows.length, 2)
      assert.equal(initial.rows[1].statuses[0].status, "full")
      const restricted = { ...admin, roleAssignments: admin.roleAssignments.map(role => ({ ...role, campusId: away.id })) }
      assert.equal(await batchOptions(tx, restricted, first.id), null)
      await assert.rejects(saveBatch(tx, restricted, group, initial.version), /Choose open classes/)
      await tx.enrollmentRequest.create({ data: { classSectionId: second.id, studentId: studentB.id } })
      await assert.rejects(saveBatch(tx, admin, group, initial.version), /changed/)
      assert.equal(await tx.enrollment.count({ where: { classSectionId: { in: classes } } }), 0)
      const paste: BatchRosterInput = {
        source: "paste", sectionIds: classes, createMissing: true, text: [
          "Alpha\talpha" + run, "Alpha" + run, "Beta\tBeta" + run, "West\tWest" + run,
          "Remote\tRemote" + run, "New\tNew" + run + "\t90" + run,
        ].join("\n"),
      }
      const preview = await reviewBatch(tx, admin, paste)
      assert.deepEqual(preview.rows.map(r => r.statuses.map(s => s.status)), [
        ["ready", "ready"], ["duplicate", "duplicate"], ["full", "pending"],
        ["ineligible", "ineligible"], ["ineligible", "ineligible"], ["full", "ready"],
      ])
      assert.deepEqual(await saveBatch(tx, admin, paste, preview.version), { count: 3, created: 1 })
      await assert.rejects(saveBatch(tx, admin, paste, preview.version), /changed/)
      assert.equal(await tx.enrollment.count({ where: { classSectionId: first.id } }), 1)
      assert.equal(await tx.enrollment.count({ where: { classSectionId: second.id } }), 2)
      assert.equal(await tx.enrollment.count({ where: { studentId: studentA.id } }), 2)
      assert.equal(await tx.enrollment.count({ where: { studentId: studentB.id } }), 0)
      const created = await tx.user.findFirstOrThrow({
        where: { email: "New" + run }, include: { roleAssignments: true, studentProfile: true },
      })
      assert.equal(created.passwordHash, null)
      assert.equal(created.studentProfile?.studentNumber, "90" + run)
      assert.equal(created.studentProfile?.campusId, campusId)
      assert.equal(created.roleAssignments.length, 1)
      assert.equal(created.roleAssignments[0].role, "STUDENT")
      assert.equal(await tx.auditLog.count({ where: { actorUserId: admin.id, entityId: { in: [...classes, created.id] } } }), 3)
      throw done
    }, { timeout: 20000 })
  } catch (error) {
    if (error !== done) throw error
    console.log("Batch roster integration passed. Scope, capacity, pending requests, duplicate, stale, onboarding and audit checked.")
  } finally {
    await prisma.$disconnect()
  }
}

void main()
