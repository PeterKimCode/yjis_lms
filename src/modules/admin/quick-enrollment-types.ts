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

export type QuickStudentOptions = {
  section: QuickClass | null
  classes: QuickClass[]
  schools: QuickSchool[]
}

export type QuickEnrollmentResult = {
  ok: boolean
  message: string
  field?: string
  userId?: string
  count?: number
}
