import assert from "node:assert/strict"
import { UserRole } from "@prisma/client"
import { calendarIndex, scheduleStatus, yearLabel } from "../src/app/admin/academic-calendar/calendar-health"
import { directEnrollmentIssue, externalStatusFilter } from "../src/modules/admin/enrollment-update"
import { userListQuery, usersReturnHref } from "../src/modules/admin/user-list-navigation"
import { managementInstructorScope, matchesInstructorCampus } from "../src/modules/admin/instructor-scope"
import { subjectOptions } from "../src/modules/admin/quick-class-create-rules"

const filters = {
  q: "홍길동 & Jane?returnPath=//outside.example",
  status: "active",
  role: "STUDENT",
  organizationId: "school",
  sort: "email",
  dir: "desc",
}
const input = { ...filters, returnPath: "//outside.example", deleted: "user", focusUser: "other" }
const back = new URL(usersReturnHref(input, "student"), "https://school.example")
assert.equal(back.origin, "https://school.example")
assert.equal(back.pathname, "/admin/users")
assert.deepEqual(Object.fromEntries(back.searchParams), { ...filters, focusUser: "student" })
assert.equal(userListQuery({ q: ["first", "last"], sort: "  " }).size, 0)

const scope = { organizationId: "school", campusId: "campus" }
const local = { campusId: "campus", title: "헌법", code: null, defaultDeliveryMode: "OFFLINE" as const }
const subjects = [
  { ...local, id: "A", departmentId: "theology" },
  { ...local, id: "B", departmentId: "ministry" },
  { ...local, id: "C", departmentId: null },
  { ...local, id: "D", departmentId: null, campusId: null },
  { ...local, id: "E", departmentId: "ministry", campusId: "other" },
]
function matched(name: string, departmentId: string, campus: string | null = "campus", copyId?: string) {
  return subjectOptions(subjects, campus, name, departmentId, " 헌법 ".normalize("NFD"), copyId).matches.map(s => s.id)
}
assert.deepEqual(matched("목회학과", "ministry"), ["B"])
assert.deepEqual(matched("신설학과", ""), [])
assert.deepEqual(matched("", ""), ["C"])
assert.deepEqual(matched("", "", null), ["D"])
assert.deepEqual(matched("", "", "campus", "D"), ["D"])
assert.deepEqual(matched("목회학과", "ministry", "campus", "E"), [])
assert.deepEqual(matched("목회학과", "ministry", "other"), ["E"])

assert.ok(matchesInstructorCampus(scope, null, null))
assert.ok(matchesInstructorCampus(scope, null, { ...scope, campusId: null }))
assert.ok(matchesInstructorCampus(scope, null, scope))
assert.ok(!matchesInstructorCampus(scope, null, { ...scope, campusId: "other" }))
assert.ok(!matchesInstructorCampus(scope, "other", scope))
assert.ok(!matchesInstructorCampus(scope, null, { organizationId: "other", campusId: null }))
const schoolRole = { ...scope, campusId: null, role: UserRole.INSTRUCTOR, startsAt: null, endsAt: null }
const teacher = { organizationId: scope.organizationId, instructorProfile: null, roleAssignments: [schoolRole] }
assert.ok(managementInstructorScope(teacher, scope))
assert.ok(!managementInstructorScope(teacher, { ...scope, organizationId: "other" }))
for (const role of [
  { ...schoolRole, campusId: "other" }, { ...schoolRole, organizationId: "other" },
  { ...schoolRole, role: UserRole.ACADEMIC_STAFF }, { ...schoolRole, role: UserRole.STUDENT },
  { ...schoolRole, endsAt: new Date(0) }, { ...schoolRole, startsAt: new Date("2999-01-01") },
]) {
  assert.ok(!managementInstructorScope({ ...teacher, roleAssignments: [role] }, scope))
  assert.ok(!managementInstructorScope({ ...teacher, instructorProfile: scope, roleAssignments: [role] }, scope))
}
assert.ok(managementInstructorScope({ ...teacher, instructorProfile: scope, roleAssignments: [] }))
assert.ok(!managementInstructorScope({ ...teacher, instructorProfile: scope, roleAssignments: [] }, scope))
const reviewer = { ...scope, role: UserRole.SCHOOL_ADMIN }
const change = {
  enrolledAt: new Date("2026-12-01T00:00:00Z"),
  classSectionId: "class", enrollmentId: "record", studentId: "student", status: "WITHDRAWN" as const,
}
const now = new Date("2026-12-13T00:00:00Z")
const studentRole = { ...scope, role: UserRole.STUDENT, startsAt: null, endsAt: null }
const student = { id: "learner", organizationId: scope.organizationId, isActive: true, studentProfile: null, roleAssignments: [studentRole] }
const unplaced = { ...student, roleAssignments: [{ ...studentRole, campusId: null }] }
assert.equal(directEnrollmentIssue(student, scope, now), null)
assert.match(directEnrollmentIssue(unplaced, scope, now) ?? "", /Campus mismatch/)
assert.equal(directEnrollmentIssue({ ...unplaced, studentProfile: scope }, scope, now), null)
assert.equal(directEnrollmentIssue(unplaced, { ...scope, campusId: null }, now), null)
assert.match(directEnrollmentIssue(student, { ...scope, campusId: "elsewhere" }, now) ?? "", /Campus mismatch/)
assert.match(directEnrollmentIssue(student, { ...scope, organizationId: "other" }, now) ?? "", /Browse classes/)
assert.ok(directEnrollmentIssue({ ...student, isActive: false }, scope, now))
assert.ok(directEnrollmentIssue({ ...student, roleAssignments: [{ ...studentRole, endsAt: now }] }, scope, now))
assert.ok(directEnrollmentIssue({ ...student, roleAssignments: [studentRole, { ...studentRole, role: UserRole.SUPER_ADMIN }] }, scope, now))
for (const role of [UserRole.ACADEMIC_STAFF, UserRole.ORG_ADMIN, UserRole.INSTRUCTOR, UserRole.PARENT, UserRole.STUDENT]) {
  assert.equal(externalStatusFilter([{ ...scope, role }], scope, change), null)
}
assert.equal(externalStatusFilter([{ ...reviewer, organizationId: "other" }], scope, change), null)
assert.equal(externalStatusFilter([{ ...reviewer, campusId: "other" }], scope, change), null)
assert.equal(externalStatusFilter([reviewer], scope, { ...change, enrollmentId: undefined }), null)
assert.equal(externalStatusFilter([reviewer], scope, { ...change, status: "ENROLLED" }), null)
for (const admin of [reviewer, { ...reviewer, campusId: null }, { ...reviewer, role: UserRole.SUPER_ADMIN, organizationId: "other" }]) {
  const where = externalStatusFilter([admin], scope, change, now)
  assert.ok(where)
  assert.equal(where.id, change.enrollmentId)
  assert.equal(where.studentId, change.studentId)
  assert.equal(where.classSectionId, change.classSectionId)
  assert.equal(where.organizationId, scope.organizationId)
  assert.equal(where.campusId, scope.campusId)
  assert.equal(where.status, "ENROLLED")
  assert.equal(where.student.isActive, true)
  assert.equal(where.student.organizationId.not, scope.organizationId)
  assert.equal(where.student.roleAssignments.some.role, "STUDENT")
  assert.deepEqual(where.classSection, {
    ...scope,
    enrollmentRequests: admin.role === UserRole.SUPER_ADMIN ? undefined :
      { some: { studentId: change.studentId, status: "APPROVED", reviewedAt: { gte: change.enrolledAt } } },
  })
}
const year = { ...scope, id: "year", name: "Middle school", writable: true, isActive: true,
  startsAt: new Date("2026-03-01"), endsAt: new Date("2027-02-28") }
const spring = { ...scope, id: "spring", name: "Spring", academicYearId: year.id, sequence: 1, isActive: true,
  startsAt: new Date("2026-03-01"), endsAt: new Date("2026-08-31T23:59:59Z"), campusId: null }
const linked = { ...scope, id: "valid", name: "A", academicYearId: year.id, termId: spring.id }
const calendar = calendarIndex([year], [
  spring, { ...spring, id: "elsewhere", organizationId: "other" },
  { ...spring, id: "outside", endsAt: new Date("2027-03-01") },
  { ...spring, id: "wrongCampus", campusId: "other" },
], [linked, { ...linked, id: "unassigned", termId: null }, { ...linked, id: "wrong", termId: "elsewhere" }])
assert.deepEqual(calendar.review.map(t => t.id), ["elsewhere", "outside", "wrongCampus"])
assert.deepEqual(calendar.byTerm.get(spring.id), [linked])
assert.deepEqual(calendar.missing.map(c => c.id), ["unassigned"])
assert.deepEqual(calendar.inconsistent.map(c => c.id), ["wrong"])
assert.equal(yearLabel(year), "2026–2027 · Middle school")
assert.equal(scheduleStatus(year, "2026-06-01", true), "Setup needed")
assert.equal(scheduleStatus({ ...year, isActive: false }, "2026-06-01", true), "Inactive")
assert.equal(scheduleStatus(spring, "2026-02-28"), "Upcoming")
assert.equal(scheduleStatus(spring, "2026-03-01"), "In progress")
assert.equal(scheduleStatus(spring, "2026-08-31"), "In progress")
assert.equal(scheduleStatus(spring, "2026-09-01"), "Ended")
console.log("Admin list navigation, enrollment scope and calendar checks passed.")
