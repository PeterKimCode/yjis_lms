import assert from "node:assert/strict"
import type { UserRole } from "@prisma/client"
import {
  eventClock, eventLink, learnerScope, menuHits, monthWindow, sectionUrl, teachingScope, type Viewer,
} from "../src/modules/workspace-tools/rules"
import { shortcutIds, shortcutKey } from "../src/modules/workspace-tools/shortcuts"

function viewer(...roles: UserRole[]): Viewer {
  return {
    id: "account", organizationId: "school", name: "Example", email: "example@school.invalid", isActive: true,
    roleAssignments: roles.map(role => ({ role, organizationId: "school", campusId: "west", startsAt: null, endsAt: null })),
  }
}

const menus = (...roles: UserRole[]) => menuHits(viewer(...roles), "").map(item => item.href)
assert.equal(menus().length, 0)
assert(menus("SUPER_ADMIN").includes("/admin/organizations"))
assert(!menus("SCHOOL_ADMIN").includes("/admin/organizations"))
assert(menus("SCHOOL_ADMIN").includes("/admin/grades-documents"))
assert(!menus("ACADEMIC_STAFF").includes("/admin/grades-documents"))
assert(!menus("ACADEMIC_STAFF").includes("/admin/enrollment-requests"))
assert(!menus("INSTRUCTOR").some(path => path.startsWith("/admin")))
assert(menus("STUDENT").includes("/student/school-attendance"))
assert(menus("PARENT").includes("/parent#family"))
assert(!menus("PARENT", "STUDENT").includes("/parent#family"))
assert.equal(menuHits(viewer("SUPER_ADMIN"), "등교", "school")[0]?.href, "/admin/attendance/today?scope=school%3Aschool")
assert.equal(menuHits(viewer("STUDENT"), "성적표")[0]?.href, "/student#grade-documents")
for (const role of ["SUPER_ADMIN", "SCHOOL_ADMIN", "ACADEMIC_STAFF", "INSTRUCTOR", "STUDENT", "PARENT"] as const) {
  for (const path of menus(role)) assert.equal(shortcutKey(path), path)
}

assert.deepEqual(learnerScope(viewer("STUDENT"), "/student", false), { studentId: "account", status: { in: ["ENROLLED", "COMPLETED"] } })
assert.deepEqual(learnerScope(viewer("PARENT"), "/parent", true), {
  status: { in: ["ENROLLED"] }, student: { isActive: true, studentParentRelations: { some: { parentId: "account" } } },
})
assert.deepEqual(teachingScope(viewer("INSTRUCTOR")).OR?.[0].OR, [{ campusId: "west" }, { campusId: null }])
assert.deepEqual(teachingScope(viewer("PARENT")), { OR: [] })

const id = "c" + "x".repeat(24)
const person = "c" + "y".repeat(24)
const study = sectionUrl("/parent", id, person)
const visit = "/parent?student=" + person
assert.equal(shortcutKey(study + "?tab=attendance&name=Private"), study)
assert.equal(shortcutKey("/parent/students/" + person), visit)
assert.equal(shortcutKey("/admin/users?q=Private"), "/admin/users")
assert.equal(shortcutKey("/student/tasks?kind=quizzes&q=name"), "/student/tasks?kind=quizzes")
assert.equal(shortcutKey("/admin/users/private@example.org"), "")
assert.equal(shortcutKey("//other.example/student"), "")
assert.equal(shortcutKey("/\\other.example/student"), "")
assert.deepEqual(shortcutIds([study, visit, "/messages", "//other.example/student"]), { classes: [id], people: [person] })
assert.equal(eventLink("/student", "/student/classes/test", "lesson", "abc"), "/student/classes/test/lessons/abc")

const midnight = new Date("2026-12-31T15:00:00Z")
assert.deepEqual(eventClock(midnight, "Asia/Seoul", false), { day: "2027-01-01", time: "00:00" })
assert.deepEqual(eventClock(midnight, "Asia/Manila", false), { day: "2026-12-31", time: "23:00" })
assert.deepEqual(eventClock(new Date("2027-01-01T00:00:00Z"), "America/Los_Angeles", true), { day: "2027-01-01", time: "" })
assert.deepEqual(monthWindow("2027-01"), { gte: new Date("2026-12-31Z"), lt: new Date("2027-02-02Z") })
console.log("Workspace role menus, roster scope, shortcut privacy and calendar boundaries passed")
