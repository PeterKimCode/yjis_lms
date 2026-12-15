// Disposable local seed only. Run after the single-school browser checks.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@prisma/client"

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
const visit = (page, path) => page.goto(base + path, { waitUntil: "networkidle" })

async function signIn(role) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 860 } })
  page.setDefaultTimeout(12000)
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort())
  await visit(page, "/login")
  await page.fill("#email", role + "@demo.local")
  await page.fill("#password", password)
  await button(page, "Log in").click()
  await page.waitForURL(/\/admin(\/|\?|$)/)
  await page.waitForLoadState("networkidle")
  return page
}

const operations = scope => scope.getByRole("group", { name: "School operations", exact: true })
const searchBox = scope => scope.getByRole("searchbox", { name: "Search schools", exact: true })
const picker = page => page.getByRole("combobox", { name: "Choose school", exact: true })

async function layouts(page, label) {
  for (const width of [320, 375, 768, 1440, 2560]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.locator("main").evaluate(async main => {
      await document.fonts.ready
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const root = document.documentElement
      return { document: root.scrollWidth - root.clientWidth, main: main.scrollWidth - main.clientWidth }
    })
    for (const [element, pixels] of Object.entries(overflow)) {
      assert(pixels <= 1, `${label} at ${width}px: ${element} overflowed by ${pixels}px`)
    }
    if (label === "All schools" && width === 375) {
      await button(page, "Open sidebar menu").click()
      const drawer = page.getByRole("dialog")
      await operations(drawer).waitFor()
      await page.keyboard.press("Escape")
      await drawer.waitFor({ state: "hidden" })
    }
  }
}

async function attendancePeriods(main) {
  const periods = main.getByRole("group", { name: "Attendance period", exact: true })
  for (const name of ["Last 6 months", "Last 7 days"]) {
    await button(periods, name).press("Enter")
    await periods.getByRole("button", { name, exact: true, pressed: true }).waitFor()
  }
}

try {
  const school = await prisma.organization.create({
    data: {
      name: `Local QA ${run} · 한국어와 영어를 함께 사용하는 국제학교 International Academy for Continuing Education and Professional Studies`,
      slug: "overview-" + run, institutionType: "ONLINE_SCHOOL", isActive: true, showOnLogin: false,
    },
  })

  const year = await prisma.academicYear.create({
    data: { organizationId: school.id, name: "Local timetable " + run, isActive: true,
      startsAt: new Date("2026-01-01T00:00:00Z"), endsAt: new Date("2026-12-31T00:00:00Z") },
  })
  const page = await signIn("super.admin")
  const main = page.locator("main")
  const search = searchBox(main)
  const open = button(main, "Open " + school.name)
  const mode = main.locator("select[name=mode]")
  await search.waitFor()
  await operations(page).waitFor()
  await main.getByRole("link", { name: "Create user", exact: true }).waitFor()
  await search.fill(run)
  await open.waitFor()
  await layouts(page, "All schools")
  await attendancePeriods(main)

  const star = button(main, "Favorite " + school.name)
  assert.equal(await star.getAttribute("aria-pressed"), "false")
  await star.press("Space")
  const favorite = main.getByRole("button", { name: "Favorite " + school.name, exact: true, pressed: true })
  await favorite.waitFor()
  await page.reload({ waitUntil: "networkidle" })
  await favorite.waitFor()

  await search.fill("No matching school " + run)
  await open.waitFor({ state: "hidden" })
  await search.clear()
  const status = main.getByRole("combobox", { name: "School status", exact: true })
  const sort = main.getByRole("combobox", { name: "Sort schools", exact: true })
  await open.waitFor()
  const firstSchool = main.getByRole("button", { name: /^Favorite / }).first()
  assert.equal(await firstSchool.getAttribute("aria-label"), "Favorite " + school.name)
  await sort.selectOption("students")
  // The seeded demo school has students, while the pinned test school has none.
  assert.notEqual(await firstSchool.getAttribute("aria-label"), "Favorite " + school.name)
  await search.fill(run)
  await status.selectOption("inactive")
  await open.waitFor({ state: "hidden" })
  await status.selectOption("setup")
  assert.equal(await status.inputValue(), "setup")
  assert.equal(await sort.inputValue(), "students")
  await button(main, "Manage " + school.name).press("Enter")
  const createUser = page.getByRole("menuitem", { name: "Create user", exact: true })
  const userUrl = new URL(await createUser.getAttribute("href"), base)
  assert.equal(userUrl.pathname, "/admin/users/new")
  assert.equal(userUrl.searchParams.get("organizationId"), school.id)
  await page.keyboard.press("Escape")
  await createUser.waitFor({ state: "hidden" })
  await open.press("Enter")
  await mode.waitFor()
  assert.equal(new URL(page.url()).pathname, "/admin")
  assert.equal(await picker(page).inputValue(), school.id)
  await main.getByRole("heading", { name: "School attendance today", exact: true }).waitFor()
  await attendancePeriods(main)
  await layouts(page, "Selected school")
  const issue = main.getByRole("link", { name: /^Years without terms/ })
  const target = new URL(await issue.getAttribute("href"), base)
  assert.equal(target.searchParams.get("organizationId"), school.id)
  assert.equal(target.searchParams.get("review"), "setup")
  await issue.click()
  await page.waitForURL("**/admin/academic-calendar?**")
  await main.locator("#year-" + year.id).waitFor()
  await visit(page, "/admin")
  await mode.waitFor()
  await button(main, "All schools").click()
  await search.waitFor()
  await mode.waitFor({ state: "hidden" })
  assert.equal(await picker(page).inputValue(), "")

  const schoolAdmin = await signIn("school.admin")
  await schoolAdmin.getByRole("heading", { name: "School records", exact: true }).waitFor()
  assert.equal(await operations(schoolAdmin).count(), 0)
  assert.equal(await picker(schoolAdmin).count(), 0)
  assert.equal(await searchBox(schoolAdmin).count(), 0)
  assert.equal(await schoolAdmin.locator("select[name=mode]").count(), 0)
  assert.equal(await schoolAdmin.getByText(school.name, { exact: true }).count(), 0)
  assert.deepEqual(errors, [])
  console.log("Super overview checks passed for 320, 375, 768, 1440 and 2560px and school admin separation.")
} finally {
  await browser.close()
  await prisma.$disconnect()
}
