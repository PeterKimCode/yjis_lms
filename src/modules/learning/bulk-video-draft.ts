import "server-only"

import type { Prisma } from "@prisma/client"
import { MAX_LESSON_VIDEO_UPLOAD_BYTES } from "./video-upload-service"

// A completed upload identifies one draft. The same lock protects sequence
// allocation and a retry after a lost server response or a duplicate click.
export async function createVideoDraft(tx: Prisma.TransactionClient, actorId: string,
  { classSectionId, assetId, title }: { classSectionId: string; assetId: string; title: string }
) {
  await tx.$queryRaw`SELECT id FROM "ClassSection" WHERE id = ${classSectionId} FOR UPDATE`
  const section = await tx.classSection.findUniqueOrThrow({
    where: { id: classSectionId }, select: { organizationId: true, campusId: true },
  })
  const asset = await tx.fileAsset.findFirst({
    where: {
      id: assetId, ...section, classSectionId, uploadedById: actorId, visibility: "CLASS_SECTION",
      metadata: { path: ["source"], equals: "lesson-video-upload" },
      objectKey: { startsWith: `videos/${classSectionId}/` },
      contentType: { in: ["video/mp4", "video/webm", "video/quicktime"] },
      byteSize: { gt: 0, lte: MAX_LESSON_VIDEO_UPLOAD_BYTES },
    },
    select: { id: true },
  })
  if (!asset) throw new Error("Unverified video")
  const scope = { classSectionId, organizationId: section.organizationId }
  const existing = await tx.lesson.findFirst({
    where: { ...scope, videoFileAssetId: asset.id },
    select: { id: true, title: true },
  })
  if (existing) return existing
  const lessons = await tx.lesson.aggregate({ where: scope, _max: { sequence: true } })
  const lesson = await tx.lesson.create({
    data: { ...scope, title, contentType: "VIDEO", videoProvider: "HTML5", videoFileAssetId: asset.id,
      createdById: actorId, sequence: (lessons._max.sequence ?? 0) + 1, isPublished: false },
    select: { id: true, title: true },
  })
  await tx.auditLog.create({ data: {
    ...section, actorUserId: actorId, action: "lesson.bulkVideoDraft", entityType: "Lesson", entityId: lesson.id,
    metadata: { classSectionId, assetId }, summary: "Created draft lesson from uploaded video.",
  } })
  return lesson
}
