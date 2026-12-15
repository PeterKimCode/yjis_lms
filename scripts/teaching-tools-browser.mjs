// LMS_TEST_ORIGIN=http://127.0.0.1:3384 node scripts/teaching-tools-browser.mjs
// A new temporary organization owns every fixture, account and resulting record.
// Intercept multipart requests before the server, so this never contacts object storage.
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
const run = "teach-" + randomUUID()
const password = randomUUID()
const errors = []
const button = (scope, name) => scope.getByRole("button", { name, exact: true })
const starts = new Map()
const browser = await chromium.launch({ channel: "chrome" })
let owner
async function fixtures() {
  const org = await prisma.organization.create({ data: {
    name: run, slug: run, institutionType: "ONLINE_SCHOOL", isActive: true, showOnLogin: false,
  } })
  owner = org.id
  const organizationId = org.id
  await prisma.gradingScale.create({ data: {
    organizationId, isDefault: true, name: run, items: { create: {
      minPercentage: 0, maxPercentage: 100, label: "A", gradePoint: 4, isPassing: true,
    } },
  } })
  const year = await prisma.academicYear.create({ data: {
    organizationId, name: "QA year", startsAt: new Date(0), endsAt: new Date("2099-12-31"), isActive: true,
  } })
  const course = await prisma.course.create({ data: { organizationId, title: "QA subject", credits: 3 } })
  const instructor = await prisma.user.create({ data: {
    organizationId, name: "QA teacher", email: run + "@demo.local", passwordHash: await bcrypt.hash(password, 10),
    roleAssignments: { create: { organizationId, role: "INSTRUCTOR" } },
  } })
  const section = name => prisma.classSection.create({ data: {
    organizationId, name, academicYearId: year.id, courseId: course.id,
    instructors: { create: { organizationId, instructorId: instructor.id } },
  } })
  const source = await section("Source class " + run)
  const target = await section("Destination " + run)
  const scope = { organizationId, classSectionId: source.id }
  const task = await prisma.assignment.create({ data: { ...scope, title: "Short essay", pointsPossible: 100 } })
  const lesson = await prisma.lesson.create({ data: { ...scope, title: "Intro", isPublished: true } })
  await prisma.quiz.create({ data: { ...scope, title: "Exam", isPublished: true } })
  const students = []
  for (const name of ["Alpha", "Beta", "Gamma"]) {
    const user = await prisma.user.create({ data: {
      organizationId, name, roleAssignments: { create: { organizationId, role: "STUDENT" } },
      enrollments: { create: scope },
    } })
    students.push(user)
    if (name !== "Gamma") await prisma.assignmentSubmission.create({ data: {
      organizationId, assignmentId: task.id, studentId: user.id, submittedAt: new Date(students.length * 1000),
      content: "Essay by " + name,
    } })
  }
  const assets = new Map()
  for (const name of ["first.mp4", "second.webm"]) {
    const asset = await prisma.fileAsset.create({ data: {
      ...scope, uploadedById: instructor.id, visibility: "CLASS_SECTION", bucket: "lms-files",
      originalName: name, objectKey: "videos/" + source.id + "/" + run + "-" + name,
      contentType: name.endsWith(".mp4") ? "video/mp4" : "video/webm", byteSize: 4,
      metadata: { source: "lesson-video-upload" },
    } })
    assets.set(name, asset.id)
  }
  return { instructor, source, target, scope, lesson, students, task, assets }
}

async function checkSizes(page, dialog) {
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 820 })
    const overflow = await dialog.evaluate(async element => {
      await document.fonts.ready
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      return Math.max(element.scrollWidth - element.clientWidth, document.documentElement.scrollWidth - innerWidth)
    })
    assert(overflow <= 1, "Overflow " + overflow + "px at " + width + "px on " + await dialog.getAttribute("aria-labelledby"))
  }
}

async function runTest({ instructor, source, target, scope, students, task, assets }) {
  const page = await browser.newPage({ viewport: { width: 375, height: 820 }, locale: "en-US", serviceWorkers: "block" })
  page.setDefaultTimeout(15000)
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== base) return route.abort()
    if (!url.pathname.includes("lesson-video-upload")) return route.continue()
    if (req.method() === "PUT") return route.fulfill({ json: { ok: true } })
    if (req.method() !== "POST") return route.fulfill({ json: {} })
    const { operation, name, token } = req.postDataJSON()
    if (operation === "start") {
      starts.set(name, (starts.get(name) || 0) + 1)
      if (name === "first.mp4" && starts.get(name) === 1) return route.fulfill({ status: 503, json: { error: "Test retry" } })
      return route.fulfill({ json: { token: name, chunkBytes: 2048 } })
    }
    return route.fulfill({ json: { fileAsset: { id: assets.get(token), label: token } } })
  })
  await page.goto(base + "/login", { waitUntil: "networkidle" })
  await page.fill("#email", instructor.email)
  await page.fill("#password", password)
  await button(page, "Log in").click()
  await page.waitForURL(url => url.pathname === "/instructor")
  const row = page.locator("main").last().getByRole("heading", { name: source.name, exact: true }).locator("../..")
  const modal = page.getByRole("dialog")
  async function open(label) {
    await button(row, "Teaching tools").press("Enter")
    await button(modal, label).click()
  }
  async function close() {
    await page.keyboard.press("Escape")
    await modal.waitFor({ state: "hidden" })
  }
  async function finish(action, message) {
    await button(modal, action).click()
    await modal.getByText(message, { exact: true }).waitFor()
    await close()
  }
  await open("Copy lessons and assessments")
  await modal.getByRole("combobox").selectOption(target.id)
  for (const name of ["Intro", "Exam"]) await modal.getByRole("switch", { name }).check()
  await checkSizes(page, modal)
  await button(modal, "Review").click()
  await finish("Copy drafts", "Drafts copied.")
  assert.equal(await prisma.lesson.count({ where: { classSectionId: target.id, isPublished: false } }), 1)
  assert.equal(await prisma.quiz.count({ where: { classSectionId: target.id, isPublished: false } }), 1)
  await open("Copy and publish assignments")
  await modal.getByRole("combobox").selectOption(target.id)
  await modal.getByRole("switch", { name: "Short essay" }).check()
  await checkSizes(page, modal)
  await button(modal, "Review").click()
  await button(modal, "Publish assignments now").waitFor()
  assert.equal(await prisma.assignment.count({ where: { classSectionId: target.id } }), 0)
  await finish("Publish assignments now", "Assignments published.")
  assert.equal(await prisma.assignment.count({ where: { classSectionId: target.id, dueAt: null } }), 1)
  await open("Send reminders")
  await modal.getByRole("combobox").selectOption("assignment:" + task.id)
  await button(modal, "Review").click()
  await modal.getByText("Gamma", { exact: true }).waitFor()
  await finish("Send reminders", "Reminders sent.")
  assert.equal(await prisma.notification.count({ where: { entityId: task.id, userId: students[2].id } }), 1)
  await open("Send reminders")
  await modal.getByRole("combobox").selectOption("assignment:" + task.id)
  await button(modal, "Review").click()
  await modal.getByText(/No students need a reminder/).waitFor()
  await close()
  await open("Grade spreadsheet")
  const download = page.waitForEvent("download")
  await button(modal, "Download grades (CSV)").click()
  const file = await download
  const csv = await (await import("node:fs/promises")).readFile(await file.path(), "utf8")
  assert(csv.includes("Alpha"))
  const paste = modal.getByRole("textbox", { name: "Paste Excel rows" })
  await paste.fill(csv.replace('"Alpha","",""', '"Alpha","101",""'))
  await button(modal, "Review").click()
  await modal.getByText(/score from 0 to 100/).waitFor()
  await paste.fill(csv.replace('"Alpha","",""', '"Alpha","89",""'))
  await checkSizes(page, modal)
  await button(modal, "Review").click()
  await finish("Save draft grades", "Draft grades saved.")
  assert.equal(await prisma.finalGrade.count({ where: { ...scope, percentage: 89, status: "DRAFT" } }), 1)

  await button(row, "Upload videos").click()
  const video = name => ({ name, mimeType: name.endsWith(".mp4") ? "video/mp4" : "video/webm", buffer: Buffer.from("test") })
  await modal.locator('input[type="file"]').setInputFiles([...assets.keys()].map(video))
  await button(modal, "Move up second.webm").click()
  await modal.getByLabel("Lesson title 1").fill("Step one")
  await modal.getByLabel("Lesson title 2").fill("Step two")
  await checkSizes(page, modal)
  await button(modal, "Upload as drafts").press("Enter")
  await button(modal, "Retry and continue").click()
  await modal.getByText(/Drafts saved 2 \/ 2/).waitFor()
  assert.equal(starts.get("second.webm"), 1)
  assert.equal(starts.get("first.mp4"), 2)
  const videos = await prisma.lesson.findMany({ where: { ...scope, contentType: "VIDEO", isPublished: false },
    select: { title: true }, orderBy: { sequence: "asc" } })
  assert.deepEqual(videos.map(video => video.title), ["Step one", "Step two"])
  await close()

  await row.getByRole("link", { name: "Grade next student" }).click()
  await modal.getByText("Essay by Alpha").waitFor()
  await checkSizes(page, modal)
  await button(modal, "Feedback templates").click()
  const templates = page.getByRole("dialog", { name: "Feedback templates" })
  await templates.getByRole("textbox", { name: "New feedback template" }).fill("Great work.")
  await button(templates, "Save template").click()
  await button(templates, "Insert feedback").click()
  await templates.waitFor({ state: "hidden" })
  assert.equal(await modal.getByLabel("Feedback", { exact: true }).inputValue(), "Great work.")
  await modal.getByLabel("Score", { exact: true }).fill("85")
  await button(modal, "Save & next student").click()
  await modal.getByText("Essay by Beta").waitFor()
  assert.equal(await modal.getByLabel("Feedback", { exact: true }).inputValue(), "")
  assert.equal(await modal.getByLabel("Score", { exact: true }).inputValue(), "")
  await modal.getByLabel("Score", { exact: true }).fill("0")
  await button(modal, "Save and finish").click()
  await modal.getByText(/No more submissions/).waitFor()
  const marked = await prisma.assignmentSubmission.findMany({ where: { assignmentId: task.id }, orderBy: { submittedAt: "asc" } })
  assert.deepEqual(marked.map(item => [Number(item.score), item.feedback, !!item.gradedAt]), [[85, "Great work.", true], [0, null, true]])
  assert.equal(await prisma.finalGrade.count({ where: { ...scope, status: "DRAFT" } }), 1)
  assert.deepEqual(errors, [])
  console.log("Teaching tools, assignment publication, duplicate reminder, grading, templates and simulated video retry passed at 320/375/768/1440.")
}

try {
  await runTest(await fixtures())
} finally {
  await browser.close()
  if (owner) await prisma.organization.delete({ where: { id: owner, slug: run } })
  await prisma.$disconnect()
}
