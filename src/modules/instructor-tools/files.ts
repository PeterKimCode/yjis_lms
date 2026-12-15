import "server-only"
import { randomUUID } from "node:crypto"
import { CopyObjectCommand, DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3"
import type { FileAsset } from "@prisma/client"
import { getPrismaClient } from "@/lib/prisma"
import type { Context, Tx } from "./context"
import { TeachingError } from "./types"

type Purpose = "lesson" | "assignments" | "quizzes"
type Source = { file: FileAsset; source: string; prefix: string }

// FileAsset.classSectionId is the authorization boundary for several download
// paths. A new class must own a separate storage object and file record.
export async function copyFiles(context: Context, targetId: string, refs: Map<string, Purpose>) {
  if (!refs.size) return
  const { tx, scope } = context
  const files = await tx.fileAsset.findMany({
    where: { id: { in: [...refs.keys()] }, ...scope, visibility: "CLASS_SECTION",
      bucket: process.env.S3_BUCKET_NAME ?? "lms-files", assignmentSubmissionId: null,
      postAttachments: { none: {} }, commentAttachments: { none: {} },
      messageAttachments: { none: {} }, generatedDocuments: { none: {} },
      avatarUsers: { none: {} }, logoOrganizations: { none: {} },
    },
    orderBy: { id: "asc" },
  })
  const unavailable = "A file is missing or cannot be copied to this class. Check the source attachments."
  if (files.length !== refs.size) throw new TeachingError(unavailable)
  const sources = files.map(file => {
    const metadata = file.metadata
    const source = metadata && typeof metadata === "object" && !Array.isArray(metadata) && metadata.source
    const purpose = refs.get(file.id)!
    const prefix = purpose === "lesson"
      ? source === "lesson-video-upload" ? "videos" : source === "lesson-file-upload" ? "lessons/files" : null
      : source === `${purpose}-pdf-attachment` ? `${purpose}/pdfs` : null
    if (!prefix || typeof source !== "string" || !file.objectKey.startsWith(`${prefix}/${scope.classSectionId}/`)) {
      throw new TeachingError(unavailable)
    }
    return { file, source, prefix }
  })
  return new CopyFiles(sources, context.actorId, targetId)
}

export class CopyFiles {
  private readonly created: Array<Source & { key: string }> = []
  private storage?: S3Client

  constructor(readonly sources: Source[], private actorId: string, private targetId: string) {}

  // S3 work happens after review, outside database locks. The source snapshot
  // must still match in the transaction that saves the final copies.
  async stage() {
    this.storage = new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION ?? "us-east-1",
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
      },
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    })
    for (const item of this.sources) {
      const { file, prefix } = item
      const key = `${prefix}/${this.targetId}/${randomUUID()}`
      this.created.push({ ...item, key })
      const result = await this.storage.send(new CopyObjectCommand({
        Bucket: file.bucket, Key: key,
        CopySource: [file.bucket, ...file.objectKey.split("/")].map(encodeURIComponent).join("/"),
      }))
      if (!result.CopyObjectResult?.ETag) throw new TeachingError("Could not verify the file copy. Try again.")
    }
  }

  async attach(tx: Tx) {
    const map = new Map<string, string>()
    for (const { file, source, key } of this.created) {
      const asset = await tx.fileAsset.create({
        data: {
          organizationId: file.organizationId, campusId: file.campusId, classSectionId: this.targetId,
          uploadedById: this.actorId, bucket: file.bucket, objectKey: key, visibility: "CLASS_SECTION",
          originalName: file.originalName, contentType: file.contentType, byteSize: file.byteSize,
          checksum: file.checksum, metadata: { source },
        },
        select: { id: true },
      })
      map.set(file.id, asset.id)
    }
    return map
  }

  async discard() {
    // If commit status is unknown, never delete a referenced object.
    for (const { file, key } of this.created) {
      try {
        const used = await getPrismaClient().fileAsset.count({ where: { objectKey: key, bucket: file.bucket } })
        if (!used) await this.storage?.send(new DeleteObjectCommand({ Bucket: file.bucket, Key: key }))
      } catch {
        console.error("Could not verify or clean up a staged teaching file", { key })
      }
    }
  }
}
