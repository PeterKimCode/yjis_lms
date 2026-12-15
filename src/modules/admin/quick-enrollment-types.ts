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
  students: QuickStudent[]
  page: number
  pageSize: number
  total: number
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
