import "server-only"
import { Prisma } from "@prisma/client"
import type { Context, Plan } from "./context"
import { gradeCsv, parseGradeSheet } from "./grade-sheet"
import { TeachingError } from "./types"

async function roster({ tx, scope, section }: Context) {
  const rows = await tx.enrollment.findMany({
    where: { ...scope, status: { in: ["ENROLLED", "COMPLETED"] } },
    select: { id: true, studentId: true, student: { select: { name: true } } },
    orderBy: [{ student: { name: "asc" } }, { id: "asc" }],
  })
  const grades = await tx.finalGrade.findMany({
    where: { ...scope, termId: section.termId },
    select: { id: true, studentId: true, status: true, percentage: true, numericScore: true, updatedAt: true },
  })
  const byStudent = new Map(grades.map(grade => [grade.studentId, grade]))
  if (byStudent.size !== grades.length) throw new TeachingError("Resolve duplicate grades in this class before continuing.")
  return rows.map(row => {
    const grade = byStudent.get(row.studentId)
    return {
      enrollmentId: row.id, studentId: row.studentId, name: row.student.name || "Student",
      grade, score: (grade?.percentage ?? grade?.numericScore)?.toFixed(2) ?? "", status: grade?.status ?? "",
    }
  })
}

export async function exportGrades(context: Context) {
  const students = await roster(context)
  if (!students.length) throw new TeachingError("There are no students in the gradebook yet.")
  return gradeCsv(students)
}

export async function gradePlan(context: Context, sheet: string): Promise<Plan> {
  const { tx, scope, policies, section } = context
  const scale = policies.gradingScale
  if (!scale) throw new TeachingError("Set up a grading scale before importing grades.")
  const students = await roster(context)
  const byEnrollment = new Map(students.map(row => [row.enrollmentId, row]))
  const changes = parseGradeSheet(sheet, students).map(({ enrollmentId, score }) => {
    const student = byEnrollment.get(enrollmentId)!
    const percentage = new Prisma.Decimal(score)
    const items = scale.items.filter(item => percentage.gte(item.minPercentage) && percentage.lte(item.maxPercentage))
    if (items.length !== 1) throw new TeachingError(`Check the grading scale for ${score}%.`)
    const item = items[0]
    const fields = {
      ...scope, termId: section.termId, studentId: student.studentId, gradingScaleId: scale.id,
      numericScore: percentage, percentage, letterGrade: item.label, gradePoint: item.gradePoint,
      creditsEarned: item.isPassing && section.course.credits ? section.course.credits : new Prisma.Decimal(0),
      status: "DRAFT" as const,
    }
    return { student, fields }
  })
  return {
    count: changes.length,
    summaryKo: `${section.name} 수업의 최종 성적 ${changes.length}건을 초안으로 저장합니다. 공개는 성적 메뉴에서 별도로 진행하세요.`,
    summary: `${section.name}: save ${changes.length} draft final grades. Publishing is separate.`,
    details: changes.map(({ student, fields }) =>
      `${student.name} (…${student.enrollmentId.slice(-6)}): ${student.score || "–"} → ${fields.percentage.toFixed(2)}% (${fields.letterGrade})`),
    snapshot: changes,
    async save() {
      for (const { student, fields } of changes) {
        if (student.grade) {
          const result = await tx.finalGrade.updateMany({
            where: { id: student.grade.id, status: "DRAFT", updatedAt: student.grade.updatedAt },
            data: fields,
          })
          if (result.count !== 1) throw new TeachingError("Grades changed. Review the spreadsheet again.")
        } else {
          await tx.finalGrade.create({ data: fields })
        }
      }
    },
  }
}
