"use server"

import { revalidatePath } from "next/cache"
import { NotificationType, Prisma, QuestionType, UserRole } from "@prisma/client"
import { z } from "zod"

import { getPrismaClient } from "@/lib/prisma"
import { parseDateTimeLocalInTimeZone } from "@/lib/timezone"
import {
  canManageClassSection,
  canViewClassSection,
  requireAnyRole,
} from "@/modules/auth/permissions"
import { validateAssessmentAnswers } from "./answer-validation"
import { checkDraft, draftRevision } from "./response-draft"
import { assessmentAvailability, assessmentAttemptDeadline } from "./availability"
import { saveEditorQuiz } from "./editor-service"
import type { QuizActionState } from "@/modules/quizzes/action-state"
import {
  createNotification,
  notifyClassStudents,
  notifyLinkedParentsForStudent,
} from "@/modules/notifications/service"
import {
  PdfUploadError,
  uploadClassPdfAttachment,
} from "@/modules/files/pdf-upload"

const optionalString = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : ""),
  z.string().transform((value) => (value.length ? value : null))
)
const requiredString = z.string().trim().min(1)
const optionalDate = optionalString.refine(
  (value) =>
    value === null ||
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.test(value),
  "Enter a valid date and time."
)
const optionalPositiveInt = z
  .preprocess((value) => {
    const text = typeof value === "string" ? value.trim() : ""
    return text.length ? text : undefined
  }, z.coerce.number().int().min(1).optional())
  .transform((value) => value ?? null)
const optionalNonNegativeInt = z
  .preprocess((value) => {
    const text = typeof value === "string" ? value.trim() : ""
    return text.length ? text : undefined
  }, z.coerce.number().int().min(0).optional())
  .transform((value) => value ?? null)
const optionalDecimal = z.preprocess(
  (value) => {
    const text = typeof value === "string" ? value.trim() : ""
    return text.length ? text : undefined
  },
  z.coerce
    .number()
    .min(0)
    .optional()
    .transform((value) => (value === undefined ? null : new Prisma.Decimal(value)))
)

async function requireQuizManager(classSectionId: string) {
  const user = await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])

  if (!(await canManageClassSection(user.id, classSectionId))) {
    throw new Error("Forbidden")
  }

  return user
}

const quizSchema = z.object({
  id: optionalString,
  classSectionId: requiredString,
  title: requiredString,
  description: optionalString,
  opensAt: optionalDate,
  closesAt: optionalDate,
  timeLimitMinutes: optionalPositiveInt,
  maxAttempts: optionalPositiveInt,
  pointsPossible: optionalDecimal,
  isPublished: z.boolean(),
  showResultsToStudents: z.boolean(),
  shuffleQuestions: z.boolean(),
})

export async function saveQuiz(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  if (formData.has("editorQuestions")) return saveEditorQuiz(formData)
  const parsed = quizSchema.safeParse({
    id: formData.get("id") ?? "",
    classSectionId: formData.get("classSectionId") ?? "",
    title: formData.get("title") ?? "",
    description: formData.get("description") ?? "",
    opensAt: formData.get("opensAt") ?? "",
    closesAt: formData.get("closesAt") ?? "",
    timeLimitMinutes: formData.get("timeLimitMinutes") ?? "",
    maxAttempts: formData.get("maxAttempts") ?? "",
    pointsPossible: formData.get("pointsPossible") ?? "",
    isPublished: formData.get("isPublished") === "on",
    showResultsToStudents: formData.get("showResultsToStudents") !== null,
    shuffleQuestions: formData.get("shuffleQuestions") === "on",
  })

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check quiz form." }
  }

  const data = parsed.data
  const manager = await requireQuizManager(data.classSectionId)
  const pdfAttachment = formData.get("pdfAttachmentFile")
  const prisma = getPrismaClient()
  const classSection = await prisma.classSection.findUniqueOrThrow({
    where: { id: data.classSectionId },
    select: {
      organization: { select: { timezone: true } },
      organizationId: true,
    },
  })
  const { id, opensAt, closesAt, ...rawValues } = data
  const values = {
    ...rawValues,
    closesAt: parseDateTimeLocalInTimeZone(
      closesAt,
      classSection.organization.timezone
    ),
    opensAt: parseDateTimeLocalInTimeZone(
      opensAt,
      classSection.organization.timezone
    ),
  }
  const previous = id
    ? await prisma.quiz.findUnique({
        where: { id, classSectionId: data.classSectionId },
        select: { isPublished: true },
      })
    : null

  if (id && !previous) return { ok: false, message: "Quiz was not found in this class." }
  let quizId = id
  if (id) {
    await prisma.quiz.update({ where: { id, classSectionId: data.classSectionId }, data: values })
  } else {
    try {
      const quiz = await prisma.$transaction(async (tx) => {
        const created = await tx.quiz.create({ data: { ...values, organizationId: classSection.organizationId } })
        const result = await createInitialQuizQuestions({ formData, organizationId: classSection.organizationId, quizId: created.id, prisma: tx })
        if (!result.ok) throw new Error(result.message)
        return created
      })
      quizId = quiz.id
    } catch (error) { return { ok: false, message: error instanceof Error ? error.message : "Quiz could not be saved." } }
    if (data.isPublished) {
      await notifyClassStudents(data.classSectionId, {
        actionUrl: `/student/classes/${data.classSectionId}`,
        actorUserId: manager.id,
        body: data.description ?? undefined,
        entityId: quizId!,
        entityType: "Quiz",
        title: `New quiz: ${data.title}`,
        type: NotificationType.NEW_QUIZ,
      })
    }
  }

  if (quizId && pdfAttachment instanceof File && pdfAttachment.size > 0) {
    try {
      const fileAsset = await uploadClassPdfAttachment({
        actorUserId: manager.id,
        classSectionId: data.classSectionId,
        file: pdfAttachment,
        organizationId: classSection.organizationId,
        prefix: "quizzes",
      })
      await prisma.quizAttachment.create({
        data: { quizId, fileAssetId: fileAsset.id },
      })
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof PdfUploadError
            ? error.message
            : "Quiz was saved, but the PDF attachment could not be uploaded.",
      }
    }
  }

  if (id && data.isPublished && previous && !previous.isPublished) {
    await notifyClassStudents(data.classSectionId, {
      actionUrl: `/student/classes/${data.classSectionId}`,
      actorUserId: manager.id,
      body: data.description ?? undefined,
      entityId: id,
      entityType: "Quiz",
      title: `New quiz: ${data.title}`,
      type: NotificationType.NEW_QUIZ,
    })
  }

  revalidatePath(`/instructor/classes/${data.classSectionId}`)
  if (id) {
    revalidatePath(`/instructor/classes/${data.classSectionId}/quizzes/${id}`)
  }
  revalidatePath(`/student/classes/${data.classSectionId}`)
  return { ok: true, message: id ? "Quiz saved." : "Quiz created." }
}

export async function removeQuizAttachment(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  const fileAssetId = String(formData.get("fileAssetId") ?? "").trim()
  const attachment = await getPrismaClient().quizAttachment.findFirst({
    where: { fileAssetId },
    include: { quiz: { select: { classSectionId: true, id: true } } },
  })

  if (!attachment) {
    return { ok: false, message: "PDF attachment was not found." }
  }

  await requireQuizManager(attachment.quiz.classSectionId)
  await getPrismaClient().quizAttachment.delete({ where: { id: attachment.id } })
  revalidatePath(`/instructor/classes/${attachment.quiz.classSectionId}`)
  revalidatePath(
    `/instructor/classes/${attachment.quiz.classSectionId}/quizzes/${attachment.quiz.id}`
  )
  revalidatePath(`/student/classes/${attachment.quiz.classSectionId}`)
  return { ok: true, message: "PDF attachment removed." }
}

async function createInitialQuizQuestions({
  formData,
  organizationId,
  quizId,
  prisma,
}: {
  formData: FormData
  organizationId: string
  quizId: string
  prisma: Prisma.TransactionClient
}): Promise<QuizActionState> {
  const keys = String(formData.get("initialQuestionKeys") ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean)

  if (!keys.length) return { ok: true, message: "" }

  for (const [index, key] of keys.entries()) {
    const prefix = `initialQuestion_${key}`
    const prompt = String(formData.get(`${prefix}_prompt`) ?? "").trim()

    if (!prompt) continue

    const type =
      String(formData.get(`${prefix}_type`) ?? QuestionType.MULTIPLE_CHOICE) ===
      QuestionType.ESSAY
        ? QuestionType.ESSAY
        : QuestionType.MULTIPLE_CHOICE
    const points = Number(formData.get(`${prefix}_points`) ?? 1)
    if (!Number.isFinite(points) || points < 0) {
      return { ok: false, message: "Question points must be 0 or greater." }
    }

    const correctOptionIndex = Number(
      formData.get(`${prefix}_correctOptionIndex`) ?? 0
    )
    const answerKey =
      type === QuestionType.MULTIPLE_CHOICE
        ? { correctOptionIndex }
        : Prisma.JsonNull
    const options =
      type === QuestionType.MULTIPLE_CHOICE
        ? [0, 1, 2, 3]
            .map((optionIndex) => ({
              index: optionIndex,
              text: String(
                formData.get(`${prefix}_option${optionIndex}`) ?? ""
              ).trim(),
            }))
            .filter((option) => option.text.length > 0)
        : []

    if (type === QuestionType.MULTIPLE_CHOICE) {
      if (options.length < 2) {
        return {
          ok: false,
          message: "Multiple-choice questions need at least two non-empty options.",
        }
      }
      if (!options.some((option) => option.index === correctOptionIndex)) {
        return { ok: false, message: "Correct answer option is invalid." }
      }
    }

    const question = await prisma.question.create({
      data: {
        answerKey,
        organizationId,
        points: new Prisma.Decimal(points),
        prompt,
        quizId,
        sequence: index + 1,
        type,
      },
    })

    if (type === QuestionType.MULTIPLE_CHOICE) {
      await prisma.questionOption.createMany({
        data: options.map((option) => ({
          isCorrect: option.index === correctOptionIndex,
          questionId: question.id,
          sequence: option.index + 1,
          text: option.text,
        })),
      })
    }
  }

  return { ok: true, message: "" }
}

const questionSchema = z.object({
  id: optionalString,
  quizId: requiredString,
  type: z.nativeEnum(QuestionType),
  prompt: requiredString,
  points: z.coerce
    .number()
    .min(0, "Question points must be 0 or greater."),
  sequence: z.coerce
    .number()
    .int("Display order must be a whole number.")
    .min(1, "Display order must be 1 or greater."),
  correctOptionIndex: optionalNonNegativeInt,
  trueFalseAnswer: optionalString,
  acceptedAnswers: optionalString,
  explanation: optionalString,
})

export async function saveQuestion(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  const parsed = questionSchema.safeParse({
    id: formData.get("id") ?? "",
    quizId: formData.get("quizId") ?? "",
    type: formData.get("type") ?? QuestionType.MULTIPLE_CHOICE,
    prompt: formData.get("prompt") ?? "",
    points: formData.get("points") ?? "0",
    sequence: formData.get("sequence") ?? "1",
    correctOptionIndex: formData.get("correctOptionIndex") ?? "",
    trueFalseAnswer: formData.get("trueFalseAnswer") ?? "",
    acceptedAnswers: formData.get("acceptedAnswers") ?? "",
    explanation: formData.get("explanation") ?? "",
  })

  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Check the question form fields.",
    }
  }

  const data = parsed.data
  const prisma = getPrismaClient()
  const quiz = await prisma.quiz.findUniqueOrThrow({
    where: { id: data.quizId },
    select: { organizationId: true, classSectionId: true },
  })

  await requireQuizManager(quiz.classSectionId)

  const answerKey = getAnswerKey(data)
  if (data.type !== QuestionType.ESSAY && answerKey === null) {
    return { ok: false, message: "Please select the correct answer." }
  }
  const multipleChoiceOptions =
    data.type === QuestionType.MULTIPLE_CHOICE
      ? [0, 1, 2, 3]
          .map((index) => ({
            index,
            text: String(formData.get(`option${index}`) ?? "").trim(),
          }))
          .filter((option) => option.text.length > 0)
      : []

  if (data.type === QuestionType.MULTIPLE_CHOICE) {
    if (multipleChoiceOptions.length < 2) {
      return {
        ok: false,
        message: "Multiple-choice questions need at least two non-empty options.",
      }
    }

    if (!multipleChoiceOptions.some((option) => option.index === data.correctOptionIndex)) {
      return { ok: false, message: "Correct answer option is invalid." }
    }
  }

  const question = data.id
    ? await prisma.question.update({
        where: { id: data.id },
        data: {
          type: data.type,
          prompt: data.prompt,
          points: new Prisma.Decimal(data.points),
          sequence: data.sequence,
          answerKey: answerKey ?? Prisma.JsonNull,
          rubric: data.explanation ? { explanation: data.explanation } : Prisma.JsonNull,
        },
      })
    : await prisma.question.create({
        data: {
          organizationId: quiz.organizationId,
          quizId: data.quizId,
          type: data.type,
          prompt: data.prompt,
          points: new Prisma.Decimal(data.points),
          sequence: data.sequence,
          answerKey: answerKey ?? Prisma.JsonNull,
          rubric: data.explanation ? { explanation: data.explanation } : Prisma.JsonNull,
        },
      })

  if (data.type === QuestionType.MULTIPLE_CHOICE) {
    await prisma.questionOption.deleteMany({ where: { questionId: question.id } })

    await prisma.questionOption.createMany({
      data: multipleChoiceOptions.map((option) => ({
        questionId: question.id,
        text: option.text,
        sequence: option.index + 1,
        isCorrect: option.index === data.correctOptionIndex,
      })),
    })
  } else {
    await prisma.questionOption.deleteMany({ where: { questionId: question.id } })
  }

  revalidatePath(`/instructor/classes/${quiz.classSectionId}`)
  revalidatePath(`/instructor/classes/${quiz.classSectionId}/quizzes/${data.quizId}`)
  revalidatePath(`/student/classes/${quiz.classSectionId}`)
  return { ok: true, message: data.id ? "Question saved." : "Question added." }
}

export async function deleteQuestion(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  const questionId = String(formData.get("questionId") ?? "")
  const question = await getPrismaClient().question.findUniqueOrThrow({
    where: { id: questionId },
    include: {
      quiz: { select: { classSectionId: true } },
      _count: { select: { answers: true } },
    },
  })

  await requireQuizManager(question.quiz.classSectionId)
  if (question._count.answers > 0) {
    return { ok: false, message: "Questions with attempts cannot be deleted." }
  }

  await getPrismaClient().question.delete({ where: { id: questionId } })
  revalidatePath(`/instructor/classes/${question.quiz.classSectionId}`)
  revalidatePath(`/instructor/classes/${question.quiz.classSectionId}/quizzes/${question.quizId}`)
  return { ok: true, message: "Question deleted." }
}

function blockedAssessmentMessage(availability: ReturnType<typeof assessmentAvailability>) {
  if (availability === "Not open yet") return "This assessment is not open yet."
  if (availability === "Closed") return "This assessment is closed."
  if (availability === "Maximum attempts reached") return "Maximum attempts reached."
  return "This assessment is unavailable."
}

async function enrolled(tx: Prisma.TransactionClient, classSectionId: string, studentId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Enrollment" WHERE "classSectionId" = ${classSectionId}
      AND "studentId" = ${studentId} AND "status" = 'ENROLLED' FOR UPDATE`
  return rows.length === 1
}

const draftSchema = z.object({
  quizId: requiredString,
  attemptId: z.string().optional(),
  attemptNumber: z.number().int().positive(),
  revision: z.string().max(64),
  answers: z.record(z.string().max(100), z.string().max(50_000)),
})

export async function saveQuizResponse(input: z.infer<typeof draftSchema>): Promise<
  { ok: true; revision: string; savedAt: string } | { ok: false; message: string }
> {
  const student = await requireAnyRole([UserRole.STUDENT])
  const parsed = draftSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: "Draft not saved. Check the length of each answer." }
  const { quizId, attemptId, attemptNumber, answers, revision } = parsed.data
  const studentId = student.id
  const unavailable = { ok: false, message: "Draft not saved. This attempt is no longer available." } as const
  return getPrismaClient().$transaction(async tx => {
    // Quiz first, then the student's enrollment. Different students can autosave
    // concurrently, but not across the final submission or a second tab's write.
    await tx.$queryRaw`SELECT "id" FROM "Quiz" WHERE "id" = ${quizId} FOR SHARE`
    const quiz = await tx.quiz.findUnique({
      where: { id: quizId },
      include: {
        questions: { select: { id: true, type: true, options: { select: { id: true } } } },
        attempts: { where: { studentId }, orderBy: { attemptNumber: "desc" } },
      },
    })
    if (!quiz || !(await enrolled(tx, quiz.classSectionId, studentId))) return unavailable
    const latest = quiz.attempts[0]
    const active = latest && !latest.submittedAt ? latest : null
    if (active?.id !== attemptId || (quiz.timeLimitMinutes && !active) ||
        (active?.attemptNumber ?? (latest?.attemptNumber ?? 0) + 1) !== attemptNumber) return unavailable
    const now = new Date()
    const deadline = active && assessmentAttemptDeadline(quiz, active.startedAt)
    if ((deadline && deadline < now) ||
        assessmentAvailability(quiz, quiz.attempts.length - (active ? 1 : 0), quiz.questions.length, now) !== "Available")
      return unavailable
    if (!checkDraft(quiz.questions, answers)) return { ok: false, message: "Draft not saved. Check the questions and choices." }
    const where = { quizId_studentId: { quizId, studentId } }
    const existing = await tx.quizResponseDraft.findUnique({ where })
    if (draftRevision(existing, attemptNumber) !== revision) {
      // A retry after losing the success response is safe if the stored paper matches exactly.
      if (existing && existing.attemptNumber === attemptNumber && existing.answers &&
          Object.keys(existing.answers).length === Object.keys(answers).length &&
          Object.entries(answers).every(([key, value]) => (existing.answers as Record<string, string>)[key] === value)) {
        return { ok: true, revision: existing.revision, savedAt: existing.updatedAt.toISOString() }
      }
      return { ok: false, message: "A different draft was saved. Copy your changes before refreshing." }
    }
    const data = { attemptNumber, answers, revision: crypto.randomUUID() }
    const saved = await tx.quizResponseDraft.upsert({ where, create: { ...data, quizId, studentId }, update: data })
    return { ok: true, revision: saved.revision, savedAt: saved.updatedAt.toISOString() }
  })
}

export async function startTimedAssessment(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  const student = await requireAnyRole([UserRole.STUDENT])
  const quizId = String(formData.get("quizId") ?? "")
  const prisma = getPrismaClient()
  const section = await prisma.quiz.findUnique({ where: { id: quizId }, select: { classSectionId: true } })
  if (!section || !(await canViewClassSection(student.id, section.classSectionId))) {
    return { ok: false, message: "This assessment is unavailable." }
  }
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Quiz" WHERE "id" = ${quizId} FOR UPDATE`
    const quiz = await tx.quiz.findUnique({
      where: { id: quizId },
      include: { _count: { select: { questions: true } }, attempts: { where: { studentId: student.id }, orderBy: { attemptNumber: "desc" } } },
    })
    if (!quiz?.timeLimitMinutes) return { ok: false, message: "This assessment does not require a timed start." }
    if (!(await enrolled(tx, quiz.classSectionId, student.id))) return { ok: false, message: "Active enrollment is required." }
    const now = new Date()
    const latest = quiz.attempts[0]
    const deadline = latest && !latest.submittedAt ? assessmentAttemptDeadline(quiz, latest.startedAt) : null
    const resume = deadline && now <= deadline
    const availability = assessmentAvailability(quiz, quiz.attempts.length - (resume ? 1 : 0), quiz._count.questions, now)
    if (availability !== "Available") return { ok: false, message: blockedAssessmentMessage(availability) }
    if (!resume) {
      await tx.quizResponseDraft.deleteMany({ where: { quizId, studentId: student.id } })
      await tx.quizAttempt.create({ data: {
        organizationId: quiz.organizationId, quizId, studentId: student.id, startedAt: now,
        attemptNumber: (latest?.attemptNumber ?? 0) + 1,
      } })
    }
    return { ok: true, message: "" }
  })
  if (result.ok) revalidatePath(`/student/classes/${section.classSectionId}`)
  return result
}

export async function submitQuiz(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  const student = await requireAnyRole([UserRole.STUDENT])
  const quizId = String(formData.get("quizId") ?? "")
  const attemptId = String(formData.get("attemptId") ?? "")
  const expected = formData.get("expectedAttemptNumber")
  const prisma = getPrismaClient()
  const section = await prisma.quiz.findUnique({ where: { id: quizId }, select: { classSectionId: true } })
  if (!section || !(await canViewClassSection(student.id, section.classSectionId))) {
    return { ok: false, message: "This assessment is unavailable." }
  }
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Quiz" WHERE "id" = ${quizId} FOR UPDATE`
    const quiz = await tx.quiz.findUnique({
      where: { id: quizId },
      include: {
        questions: { include: { options: true }, orderBy: { sequence: "asc" } },
        attempts: { where: { studentId: student.id }, orderBy: { attemptNumber: "desc" } },
      },
    })
    if (!quiz || !(await enrolled(tx, quiz.classSectionId, student.id))) return { ok: false, message: "This assessment is unavailable." }
    const now = new Date()
    const latest = quiz.attempts[0]
    const active = latest && !latest.submittedAt && attemptId === latest.id ? latest : null
    const nextAttemptNumber = (latest?.attemptNumber ?? 0) + 1
    if (!active && expected !== String(nextAttemptNumber)) {
      return { ok: false, message: "This attempt was already submitted or changed. Refresh to see its status." }
    }
    if ((quiz.timeLimitMinutes || attemptId || (latest && !latest.submittedAt)) && !active) {
      return { ok: false, message: "Start or reopen the current attempt before submitting." }
    }
    const deadline = active ? assessmentAttemptDeadline(quiz, active.startedAt) : null
    if (deadline && now > deadline) return { ok: false, message: "The time limit for this attempt has ended." }
    const availability = assessmentAvailability(quiz, quiz.attempts.length - (active ? 1 : 0), quiz.questions.length, now)
    if (availability !== "Available") return { ok: false, message: blockedAssessmentMessage(availability) }

    const draft = await tx.quizResponseDraft.findUnique({ where: { quizId_studentId: { quizId, studentId: student.id } } })
    if (draftRevision(draft, active?.attemptNumber ?? nextAttemptNumber) !== (formData.get("draftRevision") ?? "")) {
      return { ok: false, message: "The saved answers changed. Copy your changes and refresh before submitting." }
    }
    const fieldErrors = validateAssessmentAnswers(quiz.questions, formData)
    if (Object.keys(fieldErrors).length) return { ok: false, message: "Check your answers.", fieldErrors }
    const answers = quiz.questions.map((question) => gradeAutoAnswer(question, formData))
    const needsManual = answers.some((answer) => answer.score === null)
    const submission = {
      submittedAt: now,
      score: answers.reduce((total, answer) => total.plus(answer.score ?? 0), new Prisma.Decimal(0)),
      gradedAt: needsManual ? null : now,
      answers: { create: answers.map((answer) => ({
        questionId: answer.questionId, studentId: student.id, selectedOptionId: answer.selectedOptionId,
        answerText: answer.answerText, score: answer.score,
      })) },
    }
    if (active) {
      await tx.quizAttempt.update({ where: { id: active.id }, data: submission })
    } else {
      await tx.quizAttempt.create({ data: {
        ...submission, organizationId: quiz.organizationId, quizId, studentId: student.id,
        attemptNumber: nextAttemptNumber, startedAt: now,
      } })
    }
    if (draft) await tx.quizResponseDraft.delete({ where: { quizId_studentId: { quizId, studentId: student.id } } })
    return { ok: true, message: needsManual ? "Quiz submitted. Manual grading is pending." : "Quiz submitted and graded." }
  })
  if (result.ok) {
    revalidatePath(`/student/classes/${section.classSectionId}`)
    revalidatePath(`/instructor/classes/${section.classSectionId}`)
    revalidatePath(`/instructor/classes/${section.classSectionId}/quizzes/${quizId}`)
  }
  return result
}

const gradeAnswerSchema = z.object({
  answerId: requiredString,
  score: z.coerce.number().min(0),
  feedback: optionalString,
})

export async function gradeQuizAnswer(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  const instructor = await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])
  const parsed = gradeAnswerSchema.safeParse({
    answerId: formData.get("answerId") ?? "",
    score: formData.get("score") ?? "",
    feedback: formData.get("feedback") ?? "",
  })

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check grading form." }
  }

  const prisma = getPrismaClient()
  const answer = await prisma.quizAnswer.findUniqueOrThrow({
    where: { id: parsed.data.answerId },
    include: {
      question: true,
      attempt: {
        include: {
          quiz: { select: { classSectionId: true, title: true } },
          answers: true,
        },
      },
    },
  })

  if (!(await canManageClassSection(instructor.id, answer.attempt.quiz.classSectionId))) {
    throw new Error("Forbidden")
  }

  const maxScore = Number(answer.question.points)
  if (parsed.data.score > maxScore) {
    return { ok: false, message: `Score must be ${maxScore} or less.` }
  }

  await prisma.quizAnswer.update({
    where: { id: answer.id },
    data: {
      score: new Prisma.Decimal(parsed.data.score),
      feedback: parsed.data.feedback,
      gradedById: instructor.id,
      gradedAt: new Date(),
    },
  })

  const updatedAnswers = await prisma.quizAnswer.findMany({
    where: { attemptId: answer.attemptId },
    include: { question: true },
  })
  const totalScore = updatedAnswers.reduce(
    (total, item) => total.plus(item.score ?? 0),
    new Prisma.Decimal(0)
  )
  const hasPendingManual = updatedAnswers.some(
    (item) =>
      (item.question.type === QuestionType.ESSAY ||
        item.question.type === QuestionType.SHORT_ANSWER) &&
      item.score === null
  )

  await prisma.quizAttempt.update({
    where: { id: answer.attemptId },
    data: {
      score: totalScore,
      gradedById: hasPendingManual ? null : instructor.id,
      gradedAt: hasPendingManual ? null : new Date(),
    },
  })

  if (!hasPendingManual) {
    await Promise.all([
      createNotification({
        actionUrl: `/student/classes/${answer.attempt.quiz.classSectionId}`,
        actorUserId: instructor.id,
        entityId: answer.attemptId,
        entityType: "QuizAttempt",
        title: `Quiz result available: ${answer.attempt.quiz.title}`,
        type: NotificationType.QUIZ_GRADED,
        userId: answer.attempt.studentId,
      }),
      notifyLinkedParentsForStudent(answer.attempt.studentId, {
        actionUrl: `/parent/students/${answer.attempt.studentId}`,
        actorUserId: instructor.id,
        entityId: answer.attemptId,
        entityType: "QuizAttempt",
        title: `Quiz result available: ${answer.attempt.quiz.title}`,
        type: NotificationType.QUIZ_GRADED,
      }),
    ])
  }

  revalidatePath(`/instructor/classes/${answer.attempt.quiz.classSectionId}`)
  revalidatePath(
    `/instructor/classes/${answer.attempt.quiz.classSectionId}/quizzes/${answer.attempt.quizId}`
  )
  revalidatePath(`/student/classes/${answer.attempt.quiz.classSectionId}`)
  return { ok: true, message: "Answer graded." }
}

const examSchema = z.object({
  id: optionalString,
  classSectionId: requiredString,
  title: requiredString,
  examType: optionalString,
  startsAt: optionalDate,
  endsAt: optionalDate,
  location: optionalString,
  pointsPossible: optionalDecimal,
  weight: optionalDecimal,
  description: optionalString,
})

export async function saveExam(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  const parsed = examSchema.safeParse({
    id: formData.get("id") ?? "",
    classSectionId: formData.get("classSectionId") ?? "",
    title: formData.get("title") ?? "",
    examType: formData.get("examType") ?? "",
    startsAt: formData.get("startsAt") ?? "",
    endsAt: formData.get("endsAt") ?? "",
    location: formData.get("location") ?? "",
    pointsPossible: formData.get("pointsPossible") ?? "",
    weight: formData.get("weight") ?? "",
    description: formData.get("description") ?? "",
  })

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check exam form.", fieldErrors: Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])) }
  }

  const data = parsed.data
  const manager = await requireQuizManager(data.classSectionId)
  const prisma = getPrismaClient()
  const pdfAttachment = formData.get("pdfAttachmentFile")
  const classSection = await prisma.classSection.findUniqueOrThrow({
    where: { id: data.classSectionId },
    select: {
      organization: { select: { timezone: true } },
      organizationId: true,
    },
  })
  const { id, startsAt, endsAt, ...rawValues } = data
  const values = {
    ...rawValues,
    endsAt: parseDateTimeLocalInTimeZone(
      endsAt,
      classSection.organization.timezone
    ),
    startsAt: parseDateTimeLocalInTimeZone(
      startsAt,
      classSection.organization.timezone
    ),
  }

  const previous = id ? await prisma.exam.findFirst({where:{id,classSectionId:data.classSectionId}}) : null
  if(id&&!previous) return {ok:false,message:"Exam was not found in this class."}
  if(values.startsAt&&values.endsAt&&values.startsAt>=values.endsAt) return {ok:false,message:"End time must follow start time."}
  const assessmentType=["QUIZ","MONTHLY","MIDTERM","FINAL"].includes(values.examType??"")?values.examType!:"OTHER"
  const saved=await prisma.$transaction(async tx=>{
    const canonical={title:values.title,description:values.description,opensAt:values.startsAt,closesAt:values.endsAt,location:values.location,pointsPossible:values.pointsPossible,assessmentType}
    const quiz=previous?.quizId ? await tx.quiz.update({where:{id:previous.quizId,classSectionId:data.classSectionId,archivedAt:null},data:canonical}) : await tx.quiz.create({data:{...canonical,classSectionId:data.classSectionId,organizationId:classSection.organizationId}})
    const exam=previous?await tx.exam.update({where:{id:previous.id},data:{...values,quizId:quiz.id}}):await tx.exam.create({data:{...values,quizId:quiz.id,organizationId:classSection.organizationId}})
    return {examId:exam.id,quizId:quiz.id}
  })
  const examId=saved.examId

  if (examId && pdfAttachment instanceof File && pdfAttachment.size > 0) {
    try {
      const fileAsset = await uploadClassPdfAttachment({
        actorUserId: manager.id,
        classSectionId: data.classSectionId,
        file: pdfAttachment,
        organizationId: classSection.organizationId,
        prefix: "exams",
      })
      await prisma.examAttachment.create({
        data: { examId, fileAssetId: fileAsset.id },
      })
      await prisma.quizAttachment.create({data:{quizId:saved.quizId,fileAssetId:fileAsset.id}})
      if(!(await prisma.question.count({where:{quizId:saved.quizId}}))) await prisma.question.create({data:{quizId:saved.quizId,organizationId:classSection.organizationId,type:"ESSAY",prompt:"Read the attached exam paper and write your answers below.",points:values.pointsPossible??100,sequence:1}})
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof PdfUploadError
            ? error.message
            : "Exam was saved, but the PDF attachment could not be uploaded.",
      }
    }
  }

  revalidatePath(`/instructor/classes/${data.classSectionId}`)
  return { ok: true, quizId:saved.quizId, saved:true, message: id ? "Exam saved." : "Exam created." }
}

export async function removeExamAttachment(
  _previousState: QuizActionState,
  formData: FormData
): Promise<QuizActionState> {
  const fileAssetId = String(formData.get("fileAssetId") ?? "").trim()
  const attachment = await getPrismaClient().examAttachment.findFirst({
    where: { fileAssetId },
    include: { exam: { select: { classSectionId: true } } },
  })

  if (!attachment) {
    return { ok: false, message: "PDF attachment was not found." }
  }

  await requireQuizManager(attachment.exam.classSectionId)
  await getPrismaClient().examAttachment.delete({ where: { id: attachment.id } })
  revalidatePath(`/instructor/classes/${attachment.exam.classSectionId}`)
  revalidatePath(`/student/classes/${attachment.exam.classSectionId}`)
  return { ok: true, message: "PDF attachment removed." }
}

function getAnswerKey(data: z.infer<typeof questionSchema>) {
  if (data.type === QuestionType.MULTIPLE_CHOICE) {
    return data.correctOptionIndex === null
      ? null
      : { correctOptionIndex: data.correctOptionIndex }
  }

  if (data.type === QuestionType.TRUE_FALSE) {
    if (data.trueFalseAnswer !== "true" && data.trueFalseAnswer !== "false") return null
    return { correctBoolean: data.trueFalseAnswer === "true" }
  }

  if (data.type === QuestionType.SHORT_ANSWER) {
    const acceptedAnswers = (data.acceptedAnswers ?? "")
      .split(/\r?\n|,/)
      .map((answer) => answer.trim())
      .filter(Boolean)
    return acceptedAnswers.length ? { acceptedAnswers } : null
  }

  return null
}

function gradeAutoAnswer(
  question: {
    id: string
    type: QuestionType
    points: Prisma.Decimal
    answerKey: Prisma.JsonValue
    options: Array<{ id: string; isCorrect: boolean }>
  },
  formData: FormData
) {
  if (question.type === QuestionType.MULTIPLE_CHOICE) {
    const selectedOptionId = String(formData.get(`answer_${question.id}`) ?? "")
    const selected = question.options.find((option) => option.id === selectedOptionId)
    return {
      questionId: question.id,
      selectedOptionId: selectedOptionId || null,
      answerText: null,
      score: selected?.isCorrect ? question.points : new Prisma.Decimal(0),
    }
  }

  if (question.type === QuestionType.TRUE_FALSE) {
    const answerText = String(formData.get(`answer_${question.id}`) ?? "")
    const key = question.answerKey as { correctBoolean?: boolean } | null
    return {
      questionId: question.id,
      selectedOptionId: null,
      answerText,
      score:
        String(key?.correctBoolean) === answerText
          ? question.points
          : new Prisma.Decimal(0),
    }
  }

  if (question.type === QuestionType.SHORT_ANSWER) {
    const answerText = String(formData.get(`answer_${question.id}`) ?? "").trim()
    const key = question.answerKey as { acceptedAnswers?: string[] } | null
    const isCorrect =
      answerText.length > 0 &&
      (key?.acceptedAnswers ?? []).some(
        (answer) => answer.toLowerCase() === answerText.toLowerCase()
      )
    return {
      questionId: question.id,
      selectedOptionId: null,
      answerText,
      score: isCorrect ? question.points : new Prisma.Decimal(0),
    }
  }

  return {
    questionId: question.id,
    selectedOptionId: null,
    answerText: String(formData.get(`answer_${question.id}`) ?? ""),
    score: null,
  }
}

export async function archiveAssessment(_: QuizActionState, form: FormData): Promise<QuizActionState> {
  const id=String(form.get("id")??"")
  const db=getPrismaClient(), quiz=await db.quiz.findFirst({where:{id,archivedAt:null}})
  if(!quiz) return {ok:false,message:"Assessment was not found."}
  await requireQuizManager(quiz.classSectionId)
  await db.quiz.update({where:{id},data:{archivedAt:new Date(),isPublished:false}})
  revalidatePath(`/instructor/classes/${quiz.classSectionId}`)
  revalidatePath(`/student/classes/${quiz.classSectionId}`)
  return {ok:true,message:"Assessment deleted. Existing submissions are retained."}
}
