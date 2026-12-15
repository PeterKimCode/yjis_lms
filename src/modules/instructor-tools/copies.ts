import "server-only"
import { Prisma } from "@prisma/client"
import { parseDateTimeLocalInTimeZone } from "@/lib/timezone"
import type { Context, Plan } from "./context"
import { copyFiles } from "./files"
import { notificationRecipients } from "./reminders"
import { TeachingError, type TeachingInput } from "./types"

type Copy = Extract<TeachingInput, { kind: "copy" | "assignments" }>
const order = [{ sequence: "asc" }, { id: "asc" }] as const
const attachments = { select: { fileAssetId: true }, orderBy: { id: "asc" } } as const
const unavailable = "Some selections changed. Select the source items and destination again."

function assetId(files: ReadonlyMap<string, string>, id: string) {
  const value = files.get(id)
  if (!value) throw new TeachingError(unavailable)
  return value
}

function groups(value: Prisma.JsonValue) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {}
}

function deadline(value: string, context: Context) {
  let date: Date | null
  try {
    date = parseDateTimeLocalInTimeZone(value, context.section.organization.timezone)
  } catch {
    throw new TeachingError("Enter a valid date and time at the destination school.")
  }
  if (date && date <= context.now) throw new TeachingError("Enter a future deadline or leave it empty.")
  return date
}

export async function copyPlan(context: Context, input: Copy): Promise<Plan> {
  const { tx, scope, section, destinationWhere, actorId } = context
  const target = await tx.classSection.findFirst({
    where: { AND: [destinationWhere, { id: input.targetId }] },
    select: {
      id: true, name: true, sectionCode: true, term: { select: { name: true } },
      academicYear: { select: { name: true } }, lessonGroupTitles: true,
      _count: { select: { lessons: true, quizzes: true, assignments: true } },
    },
  })
  if (!target) throw new TeachingError("Choose another class you teach at the same school and campus.")
  const destination = { organizationId: section.organizationId, classSectionId: target.id }
  const targetName = [target.name, target.sectionCode, target.academicYear.name, target.term?.name].filter(Boolean).join(" / ")
  const refs = new Map<string, "lesson" | "assignments" | "quizzes">()
  if (input.kind === "assignments") {
    // Assignments have no draft visibility flag. They must be reviewed and
    // published separately; a draft-copy action can never create assignments.
    const due = new Map(input.assignments.map(row => [row.id, row.dueAt]))
    const assignments = await tx.assignment.findMany({
      where: { ...scope, id: { in: [...due.keys()] } },
      include: { attachments }, orderBy: { id: "asc" },
    })
    if (assignments.length !== input.assignments.length) throw new TeachingError(unavailable)
    const dates = assignments.map(a => deadline(due.get(a.id)!, context))
    assignments.forEach(a => a.attachments.forEach(file => refs.set(file.fileAssetId, "assignments")))
    const files = await copyFiles(context, target.id, refs)
    const recipients = await notificationRecipients(context, target.id, "NEW_ASSIGNMENT")
    return {
      count: assignments.length,
      summaryKo: `${targetName} 수업에 과제 ${assignments.length}건을 즉시 공개하고 학생 ${recipients.length}명에게 알림을 보냅니다.`,
      detailsKo: assignments.map(a =>
        `${a.title} / ${due.get(a.id)?.replace("T", " ") || "마감 없음"} / 첨부 ${a.attachments.length}개${a.acceptsLate ? " / 지각 제출 허용" : ""}`),
      summary: `Publish ${assignments.length} assignments immediately in ${targetName}. Send LMS notifications to ${recipients.length} students.`,
      details: assignments.map(a =>
        `${a.title} / ${due.get(a.id)?.replace("T", " ") || "No deadline"} / ${a.attachments.length} files${a.acceptsLate ? " / Late submissions allowed" : ""}`),
      snapshot: { target, assignments, dates, recipients }, files,
      async save(assets) {
        for (const [i, a] of assignments.entries()) {
          const created = await tx.assignment.create({
            data: {
              ...destination, title: a.title, description: a.description, acceptsLate: a.acceptsLate,
              pointsPossible: a.pointsPossible, dueAt: dates[i],
              attachments: { create: a.attachments.map(file => ({ fileAssetId: assetId(assets, file.fileAssetId) })) },
            },
            select: { id: true },
          })
          if (recipients.length) await tx.notification.createMany({
            data: recipients.map(student => ({
              userId: student.id, organizationId: student.organizationId,
              entityType: "Assignment", entityId: created.id, type: "NEW_ASSIGNMENT",
              title: `New assignment: ${a.title}`.slice(0, 180), body: target.name.slice(0, 500),
              actionUrl: `/student/classes/${target.id}?tab=assessments&view=assignments&assignmentId=${created.id}`,
            })),
          })
        }
      },
    }
  }

  const count = input.lessonIds.length + input.quizIds.length
  if (!count) throw new TeachingError("Select a lesson or assessment to copy.")
  const lessons = await tx.lesson.findMany({
    where: { ...scope, id: { in: input.lessonIds } }, orderBy: [...order],
    include: { materials: { orderBy: [...order] } },
  })
  const quizzes = await tx.quiz.findMany({
    where: { ...scope, id: { in: input.quizIds }, archivedAt: null }, orderBy: { id: "asc" },
    include: {
      questions: { orderBy: [...order], include: { options: { orderBy: [...order] } } },
      attachments,
      exams: { where: scope, select: { weight: true, attachments }, orderBy: { id: "asc" } },
    },
  })
  if (lessons.length + quizzes.length !== count) throw new TeachingError(unavailable)
  for (const lesson of lessons) {
    if (lesson.videoFileAssetId) refs.set(lesson.videoFileAssetId, "lesson")
    if ((!lesson.videoFileAssetId && lesson.contentType === "FILE") ||
        (lesson.contentType === "VIDEO" && !lesson.videoFileAssetId && !lesson.videoUrl)) {
      throw new TeachingError("A selected lesson has no source file. Check it before copying.")
    }
    for (const material of lesson.materials) {
      if (material.organizationId !== section.organizationId) throw new TeachingError(unavailable)
      if (material.fileAssetId) refs.set(material.fileAssetId, "lesson")
    }
  }
  const pdfs = quizzes.map(q => {
    if (q.questions.some(question => question.organizationId !== section.organizationId)) throw new TeachingError(unavailable)
    const links = [...q.attachments, ...q.exams.flatMap(e => e.attachments)]
    const ids = [...new Set(links.map(link => link.fileAssetId))]
    ids.forEach(id => refs.set(id, "quizzes"))
    return ids
  })
  const files = await copyFiles(context, target.id, refs)
  const sourceGroups = groups(section.lessonGroupTitles)
  return {
    count, files,
    summaryKo: `${targetName} 수업에 강의 ${lessons.length}개와 시험·퀴즈 ${quizzes.length}개를 초안으로 복사합니다. 일정과 응시 기록은 가져오지 않습니다.`,
    detailsKo: [...lessons.map(l => "강의 / " + l.title), ...quizzes.map(q => "시험·퀴즈 / " + q.title)],
    summary: `Copy ${lessons.length} lessons and ${quizzes.length} assessments to ${targetName} as unpublished drafts. Dates are cleared.`,
    details: [...lessons.map(l => "Lesson: " + l.title), ...quizzes.map(q => "Assessment: " + q.title)],
    snapshot: { target, lessons, quizzes, sourceGroups },
    async save(assets) {
      const last = await tx.lesson.aggregate({ where: destination, _max: { sequence: true } })
      const created = new Map<string, string>()
      const titles: Record<string, string> = {}
      for (const [i, l] of lessons.entries()) {
        const group = String(l.week ?? 0)
        const label = sourceGroups[group]
        if (typeof label === "string" && !(group in groups(target.lessonGroupTitles))) titles[group] = label
        const saved = await tx.lesson.create({
          data: {
            ...destination, title: l.title, description: l.description, createdById: actorId,
            week: l.week, sequence: (last._max.sequence ?? 0) + i + 1, isPublished: false,
            contentType: l.contentType, videoProvider: l.videoProvider, durationSeconds: l.durationSeconds,
            videoFileAssetId: l.videoFileAssetId ? assetId(assets, l.videoFileAssetId) : null,
            videoUrl: l.videoFileAssetId ? null : l.videoUrl,
            materials: { create: l.materials.map(m => ({
              organizationId: section.organizationId, title: m.title, contentType: m.contentType,
              body: m.body, url: m.url, sequence: m.sequence, durationSeconds: m.durationSeconds,
              fileAssetId: m.fileAssetId ? assetId(assets, m.fileAssetId) : null,
            })) },
          },
          select: { id: true },
        })
        created.set(l.id, saved.id)
      }
      if (Object.keys(titles).length) {
        await tx.classSection.update({
          where: { id: target.id },
          data: { lessonGroupTitles: { ...titles, ...groups(target.lessonGroupTitles) } },
        })
      }
      for (const [i, q] of quizzes.entries()) {
        const common = { ...destination, title: q.title, description: q.description, pointsPossible: q.pointsPossible }
        const links = pdfs[i].map(id => ({ fileAssetId: assetId(assets, id) }))
        const saved = await tx.quiz.create({
          data: {
            ...common, lessonId: (q.lessonId && created.get(q.lessonId)) || null, isPublished: false,
            assessmentType: q.assessmentType, timeLimitMinutes: q.timeLimitMinutes, maxAttempts: q.maxAttempts,
            showResultsToStudents: q.showResultsToStudents, shuffleQuestions: q.shuffleQuestions,
            attachments: { create: links },
            questions: { create: q.questions.map(question => ({
              organizationId: section.organizationId, type: question.type, prompt: question.prompt,
              sequence: question.sequence, points: question.points,
              rubric: question.rubric ?? Prisma.DbNull, answerKey: question.answerKey ?? Prisma.DbNull,
              options: { create: question.options.map(({ text, isCorrect, sequence }) => ({ text, isCorrect, sequence })) },
            })) },
          },
          select: { id: true },
        })
        if (q.assessmentType !== "QUIZ") {
          await tx.exam.create({ data: {
            ...common, quizId: saved.id, examType: q.assessmentType, weight: q.exams[0]?.weight,
            attachments: { create: links },
          } })
        }
      }
    },
  }
}
