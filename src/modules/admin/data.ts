import "server-only"

import { schoolFilter } from "@/lib/school-workspace"
import { Prisma, UserRole } from "@prisma/client"

import { getPrismaClient } from "@/lib/prisma"
import { availableStudentWhere } from "./quick-enrollment-data"
import {
  getAcademicYearWhereForAdmin,
  getCampusWhereForAdmin,
  getClassSectionWhereForAdmin,
  getCourseWhereForAdmin,
  getDepartmentWhereForAdmin,
  getGradeLevelWhereForAdmin,
  getHomeroomWhereForAdmin,
  getOrganizationWhereForAdmin,
  getTermWhereForAdmin,
  getUserWhereForAdmin,
  isSuperAdmin,
  requireAdmin,
} from "@/modules/admin/access"

// A school preference narrows lists and creation forms. A bookmarked record
// may belong to another school, so its editor must keep all authorized values.
type AdminDataContext = "list" | "detail"

export async function getAdminData(context: AdminDataContext = "list") {
  const user = await requireAdmin()
  const prisma = getPrismaClient()
  const isSuperAdmin = user.roleAssignments.some(
    (assignment) => assignment.role === UserRole.SUPER_ADMIN
  )

  const focus = isSuperAdmin && context === "list" ? await schoolFilter() : undefined
  const organizations = await prisma.organization.findMany({
    where: focus ? {id:focus} : getOrganizationWhereForAdmin(user),
    orderBy: { name: "asc" },
  })
  const organizationLogos = organizations.length
    ? await prisma.$queryRaw<Array<{ id: string; logoFileAssetId: string | null }>>`
        SELECT "id", "logoFileAssetId"
        FROM "Organization"
        WHERE "id" IN (${Prisma.join(organizations.map((organization) => organization.id))})
      `
    : []
  const logoByOrganizationId = new Map(
    organizationLogos.map((row) => [row.id, row.logoFileAssetId])
  )

  const campuses = await prisma.campus.findMany({
    where: focus ? {organizationId:focus} : getCampusWhereForAdmin(user),
    include: { organization: true },
    orderBy: [{ organization: { name: "asc" } }, { name: "asc" }],
  })

  return {
    user,
    isSuperAdmin,
    focus,
    organizations: organizations.map((organization) => ({
      ...organization,
      logoFileAsset: logoByOrganizationId.get(organization.id)
        ? { id: logoByOrganizationId.get(organization.id) as string }
        : null,
    })),
    campuses,
    organizationOptions: organizations.map((organization) => ({
      id: organization.id,
      label: organization.name,
    })),
    campusOptions: campuses.map((campus) => ({
      id: campus.id,
      label: `${campus.name} (${campus.organization.name})`,
      organizationId: campus.organizationId,
    })),
  }
}

export async function getAcademicSetupOptions(forClassId?: string, context: AdminDataContext = "list") {
  const admin = await getAdminData(forClassId ? "detail" : context)
  const prisma = getPrismaClient()

  const [
    academicYears,
    terms,
    gradeLevels,
    homerooms,
    departments,
    courses,
    classSections,
    users,
  ] = await Promise.all([
      prisma.academicYear.findMany({
        where: admin.focus ? { organizationId: admin.focus } : getAcademicYearWhereForAdmin(admin.user),
        include: { campus: true, organization: true },
        orderBy: { startsAt: "desc" },
      }),
      prisma.term.findMany({
        where: admin.focus ? { organizationId: admin.focus } : getTermWhereForAdmin(admin.user),
        include: { campus: true, organization: true },
        orderBy: [{ startsAt: "desc" }, { sequence: "asc" }],
      }),
      prisma.gradeLevel.findMany({
        where: admin.focus ? { organizationId: admin.focus } : getGradeLevelWhereForAdmin(admin.user),
        include: { campus: true, organization: true },
        orderBy: [{ sequence: "asc" }, { name: "asc" }],
      }),
      prisma.homeroom.findMany({
        where: admin.focus ? { organizationId: admin.focus } : getHomeroomWhereForAdmin(admin.user),
        include: {
          campus: true,
          organization: true,
          gradeLevel: true,
          teacher: true,
          studentProfiles: {
            include: {
              user: true,
            },
            orderBy: { createdAt: "asc" },
          },
          _count: {
            select: { studentProfiles: true },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.department.findMany({
        where: admin.focus ? { organizationId: admin.focus } : getDepartmentWhereForAdmin(admin.user),
        include: { campus: true, organization: true },
        orderBy: { name: "asc" },
      }),
      prisma.course.findMany({
        where: admin.focus ? { organizationId: admin.focus } : getCourseWhereForAdmin(admin.user),
        include: { campus: true, organization: true },
        orderBy: { title: "asc" },
      }),
      prisma.classSection.findMany({
        where: admin.focus ? { organizationId: admin.focus } : getClassSectionWhereForAdmin(admin.user),
        include: {
          campus: true,
          organization: true,
          course: true,
          term: true,
          enrollmentRequests: {
            where: { classSectionId: forClassId ?? "", status: "APPROVED", reviewedAt: { not: null } },
            select: { studentId: true, reviewedAt: true },
          },
          instructors: {
            include: {
              instructor: true,
            },
            orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
          },
          enrollments: {
            include: {
              student: {
                include: {
                  studentProfile: {
                    include: {
                      currentGradeLevel: true,
                      homeroom: true,
                    },
                  },
                },
              },
            },
            orderBy: { enrolledAt: "asc" },
          },
          _count: {
            select: { enrollments: true },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.user.findMany({
        where: {
          isActive: true,
          ...getUserWhereForAdmin(admin.user),
          ...(admin.focus ? { organizationId: admin.focus } : {}),
        },
        include: {
          roleAssignments: true,
          instructorProfile: true,
          studentProfile: {
            include: {
              currentGradeLevel: true,
              homeroom: true,
            },
          },
        },
        orderBy: { name: "asc" },
      }),
    ])

  const target = forClassId ? classSections.find(section => section.id === forClassId) : null
  const inTeachingScope = (scope: { organizationId: string; campusId: string | null }) =>
    !target || (scope.organizationId === target.organizationId && (!target.campusId || scope.campusId === target.campusId))
  const teachingRoles: UserRole[] = [UserRole.INSTRUCTOR, UserRole.HOMEROOM_TEACHER, UserRole.ACADEMIC_STAFF]

  return {
    ...admin,
    academicYears,
    terms,
    gradeLevels,
    homerooms,
    departments,
    courses,
    classSections,
    userOptions: users.map((user) => ({
      id: user.id,
      label: `${user.name}${user.email ? ` (${user.email})` : ""}`,
      organizationId: user.organizationId,
    })),
    instructorOptions: users
      .flatMap((user) => {
        const profile = user.instructorProfile && inTeachingScope(user.instructorProfile) ? user.instructorProfile : null
        const roleScope = user.roleAssignments.find((assignment) =>
          teachingRoles.includes(assignment.role) && inTeachingScope(assignment)
        )
        if (!profile && !roleScope) return []

        return {
          id: user.id,
          label: `${user.name}${user.email ? ` (${user.email})` : ""}`,
          organizationId:
            profile?.organizationId ??
            roleScope?.organizationId ??
            user.organizationId,
          campusId: profile?.campusId ?? roleScope?.campusId ?? null,
        }
      }),
    studentOptions: users
      .filter((user) =>
        user.roleAssignments.some(
          (assignment) => assignment.role === UserRole.STUDENT
        )
      )
      .map((user) => {
        const roleScope = user.roleAssignments.find(
          (assignment) => assignment.role === UserRole.STUDENT
        )

        return {
          id: user.id,
          label: `${user.name}${user.email ? ` (${user.email})` : ""}${
            user.studentProfile?.homeroom
              ? ` - ${user.studentProfile.homeroom.name}`
              : ""
          }`,
          organizationId:
            user.studentProfile?.organizationId ??
            roleScope?.organizationId ??
            user.organizationId,
          campusId: user.studentProfile?.campusId ?? roleScope?.campusId ?? null,
        }
      }),
    parentOptions: users
      .filter((user) =>
        user.roleAssignments.some(
          (assignment) => assignment.role === UserRole.PARENT
        )
      )
      .map((user) => ({
        id: user.id,
        label: `${user.name}${user.email ? ` (${user.email})` : ""}`,
        organizationId: user.organizationId,
      })),
    academicYearOptions: academicYears.map((year) => ({
      id: year.id,
      label: year.name,
      organizationId: year.organizationId,
      campusId: year.campusId,
    })),
    termOptions: terms.map((term) => ({
      id: term.id,
      label: term.name,
      organizationId: term.organizationId,
      campusId: term.campusId,
    })),
    gradeLevelOptions: gradeLevels.map((gradeLevel) => ({
      id: gradeLevel.id,
      label: gradeLevel.name,
      organizationId: gradeLevel.organizationId,
      campusId: gradeLevel.campusId,
    })),
    homeroomOptions: homerooms.map((homeroom) => ({
      id: homeroom.id,
      label: homeroom.name,
      organizationId: homeroom.organizationId,
      campusId: homeroom.campusId,
    })),
    departmentOptions: departments.map((department) => ({
      id: department.id,
      label: department.name,
      organizationId: department.organizationId,
      campusId: department.campusId,
    })),
    courseOptions: courses.map((course) => ({
      id: course.id,
      label: course.title,
      organizationId: course.organizationId,
      campusId: course.campusId,
    })),
  }
}

export async function getClassSectionDetailForAdmin(classSectionId: string) {
  const admin = await getAcademicSetupOptions(classSectionId)
  const classSection = admin.classSections.find(
    (section) => section.id === classSectionId
  )

  if (!classSection) return null

  // A campus class may reference a school-wide course and calendar. Keep
  // those exact values in the editor without opening up the school's catalog.
  const { course, term, academicYearId, organizationId } = classSection
  if (!course.campusId && course.organizationId === organizationId &&
      !admin.courses.some(c => c.id === course.id)) {
    admin.courses.push({ ...course, campus: null, organization: classSection.organization })
  }
  if (term && !term.campusId && term.organizationId === organizationId &&
      !admin.termOptions.some(t => t.id === term.id)) {
    admin.termOptions.push({ id: term.id, organizationId, label: term.name, campusId: null })
  }
  if (!admin.academicYears.some(y => y.id === academicYearId)) {
    const year = await getPrismaClient().academicYear.findFirst({
      where: { id: academicYearId, organizationId, campusId: null },
      include: { organization: true, campus: true },
    })
    if (year) {
      admin.academicYears.push(year)
      admin.academicYearOptions.push({ id: year.id, organizationId, label: year.name, campusId: null })
    }
  }
  // Include only the currently linked shared values in the editor. In particular
  // the homeroom enrollment picker must keep its original campus scope.
  const editor = { ...admin }
  const db = getPrismaClient()
  // Super admins see all schools in setup, but the roster is for this class only.
  const eligible = await db.user.findMany({
    where: { AND: [getUserWhereForAdmin(admin.user), availableStudentWhere(classSection)] },
    select: { id: true },
  })
  const eligibleIds = new Set(eligible.map(student => student.id))
  admin.studentOptions = admin.studentOptions.filter(student => eligibleIds.has(student.id))
  const belongsHere = (item: { organizationId: string; campusId: string | null }) =>
    item.organizationId === organizationId && (!classSection.campusId || item.campusId === classSection.campusId)
  admin.homeroomOptions = admin.homeroomOptions.filter(belongsHere)
  const { gradeLevelId, homeroomId } = classSection
  if (gradeLevelId && !admin.gradeLevelOptions.some(g => g.id === gradeLevelId)) {
    const grade = await db.gradeLevel.findFirst({
      where: { id: gradeLevelId, organizationId, campusId: null }, select: { id: true, name: true },
    })
    if (grade) editor.gradeLevelOptions = [...admin.gradeLevelOptions,
      { id: grade.id, label: grade.name, organizationId, campusId: null }]
  }
  if (homeroomId && !admin.homeroomOptions.some(h => h.id === homeroomId)) {
    const room = await db.homeroom.findFirst({
      where: { id: homeroomId, organizationId, campusId: null }, select: { id: true, name: true },
    })
    if (room) editor.homeroomOptions = [...admin.homeroomOptions,
      { id: room.id, label: room.name, organizationId, campusId: null }]
  }
  return { ...admin, classSection, editor }
}

export async function getHomeroomDetailForAdmin(homeroomId: string) {
  const admin = await getAcademicSetupOptions(undefined, "detail")
  const homeroom = admin.homerooms.find((item) => item.id === homeroomId)

  return homeroom ? { ...admin, homeroom } : null
}

export async function getAdminUserDetail(userId: string) {
  const admin = await getAcademicSetupOptions(undefined, "detail")
  const user = await getPrismaClient().user.findFirst({
    where: {
      id: userId,
      ...getUserWhereForAdmin(admin.user),
    },
    include: {
      organization: true,
      instructorProfile: { select: { organizationId: true, campusId: true } },
      avatarFileAsset: {
        select: {
          id: true,
          originalName: true,
        },
      },
      studentProfile: {
        include: {
          campus: true,
          currentGradeLevel: true,
          homeroom: true,
        },
      },
      roleAssignments: {
        include: { campus: true },
        orderBy: { createdAt: "asc" },
      },
      parentRelations: {
        include: {
          student: {
            include: {
              studentProfile: {
                include: {
                  currentGradeLevel: true,
                  homeroom: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
      studentParentRelations: {
        include: {
          parent: true,
        },
        orderBy: { createdAt: "asc" },
      },
      enrollments: {
        // Being allowed to edit a student does not grant access to another
        // school's academic records, including via a direct class record URL.
        where: { classSection: getClassSectionWhereForAdmin(admin.user) },
        include: {
          classSection: {
            include: {
              organization: { select: { timezone: true } },
              campus: true,
              course: true,
              term: true,
              instructors: {
                include: {
                  instructor: true,
                },
                orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
              },
              lessons: {
                where: { isPublished: true },
                include: {
                  videoProgress: {
                    where: { studentId: userId },
                    take: 1,
                  },
                },
                orderBy: { sequence: "asc" },
              },
              attendanceSessions: {
                include: {
                  classSession: true,
                  records: {
                    where: { studentId: userId },
                  },
                },
                orderBy: { takenAt: "desc" },
              },
              assignments: {
                include: {
                  submissions: {
                    where: { studentId: userId },
                    include: {
                      attachments: {
                        orderBy: { createdAt: "desc" },
                      },
                    },
                    take: 1,
                    orderBy: { updatedAt: "desc" },
                  },
                },
                orderBy: { dueAt: "desc" },
              },
              quizzes: {
                include: {
                  questions: {
                    select: {
                      points: true,
                    },
                  },
                  attempts: {
                    where: { studentId: userId },
                    orderBy: { createdAt: "desc" },
                  },
                },
                orderBy: { opensAt: "desc" },
              },
              exams: {
                orderBy: { startsAt: "desc" },
              },
              finalGrades: {
                where: { studentId: userId },
                orderBy: { updatedAt: "desc" },
              },
            },
          },
        },
        orderBy: { enrolledAt: "desc" },
      },
      finalGrades: {
        include: {
          classSection: {
            include: {
              course: true,
              term: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      },
      generatedDocuments: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  })

  if (!user) return null

  const roles = user.roleAssignments.map((assignment) => assignment.role)
  const isStudent = roles.includes(UserRole.STUDENT)
  const adminHasCampusScope = admin.user.roleAssignments.some(
    (assignment) => assignment.campusId
  )
  const scopedCampusIds = new Set(admin.campuses.map((campus) => campus.id))

  if (
    isStudent &&
    !isSuperAdmin(admin.user) &&
    adminHasCampusScope &&
    user.studentProfile?.campusId &&
    !scopedCampusIds.has(user.studentProfile.campusId)
  ) {
    return null
  }

  return {
    ...admin,
    user,
    studentAcademic: isStudent ? user.enrollments : null,
  }
}

export async function getAdminStudentClassRecord(
  studentId: string,
  classSectionId: string
) {
  const detail = await getAdminUserDetail(studentId)

  if (!detail) return null

  const roles = detail.user.roleAssignments.map((assignment) => assignment.role)

  if (!roles.includes(UserRole.STUDENT)) return null

  const enrollment = detail.user.enrollments.find(
    (item) => item.classSectionId === classSectionId &&
      item.organizationId === item.classSection.organizationId
  )

  if (!enrollment) return null

  return {
    ...detail,
    enrollment,
  }
}

export function formatDate(value: Date | null | undefined) {
  if (!value) return ""
  return value.toISOString().slice(0, 10)
}

export function formatDateTime(value: Date | null | undefined) {
  if (!value) return "-"
  return value.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}
