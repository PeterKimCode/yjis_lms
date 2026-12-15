// Run against the same disposable local seed as quick-classes-browser.mjs.
// Checks navigation and local view preferences without sending messages or changing records.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"

const { chromium } = createRequire(import.meta.url)("playwright")
const base = "http://127.0.0.1:3384"
assert.equal(process.env.LMS_TEST_ORIGIN, base, "Start a disposable local LMS on port 3384")
const db = new URL(process.env.DATABASE_URL)
assert.equal(db.hostname, "127.0.0.1")
assert.equal(db.pathname, "/classes_demo")
const password = readFileSync("prisma/seed.ts", "utf8").match(/const demoPassword = "([^"]+)"/)?.[1]
assert(password)
const section = "Introduction to Learning - Section A"
const browser = await chromium.launch({ channel: "chrome" })
const errors = []
const visit = (page, path) => page.goto(base + path, { waitUntil: "networkidle" })
const main = page => page.locator("main").last()
const button = (scope, name) => scope.getByRole("button", { name, exact: true })
const link = (scope, name) => scope.getByRole("link", { name, exact: true })
const list = page => main(page).getByRole("region", { name: "Class list" })
const search = page => list(page).getByRole("searchbox", { name: "Search classes" })

async function signIn(role) {
  const page = await browser.newPage({ viewport: { width: 375, height: 860 } })
  page.setDefaultTimeout(15000)
  page.on("pageerror", error => errors.push(`${role} ${page.url()}: ${error.message}`))
  await page.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort())
  await visit(page, "/login")
  await page.fill("#email", role + "@demo.local")
  await page.fill("#password", password)
  await button(page, "Log in").click()
  await page.waitForURL(url => url.pathname === "/" + role)
  await main(page).getByRole("heading", { level: 1 }).waitFor()
  return page
}

async function checkWidths(page) {
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 860 })
    const overflow = await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      return document.documentElement.scrollWidth - innerWidth
    })
    assert(overflow <= 0, `Overflow by ${overflow}px at ${width} on ${page.url()}`)
  }
}

async function checkWidgetBounds(page, grid, widths) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 860 })
    const issue = await grid.evaluate(async root => {
      await document.fonts.ready
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      const bounds = root.getBoundingClientRect()
      const footer = document.querySelector("footer").getBoundingClientRect().top
      const items = [...root.querySelectorAll(".bento-widget")].map(el => el.getBoundingClientRect())
      if (document.documentElement.scrollWidth > innerWidth) return "page wider than viewport"
      if (items.some(item => item.left < bounds.left - 1 || item.right > bounds.right + 1)) return "widget clipped"
      if (items.some(item => item.bottom > footer + 1)) return "widget overlaps footer"
      if (items.some((a, i) => items.slice(i + 1).some(b =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1))) return "widgets overlap"
      return ""
    })
    assert.equal(issue, "", page.url() + " at " + width + "px " + issue)
  }
}

async function checkWidgets(page) {
  const grid = main(page).locator(".bento-container")
  const titles = grid.locator(".bento-widget-header > h3")
  await titles.first().waitFor()
  const initial = await titles.allTextContents()
  assert(initial.length >= 2)
  await checkWidgetBounds(page, grid, [1440, 320, 390, 768, 1024, 1440])
  // Switch directly to editing after a resize, before the next observer frame.
  await page.setViewportSize({ width: 320, height: 860 })
  await button(main(page), "Customize").press("Enter")
  await button(grid, "Move " + initial[0]).press("ArrowDown")
  await button(main(page), "Done").click()
  await page.reload({ waitUntil: "networkidle" })
  await main(page).locator('.bento-container[data-auto="false"]').waitFor()
  assert.equal(await titles.first().textContent(), initial[1])
  await checkWidgetBounds(page, grid, [320, 1200, 768, 320])
  assert.equal(await titles.first().textContent(), initial[1])
  await button(main(page), "Customize").click()
  await button(main(page), "Restore default layout").press("Enter")
  await button(main(page), "Done").click()
  await main(page).locator('.bento-container[data-auto="true"]').waitFor()
  assert.deepEqual(await titles.allTextContents(), initial)
  await page.setViewportSize({ width: 1440, height: 860 })
}

async function classDashboard(role) {
  const page = await signIn(role)
  const classLink = link(list(page), section)
  await classLink.waitFor()
  await checkWidths(page)
  assert.equal(await main(page).locator(`a[href="/${role}/classes"]`).count(), 0)
  await search(page).fill("No such demo class 90df75")
  await list(page).getByText("No matching classes.").waitFor()
  await button(list(page), "Clear search").press("Enter")
  assert.equal(await search(page).inputValue(), "")
  await search(page).fill("Learning Introduction")
  await classLink.waitFor()
  assert.equal(new URL(page.url()).searchParams.get("q"), "Learning Introduction")
  await button(main(page), "My widgets / Customize").click()
  await button(main(page), "Customize").waitFor()
  await page.reload({ waitUntil: "networkidle" })
  await button(main(page), "Show class list").waitFor()
  await checkWidgets(page)

  // Old bookmarks must override the widget preference without losing the search.
  await visit(page, `/${role}/classes?q=Introduction&source=test`)
  await page.waitForURL(url => url.pathname === "/" + role && url.hash === "#classes")
  assert.equal(new URL(page.url()).searchParams.get("source"), "test")
  await button(main(page), "My widgets / Customize").waitFor()
  assert.equal(await search(page).inputValue(), "Introduction")
  await classLink.waitFor()
  const path = await classLink.getAttribute("href")
  assert(path.startsWith(`/${role}/classes/`))
  if (role === "student") {
    assert.equal(await list(page).locator('a[href^="/instructor/"]').count(), 0)
    assert.equal(await link(list(page), "School attendance").getAttribute("href"), "/student/school-attendance")
    await button(main(page), "Request / view documents").click()
    await button(page.getByRole("dialog"), "Request transcript").waitFor()
    await page.keyboard.press("Escape")
    await page.getByRole("dialog").waitFor({ state: "hidden" })
  }

  const shortcuts = role === "instructor"
    ? [["Attendance", "attendance"], ["Assignments", "assignments"], ["Exams / Quiz", "quizzes"], ["Grades", "grades"]]
    : [["Class attendance", "attendance"]]
  for (const [label, destination] of shortcuts) {
    await list(page).getByRole("link", { name: new RegExp("^" + label + ": " + section) }).press("Enter")
    await page.waitForURL(url => url.pathname === path && (url.searchParams.get("view") ?? url.searchParams.get("tab")) === destination)
    const active = destination === "grades" || destination === "attendance" ? "Class navigation" : "Assessment sections"
    const tab = main(page).getByRole("navigation", { name: active }).locator('a[aria-current="page"]')
    await tab.waitFor()
    assert.equal(await tab.innerText(), label === "Class attendance" ? "Attendance" : label)
    await page.goBack()
    await classLink.waitFor()
    assert.equal(await search(page).inputValue(), "Introduction")
  }
  await visit(page, "/" + role)
  await button(main(page), "Show class list").click()
  await classLink.waitFor()
  if (role === "student") {
    await visit(page, "/student#grade-documents")
    await button(page.getByRole("dialog"), "Request transcript").waitFor()
    await page.keyboard.press("Escape")
  }
  console.log(role, "overview, responsive layout, search, widgets, bookmarks and class actions passed")
  await page.close()
}

async function familyDashboard() {
  const page = await signIn("parent")
  const chooser = main(page).getByRole("navigation", { name: "Choose student" })
  const child = link(chooser, "Demo Student")
  await child.waitFor()
  const path = await child.getAttribute("href")
  assert.match(path, /^\/parent\/students\/[^/]+$/)
  const id = path.split("/").pop()
  await main(page).locator("#classes").getByRole("link", { name: section, exact: true }).waitFor()
  await checkWidths(page)
  await checkWidgets(page)
  await child.press("Enter")
  await page.waitForURL(url => url.pathname === path)
  assert.equal(await child.getAttribute("aria-current"), "page")
  for (const anchor of ["classes", "exams", "documents", "contact-teacher", "attendance-history", "assignments"]) {
    await main(page).locator(`a[href="#${anchor}"]`).first().click()
    await page.waitForURL(url => url.hash === "#" + anchor)
    await main(page).locator("#" + anchor).waitFor()
  }
  assert.equal(await main(page).getByRole("button", { name: /Request (transcript|report card)/ }).count(), 0)
  await link(main(page).locator("#classes"), section).click()
  await page.waitForURL(url => url.pathname.startsWith(path + "/classes/"))
  await link(main(page), "Contact teacher").click()
  await page.waitForURL(url => url.pathname === path && url.searchParams.has("classId") && url.hash === "#contact-teacher")
  assert.match(await page.locator("#contact-teacher").innerText(), /Demo Instructor/)
  await visit(page, "/parent/students")
  await page.waitForURL(url => url.pathname === "/parent" && url.hash === "#family")
  await main(page).locator("#family").getByText("Guardian", { exact: true }).first().waitFor()
  await visit(page, "/parent?student=" + id)
  await child.waitFor()
  assert.equal(await child.getAttribute("aria-current"), "page")
  await visit(page, "/parent/students/qa-not-linked")
  assert.equal(await page.locator("#contact-teacher, #documents, #school-attendance").count(), 0)
  assert.match(await page.locator("body").innerText(), /404|could not be found/i)
  console.log("Parent overview, responsive layout, student selection, class, contact, documents, legacy links and scope passed")
  await page.close()
}

try {
  await familyDashboard()
  await classDashboard("student")
  await classDashboard("instructor")
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
