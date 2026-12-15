import "server-only"

import { getPrismaClient } from "@/lib/prisma"
import { getUserWhereForAdmin } from "@/modules/admin/access"
import { sectionUrl } from "./rules"
import { linkedChildren, type WorkspaceScope } from "./scope"
import type { WorkspaceHit } from "./types"

const take = 12
const orderBy = [{ name: "asc" }, { id: "asc" }] as const
function contains(text: string) {
  return { contains: text.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const }
}

export async function findClasses(scope: WorkspaceScope, query: string | string[]): Promise<WorkspaceHit[]> {
  const text = contains(typeof query === "string" ? query : "")
  const rows = await getPrismaClient().classSection.findMany({
    where: {
      AND: [scope.classes, Array.isArray(query) ? { id: { in: query } } : { OR: [
        { name: text }, { sectionCode: text }, { course: { title: text } }, { course: { code: text } },
      ] }],
    },
    select: {
      id: true, name: true, organization: { select: { name: true } }, campus: { select: { name: true } },
      term: { select: { name: true } }, ...linkedChildren(scope),
    },
    orderBy: [...orderBy], take: Array.isArray(query) ? query.length : take,
  })
  return rows.flatMap(row => {
    const children = scope.home === "/parent" ? (row.enrollments ?? []).map(link => link.student) : [undefined]
    return children.map(child => ({
      kind: "class" as const, title: row.name,
      subtitle: [child?.name, row.organization.name, row.campus?.name, row.term?.name].filter(Boolean).join(" / "),
      href: sectionUrl(scope.home, row.id, child?.id),
    }))
  })
}

export async function findPeople(scope: WorkspaceScope, query: string | string[]): Promise<WorkspaceHit[]> {
  const db = getPrismaClient()
  const name = contains(typeof query === "string" ? query : "")
  const limit = Array.isArray(query) ? query.length : take
  const { user, home, organizationId, classes } = scope
  if (home === "/admin") {
    const rows = await db.user.findMany({
      where: {
        AND: [getUserWhereForAdmin(user), {
          organization: { isActive: true }, ...(organizationId && { organizationId }),
          ...(Array.isArray(query) ? { id: { in: query } } : {
            OR: [{ name }, { email: name }, { studentProfile: { studentNumber: name } }],
          }),
        }],
      },
      select: { id: true, name: true, email: true, organization: { select: { name: true } } },
      orderBy: [...orderBy], take: limit,
    })
    return rows.map(row => ({
      kind: "person", title: row.name, subtitle: [row.organization.name, row.email].filter(Boolean).join(" / "),
      href: "/admin/users/" + encodeURIComponent(row.id) + (organizationId ? "?organizationId=" + encodeURIComponent(organizationId) : ""),
    }))
  }
  if (home === "/parent") {
    const children = await db.user.findMany({
      where: { ...(Array.isArray(query) ? { id: { in: query } } : { name }), isActive: true,
        studentParentRelations: { some: { parentId: user.id } } },
      select: { id: true, name: true }, orderBy: [...orderBy], take: limit,
    })
    return children.map(child => ({
      kind: "person", title: child.name, subtitle: "", href: "/parent?student=" + encodeURIComponent(child.id),
    }))
  }
  if (Array.isArray(query)) return []
  // Roster relationships grant access to a class, never a general user directory.
  const classSection = { select: { id: true, name: true } } as const
  if (home === "/instructor") {
    const rows = await db.enrollment.findMany({
      where: { classSection: classes, status: "ENROLLED", student: { isActive: true, name } },
      select: { student: { select: { name: true } }, classSection },
      orderBy: [{ student: { name: "asc" } }, { id: "asc" }], take,
    })
    return rows.map(row => ({
      kind: "person", title: row.student.name, subtitle: row.classSection.name,
      href: sectionUrl(home, row.classSection.id),
    }))
  }
  const rows = await db.classSectionInstructor.findMany({
    where: { classSection: classes, instructor: { isActive: true, name } },
    select: { instructor: { select: { name: true } }, classSection },
    orderBy: [{ instructor: { name: "asc" } }, { id: "asc" }], take,
  })
  return rows.map(row => ({
    kind: "person", title: row.instructor.name, subtitle: row.classSection.name,
    href: sectionUrl(home, row.classSection.id),
  }))
}
