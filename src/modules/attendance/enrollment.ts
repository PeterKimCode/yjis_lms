import { EnrollmentStatus, type Prisma } from "@prisma/client"

export function activeAttendanceEnrollment(classSectionId: string, studentId?: string): Prisma.EnrollmentWhereInput {
  return { classSectionId, studentId, status: EnrollmentStatus.ENROLLED, student: { isActive: true } }
}
