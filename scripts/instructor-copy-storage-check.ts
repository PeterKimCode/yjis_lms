// node --import tsx scripts/instructor-copy-storage-check.ts
// Only for local disposable PostgreSQL + MinIO. No seed records are modified.
// The transaction is deliberately rolled back before staged-object cleanup.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import {
  CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand,
  HeadObjectCommand, PutObjectCommand, S3Client,
} from "@aws-sdk/client-s3"
import type { CopyFiles } from "../src/modules/instructor-tools/files"

function missing(error: unknown) {
  return (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404
}

async function main() {
  const db = new URL(process.env.DATABASE_URL ?? "about:blank")
  assert.equal(db.protocol, "postgresql:")
  assert.equal(db.hostname, "127.0.0.1")
  assert.equal(db.port, "15489")
  assert.equal(db.pathname, "/classes_demo")
  assert.equal(db.search, "")
  assert.equal(db.hash, "")
  const endpoint = "http://127.0.0.1:19054"
  const Bucket = "lms-files-qa"
  assert.equal(process.env.S3_ENDPOINT, endpoint)
  assert.equal(process.env.S3_BUCKET_NAME, Bucket)
  assert.notEqual(process.env.S3_FORCE_PATH_STYLE, "false")
  const accessKeyId = process.env.S3_ACCESS_KEY_ID
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY
  assert(accessKeyId && secretAccessKey, "Set the disposable local MinIO credentials.")

  const load = createRequire(import.meta.url)
  const marker = pathToFileURL(load.resolve("next/dist/compiled/server-only/empty.js")).href
  const hook = load("node:module").registerHooks({
    resolve(id: string, context: unknown, next: (id: string, context: unknown) => unknown) {
      return id === "server-only" ? { url: marker, shortCircuit: true } : next(id, context)
    },
  })
  const { getPrismaClient } = await import("../src/lib/prisma")
  const { teachingContext } = await import("../src/modules/instructor-tools/context")
  const { copyPlan } = await import("../src/modules/instructor-tools/copies")
  hook.deregister()
  const prisma = getPrismaClient()
  const storage = new S3Client({
    endpoint, region: process.env.S3_REGION ?? "us-east-1", forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  })
  const run = "copy-storage-" + randomUUID()
  const rollback = new Error("Intentional fixture rollback")
  const stages: CopyFiles[] = []
  const originals = new Set<string>()
  const copies = new Set<string>()
  const put = (Key: string, ContentType: string, Body: Buffer) =>
    storage.send(new PutObjectCommand({ Bucket, Key, ContentType, Body }))
  async function read(Key: string, type: string) {
    const result = await storage.send(new GetObjectCommand({ Bucket, Key }))
    assert(result.Body)
    const bytes = Buffer.from(await result.Body.transformToByteArray())
    assert.equal(result.ContentType, type)
    return bytes
  }

  try {
    try {
      await storage.send(new HeadBucketCommand({ Bucket }))
    } catch (error) {
      if (!missing(error)) throw error
      await storage.send(new CreateBucketCommand({ Bucket }))
    }

    await assert.rejects(prisma.$transaction(async tx => {
      const { id: organizationId } = await tx.organization.create({
        data: { name: run, slug: run, institutionType: "ONLINE_SCHOOL", showOnLogin: false },
      })
      const teacher = await tx.user.create({ data: {
        organizationId, name: run, roleAssignments: { create: { organizationId, role: "INSTRUCTOR" } },
      } })
      const year = await tx.academicYear.create({ data: {
        organizationId, name: run, startsAt: new Date(0), endsAt: new Date("2099-01-01"),
      } })
      const course = await tx.course.create({ data: { organizationId, title: run } })
      const section = (name: string) => tx.classSection.create({ data: {
        organizationId, name, academicYearId: year.id, courseId: course.id,
        instructors: { create: { organizationId, instructorId: teacher.id } },
      } })
      const source = await section("Source " + run)
      const target = await section("Target " + run)
      const scope = { classSectionId: source.id, organizationId }
      const context = await teachingContext(tx, teacher.id, source.id)

      async function stored(prefix: string, kind: string, originalName: string, contentType: string) {
        const key = prefix + "/" + source.id + "/" + run + "-" + originalName
        const bytes = Buffer.concat([Buffer.from(run + " · " + originalName), Buffer.from([0, 1, 128, 255])])
        originals.add(key)
        await put(key, contentType, bytes)
        const asset = await tx.fileAsset.create({ data: {
          ...scope, bucket: Bucket, objectKey: key, originalName, contentType, byteSize: BigInt(bytes.length),
          visibility: "CLASS_SECTION", uploadedById: teacher.id, metadata: { source: kind },
        } })
        return { asset, key, prefix, bytes, contentType }
      }
      const video = await stored("videos", "lesson-video-upload", "intro.mp4", "video/mp4")
      const file = await stored("lessons/files", "lesson-file-upload", "guide.pdf", "application/pdf")
      const examPdf = await stored("quizzes/pdfs", "quizzes-pdf-attachment", "exam.pdf", "application/pdf")
      const workPdf = await stored("assignments/pdfs", "assignments-pdf-attachment", "과제 #1.pdf", "application/pdf")
      const lesson = await tx.lesson.create({ data: {
        ...scope, contentType: "VIDEO", videoProvider: "HTML5", title: "Intro", videoFileAssetId: video.asset.id,
        materials: { create: { organizationId, title: "Guide", contentType: "FILE", fileAssetId: file.asset.id } },
      } })
      const quiz = await tx.quiz.create({ data: {
        ...scope, title: "Quiz", attachments: { create: { fileAssetId: examPdf.asset.id } },
      } })
      const assignment = await tx.assignment.create({ data: {
        ...scope, title: "Homework", attachments: { create: { fileAssetId: workPdf.asset.id } },
      } })
      const route = { classSectionId: source.id, targetId: target.id }
      const plans = [
        await copyPlan(context, { kind: "copy", ...route, lessonIds: [lesson.id], quizIds: [quiz.id] }),
        await copyPlan(context, { kind: "assignments", ...route, publish: true, assignments: [{ id: assignment.id, dueAt: "" }] }),
      ]
      const ids = new Map<string, string>()
      for (const plan of plans) {
        assert(plan.files)
        stages.push(plan.files)
        await plan.files.stage()
        const assets = await plan.files.attach(tx)
        for (const [id, copyId] of assets) ids.set(id, copyId)
        await plan.save(assets)
      }
      assert.equal(ids.size, 4)
      const destination = { organizationId, classSectionId: target.id }
      const copiedLesson = await tx.lesson.findFirstOrThrow({ where: destination, include: { materials: true } })
      const copiedQuiz = await tx.quiz.findFirstOrThrow({ where: destination, include: { attachments: true } })
      const copiedWork = await tx.assignment.findFirstOrThrow({ where: destination, include: { attachments: true } })
      assert.equal(copiedLesson.videoFileAssetId, ids.get(video.asset.id))
      assert.equal(copiedLesson.materials[0].fileAssetId, ids.get(file.asset.id))
      assert.equal(copiedQuiz.attachments[0].fileAssetId, ids.get(examPdf.asset.id))
      assert.equal(copiedWork.attachments[0].fileAssetId, ids.get(workPdf.asset.id))
      for (const { asset, prefix, key, contentType, bytes } of [video, file, examPdf, workPdf]) {
        const id = ids.get(asset.id)
        assert(id && id !== asset.id)
        const copy = await tx.fileAsset.findUniqueOrThrow({ where: { id } })
        assert.equal(copy.classSectionId, target.id)
        assert.equal(copy.organizationId, organizationId)
        assert.equal(copy.visibility, "CLASS_SECTION")
        assert.equal(copy.bucket, Bucket)
        assert.equal(copy.originalName, asset.originalName)
        assert.deepEqual(copy.metadata, asset.metadata)
        assert.equal(copy.byteSize, BigInt(bytes.length))
        assert(copy.objectKey.startsWith(prefix + "/" + target.id + "/"))
        assert.notEqual(copy.objectKey, key)
        copies.add(copy.objectKey)
        assert.deepEqual(await read(key, contentType), bytes)
        assert.deepEqual(await read(copy.objectKey, contentType), bytes)
        // Change only our source object. A new key must contain its own bytes.
        await put(key, contentType, Buffer.from("changed source"))
        assert.deepEqual(await read(copy.objectKey, contentType), bytes)
      }
      assert.equal(copies.size, 4)
      throw rollback
    }, { timeout: 60_000 }), (error: unknown) => error === rollback)
    assert.equal(await prisma.organization.count({ where: { slug: run } }), 0)
    assert.equal(await prisma.fileAsset.count({ where: { bucket: Bucket, objectKey: { in: [...originals, ...copies] } } }), 0)
  } finally {
    try {
      for (const stage of stages) await stage.discard()
      for (const Key of originals) await storage.send(new DeleteObjectCommand({ Bucket, Key }))
      for (const Key of [...originals, ...copies]) {
        await assert.rejects(storage.send(new HeadObjectCommand({ Bucket, Key })), missing)
      }
    } finally {
      storage.destroy()
      await prisma.$disconnect()
    }
  }
  console.log("MinIO video, material, quiz PDF and assignment PDF copy, isolation, database rollback and staged cleanup passed.")
}

void main()
