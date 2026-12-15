// Run on the isolated local test app with Playwright, Chrome and ffmpeg.
// Chrome decodes a generated silent MP4. Only the media URL is intercepted.
// All navigation, grading of watched intervals and saves use the real app.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, unlinkSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@prisma/client"
import bcrypt from "bcryptjs"

const origin = "http://127.0.0.1:3384"
assert.equal(process.env.LMS_TEST_ORIGIN, origin)
const db = new URL(process.env.DATABASE_URL)
assert.equal(db.protocol, "postgresql:")
assert.equal(db.hostname, "127.0.0.1")
assert.equal(db.port, "15489")
assert.equal(db.pathname, "/classes_demo")
assert.equal(db.search, "")
assert.equal(db.hash, "")

const run = "video-" + randomUUID()
const password = randomUUID()
const { chromium } = createRequire(import.meta.url)("playwright")
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.href }) })
let organizationId

function mp4() {
  const file = join(tmpdir(), run + ".mp4")
  try {
    execFileSync("ffmpeg", [
      "-nostdin", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=navy:s=320x180:r=12:d=8",
      "-an", "-c:v", "libx264", "-preset", "ultrafast", "-g", "12", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file,
    ], { windowsHide: true })
    return readFileSync(file)
  } finally {
    if (existsSync(file)) unlinkSync(file)
  }
}

async function fixtures() {
  const org = await prisma.organization.create({ data: {
    name: run, slug: run, institutionType: "ONLINE_SCHOOL", isActive: true, showOnLogin: false,
  } })
  organizationId = org.id
  const year = await prisma.academicYear.create({ data: {
    organizationId, name: "Testing", startsAt: new Date(0), endsAt: new Date("2099-12-31"), isActive: true,
  } })
  const course = await prisma.course.create({ data: { organizationId, title: "Viewing progress" } })
  const section = await prisma.classSection.create({ data: {
    organizationId, name: "Viewing test class", courseId: course.id, academicYearId: year.id,
  } })
  const scope = { classSectionId: section.id, organizationId }
  const student = await prisma.user.create({ data: {
    organizationId, name: "QA student", email: run + "@demo.local", passwordHash: await bcrypt.hash(password, 10),
    roleAssignments: { create: { organizationId, role: "STUDENT" } }, enrollments: { create: scope },
  } })
  const video = (sequence, title, extra = {}) => prisma.lesson.create({ data: {
    ...scope, sequence, title, contentType: "VIDEO", videoProvider: "HTML5", durationSeconds: 8, isPublished: true,
    videoUrl: origin + "/" + run + "/" + sequence + ".mp4", ...extra,
  } })
  const first = await video(1, "First video")
  await video(2, "Draft video", { isPublished: false })
  await video(3, "Scheduled video", { availableFrom: new Date("2099-01-01") })
  const second = await video(4, "Second video · 다음 영상입니다 · A long title for narrow screens")
  const reading = await prisma.lesson.create({ data: {
    ...scope, sequence: 5, title: "Independent reading", isPublished: true, contentType: "TEXT",
  } })
  return { student, first, second, reading, section }
}

async function checkSizes(page, region) {
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 820 })
    const overflow = await region.evaluate(async element => {
      await document.fonts.ready
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      return Math.max(element.scrollWidth - element.clientWidth, document.documentElement.scrollWidth - innerWidth)
    })
    assert(overflow <= 1, "Viewing progress overflow " + overflow + "px at " + width + "px")
  }
}

async function test(browser, bytes, { student, first, second, reading, section }) {
  const path = lesson => "/student/classes/" + section.id + "/lessons/" + lesson.id
  const where = lesson => ({ organizationId, studentId: student.id, lessonId: lesson.id })
  const progress = lesson => prisma.videoProgress.findFirstOrThrow({ where: where(lesson) })
  const page = await browser.newPage({ viewport: { width: 375, height: 820 }, locale: "en-US", serviceWorkers: "block" })
  page.setDefaultTimeout(18000)
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    if (!url.pathname.startsWith("/" + run + "/")) return route.continue()
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers().range || "")
    const start = Number(range?.[1] || 0)
    const end = Math.min(bytes.length - 1, Number(range?.[2] || bytes.length - 1))
    const headers = { "accept-ranges": "bytes", "content-type": "video/mp4" }
    if (range) headers["content-range"] = "bytes " + start + "-" + end + "/" + bytes.length
    return route.fulfill({ status: range ? 206 : 200, headers, body: bytes.subarray(start, end + 1) })
  })
  await page.goto(origin + "/login", { waitUntil: "networkidle" })
  await page.fill("#email", student.email)
  await page.fill("#password", password)
  await page.getByRole("button", { name: "Log in", exact: true }).click()
  await page.waitForURL(url => url.pathname === "/student")
  await page.getByRole("button", {name:"Simple mode", exact:true}).click()
  const start = page.getByRole("link", {name:"Start lesson", exact:true})
  await start.waitFor()
  assert.equal(await start.getAttribute("href"),path(first))
  await checkSizes(page,page.getByRole("navigation",{name:"Student shortcuts"}))
  await start.click()
  await page.waitForURL(origin + path(first))
  await page.waitForLoadState("networkidle")
  const region = page.getByRole("region", { name: "Viewing progress" })
  const toggle = region.getByRole("switch")
  const player = page.locator("video")
  const bar = region.getByRole("progressbar", { name: "Saved progress" })
  const countdown = region.getByText(/Opening the next video/)
  const cancel = region.getByRole("button", { name: "Cancel" })
  const next = region.getByRole("link", { name: /Next lesson/ })
  const preference = "lms-autoplay-" + student.id
  const move = async (position, speed) => player.evaluate(async (video, { position, speed }) => {
    if (position !== video.currentTime) {
      const sought = new Promise(resolve => video.addEventListener("seeked", resolve, { once: true }))
      video.currentTime = position
      await sought
    }
    video.playbackRate = speed
    await video.play()
  }, { position, speed })
  await region.getByText("In progress · 0.0%").waitFor()
  await region.getByText("00:08 remaining").waitFor()
  assert.equal(await bar.getAttribute("value"), "0")
  assert.equal(await toggle.isChecked(), false)
  assert.equal(await next.getAttribute("href"), path(second))
  await checkSizes(page, region)
  await page.waitForFunction(() => document.querySelector("video")?.readyState >= 2)
  assert.equal(await player.evaluate(video => video.paused), true)

  // Check a partial save then seek past the middle. Reaching the end is
  // insufficient until the server has received the missing intervals.
  await move(0, 1)
  await page.waitForFunction(() => document.querySelector("video").currentTime >= 1.5)
  await player.evaluate(video => video.pause())
  await region.getByText(/Last saved at/).waitFor()
  const partial = await progress(first)
  assert(!partial.completed && partial.lastPositionSeconds > 0 && partial.watchedSeconds < 6)
  assert.equal(Number(await bar.getAttribute("value")), Number(partial.progressRate))
  await toggle.press("Space")
  assert.equal(await toggle.isChecked(), true)
  assert.equal((await page.context().cookies(origin)).find(cookie => cookie.name === preference)?.value, "1")
  await move(7, 1)
  await region.getByText(/Some parts are still unwatched/).waitFor()
  const skipped = await progress(first)
  assert.equal(skipped.completed, false)
  assert.equal(skipped.lastPositionSeconds, 8)
  assert(skipped.watchedSeconds < 8 && skipped.watchedIntervals.length >= 2)
  assert.equal(await countdown.count(), 0)
  assert.equal(await cancel.count(), 0)

  // Watch the whole clip now and cancel automatic advancement from the keyboard.
  await move(0, 3)
  await countdown.waitFor()
  await cancel.press("Enter")
  await countdown.waitFor({ state: "hidden" })
  await region.getByText("Completed · 100%").waitFor()
  const full = await progress(first)
  assert.equal(full.completed, true)
  assert.equal(full.watchedSeconds, 8)
  assert.deepEqual(full.watchedIntervals, [{ start: 0, end: 8 }])
  await page.waitForTimeout(5300)
  assert.equal(new URL(page.url()).pathname, path(first))
  assert.equal(await prisma.videoProgress.count({ where: where(second) }), 0)

  // A fresh visit should retain opt-in but never automatically start on its own.
  await page.reload({ waitUntil: "networkidle" })
  await region.getByText("Completed · 100%").waitFor()
  assert.equal(await toggle.isChecked(), true)
  assert.equal(await player.evaluate(video => video.paused), true)
  await move(0, 3)
  await countdown.waitFor()
  await page.waitForURL(url => url.pathname === path(second))
  await page.getByRole("heading", { name: second.title, exact: true }).waitFor()
  await page.waitForFunction(() => {
    const video = document.querySelector("video")
    return video && video.currentSrc.endsWith("/4.mp4") && !video.paused && video.currentTime > 0
  })
  await player.evaluate(video => { video.playbackRate = 3 })
  assert.equal(await next.getAttribute("href"), path(reading))
  assert.equal(await toggle.count(), 0)
  await region.getByText("Completed · 100%").waitFor()
  assert((await progress(second)).completed)
  assert.equal(await countdown.count(), 0)
  await page.waitForTimeout(5300)
  assert.equal(new URL(page.url()).pathname, path(second))
  assert.equal(await prisma.videoProgress.count({ where: where(reading) }), 0)
  await next.click()
  await page.waitForURL(url => url.pathname === path(reading))
  await page.getByText("Marked complete", { exact: true }).waitFor()
  assert((await progress(reading)).completed)
  assert.deepEqual(errors, [])
  console.log("Student video at 320/375/768/1440, saved progress, skipped coverage, opt-in, cancel, auto-play, manual text lesson passed.")
}

const bytes = mp4()
const browser = await chromium.launch({ channel: "chrome" })
try {
  await test(browser, bytes, await fixtures())
} finally {
  await browser.close()
  if (organizationId) await prisma.organization.delete({ where: { id: organizationId, slug: run } })
  await prisma.$disconnect()
}
