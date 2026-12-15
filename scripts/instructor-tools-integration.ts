// node --import tsx scripts/instructor-tools-integration.ts
// Only run against the disposable QA seed. No object-storage requests.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@prisma/client"

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? "about:blank")
  assert.equal(url.protocol, "postgresql:")
  assert.equal(url.hostname, "127.0.0.1")
  assert.equal(url.port, "15489")
  assert.equal(url.pathname, "/classes_demo")
  assert.equal(url.search, "")
  assert.equal(url.hash, "")
  const load = createRequire(import.meta.url)
  const marker = pathToFileURL(load.resolve("next/dist/compiled/server-only/empty.js")).href
  const hook = load("node:module").registerHooks({
    resolve(id: string, context: unknown, next: (id: string, context: unknown) => unknown) {
      return id === "server-only" ? { url: marker, shortCircuit: true } : next(id, context)
    },
  })
  const { teachingContext, teachingOptions } = await import("../src/modules/instructor-tools/context")
  const { gradePlan, exportGrades } = await import("../src/modules/instructor-tools/grades")
  const { copyPlan } = await import("../src/modules/instructor-tools/copies")
  const { reminderPlan } = await import("../src/modules/instructor-tools/reminders")
  const { createVideoDraft } = await import("../src/modules/learning/bulk-video-draft")
  hook.deregister()
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.href }) })
  const run = randomUUID().slice(0, 8)
  const done = new Error("Intentional rollback")
  try {
    await prisma.$transaction(async tx => {
      const seed = await tx.classSection.findFirstOrThrow({
        where: { sectionCode: "LMS-101-A", organization: { slug: "demo-education-organization" } },
        include: { instructors: true },
      })
      const { organizationId, campusId, academicYearId, courseId } = seed
      const { instructorId } = seed.instructors[0]
      const basic = { organizationId, campusId }
      const section = (name: string, assigned: boolean) => tx.classSection.create({
        data: { ...basic, name: run + name, academicYearId, courseId,
          ...(assigned && { instructors: { create: { organizationId, instructorId } } }) },
      })
      const source = await section("source", true)
      const target = await section("target", true)
      const denied = await section("unassigned", false)
      const classSectionId = source.id
      const scope = { classSectionId, organizationId }
      const student = async (name: string) => tx.user.create({
        data: { organizationId, name, email: run + name, roleAssignments: { create: { ...basic, role: "STUDENT" } },
          enrollments: { create: { ...basic, classSectionId } } },
      })
      const one = await student("Kim"), two = await student("Lee")
      const lesson = await tx.lesson.create({ data: {
        ...scope, title: "Text", isPublished: true, availableFrom: new Date(0), description: "Text body",
        videoProgress: { create: { organizationId, studentId: two.id, completed: true } },
      } })
      const quiz = await tx.quiz.create({ data: {
        ...scope, title: "Exam", assessmentType: "MIDTERM", isPublished: true, lessonId: lesson.id,
        questions: { create: { organizationId, prompt: "Question", type: "MULTIPLE_CHOICE",
          options: { create: [{ text: "Yes", isCorrect: true }, { text: "No", sequence: 2 }] } } },
      } })
      const homework = await tx.assignment.create({ data: {
        ...scope, title: "Work", pointsPossible: 100,
        submissions: { create: { organizationId, studentId: one.id, submittedAt: new Date() } },
      } })
      const context = await teachingContext(tx, instructorId, classSectionId)
      const options = await teachingOptions(context)
      assert(options.destinations.some(item => item.id === target.id))
      assert(!options.destinations.some(item => item.id === denied.id))
      await assert.rejects(teachingContext(tx, one.id, classSectionId))
      await assert.rejects(teachingContext(tx, instructorId, denied.id))
      const copy = { kind: "copy" as const, classSectionId, targetId: target.id, lessonIds: [lesson.id], quizIds: [quiz.id] }
      await assert.rejects(copyPlan(context, { ...copy, targetId: denied.id }))
      await assert.rejects(copyPlan(context, { ...copy, lessonIds: [lesson.id, lesson.id] }))
      const plan = await copyPlan(context, copy)
      assert.equal(plan.files, undefined)
      await plan.save(new Map())
      const draft = await tx.quiz.findFirstOrThrow({
        where: { classSectionId: target.id },
        include: { lesson: true, questions: { include: { options: true } }, attempts: true },
      })
      assert.equal(draft.isPublished, false)
      assert.equal(draft.lesson?.isPublished, false)
      assert.equal(draft.lesson?.availableFrom, null)
      assert.equal(draft.lesson?.classSectionId, target.id)
      assert.equal(draft.questions[0].options.filter(option => option.isCorrect).length, 1)
      assert.equal(draft.attempts.length, 0)
      assert.equal(await tx.assignment.count({ where: { classSectionId: target.id } }), 0)
      const publish = { kind: "assignments" as const, publish: true as const, classSectionId, targetId: target.id,
        assignments: [{ id: homework.id, dueAt: "2035-01-01T12:00" }] }
      await assert.rejects(copyPlan(context, { ...publish, assignments: [{ id: homework.id, dueAt: "2000-01-01T12:00" }] }))
      await (await copyPlan(context, publish)).save(new Map())
      const fresh = await tx.assignment.findFirstOrThrow({ where: { classSectionId: target.id }, include: { submissions: true } })
      assert.equal(fresh.submissions.length, 0)
      assert(fresh.dueAt)
      const reminder = { kind: "reminder" as const, itemType: "lesson" as const, classSectionId, itemId: lesson.id }
      const notice = await reminderPlan(context, reminder)
      assert.deepEqual(notice.details, ["Kim"])
      await notice.save(new Map())
      await assert.rejects(reminderPlan(context, reminder))
      const missing = await reminderPlan(context, { ...reminder, itemType: "assignment", itemId: homework.id })
      assert.deepEqual(missing.details, ["Lee"])
      const sheet = (await exportGrades(context)).replace('"Kim","",""', '"Kim","90",""')
      const grades = await gradePlan(context, sheet)
      assert.equal(grades.count, 1)
      await grades.save(new Map())
      const current = await tx.finalGrade.findFirstOrThrow({ where: scope })
      assert.equal(current.status, "DRAFT")
      assert.equal(current.studentId, one.id)
      assert.equal(current.percentage?.toNumber(), 90)
      await tx.finalGrade.update({ where: { id: current.id }, data: { status: "PUBLISHED" } })
      await assert.rejects(gradePlan(context, sheet.replace('"90"', '"80"')))
      const asset = await tx.fileAsset.create({ data: {
        ...scope, bucket: "lms-files", objectKey: "private/" + run, originalName: "not-authorized.pdf", visibility: "PRIVATE",
      } })
      await tx.assignmentAttachment.create({ data: { assignmentId: homework.id, fileAssetId: asset.id } })
      await assert.rejects(copyPlan(context, publish))
      const video = await tx.fileAsset.create({ data: {
        ...scope, campusId, uploadedById: instructorId, visibility: "CLASS_SECTION", bucket: "lms-files",
        originalName: "lesson.mp4", objectKey: "videos/" + classSectionId + "/" + run,
        metadata: { source: "lesson-video-upload" }, contentType: "video/mp4", byteSize: 50,
      } })
      const request = { classSectionId, assetId: video.id, title: "Video draft" }
      assert.deepEqual(await createVideoDraft(tx, instructorId, request), await createVideoDraft(tx, instructorId, request))
      assert.equal(await tx.lesson.count({ where: { ...scope, videoFileAssetId: video.id, isPublished: false } }), 1)
      await assert.rejects(createVideoDraft(tx, one.id, request))
      await assert.rejects(createVideoDraft(tx, instructorId, { ...request, assetId: asset.id }))
      await assert.rejects(createVideoDraft(tx, instructorId, { ...request, classSectionId: target.id }))
      throw done
    }, { timeout: 20_000 })
  } catch (error) {
    if (error !== done) throw error
    console.log("Instructor scope, draft copy, assignment publishing, file guards, reminders, grade import and video retry passed.")
  } finally {
    await prisma.$disconnect()
  }
}

void main()
