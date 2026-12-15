// Only for a disposable, seeded local database. Creates temporary schedules.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"

const base = "http://127.0.0.1:3384"
assert.equal(process.env.LMS_TEST_ORIGIN, base)
const db = new URL(process.env.DATABASE_URL)
assert.equal(db.hostname, "127.0.0.1")
assert.equal(db.pathname, "/classes_demo")
const password = readFileSync("prisma/seed.ts", "utf8").match(/const demoPassword = "([^"]+)"/)?.[1]
assert(password)
const { chromium } = createRequire(import.meta.url)("playwright")
const browser = await chromium.launch({ channel: "chrome" })
const run = randomUUID().slice(0, 8)
const year = `학년도 2031–2032 ${run}`
const term = `봄 학기 Spring semester ${run}`
const calendar = "/admin/academic-calendar"
const button = (parent, name) => parent.getByRole("button", { name, exact: true })
const visit = (page, path) => page.goto(base + path, { waitUntil: "networkidle" })
const errors = []

async function signIn(login) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 860 } })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  page.on("pageerror", e => errors.push(e.message))
  await page.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort())
  await visit(page, "/login")
  await page.fill("#email", login)
  await page.fill("#password", password)
  await button(page, "Log in").first().click()
  await page.waitForURL(/\/admin(\/|\?|$)/)
  await visit(page, calendar)
  return page
}

async function checkWidths(page) {
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 860 })
    await page.evaluate(async () => { await document.fonts.ready })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('[role="dialog"]')].every(d => d.scrollWidth <= d.clientWidth + 1)),
    `Overflow at ${width} on ${page.url()}`)
  }
}

try {
  const page = await signIn("super.admin@demo.local")
  await page.getByRole("heading", { name: "Academic Calendar", exact: true }).waitFor()
  assert.equal(await page.locator('a[href^="/admin/academic-years"],a[href^="/admin/terms"]').count(), 0)
  const dialog = page.getByRole("dialog")
  const input = name => dialog.locator(`[name="${name}"]`)
  const schedule = name => page.getByRole("region", { name: new RegExp(name) })
  const group = schedule(year)
  const save = async (label, value) => {
    await button(dialog, label).click()
    await dialog.waitFor({ state: "hidden" })
    await page.getByText(`${value} saved.`, { exact: true }).waitFor()
  }
  const remove = async (section, kind) => {
    assert.equal(await button(section, "Delete " + kind).count(), 0)
    await button(section, "Edit " + kind).first().click()
    await button(dialog, "Delete " + kind).click()
    const confirm = page.getByRole("dialog", { name: "Delete this item?", exact: true })
    await confirm.getByText(/Linked records prevent deletion/).waitFor()
    await button(confirm, "Confirm delete").click()
    await dialog.first().waitFor({ state: "hidden" })
  }

  await button(page, "Add academic year").press("Enter")
  await input("organizationId").selectOption({ label: "Demo Education Organization" })
  await input("campusId").selectOption({ label: "Demo Campus" })
  const schoolId = await input("organizationId").inputValue()
  const campusId = await input("campusId").inputValue()
  await input("name").fill(year)
  await input("startsAt").fill("2031")
  await input("endsAt").fill("2032")
  await input("termPlan").selectOption("none")
  assert(await dialog.getByRole("switch").isChecked())
  await dialog.getByRole("switch").press("Space")
  assert(!(await dialog.getByRole("switch").isChecked()))
  await dialog.getByRole("switch").press("Space")
  await checkWidths(page)
  await save("Save year", year)
  await group.getByText("Setup needed", { exact: true }).waitFor()
  await page.waitForURL(url => !!url.searchParams.get("yearId"))
  const yearId = new URL(page.url()).searchParams.get("yearId")
  await button(group, "Edit year").click()
  await input("endsAt").fill("2033")
  await save("Save year", year)
  await group.getByText(/2031–2033/).waitFor()

  await button(group, "Add term").click()
  await dialog.waitFor()
  assert.equal(await input("organizationId").inputValue(), schoolId)
  assert.equal(await input("campusId").inputValue(), campusId)
  assert.equal(await input("academicYearId").inputValue(), yearId)
  await input("name").fill(term)
  await input("startsAt").fill("2031-03-01")
  await input("endsAt").fill("2031-01-01")
  await button(dialog, "Save term").click()
  await dialog.getByRole("alert").waitFor()
  assert.equal(await input("name").inputValue(), term)
  await input("endsAt").fill("2031-06-20")
  await checkWidths(page)
  await save("Save term", term)
  await group.getByRole("heading", { name: `1. ${term}`, exact: true }).waitFor()
  await button(group, "Edit term").click()
  assert.equal(await input("academicYearId").inputValue(), yearId)
  assert.equal(await input("endsAt").inputValue(), "2031-06-20")
  await input("endsAt").fill("2031-06-22")
  await save("Save term", term)
  await group.getByText(/2031-06-22/).waitFor()
  await button(group, "Add term").click()
  assert.equal(await input("sequence").inputValue(), "2")
  await page.keyboard.press("Escape")
  await dialog.waitFor({ state: "hidden" })

  for (const path of ["terms", "academic-years"]) {
    await visit(page, `/admin/${path}?q=${run}&organizationId=${schoolId}`)
    await group.getByText(/2031-06-22/).waitFor()
    const url = new URL(page.url())
    assert.equal(url.pathname, calendar)
    assert.equal(url.searchParams.get("organizationId"), schoolId)
    assert.equal(await page.getByRole("searchbox", { name: "Search years and terms" }).inputValue(), run)
  }
  await checkWidths(page)
  const restricted = await signIn("school.admin@demo.local")
  assert.equal(await button(restricted, "Add academic year").count(), 0)
  assert.equal(new URL(restricted.url()).pathname, "/admin/users")
  await remove(group, "year")
  await page.waitForURL(url => url.searchParams.get("deleteError") === "academicYear")
  await group.getByRole("heading", { name: `1. ${term}`, exact: true }).waitFor()
  // A stale tab must not delete an unused term after a second administrator changes it.
  const another = await page.context().newPage()
  await another.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort())
  await visit(another, calendar + "?yearId=" + yearId)
  await button(another, "Edit term").click()
  await another.locator('[name="endsAt"]').fill("2031-06-23")
  await button(another, "Save term").click()
  await another.getByText(/2031-06-23/).waitFor()
  await another.close()
  await remove(group, "term")
  await page.waitForURL(url => url.searchParams.get("deleteError") === "term")
  await group.getByText(/2031-06-23/).waitFor()
  await remove(group, "term")
  await group.getByText("No terms scheduled.").waitFor()
  await remove(group, "year")
  await page.getByText("Academic year deleted.", { exact: true }).waitFor()
  assert.equal(await group.count(), 0)

  const prepare = async (start, plan) => {
    await button(page, "Add academic year").click()
    await input("organizationId").selectOption(schoolId)
    await input("campusId").selectOption(campusId)
    await input("startsAt").fill(String(start))
    await input("endsAt").fill(String(start + 1))
    const range = `${start}-${start + 1}`
    assert.equal(await input("name").inputValue(), range)
    await input("program").fill("Middle school " + run)
    await input("termPlan").selectOption(plan)
    return `${range} · Middle school ${run}`
  }
  const source = await prepare(2032, "2")
  assert.equal(await input("terms.0.name").inputValue(), "FIRST")
  await input("terms.0.startsAt").fill("2032-02-29")
  await input("terms.0.endsAt").fill("2032-06-20")
  await input("terms.1.name").fill("first")
  await input("terms.1.startsAt").fill("2032-09-04")
  await input("terms.1.endsAt").fill("2033-01-20")
  await button(dialog, "Save year & terms").click()
  await dialog.getByRole("alert").filter({ hasText: /already exists/i }).waitFor()
  assert.equal(await input("terms.0.startsAt").inputValue(), "2032-02-29")
  await input("terms.1.name").fill("SECOND")
  await checkWidths(page)
  await save("Save year & terms", source)
  await schedule(source).getByRole("heading", { name: "2. SECOND", exact: true }).waitFor()
  assert.equal(await schedule(source).getByRole("link", { name: "Create class" }).count(), 2)
  const sourceId = new URL(page.url()).searchParams.get("yearId")
  assert(sourceId)

  const next = await prepare(2033, "copy")
  await input("copyFromYearId").selectOption(sourceId)
  assert.equal(await input("terms.0.startsAt").inputValue(), "2033-02-28")
  assert.equal(await input("terms.1.endsAt").inputValue(), "2034-01-20")
  await input("terms.1.name").fill("Autumn")
  await checkWidths(page)
  await save("Save year & terms", next)
  await schedule(next).getByRole("heading", { name: "2. Autumn", exact: true }).waitFor()
  await schedule(next).getByText(/2033-02-28/).waitFor()

  const target = await prepare(2040, "none")
  await save("Save year", target)
  await button(schedule(target), "Copy terms").click()
  await input("copyFromYearId").selectOption(sourceId)
  assert.equal(await input("terms.0.startsAt").inputValue(), "2040-02-29")
  await save("Copy terms", target)
  await schedule(target).getByText(/2040-02-29/).waitFor()
  await schedule(target).getByRole("heading", { name: "2. SECOND", exact: true }).waitFor()
  await checkWidths(page)
  assert.deepEqual(errors, [])
  console.log("Academic Calendar edits, scope, legacy URLs, linked deletion, presets, duplicate rollback, copies, leap dates and four widths passed.")
} finally {
  await browser.close()
}
