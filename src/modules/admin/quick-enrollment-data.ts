import "server-only"

import type { Prisma } from "@prisma/client"
import { schoolFilter } from "@/lib/school-workspace"
import { getPrismaClient } from "@/lib/prisma"
import { requireAnyRole } from "@/modules/auth/permissions"
import { canReview, reviewScope } from "@/modules/catalog/rules"
import {
  getCampusWhereForAdmin, getGradeLevelWhereForAdmin, getHomeroomWhereForAdmin,
  getOrganizationWhereForAdmin, isSuperAdmin, requireAdmin,
} from "./access"
import { canAccessAdminScope } from "./scope-rules"
import { matchesInstructorCampus } from "./instructor-scope"
import { getSelectableUserRoles } from "./role-options"
import type {
  QuickClass,
  QuickEnrollmentData,
  QuickEnrollmentFilters,
  QuickSchool,
  UserCreationOptions,
} from "./quick-enrollment-types"

type Admin = Awaited<ReturnType<typeof requireAnyRole>>
type Section = Pick<QuickClass, "id" | "organizationId" | "campusId">

async function getCreationSchools(admin: Admin): Promise<QuickSchool[]> {
  const schools = await getPrismaClient().organization.findMany({
    where: { ...getOrganizationWhereForAdmin(admin), isActive: true },
    select: {
      id: true, name: true,
      campuses: {
        where: { ...getCampusWhereForAdmin(admin), isActive: true },
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  })
  return schools.map(school => ({
    ...school,
    allowSchoolWide: canAccessAdminScope(admin.roleAssignments, { organizationId: school.id, campusId: null }),
  })).filter(school => school.allowSchoolWide || school.campuses.length)
}

const teacherRoles = { in: ["INSTRUCTOR", "HOMEROOM_TEACHER"] } satisfies Prisma.EnumUserRoleFilter

export function getQuickClassWhere(admin: Admin): Prisma.ClassSectionWhereInput {
  const now = new Date()
  return {
    AND: [
      reviewScope(admin.roleAssignments),
      { OR: [{ campusId: null }, { campus: { isActive: true } }] },
      { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    ],
    organization: { isActive: true },
    instructors: { some: { instructor: {
      isActive: true,
      roleAssignments: { some: {
        role: teacherRoles,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      } },
    } } },
  }
}

// Load the assignment scopes with the directory rows, including for the
// post-lock check. A historical assignment alone does not authorize teaching.
export const quickInstructors = {
  where: { instructor: { isActive: true } },
  select: {
    organizationId: true,
    instructor: {
      select: {
        name: true, organizationId: true, isActive: true,
        instructorProfile: { select: { organizationId: true, campusId: true } },
        roleAssignments: {
          where: { role: teacherRoles },
          select: { organizationId: true, campusId: true, startsAt: true, endsAt: true },
        },
      },
    },
  },
  orderBy: [{ isPrimary: "desc" }, { id: "asc" }],
} satisfies Prisma.ClassSection$instructorsArgs

type TeachingSection = Prisma.ClassSectionGetPayload<{
  select: { campusId: true; organizationId: true; instructors: typeof quickInstructors }
}>

function eligibleInstructors({ organizationId, campusId, instructors }: TeachingSection) {
  const now = new Date()
  return instructors.filter(({ instructor, organizationId: assignedSchool }) => {
    if (assignedSchool !== organizationId || instructor.organizationId !== organizationId) return false
    const profile = instructor.instructorProfile
    return instructor.roleAssignments.some(role =>
      role.organizationId === organizationId &&
      (!role.startsAt || role.startsAt <= now) && (!role.endsAt || role.endsAt > now) &&
      matchesInstructorCampus({ organizationId, campusId }, role.campusId, profile)
    )
  })
}

export function hasQuickInstructor(section: TeachingSection) {
  return eligibleInstructors(section).length > 0
}

export const quickClassSelect = {
  id: true, name: true, sectionCode: true, organizationId: true, campusId: true, capacity: true,
  organization: { select: { name: true } },
  course: { select: { department: { select: { name: true } } } },
  campus: { select: { name: true } },
  academicYear: { select: { name: true } },
  term: { select: { name: true } },
  instructors: quickInstructors,
  _count: { select: { enrollments: { where: { status: "ENROLLED" } } } },
} satisfies Prisma.ClassSectionSelect

export function toQuickClass(row: Prisma.ClassSectionGetPayload<{ select: typeof quickClassSelect }>): QuickClass {
  return {
    id: row.id,
    name: row.sectionCode && !row.name.endsWith(`(${row.sectionCode})`)
      ? `${row.name} (${row.sectionCode})` : row.name,
    organizationId: row.organizationId,
    organizationName: row.organization.name,
    campusId: row.campusId,
    campusName: row.campus?.name ?? "Organization-wide",
    department: row.course.department?.name,
    term: [row.academicYear.name, row.term?.name].filter(Boolean).join(" · "),
    instructor: eligibleInstructors(row).map(item => item.instructor.name).join(", "),
    capacity: row.capacity,
    enrolled: row._count.enrollments,
  }
}

export function availableStudentWhere(section: Section): Prisma.UserWhereInput {
  const { organizationId, campusId } = section
  const now = new Date()
  return {
    organizationId,
    isActive: true,
    roleAssignments: {
      some: {
        organizationId,
        role: "STUDENT",
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ...(campusId ? [{ OR: [
            { campusId },
            { campusId: null, user: { studentProfile: { is: { campusId, organizationId } } } },
          ] }] : []),
        ],
      },
      none: { role: "SUPER_ADMIN" },
    },
    // Keep academic history intact and leave pending requests to the approval flow.
    enrollments: { none: { classSectionId: section.id } },
    enrollmentRequests: { none: { classSectionId: section.id, status: "PENDING" } },
  }
}

export async function getQuickEnrollment(
  sectionId: string,
  filters: QuickEnrollmentFilters = {},
): Promise<QuickEnrollmentData | null> {
  const admin = await requireAnyRole(["SUPER_ADMIN", "SCHOOL_ADMIN"])
  const db = getPrismaClient()
  const section = await db.classSection.findFirst({
    where: { id: sectionId, ...getQuickClassWhere(admin) },
    select: quickClassSelect,
  })
  if (!section || !hasQuickInstructor(section)) return null

  const q = filters.q?.trim().slice(0, 200)
  const search = { contains: q, mode: "insensitive" } as const
  const enrolled = filters.tab === "enrolled"
  const { organizationId, campusId } = section
  const limitedToCampus = enrolled && campusId && !canReview(admin.roleAssignments, { organizationId, campusId: null })
  const identityScope: Prisma.UserWhereInput = {
    organizationId,
    ...(limitedToCampus ? { OR: [
      { roleAssignments: { some: { role: "STUDENT", organizationId, campusId } } },
      { studentProfile: { is: { organizationId, campusId } } },
    ] } : {}),
  }
  const where: Prisma.UserWhereInput = {
    ...(enrolled
      ? { enrollments: { some: { classSectionId: section.id, status: "ENROLLED" } } }
      : availableStudentWhere(section)),
    ...(q ? { OR: [
      { name: search },
      { ...identityScope, email: search },
      { ...identityScope, studentProfile: { is: { studentNumber: search } } },
    ] } : {}),
  }
  const pageSize = 25
  const total = await db.user.count({ where })
  const requested = filters.page && Number.isSafeInteger(filters.page) ? filters.page : 1
  const page = Math.max(1, Math.min(requested, Math.ceil(total / pageSize)))
  const rows = {
    where, skip: (page - 1) * pageSize, take: pageSize,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  } satisfies Prisma.UserFindManyArgs
  const fields = { id: true, name: true, email: true, studentProfile: { select: { studentNumber: true } } } as const
  // A class roster can include a student from a different school or campus.
  // Only fetch identifying account details within this administrator's scope.
  const members = enrolled ? await db.user.findMany({
    ...rows, select: { id: true, name: true },
  }) : null
  const accounts = members ? await db.user.findMany({
    where: { ...identityScope, id: { in: members.map(student => student.id) } },
    select: fields,
  }) : await db.user.findMany({ ...rows, select: fields })
  const byId = new Map(accounts.map(student => [student.id, student]))
  return {
    canReviewOtherStudents: isSuperAdmin(admin),
    section: toQuickClass(section), page, pageSize, total,
    students: (members ?? accounts).map(({ id, name }) => {
      const account = byId.get(id)
      return {
        id, name, loginId: account ? account.email ?? "" : "External student",
        studentNumber: account?.studentProfile?.studentNumber ?? null,
      }
    }),
  }
}

export async function getUserCreationOptions(source: "users" | "classes", sectionId?: string): Promise<UserCreationOptions | null> {
  const admin = await requireAdmin()
  // Scope the class shortcut only to school administrators, including for multi-role accounts.
  const reviewers = admin.roleAssignments.filter(a => a.role === "SCHOOL_ADMIN" || a.role === "SUPER_ADMIN")
  const canEnroll = reviewers.length > 0
  if (source === "classes" && !canEnroll) return null
  const scope = source === "classes" ? { ...admin, roleAssignments: reviewers } : admin
  const db = getPrismaClient()
  const placement = {
    id: true, name: true, organizationId: true, campusId: true,
    campus: { select: { name: true } }, academicYear: { select: { name: true } },
  } as const
  const [schools, grades, homerooms, rows] = await Promise.all([
    getCreationSchools(scope),
    db.gradeLevel.findMany({
      where: getGradeLevelWhereForAdmin(scope), select: placement, orderBy: [{ sequence: "asc" }, { name: "asc" }],
    }),
    db.homeroom.findMany({
      where: getHomeroomWhereForAdmin(scope), select: { ...placement, gradeLevelId: true }, orderBy: { name: "asc" },
    }),
    canEnroll ? db.classSection.findMany({
      where: { ...getQuickClassWhere(admin), id: sectionId },
      select: quickClassSelect,
      orderBy: [{ name: "asc" }, { createdAt: "desc" }, { id: "asc" }],
    }) : [],
  ])
  const roles: UserCreationOptions["roles"] = source === "classes" ? ["STUDENT"]
    : getSelectableUserRoles({ canManageAdminRoles: isSuperAdmin(admin) })
  const common = { grades, homerooms, roles, canEnroll }
  if (sectionId !== undefined) {
    if (!rows.length || !hasQuickInstructor(rows[0])) return null
    const section = toQuickClass(rows[0])
    return { ...common, section, classes: [], schools: schools.filter(s => s.id === section.organizationId) }
  }
  const focus = await schoolFilter()
  const inSchool = (row: { organizationId: string }) => !focus || row.organizationId === focus
  return {
    ...common, section: null,
    grades: grades.filter(inSchool), homerooms: homerooms.filter(inSchool),
    classes: rows.filter(inSchool).filter(hasQuickInstructor).map(toQuickClass),
    schools: schools.filter(s => !focus || s.id === focus),
  }
}
