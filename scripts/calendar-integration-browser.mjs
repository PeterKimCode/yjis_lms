// Only for a disposable, seeded local database. Creates and removes test dates.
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 860 } })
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
  const group = page.locator("section").filter({ has: page.getByRole("heading", { name: year, exact: true }) }).last()
  const save = async (label, value) => {
    await button(dialog, label).click()
    await dialog.waitFor({ state: "hidden" })
    await page.getByText(`${value} saved.`, { exact: true }).waitFor()
  }

  await button(page, "Add academic year").press("Enter")
  await input("organizationId").selectOption({ label: "Demo Education Organization" })
  await input("campusId").selectOption({ label: "Demo Campus" })
  const schoolId = await input("organizationId").inputValue()
  const campusId = await input("campusId").inputValue()
  await input("name").fill(year)
  await input("startsAt").fill("2031")
  await input("endsAt").fill("2032")
  await dialog.getByRole("switch").press("Space")
  await checkWidths(page)
  await save("Save year", year)
  await group.getByText("Active", { exact: true }).waitFor()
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
  await button(group, "Delete term").click()
  await dialog.getByText(new RegExp(run)).first().waitFor()
  await button(dialog, "Confirm delete").click()
  await group.getByText("No terms yet.").waitFor()
  await button(group, "Delete year").click()
  await dialog.getByText(new RegExp(run)).first().waitFor()
  await button(dialog, "Confirm delete").click()
  await page.getByText("Academic year deleted.", { exact: true }).waitFor()
  assert.equal(await group.count(), 0)
  assert.deepEqual(errors, [])
  console.log("Academic Calendar creation, edits, scope, dates, legacy URLs, deletion and four viewport widths passed.")
} finally {
  await browser.close()
}
