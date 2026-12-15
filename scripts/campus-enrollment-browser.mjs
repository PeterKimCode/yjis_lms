// Disposable local seed only. Run after the single-school browser checks.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@prisma/client"
import bcrypt from "bcryptjs"

const base = "http://127.0.0.1:3384"
assert.equal(process.env.LMS_TEST_ORIGIN, base)
const db = new URL(process.env.DATABASE_URL)
assert.equal(db.protocol, "postgresql:")
assert.equal(db.hostname, "127.0.0.1")
assert.equal(db.port, "15489")
assert.equal(db.pathname, "/classes_demo")
assert.equal(db.search, "")
const password = readFileSync("prisma/seed.ts", "utf8").match(/const demoPassword = "([^"]+)"/)?.[1]
assert(password)

const { chromium } = createRequire(import.meta.url)("playwright")
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.href }) })
const browser = await chromium.launch({ channel: "chrome" })
const run = randomUUID().slice(0, 8)
const errors = []
const button = (scope, name) => scope.getByRole("button", { name, exact: true })
const other = page => button(page, "Other campuses & schools")
const visit = (page, path) => page.goto(base + path, { waitUntil: "networkidle" })

async function signIn(role) {
  const page = await browser.newPage({ viewport: { width: 375, height: 860 } })
  page.setDefaultTimeout(12000)
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort())
  await visit(page, "/login")
  await page.fill("#email", role + "@demo.local")
  await page.fill("#password", password)
  await button(page, "Log in").click()
  await page.waitForURL(/\/admin(\/|\?|$)/)
  return page
}

async function student(label, organizationId, campusId) {
  const scope = { organizationId, campusId }
  const studentNumber = label + "-" + run
  const profile = { ...scope, studentNumber, admissionDate: new Date("2025-03-01T00:00:00Z") }
  const user = await prisma.user.create({
    data: {
      organizationId, name: `QA ${run} ${label}`, email: studentNumber.toLowerCase() + "@demo.local",
      roleAssignments: { create: { ...scope, role: "STUDENT" } },
      studentProfile: { create: profile },
    },
  })
  return { ...user, profile }
}

async function verify(user, section, enrolled, campusId = user.profile.campusId, pending = false) {
  const found = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      organizationId: true,
      roleAssignments: { select: { role: true, organizationId: true, campusId: true } },
      studentProfile: { select: { campusId: true, organizationId: true, admissionDate: true, studentNumber: true } },
      enrollments: { select: { status: true, classSectionId: true, organizationId: true, campusId: true } },
      enrollmentRequests: { select: { classSectionId: true, status: true } },
    },
  })
  assert.deepEqual(found, {
    organizationId: user.organizationId,
    roleAssignments: [{ role: "STUDENT", organizationId: user.organizationId, campusId }],
    studentProfile: { ...user.profile, campusId },
    enrollments: enrolled ? [{
      status: "ENROLLED", classSectionId: section.id, organizationId: section.organizationId, campusId: section.campusId,
    }] : [],
    enrollmentRequests: pending ? [{ classSectionId: section.id, status: "PENDING" }] : [],
  })
}

async function checkWidths(page) {
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 860 })
    await page.evaluate(() => document.fonts.ready)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow at ${width}`)
    assert(await page.getByRole("dialog").evaluate(el => el.scrollWidth <= el.clientWidth + 1), `Dialog overflow at ${width}`)
  }
}

try {
  const { classSection: section } = await prisma.enrollment.findFirstOrThrow({
    where: { student: { email: "student@demo.local" }, classSection: { sectionCode: "LMS-101-A" } },
    include: { classSection: { include: { campus: true } } },
  })
  assert(section.campus)
  const path = "/admin/classes/" + section.id
  const old = await prisma.campus.create({ data: { organizationId: section.organizationId, name: "West " + run } })
  const remote = await prisma.organization.create({
    data: {
      name: "Remote " + run, slug: "remote-" + run, institutionType: "ONLINE_SCHOOL",
      campuses: { create: { name: "North " + run } },
    },
    include: { campuses: true },
  })
  const local = await student("Local", section.organizationId, old.id)
  const guest = await student("Guest", remote.id, remote.campuses[0].id)
  const stale = await student("Unassigned", section.organizationId, null)
  const school = await signIn("school.admin")
  await visit(school, path + "/enroll")
  assert.equal(await other(school).count(), 0)
  await school.locator("#finder").fill(run)
  await school.getByText(/No matching students/).waitFor()
  for (const user of [local, guest, stale]) assert(!(await school.locator("main").last().innerText()).includes(user.name))
  await visit(school, path)
  assert.equal(await other(school).count(), 0)

  const admin = await signIn("super.admin")
  const dialog = admin.getByRole("dialog")
  const search = dialog.getByRole("searchbox")
  const review = button(dialog, "Review")
  const transfer = button(dialog, "Change campus & enroll")
  const invite = button(dialog, "Enroll in this class")
  await visit(admin, path + "/enroll")
  await other(admin).click()
  await search.fill(local.name)
  await review.waitFor()
  await checkWidths(admin)
  await review.press("Enter")
  await transfer.waitFor()
  const preview = await dialog.innerText()
  for (const text of [local.name, old.name, section.campus.name]) assert(preview.includes(text), text)
  await checkWidths(admin)
  await button(dialog, "Cancel").click()
  await review.waitFor()
  await verify(local, section, false)
  await review.click()
  await transfer.click()
  await dialog.waitFor({ state: "hidden" })
  await verify(local, section, true, section.campusId)

  await visit(admin, path)
  await other(admin).click()
  await search.fill(guest.name)
  await review.click()
  await invite.waitFor()
  assert((await dialog.innerText()).includes(remote.name))
  assert.equal(await transfer.count(), 0)
  await checkWidths(admin)
  await invite.click()
  await dialog.waitFor({ state: "hidden" })
  await verify(guest, section, true)

  // A request arriving after selection invalidates approval. No partial campus change.
  await visit(admin, path + "/enroll")
  await other(admin).click()
  await search.fill(run)
  await dialog.getByText(stale.name, { exact: false }).first().waitFor()
  assert.equal(await review.count(), 1, "Enrolled students must not be offered again")
  await review.click()
  await transfer.waitFor()
  await prisma.enrollmentRequest.create({ data: { classSectionId: section.id, studentId: stale.id } })
  await transfer.click()
  await dialog.getByRole("alert").waitFor()
  await verify(stale, section, false, null, true)
  await admin.keyboard.press("Escape")

  // A previous campus-specific grade and homeroom must be replaced explicitly.
  const placed = await student("Placed", section.organizationId, old.id)
  const oldScope = { organizationId: section.organizationId, campusId: old.id }
  const oldYear = await prisma.academicYear.create({ data: {
    ...oldScope, name: "Old year " + run, startsAt: new Date("2026-01-01"), endsAt: new Date("2026-12-31"),
  } })
  const oldGrade = await prisma.gradeLevel.create({ data: { ...oldScope, name: "Old grade " + run, academicYearId: oldYear.id } })
  const oldRoom = await prisma.homeroom.create({ data: {
    ...oldScope, name: "Old group " + run, academicYearId: oldYear.id, gradeLevelId: oldGrade.id,
  } })
  await prisma.studentProfile.update({ where: { userId: placed.id }, data: { currentGradeLevelId: oldGrade.id, homeroomId: oldRoom.id } })
  const prior = await prisma.classSection.create({ data: {
    ...oldScope, name: "Earlier class " + run, academicYearId: oldYear.id, courseId: section.courseId,
    enrollments: { create: { ...oldScope, studentId: placed.id, status: "ENROLLED" } },
  } })
  await other(admin).click()
  await search.fill(placed.name)
  await review.click()
  await transfer.waitFor()
  assert(await transfer.isDisabled())
  await dialog.getByLabel(/Replace grade/).selectOption({ index: 1 })
  await dialog.getByLabel(/Replace homeroom/).selectOption({ index: 1 })
  await transfer.click()
  await dialog.waitFor({ state: "hidden" })
  const next = await prisma.studentProfile.findUniqueOrThrow({
    where: { userId: placed.id }, include: { currentGradeLevel: true, homeroom: true },
  })
  assert.equal(next.campusId, section.campusId)
  assert.equal(next.currentGradeLevel.campusId, section.campusId)
  assert.equal(next.homeroom.campusId, section.campusId)
  assert.equal(next.studentNumber, placed.profile.studentNumber)
  const previousKey = { classSectionId_studentId: { classSectionId: prior.id, studentId: placed.id } }
  assert.equal((await prisma.enrollment.findUniqueOrThrow({ where: previousKey })).status, "ENROLLED")
  await admin.setViewportSize({ width: 1440, height: 900 })
  await visit(admin, "/admin/classes/" + prior.id)
  const row = admin.locator("form").filter({ has: admin.getByLabel("Enrollment status for " + placed.name) })
  await row.locator('select[name="status"]').selectOption("COMPLETED")
  await button(row, "Update").click()
  await admin.getByText("Enrollment saved.").waitFor()
  assert.equal((await prisma.enrollment.findUniqueOrThrow({ where: previousKey })).status, "COMPLETED")

  // Revoke Super Admin between review and submit. The open dialog is not authority.
  const staffLogin = "approver-" + run
  const actor = await prisma.user.create({ data: {
    name: staffLogin, email: staffLogin + "@demo.local", passwordHash: await bcrypt.hash(password, 10),
    organizationId: section.organizationId, roleAssignments: { create: { organizationId: section.organizationId, role: "SUPER_ADMIN" } },
  } })
  const protectedStudent = await student("Restricted", remote.id, remote.campuses[0].id)
  const staff = await signIn(staffLogin)
  await visit(staff, path + "/enroll")
  await other(staff).click()
  const popup = staff.getByRole("dialog")
  await popup.getByRole("searchbox").fill(protectedStudent.name)
  await button(popup, "Review").click()
  await button(popup, "Enroll in this class").waitFor()
  await prisma.userRoleAssignment.updateMany({ where: { userId: actor.id }, data: { role: "SCHOOL_ADMIN" } })
  await button(popup, "Enroll in this class").click()
  await popup.getByRole("alert").waitFor()
  await verify(protectedStudent, section, false)
  assert.equal(await prisma.auditLog.count({ where: { action: "student.campus.change", entityId: local.id } }), 1)
  assert.equal(await prisma.notification.count({ where: { userId: guest.id, actionUrl: "/student/classes/" + section.id } }), 1)
  assert.deepEqual(errors, [])
  console.log("Campus review, role separation, cancellation, cross-school enrollment, duplicates, stale request and responsive dialogs passed.")
} finally {
  await browser.close()
  await prisma.$disconnect()
}
