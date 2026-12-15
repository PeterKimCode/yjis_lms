// Persist only a small allowlist of navigation keys. Never persist a search,
// display name, activity title, student number, email, or arbitrary URL.
export const favoriteCount = 10
export const recentCount = 6

const menu = /^\/(?:admin(?:\/(?:classes(?:\/new)?|users(?:\/new)?|boards|files|attendance\/today|audit-logs|organizations|campuses|departments|academic-calendar|grade-levels|homerooms|policies|grades-documents|enrollment-requests|login-notices))?|instructor|student(?:\/(?:school-attendance|catalog))?|parent|messages|notifications)$/
const detail = /^\/(?:(?:admin|student|instructor)\/classes|admin\/users|parent\/students\/c[a-z0-9]{20,30}\/classes)\/c[a-z0-9]{20,30}$/

export function shortcutKey(href: string) {
  if (!/^\/[a-z]/.test(href) || href.includes("\\")) return ""
  const { pathname, searchParams, hash } = new URL(href, "https://lms.invalid")
  if (pathname === "/student/tasks") {
    const kind = searchParams.get("kind")
    return kind === "assignments" || kind === "quizzes" ? pathname + "?kind=" + kind : ""
  }
  if (/^\/parent\/students\/c[a-z0-9]{20,30}$/.test(pathname)) return "/parent?student=" + pathname.split("/")[3]
  if (pathname === "/parent" && /^c[a-z0-9]{20,30}$/.test(searchParams.get("student") ?? "")) {
    return pathname + "?student=" + searchParams.get("student")
  }
  if (pathname === "/parent" && hash === "#family") return pathname + hash
  if (pathname === "/student" && hash === "#grade-documents") return pathname + hash
  if ((pathname === "/student" || pathname === "/instructor") && hash === "#classes") return pathname + hash
  return menu.test(pathname) || detail.test(pathname) ? pathname : ""
}

export function shortcutIds(keys: string[]) {
  const classes: string[] = [], people: string[] = []
  for (const key of keys) {
    const path = shortcutKey(key)
    if (detail.test(path)) {
      const id = path.substring(path.lastIndexOf("/") + 1)
      if (path.startsWith("/admin/users/")) people.push(id)
      else classes.push(id)
    } else if (path.startsWith("/parent?student=")) people.push(path.substring("/parent?student=".length))
  }
  return { classes, people }
}
