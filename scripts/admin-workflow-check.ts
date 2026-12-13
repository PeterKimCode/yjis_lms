import assert from "node:assert/strict"
import { UserRole } from "@prisma/client"
import { externalStatusFilter } from "../src/modules/admin/enrollment-update"
import { userListQuery, usersReturnHref } from "../src/modules/admin/user-list-navigation"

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
const reviewer = { ...scope, role: UserRole.SCHOOL_ADMIN }
const change = {
  classSectionId: "class", enrollmentId: "record", studentId: "student", status: "WITHDRAWN" as const,
}
const now = new Date("2026-12-13T00:00:00Z")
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
    enrollmentRequests: { some: { studentId: change.studentId, status: "APPROVED", reviewedAt: { not: null } } },
  })
}
console.log("Admin list navigation and external enrollment scope checks passed.")
