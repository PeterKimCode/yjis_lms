import type { ClassSetup } from "./quick-class-create-data"
import { matchesInstructorCampus } from "./instructor-scope"

export function campusOptions(setup: ClassSetup, campusId: string | null) {
  const inScope = (record: { campusId: string | null }) => !record.campusId || record.campusId === campusId
  const teachers = setup.roleAssignments
    .filter(({ campusId: assigned, user }) =>
      matchesInstructorCampus({ organizationId: setup.id, campusId }, assigned, user.instructorProfile))
    .map(role => [role.user.id, role.user] as const)
  return {
    instructors: [...new Map(teachers).values()],
    departments: setup.departments.filter(inScope),
    courses: setup.courses.filter(inScope),
    years: setup.academicYears.filter(inScope).map(year => ({
      ...year,
      terms: year.terms.filter(term => inScope(term) && term.startsAt <= term.endsAt &&
        term.startsAt >= year.startsAt && term.endsAt <= year.endsAt),
    })),
    sections: setup.classSections.filter(section => section.campusId === campusId),
  }
}

// A sole year is a safe starting point. Never select an old or future term
// just because it happens to be the first (or only) item in the list.
export function calendarSelection(
  years: ClassSetup["academicYears"],
  yearId?: string,
  termId?: string,
) {
  const current = years.flatMap(year => year.terms.filter(term => term.current))
  const selectedYear = yearId ?? (termId
    ? years.find(year => year.terms.some(term => term.id === termId))?.id
    : years.length === 1 ? years[0].id : current.length === 1 ? current[0].academicYearId : "")
  const choices = current.filter(term => term.academicYearId === selectedYear)
  return {
    yearId: selectedYear ?? "",
    termId: termId ?? (choices.length === 1 ? choices[0].id : ""),
  }
}

export function normalized(value: string) {
  return value.trim().normalize().toLowerCase()
}

// The setup contains just one school. A newly typed department has no ID
// yet, but must never match the subjects with no department.
export function subjectOptions(
  courses: ClassSetup["courses"],
  campusId: string | null,
  department: string,
  departmentId: string,
  title: string,
  copiedSchoolWideId?: string,
) {
  const key = normalized(title)
  const scoped = department.trim() && !departmentId ? [] : courses.filter(c =>
    c.departmentId === (departmentId || null) &&
    (copiedSchoolWideId ? c.campusId === null && c.id === copiedSchoolWideId : c.campusId === campusId))
  return { scoped, matches: scoped.filter(c => normalized(c.title) === key) }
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
