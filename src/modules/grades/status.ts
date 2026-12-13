import { FinalGradeStatus } from "@prisma/client"

export function gradeReviewKey(grades: ReadonlyArray<{ id: string; updatedAt: Date | string }>) {
  return JSON.stringify(grades.map(({ id, updatedAt }) => [
    id,
    typeof updatedAt === "string" ? updatedAt : updatedAt.toISOString(),
  ]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
}

export function isGradeVisibleToStudents(status: FinalGradeStatus | string) {
  return (
    status === FinalGradeStatus.PUBLISHED ||
    status === FinalGradeStatus.FINALIZED
  )
}
