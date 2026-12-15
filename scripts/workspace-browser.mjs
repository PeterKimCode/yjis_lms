// Run only with the local, disposable demo database. Never send browser requests off this origin.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { mkdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@prisma/client"

const base = "http://127.0.0.1:3384"
assert.equal(process.env.LMS_TEST_ORIGIN, base)
const db = new URL(process.env.DATABASE_URL)
assert.equal(db.protocol, "postgresql:")
assert.equal(db.host, "127.0.0.1:15489")
assert.equal(db.pathname, "/classes_demo")
assert.equal(db.search, "")
const password = readFileSync("prisma/seed.ts", "utf8").match(/const demoPassword = "([^"]+)"/)?.[1]
assert(password)
const { chromium } = createRequire(import.meta.url)("playwright")
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: db.href }) })
const browser = await chromium.launch({ channel: "chrome" })
mkdirSync("tmp", { recursive: true })
const errors = []
const visit = (page, path) => page.goto(base + path, { waitUntil: "networkidle" })
const button = (ctx, name) => ctx.getByRole("button", { name, exact: true })
const head = page => page.getByRole("navigation", {name:"Account navigation"})
const dialog = page => page.getByRole("dialog")
const student = await prisma.user.findFirstOrThrow({where:{email:"student@demo.local"}})
const organizationId = student.organizationId
const noteId = randomUUID()
const staff = "academic-" + randomUUID()
let staffId
const policy = {organizationId, name:"Student workspace", campusId:null, classSectionId:null}
const previous = await prisma.academicPolicy.findFirst({where:policy,orderBy:{createdAt:"desc"}})

async function signIn(role) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(9000)
  page.on("pageerror", error => errors.push([role, page.url(), error.message]))
  await page.route("**/*", route => route.request().url().startsWith(base + "/") ? route.continue() : route.abort())
  await visit(page, "/login")
  await page.fill("#email", role + "@demo.local")
  await page.fill("#password", password)
  await button(page, "Log in").click()
  await page.waitForURL(url => ["/admin","/student","/parent","/instructor"].includes(url.pathname))
  await head(page).waitFor()
  await page.waitForLoadState("networkidle")
  return page
}
async function checkShell(page, label) {
  const issue = await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
    if (document.documentElement.scrollWidth > innerWidth) {
      return [...document.querySelectorAll("header *,main *")].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0,3).map(el=>el.outerHTML.slice(0,105)).join(" ") || "body overflow"
    }
    // Radix temporarily hides the workspace and locks scrolling while dialogs are open.
    if (document.querySelector('[role="dialog"][data-state="open"]')) return ""
    const box = selector => document.querySelector(selector).getBoundingClientRect()
    const sidebar = box(".workspace-sidebar")
    const header = box(".workspace-header")
    const footer = box(".site-footer")
    const content = box("#main-content > div > :is(main, section)")
    if (innerWidth >= 1024) {
      if (!sidebar.width || sidebar.left || sidebar.top || sidebar.bottom !== innerHeight) return "sidebar does not fill the left edge"
    } else if (sidebar.width || !box("#workspace-menu button").width) return "mobile menu unavailable"
    if ([header, footer, content].some(rect => Math.abs(rect.left - sidebar.right) > 1)) return "misaligned workspace edges"
    if (header.top || Math.abs(header.right - document.documentElement.clientWidth) > 1) return "header outside viewport"
    return ""
  })
  assert.equal(issue, "", label + " " + page.viewportSize().width + " " + issue)
}
async function widths(page, label) {
  for (const width of [1440, 1024, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 860 })
    await checkShell(page, label)
    await page.screenshot({path:"tmp/qa-" + label + width + ".png", fullPage:width===375 || width===1440})
  }
}
async function toggleSidebar(page) {
  const original = page.viewportSize()
  const sidebar = page.locator(".workspace-sidebar")
  await page.setViewportSize({ width: 1024, height: 700 })
  await checkShell(page, "expanded")
  const expandedWidth = (await sidebar.boundingBox()).width
  await button(sidebar, "Collapse sidebar").press("Enter")
  await button(sidebar, "Expand sidebar").waitFor()
  await checkShell(page, "collapsed")
  const compactWidth = (await sidebar.boundingBox()).width
  assert(compactWidth < expandedWidth)
  await page.reload({ waitUntil: "networkidle" })
  await button(sidebar, "Expand sidebar").waitFor()
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await checkShell(page, "collapsed after reload and scroll")
  assert.equal((await sidebar.boundingBox()).width, compactWidth)
  await button(sidebar, "Expand sidebar").press("Enter")
  await button(sidebar, "Collapse sidebar").waitFor()
  await checkShell(page, "expanded again")
  assert.equal((await sidebar.boundingBox()).width, expandedWidth)
  await page.evaluate(() => window.scrollTo(0, 0))
  for (const width of [768, 375]) {
    await page.setViewportSize({ width, height: 860 })
    const trigger = button(page, "Open sidebar menu")
    await trigger.press("Enter")
    await button(dialog(page), "Close menu").waitFor()
    await page.keyboard.press("Escape")
    await dialog(page).waitFor({ state: "hidden" })
    await page.waitForFunction(() => document.activeElement === document.querySelector("#workspace-menu button"))
  }
  await page.setViewportSize(original)
}
async function tools(page) {
  await button(head(page),"Search").press("Enter")
  const box = dialog(page).getByRole("searchbox")
  await box.fill("Introduction")
  await dialog(page).getByRole("link", {name:/Introduction/}).first().waitFor()
  await dialog(page).getByRole("button", {name:/Add favorite/}).first().click()
  await button(dialog(page),"Undo").click()
  await box.fill("")
  await page.keyboard.press("Escape")
  await button(head(page),"Calendar").click()
  await button(dialog(page),"Next month").click()
  await button(dialog(page),"Previous month").click()
  await widths(page,"calendar")
  await page.keyboard.press("Escape")
}
try {
  const admin = await signIn("super.admin")
  const picker = admin.getByLabel("Choose school", {exact:true})
  await button(head(admin), "Display settings").click()
  await button(dialog(admin), "Extra large").click()
  await admin.keyboard.press("Escape")
  await dialog(admin).waitFor({ state: "hidden" })
  await toggleSidebar(admin)
  await admin.setViewportSize({ width: 1024, height: 860 })
  await checkShell(admin, "large font school picker")
  assert.equal(await admin.evaluate(() => getComputedStyle(document.documentElement).fontSize), "20px")
  const bounds = await picker.boundingBox()
  assert(bounds.width >= 100 && bounds.x + bounds.width <= (await head(admin).boundingBox()).x)
  await button(head(admin), "Display settings").click()
  await button(dialog(admin), "Regular").click()
  await admin.keyboard.press("Escape")
  await dialog(admin).waitFor({ state: "hidden" })
  await widths(admin,"schools")
  await picker.selectOption(organizationId)
  await admin.locator("select[name=mode]").waitFor()
  await widths(admin,"chosen")
  await admin.selectOption("select[name=mode]","campus")
  await button(admin,"Save").click()
  await admin.waitForURL("**/admin?**viewSaved=1")
  await visit(admin,"/admin/users")
  assert.equal(await picker.inputValue(),organizationId)
  await visit(admin,"/admin/users/"+student.id)
  const panel = admin.getByRole("group",{name:"Student overview"})
  await panel.waitFor()
  for (const name of ["Attendance","Grades","Assignments","Documents","Messages","Classes"]) {
    await button(panel,name).click()
    assert.equal(await button(panel,name).getAttribute("aria-pressed"), "true")
  }
  await widths(admin,"profile")
  await visit(admin,"/admin/login-notices")
  await admin.getByText(/Show organization on login page/).first().waitFor()
  await visit(admin,"/admin/users")
  await picker.selectOption("")
  await admin.waitForFunction(() => document.querySelector("select[name=school]")?.value === "")
  await admin.waitForLoadState("networkidle")
  assert.equal(new URL(admin.url()).pathname,"/admin/users")
  await visit(admin,"/admin")
  await admin.waitForURL(base+"/admin")
  console.log("School preference, class records and student summary passed")

  const page = await signIn("student")
  await button(page,"Standard mode").waitFor()
  await widths(page,"simple")
  await button(page,"My grades").click()
  await dialog(page).getByRole("link").first().waitFor()
  await page.keyboard.press("Escape")
  await tools(page)
  await button(page,"Standard mode").click()
  await button(page,"Simple mode").waitFor()
  await page.reload({waitUntil:"networkidle"})
  await button(page,"Simple mode").click()
  await button(page,"Standard mode").waitFor()
  await button(head(page),"Display settings").click()
  await button(dialog(page),"Extra large").click()
  await dialog(page).getByRole("combobox").selectOption("ko")
  await page.locator("html[lang=ko]").waitFor()
  await page.reload({waitUntil:"networkidle"})
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize),"20px")
  await button(page,"일반 모드").waitFor()
  await toggleSidebar(page)
  await widths(page,"korean")
  await page.getByRole("link",{name:"시험 보기",exact:true}).click()
  await page.waitForURL("**/student/tasks?kind=quizzes")
  console.log("Simple mode, English and Korean labels, 20px type, keyboard, search, favorites and calendar passed")
  await prisma.notification.create({data:{id:noteId,organizationId,userId:student.id,type:"NEW_ASSIGNMENT",title:"QA assignment notification"}})
  await page.context().clearCookies({name:"lms-language"})
  await visit(page,"/notifications")
  await page.getByRole("link",{name:"Follow up",exact:true}).click()
  await page.locator('nav[aria-label="Notification sections"] a[aria-current="page"]').filter({hasText:"Follow up"}).waitFor()
  const action = name => page.locator('button[form="notification-archive"][name="'+name+'"][value="'+noteId+'"]')
  await action("archive").click()
  await button(page,"Undo").click({timeout:4000}).catch(async error => {
    console.log(await page.locator("main").innerText(),errors)
    throw error
  })
  await page.getByText("Notification restored.",{exact:true}).waitFor()
  await action("archive").waitFor()
  await widths(page,"notifications")
  console.log("Follow up, archive and undo passed")

  const school = await signIn("school.admin")
  assert.equal(await school.getByLabel("Choose school",{exact:true}).count(),0)
  await widths(school,"school")
  await visit(school,"/admin/login-notices")
  assert.equal(await school.getByText(/Show organization on login page/).count(),0)
  const section = await prisma.classSection.findFirstOrThrow({where:{organizationId,name:"Introduction to Learning - Section A"}})
  await visit(school,"/admin/classes/"+section.id+"/enroll")
  await button(school,"Bulk enrollment").click()
  await dialog(school).locator("textarea").waitFor()
  await widths(school,"enroll")
  await dialog(school).locator("textarea").fill("DEMO-STUDENT-001\nDEMO-STUDENT-001")
  await button(dialog(school),"Preview enrollment").click()
  await dialog(school).getByRole("heading",{name:"Review enrollment"}).waitFor()
  await school.keyboard.press("Escape")
  staffId=(await prisma.user.create({data:{name:"QA Staff",email:staff+"@demo.local",passwordHash:student.passwordHash,organizationId,
    roleAssignments:{create:{role:"ACADEMIC_STAFF",organizationId}}}})).id
  const academic = await signIn(staff)
  assert.equal(await academic.getByLabel("Choose school",{exact:true}).count(),0)
  await widths(academic,"academic")
  // With four metrics across, long titles must stay clear of both edit buttons.
  await academic.setViewportSize({ width: 1200, height: 900 })
  await academic.context().addCookies([{ name: "lms-size", value: "20", url: base }])
  await academic.reload({ waitUntil: "networkidle" })
  await button(academic, "Customize").press("Enter")
  const headers = academic.locator(".is-editing .bento-widget-header")
  await headers.first().waitFor()
  assert.equal(await academic.evaluate(() => getComputedStyle(document.documentElement).fontSize), "20px")
  const crowded = await headers.evaluateAll(rows => rows.flatMap(row => {
    const title = row.querySelector("h3")
    const range = document.createRange()
    range.selectNodeContents(title)
    const text = range.getBoundingClientRect()
    const overlaps = [...row.querySelectorAll(":scope > button")].some(button => {
      const control = button.getBoundingClientRect()
      return text.left < control.right && text.right > control.left &&
        text.top < control.bottom && text.bottom > control.top
    })
    return overlaps ? [title.textContent] : []
  }))
  assert.deepEqual(crowded, [], "Edit controls cover a widget title")
  await button(academic, "Done").click()
  for (const role of ["parent","instructor"]) await widths(await signIn(role),role)
  assert.deepEqual(errors,[])
  console.log("All six roles checked at 320, 375, 768, 1024, 1440px. Sidebar, drawer and large-font header passed.")
} finally {
  await browser.close()
  if (staffId) await prisma.user.delete({where:{id:staffId}})
  await prisma.notification.deleteMany({where:{id:noteId}})
  if (previous) await prisma.academicPolicy.update({where:{id:previous.id},data:{settings:previous.settings}})
  else await prisma.academicPolicy.deleteMany({where:policy})
  await prisma.$disconnect()
}
