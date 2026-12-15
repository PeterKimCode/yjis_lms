"use server"

import { revalidatePath } from "next/cache"
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { FileVisibility, NotificationType, Prisma, UserRole } from "@prisma/client"
import { z } from "zod"

import { parseDateTimeLocalInTimeZone } from "@/lib/timezone"
import { getPrismaClient } from "@/lib/prisma"
import {
  canManageClassSection,
  canViewClassSection,
  requireAnyRole,
} from "@/modules/auth/permissions"
import { resolvePolicies } from "@/modules/policies/resolve"
import { submissionBlockReason } from "./status"
import type { AssignmentActionState } from "@/modules/assignments/action-state"
import { validateAssignmentAttachment } from "@/modules/files/upload-validation"
import {
  PdfUploadError,
  uploadClassPdfAttachment,
} from "@/modules/files/pdf-upload"
import {
  createNotification,
  notifyClassInstructors,
  notifyClassStudents,
  notifyLinkedParentsForStudent,
} from "@/modules/notifications/service"

const optionalString = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : ""),
  z.string().transform((value) => (value.length ? value : null))
)
const requiredString = z.string().trim().min(1)
const optionalDate = optionalString

const assignmentSchema = z.object({
  id: optionalString,
  classSectionId: requiredString,
  title: requiredString,
  description: optionalString,
  dueAt: optionalDate,
  pointsPossible: z.coerce.number().positive("Max score must be greater than 0."),
  acceptsLate: z.boolean(),
})

export async function saveAssignment(
  _previousState: AssignmentActionState,
  formData: FormData
): Promise<AssignmentActionState> {
  const parsed = assignmentSchema.safeParse({
    id: formData.get("id") ?? "",
    classSectionId: formData.get("classSectionId") ?? "",
    title: formData.get("title") ?? "",
    description: formData.get("description") ?? "",
    dueAt: formData.get("dueAt") ?? "",
    pointsPossible: formData.get("pointsPossible") ?? "",
    acceptsLate: formData.get("acceptsLate") === "on",
  })

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the assignment form.",
      fieldErrors: Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])),
    }
  }

  const user = await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])
  const data = parsed.data
  const pdfAttachment = formData.get("pdfAttachmentFile")

  if (!(await canManageClassSection(user.id, data.classSectionId))) {
    return {
      ok: false,
      message: "You do not have permission to manage assignments for this class.",
    }
  }

  const prisma = getPrismaClient()
  const classSection = await prisma.classSection.findUnique({
    where: { id: data.classSectionId },
    select: { organizationId: true, organization: {select:{timezone:true}} },
  })
  if (!classSection) {
    return { ok: false, message: "Class section was not found." }
  }
  const { id, dueAt, ...rawValues } = data
  let parsedDueAt: Date | null
  try { parsedDueAt = parseDateTimeLocalInTimeZone(dueAt,classSection.organization.timezone) }
  catch { return {ok:false,message:"Enter a valid due date.",fieldErrors:{dueAt:"Enter a valid date and time."}} }
  const values={...rawValues,dueAt:parsedDueAt}

  let assignmentId = id
  if (id) {
    const assignment = await prisma.assignment.findUnique({
      where: { id },
      select: { classSectionId: true },
    })

    if (!assignment || assignment.classSectionId !== data.classSectionId) {
      return {
        ok: false,
        message: "Assignment does not belong to this class section.",
      }
    }

    await prisma.assignment.update({
      where: { id },
      data: {
        ...values,
        pointsPossible: new Prisma.Decimal(values.pointsPossible),
      },
    })
  } else {
    const assignment = await prisma.assignment.create({
      data: {
        ...values,
        organizationId: classSection.organizationId,
        pointsPossible: new Prisma.Decimal(values.pointsPossible),
      },
    })
    assignmentId = assignment.id
    await notifyClassStudents(data.classSectionId, {
      actionUrl: `/student/classes/${data.classSectionId}`,
      actorUserId: user.id,
      body: data.description ?? undefined,
      entityId: assignment.id,
      entityType: "Assignment",
      title: `New assignment: ${data.title}`,
      type: NotificationType.NEW_ASSIGNMENT,
    })
  }

  if (assignmentId && pdfAttachment instanceof File && pdfAttachment.size > 0) {
    try {
      const fileAsset = await uploadClassPdfAttachment({
        actorUserId: user.id,
        classSectionId: data.classSectionId,
        file: pdfAttachment,
        organizationId: classSection.organizationId,
        prefix: "assignments",
      })
      await prisma.assignmentAttachment.create({
        data: {
          assignmentId,
          fileAssetId: fileAsset.id,
        },
      })
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof PdfUploadError
            ? error.message
            : "Assignment was saved, but the PDF attachment could not be uploaded.",
      }
    }
  }

  revalidatePath(`/instructor/classes/${data.classSectionId}`)
  revalidatePath(`/student/classes/${data.classSectionId}`)
  return { ok: true, message: id ? "Assignment saved." : "Assignment created." }
}

export async function removeAssignmentAttachment(
  _previousState: AssignmentActionState,
  formData: FormData
): Promise<AssignmentActionState> {
  const user = await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])
  const fileAssetId = String(formData.get("fileAssetId") ?? "").trim()
  const attachment = await getPrismaClient().assignmentAttachment.findFirst({
    where: { fileAssetId },
    include: {
      assignment: { select: { classSectionId: true } },
    },
  })

  if (!attachment) {
    return { ok: false, message: "PDF attachment was not found." }
  }

  if (!(await canManageClassSection(user.id, attachment.assignment.classSectionId))) {
    return {
      ok: false,
      message: "You do not have permission to remove this PDF attachment.",
    }
  }

  await getPrismaClient().assignmentAttachment.delete({
    where: { id: attachment.id },
  })
  revalidatePath(`/instructor/classes/${attachment.assignment.classSectionId}`)
  revalidatePath(`/student/classes/${attachment.assignment.classSectionId}`)
  return { ok: true, message: "PDF attachment removed." }
}

export async function deleteAssignment(
  _previousState: AssignmentActionState,
  formData: FormData
): Promise<AssignmentActionState> {
  const user = await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])
  const assignmentId = String(formData.get("assignmentId") ?? "")
  const assignment = await getPrismaClient().assignment.findUnique({
    where: { id: assignmentId },
    include: { _count: { select: { submissions: true } } },
  })

  if (!assignment) {
    return { ok: false, message: "Assignment was not found." }
  }

  if (!(await canManageClassSection(user.id, assignment.classSectionId))) {
    return {
      ok: false,
      message: "You do not have permission to delete this assignment.",
    }
  }

  if (assignment._count.submissions > 0) {
    return {
      ok: false,
      message: "Assignments with submissions cannot be deleted.",
    }
  }

  await getPrismaClient().assignment.delete({ where: { id: assignment.id } })
  revalidatePath(`/instructor/classes/${assignment.classSectionId}`)
  return { ok: true, message: "Assignment deleted." }
}

const submissionSchema = z.object({
  assignmentId: requiredString,
  content: z.string().trim().min(1, "Enter a text response, even if you attach a file."),
})

export async function submitAssignment(
  _previousState: AssignmentActionState,
  formData: FormData
): Promise<AssignmentActionState> {
  const student = await requireAnyRole([UserRole.STUDENT])
  const parsed = submissionSchema.safeParse({
    assignmentId: formData.get("assignmentId") ?? "",
    content: formData.get("content") ?? "",
  })
  const file = formData.get("attachmentFile")

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Enter a response.",
    }
  }

  const prisma = getPrismaClient()
  const assignment = await prisma.assignment.findUnique({
    where: { id: parsed.data.assignmentId },
    select: {
      id: true,
      organizationId: true,
      classSectionId: true,
      title: true,
      dueAt: true,
      acceptsLate: true,
    },
  })
  if (!assignment) {
    return { ok: false, message: "Assignment was not found." }
  }

  if (!(await canViewClassSection(student.id, assignment.classSectionId))) {
    return {
      ok: false,
      message: "You do not have permission to submit this assignment.",
    }
  }

  const context = await prisma.classSection.findUniqueOrThrow({
    where: { id: assignment.classSectionId }, select: { organizationId: true, campusId: true },
  })
  const { assignment: policy } = await resolvePolicies({ ...context, classSectionId: assignment.classSectionId })
  if (file instanceof File && file.name && !file.size) {
    return { ok: false, message: "Choose a file that is not empty." }
  }
  const upload = file instanceof File && file.size > 0 ? validateAssignmentAttachment(file) : null
  if (upload && !upload.ok) return { ok: false, message: upload.message }

  const bucket = process.env.S3_BUCKET_NAME ?? "lms-files"
  const objectKey = upload ? [
    "assignments", assignment.organizationId, assignment.classSectionId, assignment.id, student.id,
    `${crypto.randomUUID()}-${upload.safeName}`,
  ].join("/") : null
  const storage = objectKey ? createS3Client() : null
  if (storage && objectKey && upload && file instanceof File) {
    try {
      await storage.send(new PutObjectCommand({
        Bucket: bucket, Key: objectKey, Body: Buffer.from(await file.arrayBuffer()), ContentType: upload.contentType,
      }))
    } catch (error) {
      console.error("Assignment attachment upload failed", error)
      return { ok: false, message: "File upload failed. Nothing was submitted. Check the file and your connection, then submit again." }
    }
  }

  const key = { assignmentId: assignment.id, studentId: student.id }
  const discardUpload = () => storage && objectKey
    ? storage.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey })).catch((error) => {
        console.error("Could not clean up an unused assignment upload", error)
      })
    : null
  let result
  try {
    result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Assignment" WHERE "id" = ${assignment.id} FOR UPDATE`
      const [current, enrollment, previous] = await Promise.all([
        tx.assignment.findUnique({ where: { id: assignment.id }, select: { dueAt: true, acceptsLate: true } }),
        tx.enrollment.findUnique({
          where: { classSectionId_studentId: { classSectionId: assignment.classSectionId, studentId: student.id } },
          select: { status: true },
        }),
        tx.assignmentSubmission.findUnique({ where: { assignmentId_studentId: key }, select: { submittedAt: true } }),
      ])
      if (!current || enrollment?.status !== "ENROLLED") return { error: "Only currently enrolled students can submit this assignment." }
      const submittedAt = new Date()
      const blocked = submissionBlockReason(current, policy, Boolean(previous?.submittedAt), submittedAt)
      if (blocked) return { error: blocked }
      const submission = await tx.assignmentSubmission.upsert({
        where: { assignmentId_studentId: key },
        update: { content: parsed.data.content, submittedAt, score: null, feedback: null, gradedById: null, gradedAt: null },
        create: { ...key, organizationId: assignment.organizationId, content: parsed.data.content, submittedAt },
      })
      if (objectKey && upload && file instanceof File) {
        await tx.fileAsset.updateMany({
          where: { assignmentSubmissionId: submission.id },
          data: { assignmentSubmissionId: null },
        })
        await tx.fileAsset.create({
          data: {
            organizationId: assignment.organizationId, classSectionId: assignment.classSectionId,
            uploadedById: student.id, bucket, objectKey, originalName: upload.safeName, contentType: upload.contentType,
            byteSize: BigInt(file.size), visibility: FileVisibility.CLASS_SECTION, assignmentSubmissionId: submission.id,
            metadata: { source: "assignment-submission", assignmentId: assignment.id },
          },
        })
      }
      return { submission }
    })
  } catch (error) {
    console.error("Could not save assignment submission", error)
    // Verify the object is unreferenced before removal in case the connection failed after commit.
    if (objectKey && !(await prisma.fileAsset.findUnique({
      where: { bucket_objectKey: { bucket, objectKey } }, select: { id: true },
    }).then(Boolean).catch(() => true))) await discardUpload()
    return { ok: false, message: "Submission could not be confirmed. Keep this page open and check your submission status in another tab before trying again." }
  }
  if (!result.submission) {
    await discardUpload()
    return { ok: false, message: result.error ?? "Could not submit the assignment." }
  }
  const { submission } = result
  await notifyClassInstructors(assignment.classSectionId, {
    actionUrl: `/instructor/classes/${assignment.classSectionId}`,
    actorUserId: student.id,
    body: parsed.data.content,
    entityId: submission.id,
    entityType: "AssignmentSubmission",
    title: `${student.name ?? student.email ?? "A student"} submitted ${assignment.title}`,
    type: NotificationType.ASSIGNMENT_SUBMITTED,
  }).catch((error) => console.error("Assignment submission notification failed", error))

  revalidatePath(`/student/classes/${assignment.classSectionId}`)
  revalidatePath(`/instructor/classes/${assignment.classSectionId}`)
  return { ok: true, message: upload ? "Assignment submitted with your file." : "Assignment submitted." }
}

const gradeSchema = z.object({
  submissionId: requiredString,
  score: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.coerce.number({ error: "Score is required." }).min(0)
  ),
  feedback: optionalString,
})

export async function gradeSubmission(
  _previousState: AssignmentActionState,
  formData: FormData
): Promise<AssignmentActionState> {
  const instructor = await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])
  const parsed = gradeSchema.safeParse({
    submissionId: formData.get("submissionId") ?? "",
    score: formData.get("score") ?? "",
    feedback: formData.get("feedback") ?? "",
  })

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the grading form.",
    }
  }

  const prisma = getPrismaClient()
  const submission = await prisma.assignmentSubmission.findUnique({
    where: { id: parsed.data.submissionId },
    include: {
      assignment: {
        select: {
          classSectionId: true,
          dueAt: true,
          classSection: { select: { organizationId: true, campusId: true } },
          pointsPossible: true,
          title: true,
        },
      },
    },
  })
  if (!submission) {
    return { ok: false, message: "Submission was not found." }
  }

  if (!(await canManageClassSection(instructor.id, submission.assignment.classSectionId))) {
    return {
      ok: false,
      message: "You do not have permission to grade this submission.",
    }
  }

  const maxScore = Number(submission.assignment.pointsPossible ?? 0)
  if (parsed.data.score > maxScore) {
    return {
      ok: false,
      message: `Score must be ${maxScore} or less.`,
    }
  }

  const expected = formData.get("submittedAt")
  if (typeof expected === "string" && expected !== (submission.submittedAt?.toISOString() ?? "")) {
    return { ok: false, message: "The student resubmitted. Reopen the submission before grading." }
  }
  const gradedAt = formData.get("gradedAt")
  if (gradedAt !== null && gradedAt !== (submission.gradedAt?.toISOString() ?? "")) {
    return { ok: false, message: "The grade changed. Reopen the submission to review the saved grade." }
  }
  const { assignment } = submission
  const late = assignment.dueAt && submission.submittedAt && submission.submittedAt > assignment.dueAt
  const rawScore = new Prisma.Decimal(parsed.data.score)
  let score = rawScore
  if (late && formData.get("applyLatePenalty") === "on") {
    const { assignment: policy } = await resolvePolicies({ ...assignment.classSection, classSectionId: assignment.classSectionId })
    score = rawScore.mul(100 - policy.latePenaltyPercent).div(100).toDecimalPlaces(2)
  }
  const saved = await prisma.assignmentSubmission.updateMany({
    where: { id: submission.id, submittedAt: submission.submittedAt, gradedAt: submission.gradedAt },
    data: {
      score,
      feedback: parsed.data.feedback,
      gradedById: instructor.id,
      gradedAt: new Date(),
    },
  })
  if (!saved.count) return { ok: false, message: "The submission or grade changed. Reopen it before grading." }

  await Promise.all([
    createNotification({
      actionUrl: `/student/classes/${submission.assignment.classSectionId}`,
      actorUserId: instructor.id,
      entityId: submission.id,
      entityType: "AssignmentSubmission",
      title: `Assignment graded: ${submission.assignment.title}`,
      type: NotificationType.ASSIGNMENT_GRADED,
      userId: submission.studentId,
    }),
    notifyLinkedParentsForStudent(submission.studentId, {
      actionUrl: `/parent/students/${submission.studentId}`,
      actorUserId: instructor.id,
      entityId: submission.id,
      entityType: "AssignmentSubmission",
      title: `Assignment graded: ${submission.assignment.title}`,
      type: NotificationType.ASSIGNMENT_GRADED,
    }),
  ])

  revalidatePath(`/instructor/classes/${submission.assignment.classSectionId}`)
  revalidatePath("/instructor")
  revalidatePath(`/student/classes/${submission.assignment.classSectionId}`)
  return { ok: true, message: "Submission graded." }
}

function createS3Client() {
  return new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? "us-east-1",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
    },
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  })
}
