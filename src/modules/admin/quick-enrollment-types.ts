import type { UserRole } from "@prisma/client"

export type QuickSchool = {
  id: string
  name: string
  allowSchoolWide: boolean
  campuses: { id: string; name: string }[]
}

export type QuickClass = {
  id: string
  name: string
  organizationId: string
  organizationName: string
  campusId: string | null
  campusName: string
  department?: string
  term: string
  instructor: string
  capacity: number | null
  enrolled: number
}

export type QuickStudent = {
  id: string
  name: string
  loginId: string
  studentNumber: string | null
}

export type QuickEnrollmentFilters = {
  q?: string
  page?: number
  tab?: "available" | "enrolled"
}

export type QuickEnrollmentData = {
  section: QuickClass
  canReviewOtherStudents: boolean
  students: QuickStudent[]
  page: number
  pageSize: number
  total: number
}

export type CampusCandidate = QuickStudent & {
  school: string
  campus: string
  external: boolean
  version: string
  gradeToReplace?: string
  roomToReplace?: string
  retainedGradeId?: string
}

export type CampusSearch = {
  students: CampusCandidate[]
  more: boolean
  grades: { id: string; name: string }[]
  rooms: { id: string; name: string; gradeId: string | null }[]
  error?: string
}

type PlacementOption = {
  id: string
  name: string
  organizationId: string
  campusId: string | null
  campus: { name: string } | null
  academicYear: { name: string } | null
}

export type UserCreationOptions = {
  section: QuickClass | null
  classes: QuickClass[]
  schools: QuickSchool[]
  roles: UserRole[]
  canEnroll: boolean
  grades: PlacementOption[]
  homerooms: (PlacementOption & { gradeLevelId: string | null })[]
}

export type QuickEnrollmentResult = {
  ok: boolean
  message: string
  field?: string
  userId?: string
  count?: number
}
