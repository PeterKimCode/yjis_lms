import type { ClassSetup } from "./quick-class-create-data"

export function campusOptions(setup: ClassSetup, campusId: string | null) {
  const inScope = (record: { campusId: string | null }) => !record.campusId || record.campusId === campusId
  const teachers = setup.roleAssignments
    .filter(({ campusId: assigned, user }) => !campusId || assigned === campusId || (
      !assigned && user.instructorProfile?.organizationId === setup.id && user.instructorProfile.campusId === campusId
    ))
    .map(role => [role.user.id, role.user] as const)
  return {
    instructors: [...new Map(teachers).values()],
    departments: setup.departments.filter(inScope),
    courses: setup.courses.filter(inScope),
    terms: setup.terms.filter(term => inScope(term) && inScope(term.academicYear)),
    sections: setup.classSections.filter(section => section.campusId === campusId),
  }
}

export function normalized(value: string) {
  return value.trim().normalize().toLowerCase()
}

export function sectionOptions(
  sections: ClassSetup["classSections"],
  courseId: string,
  termId: string,
  instructorId: string,
  customCode: string,
) {
  const matching = sections.filter(s => s.courseId === courseId && s.termId === termId)
  const codes = new Set(matching.map(s => normalized(s.sectionCode || "")))
  let n = 0
  const candidate = () => n < 26 ? String.fromCharCode(65 + n) : String(n + 1)
  while (codes.has(normalized(candidate()))) n++
  const suggestion = candidate()
  const code = customCode.trim() || suggestion
  return {
    suggestion,
    code,
    duplicate: matching.find(s => normalized(s.sectionCode || "") === normalized(code)),
    assigned: matching.find(s => s.instructors.some(assignment => assignment.instructorId === instructorId)),
  }
}
