import type { OverviewSchool } from "./overview-data"

export function overviewLinks(schoolId?: string) {
  function href(path: string, options: Record<string, string> = {}) {
    const query = new URLSearchParams(options)
    if (schoolId) query.set("organizationId", schoolId)
    return "/admin/" + path + (query.size ? "?" + query : "")
  }

  return {
    users: href("users"),
    active: (role: string) => href("users", { role, status: "current" }),
    createUser: href("users/new"),
    createClass: href("classes/new"),
    classes: (filter = "classes") => href("classes", { filter }),
    calendar: href("academic-calendar"),
    setup: href("academic-calendar", { review: "setup" }),
    settings: href("organizations"),
    files: href("files"),
    campuses: href("campuses"),
    deleteUsers: href("users") + "#deletions",
    deleteResources: href("classes") + "#deletions",
  }
}

export function schoolStatus(school: OverviewSchool) {
  if (!school.isActive) return "inactive"
  if (!school.classes || !school.years || school.missingYears) return "setup"
  if (school.missingInstructors || school.missingTerms || school.missingStudents) return "review"
  return "ready"
}
