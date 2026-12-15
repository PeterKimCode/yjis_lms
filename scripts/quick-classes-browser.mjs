// Run only against a disposable seed. This creates real records in the local test DB.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { randomUUID } from "node:crypto"

const { chromium } = createRequire(import.meta.url)("playwright")
const base = "http://127.0.0.1:3384"
assert.equal(process.env.LMS_TEST_ORIGIN, base, "Start a disposable local LMS on port 3384")
const db = new URL(process.env.DATABASE_URL)
assert.equal(db.hostname, "127.0.0.1")
assert.equal(db.pathname, "/classes_demo")
const password = readFileSync("prisma/seed.ts", "utf8").match(/const demoPassword = "([^"]+)"/)?.[1]
assert(password)
const run = randomUUID().slice(0, 8)
const title = `상담심리학 ${run}`
const login = `qa-${run}@demo.local`
const browser = await chromium.launch({ channel: "chrome" })
const button = (page, name) => page.getByRole("button", { name, exact: true }).first()
const main = page => page.locator("main").last()
const visit = (page, path) => page.goto(base + path, { waitUntil: "networkidle" })
const errors = []

async function signIn(id, width) {
  const page = await browser.newPage({ viewport: { width, height: 860 } })
  page.setDefaultTimeout(10000)
  page.on("pageerror", error => errors.push(error.message))
  await page.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort())
  await visit(page, "/login")
  await page.fill("#email", id)
  await page.fill("#password", password)
  await button(page, "Log in").click()
  await page.waitForURL(/\/(admin|student|instructor)(\/|\?|$)/)
  return page
}

async function checkWidths(page) {
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 860 })
    await page.evaluate(() => document.fonts.ready)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow at ${width} on ${page.url()}`)
  }
}

try {
  const admin = await signIn("super.admin@demo.local", 1440)
  await visit(admin, "/admin/classes/new")
  await admin.selectOption("#site", { label: "Demo Campus" })
  await admin.fill("#department", `상담학과 ${run}`)
  await admin.fill("#subject", title)
  await admin.selectOption("#teacher", { label: "Demo Instructor" })
  if (!await admin.inputValue("#term")) await admin.selectOption("#term", { index: 1 })
  await button(admin, "Class options").click()
  await admin.fill("#capacity", "2")
  await button(admin, "Apply").click()
  await checkWidths(admin)
  await button(admin, "Create class").click()
  await admin.waitForURL("**/admin/classes?created=*")
  await main(admin).getByText(`${title} (A)`, { exact: true }).waitFor()

  const school = await signIn("school.admin@demo.local", 375)
  await visit(school, "/admin/classes")
  await school.getByRole("searchbox").fill(run)
  await checkWidths(school)
  await main(school).getByRole("link", { name: /Enroll students for/ }).click()
  const select = school.getByRole("switch", { name: /Select Demo Student/ })
  await select.press("Space")
  await checkWidths(school)
  await button(school, "Enroll 1 student").click()
  await school.keyboard.press("Escape")
  assert(await select.isChecked())
  await button(school, "Enroll 1 student").click()
  await button(school, "Confirm enrollment").click()
  await button(school, "Enrolled (1)").waitFor()
  await button(school, "Available students").click()
  await main(school).getByRole("link", { name: "New student" }).click()
  await school.locator("#student-name").fill(`연습 학생 ${run}`)
  await checkWidths(school)
  await school.fill("#login", "student@demo.local")
  await school.fill("#password", password)
  await button(school, "Create & enroll").click()
  await school.locator("#invalid").waitFor()
  assert.equal(await school.inputValue("#student-name"), `연습 학생 ${run}`)
  await school.fill("#login", login)
  await button(school, "Create & enroll").click()
  await button(school, "Enrolled (2)").waitFor()
  await main(school).getByRole("link", { name: "Classes", exact: true }).click()
  await school.waitForURL(/\/admin\/classes\?/)
  assert.equal(await school.getByRole("searchbox").inputValue(), run)
  await main(school).getByText("View roster", { exact: false }).first().waitFor()
  await visit(school, "/admin/classes/new")
  assert.equal(await school.locator("#subject").count(), 0)

  for (const [id, role] of [[login, "student"], ["instructor@demo.local", "instructor"]]) {
    const page = await signIn(id, 375)
    await visit(page, `/${role}/classes`)
    assert((await main(page).innerText()).includes(title), role)
  }
  assert.deepEqual(errors, [])
  console.log("Class creation, student enrollment, account creation and both class lists passed.")
} finally {
  await browser.close()
}
