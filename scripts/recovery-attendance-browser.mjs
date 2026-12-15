// Disposable local seed only. The browser cannot make requests off the local origin.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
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
assert.equal(db.hash, "")

const { chromium } = createRequire(import.meta.url)("playwright")
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.href }) })
const browser = await chromium.launch({ channel: "chrome" })
const run = randomUUID().slice(0, 8)
const oldPassword = randomUUID()
const newPassword = randomUUID()
const passwordHash = await bcrypt.hash(oldPassword, 10)
const visit = (page, path) => page.goto(base + path, { waitUntil: "networkidle" })
const button = (page, name) => page.getByRole("button", { name, exact: true })
const errors = []
const studentNumber = "number-" + run
const user = (organizationId, campusId, role, label) => prisma.user.create({
  data: {
    name: "QA " + label + " " + run, email: label + "-" + run, passwordHash, organizationId,
    roleAssignments: { create: { organizationId, campusId, role } },
    ...(role === "STUDENT" ? { studentProfile: { create: {
      organizationId, campusId, studentNumber: label === "visitor" ? "away-" + run : studentNumber,
    } } } : {}),
  },
})

async function localPage(width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, serviceWorkers: "block" })
  page.setDefaultTimeout(25000)
  page.on("pageerror", error => errors.push(error.name))
  await page.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort())
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: {
      getUserMedia: async () => { throw new DOMException("Denied", "NotAllowedError") },
    } })
  })
  await visit(page, "/login")
  return page
}

async function signIn(page, account, password, expected) {
  await page.fill("#email", account.email)
  await page.fill("#password", password)
  await button(page, "Log in").click()
  await page.waitForURL(expected, { waitUntil: "networkidle" })
}

async function codeForStudent(adminPage) {
  await button(adminPage, "Issue password setup code").click()
  const dialog = adminPage.getByRole("dialog")
  assert(await button(dialog, "Issue code").isDisabled())
  await dialog.getByRole("switch").check()
  await button(dialog, "Issue code").click()
  const code = await dialog.locator('p[translate="no"]').textContent()
  assert(/^\d{4} \d{4} \d{4}$/.test(code))
  await adminPage.keyboard.press("Escape")
  await dialog.waitFor({ state: "hidden" })
  return code
}

async function redeem(page, student, code, expectedSuccess) {
  await button(page, "Forgot password?").click()
  const dialog = page.getByRole("dialog")
  await dialog.locator('[name="loginId"]').fill(student.email)
  await dialog.locator('[name="code"]').fill(code)
  await dialog.locator('[name="password"]').fill(newPassword)
  await dialog.locator('[name="confirmation"]').fill(newPassword)
  await button(dialog, "Save password").click()
  if (expectedSuccess) {
    await page.getByText(/Password saved/).waitFor()
  } else {
    await dialog.getByText(/Check your login ID and code/).waitFor()
    await button(dialog, "Cancel").click()
  }
  await dialog.waitFor({ state: "hidden" })
}

let organizationId
try {
  const school = await prisma.organization.create({ data: {
    name: "Recovery QA " + run, slug: "recovery-qa-" + run, institutionType: "ONLINE_SCHOOL", showOnLogin: false,
    timezone: new Date().getUTCHours() < 20 ? "UTC" : "Asia/Seoul",
  } })
  organizationId = school.id
  const campus = await prisma.campus.create({ data: { organizationId, name: "Local campus" } })
  const away = await prisma.campus.create({ data: { organizationId, name: "Other campus" } })
  await prisma.schoolAttendanceSchedule.create({ data: {
    organizationId, campusId: campus.id, scopeKey: "campus:" + campus.id, opensMinute: 0, lateMinute: 1438,
    closesMinute: 1439, weekdays: [0, 1, 2, 3, 4, 5, 6], closedDates: [],
  } })
  const admin = await user(organizationId, campus.id, "SCHOOL_ADMIN", "admin")
  const student = await user(organizationId, campus.id, "STUDENT", "student")
  const visitor = await user(organizationId, away.id, "STUDENT", "visitor")
  const qr = await localPage(320)
  await signIn(qr, student, oldPassword, /\/student(\/|\?|$)/)
  await button(qr,"Show school QR").click()
  await qr.getByRole("img",{name:"Rotating attendance QR code"}).waitFor()
  assert(await qr.locator("canvas").first().evaluate(el => el.width > 100 && el.getBoundingClientRect().right <= innerWidth))
  await qr.close()
  const adminPage = await localPage(1280)
  await signIn(adminPage, admin, oldPassword, /\/admin(\/|\?|$)/)
  await button(adminPage, "Start camera").first().click()
  await adminPage.getByText(/Camera access is blocked/).waitFor()
  await button(adminPage, "Check in by name").click()
  const dialog = adminPage.getByRole("dialog")
  const query = dialog.getByRole("searchbox")
  assert(await query.evaluate(element => element === document.activeElement))
  await query.fill(run)
  await dialog.getByText(student.name, { exact: true }).waitFor()
  assert.equal(await dialog.getByText(visitor.name, { exact: true }).count(), 0)
  await query.fill(studentNumber)
  await dialog.getByRole("button", { name: /Confirm arrival/ }).click()
  await dialog.waitFor({ state: "hidden" })
  await adminPage.getByText("Recent arrivals", { exact: true }).waitFor()
  assert.equal(await prisma.schoolAttendanceRecord.count({
    where: { organizationId, studentId: student.id, status: "PRESENT", updatedById: admin.id },
  }), 1)
  console.log("Blocked camera, scoped student search and manual arrival passed")

  const previous = await localPage(768)
  await signIn(previous, student, oldPassword, /\/student(\/|\?|$)/)
  await previous.getByRole("link",{name:/Checked in/}).waitFor()
  const session = await (await previous.request.get(base + "/api/auth/session")).json()
  assert.equal(session.user.id, student.id)
  assert(!JSON.stringify(session).includes("credentialVersion"))
  const ownDraft = "lms:draft:v1:" + student.id + ":test"
  const otherDraft = "lms:draft:v1:" + visitor.id + ":test"
  await previous.evaluate(keys => {
    for (const key of keys) localStorage.setItem(key, "test")
  }, [ownDraft, otherDraft])
  await previous.setViewportSize({ width: 1280, height: 844 })
  await visit(adminPage, "/admin/users/" + student.id)
  const replaced = await codeForStudent(adminPage)
  const recovery = await localPage(320)
  const wrong = replaced === "0000 0000 0000" ? "0000 0000 0001" : "0000 0000 0000"
  for (let attempt = 0; attempt < 10; attempt++) await redeem(recovery, student, wrong, false)
  await redeem(recovery, student, replaced, false)
  const fresh = await codeForStudent(adminPage)
  await redeem(recovery, student, replaced, false)
  await redeem(recovery, student, fresh, true)
  await redeem(recovery, student, fresh, false)
  assert.equal(await prisma.auditLog.count({
    where: { organizationId, entityId: student.id, action: "auth.password.reset" },
  }), 1)
  await button(previous, "Extend").first().click()
  await previous.waitForURL(/\/login/)
  assert.deepEqual(await previous.evaluate(keys => keys.map(key => localStorage.getItem(key)), [ownDraft, otherDraft]), [null, "test"])
  await signIn(recovery, student, newPassword, /\/student(\/|\?|$)/)
  await visit(adminPage, "/admin")
  await button(adminPage, "Check in by name").waitFor()
  await prisma.organization.update({ where: { id: organizationId }, data: { isActive: false } })
  const revoked = await (await adminPage.request.get(base + "/api/auth/session")).json()
  assert(!revoked?.user?.id)
  assert.deepEqual(errors, [])
  console.log("Verified issuance, limits, replacement, one-time use, password change, scoped draft cleanup and revocation passed")
} finally {
  await browser.close()
  if (organizationId) {
    await prisma.$transaction([
      prisma.schoolAttendanceRecord.deleteMany({ where: { organizationId } }),
      prisma.auditLog.deleteMany({ where: { organizationId } }),
      prisma.user.deleteMany({ where: { organizationId } }),
      prisma.organization.delete({ where: { id: organizationId } }),
    ])
  }
  await prisma.$disconnect()
}
