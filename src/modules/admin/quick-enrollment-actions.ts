"use server"

import { Prisma, UserRole } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getPrismaClient } from "@/lib/prisma"
import { hashPassword } from "@/modules/auth/password"
import { requireAnyRole } from "@/modules/auth/permissions"
import { canReview } from "@/modules/catalog/rules"
import { getGradeLevelWhereForAdmin, getHomeroomWhereForAdmin, isSuperAdmin, requireAdmin } from "./access"
import { reserveLoginId } from "./login-availability"
import { getSelectableUserRoles } from "./role-options"
import { canAccessAdminScope } from "./scope-rules"
import { campusSearch, enrollReviewedStudent, EnrollmentError } from "./campus-enrollment"
import {
  availableStudentWhere,
  getQuickClassWhere,
  getQuickEnrollment,
  hasQuickInstructor,
  quickInstructors,
} from "./quick-enrollment-data"
import type { CampusSearch, QuickEnrollmentFilters, QuickEnrollmentResult } from "./quick-enrollment-types"

type Admin = Awaited<ReturnType<typeof requireAnyRole>>
type Section = { id: string; organizationId: string; campusId: string | null }
type Tx = Prisma.TransactionClient

const id = z.string().trim().min(1).max(191)
const rosterSchema = z.object({
  sectionId: id,
  filters: z.object({
    q: z.string().max(200).optional(),
    page: z.number().int().positive().optional(),
    tab: z.enum(["available", "enrolled"]).optional(),
  }),
})
const enrollmentSchema = z.object({
  sectionId: id,
  studentIds: z.array(id).min(1).max(100),
})
const accountSchema = z.object({
  organizationId: id,
  campusId: id.nullable(),
  sectionId: id.nullish(),
  role: z.nativeEnum(UserRole),
  isActive: z.boolean(),
  name: z.string().trim().min(1, "Enter a name.").max(191),
  loginId: z.string().trim().min(1, "Enter a login ID.").max(191),
  studentNumber: z.string().trim().max(191).optional(),
  admissionYear: z.string().regex(/^[1-9]\d{3}$/, "Enter a four-digit admission year.").optional(),
  currentGradeLevelId: id.optional(),
  homeroomId: id.optional(),
  password: z.string().min(8, "Use at least 8 characters.")
    .refine(password => password === password.trim(), "Remove spaces at the beginning or end of the password.")
    .refine(password => Buffer.byteLength(password, "utf8") <= 72, "Use a shorter password (up to 72 bytes)."),
})

export async function loadQuickRoster(sectionId: string, filters: QuickEnrollmentFilters = {}) {
  const parsed = rosterSchema.safeParse({ sectionId, filters })
  if (!parsed.success) return null
  return getQuickEnrollment(parsed.data.sectionId, parsed.data.filters)
}

async function lockClass(tx: Tx, admin: Admin, sectionId: string, seatsNeeded: number) {
  // Use the same lock as direct enrollment, request approval and homeroom enrollment.
  const scope = { id: sectionId, ...getQuickClassWhere(admin) }
  if (!await tx.classSection.findFirst({ where: scope, select: { id: true } })) {
    throw new EnrollmentError("This class is no longer available. Refresh Classes.", "sectionId")
  }
  await tx.$queryRaw`SELECT "id" FROM "ClassSection" WHERE "id" = ${sectionId} FOR UPDATE`
  const section = await tx.classSection.findFirst({
    where: { id: sectionId, ...getQuickClassWhere(admin) },
    select: { id: true, name: true, organizationId: true, campusId: true, capacity: true, instructors: quickInstructors },
  })
  if (!section || !hasQuickInstructor(section)) {
    throw new EnrollmentError("This class is no longer available. Refresh Classes.", "sectionId")
  }
  if (section.capacity !== null) {
    const occupied = await tx.enrollment.count({ where: { classSectionId: section.id, status: "ENROLLED" } })
    if (occupied + seatsNeeded > section.capacity) {
      throw new EnrollmentError("There are not enough seats. No changes were saved.", "sectionId")
    }
  }
  return section
}

async function enroll(tx: Tx, admin: Admin, section: Section, studentIds: string[]) {
  const { organizationId, campusId } = section
  await tx.enrollment.createMany({
    data: studentIds.map(studentId => ({
      studentId, organizationId, campusId, classSectionId: section.id, status: "ENROLLED",
    })),
  })
  await tx.auditLog.create({
    data: {
      action: "class_section.student.enroll", entityId: section.id, entityType: "ClassSection",
      actorUserId: admin.id, organizationId, campusId,
      metadata: { studentIds, status: "ENROLLED" },
      summary: `Enrolled ${studentIds.length} student(s) from Classes.`,
    },
  })
}

function refresh() {
  for (const path of ["/admin", "/student", "/instructor", "/parent", "/notifications"]) revalidatePath(path, "layout")
}

function failed(error: unknown): QuickEnrollmentResult {
  if (error instanceof EnrollmentError) return { ok: false, message: error.message, field: error.field }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return { ok: false, message: "The login ID, student number or enrollment already exists. Refresh and check the list." }
  }
  console.error("Quick registration failed", {
    type: error instanceof Error ? error.name : "unknown",
    code: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
  })
  return { ok: false, message: "Could not save. Refresh the list and try again." }
}

const reviewTarget = z.object({ id, organizationId: id, campusId: id.nullable() })
const reviewDecision = z.object({
  sectionId: id, studentId: id, version: z.string().length(64),
  decision: z.enum(["CHANGE_CAMPUS", "CLASS_ONLY"]),
  gradeId: id.optional(), roomId: id.optional(),
})

// Separate entry points: ordinary enrollment must never opt into a scope change.
export async function findOtherStudents(target: Section, query: string): Promise<CampusSearch> {
  const admin = await requireAnyRole(["SUPER_ADMIN"])
  const parsed = z.object({ target: reviewTarget, query: z.string().trim().max(200) }).safeParse({ target, query })
  const empty = { students: [], grades: [], rooms: [], more: false }
  if (!parsed.success) return { ...empty, error: "Check the class and search again." }
  const section = await getPrismaClient().classSection.findFirst({
    where: { ...parsed.data.target, ...getQuickClassWhere(admin) },
    select: { id: true, name: true, organizationId: true, campusId: true, instructors: quickInstructors },
  })
  if (!section || !hasQuickInstructor(section)) {
    return { ...empty, error: "Check that the class is open and has an active instructor, then refresh Classes." }
  }
  return campusSearch(section, parsed.data.query)
}

export async function confirmOtherStudent(input: z.input<typeof reviewDecision>): Promise<QuickEnrollmentResult> {
  const admin = await requireAnyRole(["SUPER_ADMIN"])
  const parsed = reviewDecision.safeParse(input)
  if (!parsed.success) return { ok: false, message: "Select the student and review the details again." }
  try {
    const message = await getPrismaClient().$transaction(async tx => {
      const section = await lockClass(tx, admin, parsed.data.sectionId, 1)
      return enrollReviewedStudent(tx, admin.id, section, parsed.data)
    })
    refresh()
    return { ok: true, count: 1, message }
  } catch (error) {
    return failed(error)
  }
}

export async function enrollQuickStudents(input: z.input<typeof enrollmentSchema>): Promise<QuickEnrollmentResult> {
  const admin = await requireAnyRole(["SUPER_ADMIN", "SCHOOL_ADMIN"])
  const parsed = enrollmentSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: "Select between 1 and 100 students." }
  const studentIds = [...new Set(parsed.data.studentIds)]
  try {
    await getPrismaClient().$transaction(async tx => {
      const section = await lockClass(tx, admin, parsed.data.sectionId, studentIds.length)
      const eligible = await tx.user.count({
        where: { id: { in: studentIds }, ...availableStudentWhere(section) },
      })
      if (eligible !== studentIds.length) {
        throw new EnrollmentError("A selected student is no longer available. No changes were saved. Refresh the list.")
      }
      await enroll(tx, admin, section, studentIds)
    })
  } catch (error) {
    return failed(error)
  }
  refresh()
  const count = studentIds.length
  return { ok: true, message: `${count} ${count === 1 ? "student" : "students"} enrolled.`, count }
}

export async function createUserAccount(input: z.input<typeof accountSchema>): Promise<QuickEnrollmentResult> {
  const admin = await requireAdmin()
  const parsed = accountSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, field: String(issue.path[0]), message: issue.message }
  }
  const {
    organizationId, campusId, sectionId, name, loginId, role, isActive, password,
    studentNumber, admissionYear, currentGradeLevelId, homeroomId,
  } = parsed.data
  const isStudent = role === UserRole.STUDENT
  if (!getSelectableUserRoles({ canManageAdminRoles: isSuperAdmin(admin) }).some(allowed => allowed === role)) {
    return { ok: false, message: "Choose a role you can assign.", field: "role" }
  }
  if (!canAccessAdminScope(admin.roleAssignments, { organizationId, campusId })) {
    return { ok: false, message: "Choose a school and campus you manage.", field: "campusId" }
  }
  if (sectionId && (!isStudent || !isActive || !canReview(admin.roleAssignments, { organizationId, campusId }))) {
    return { ok: false, message: "Only an active student can be enrolled by a school administrator.", field: "sectionId" }
  }
  if (!isStudent && (studentNumber || admissionYear || currentGradeLevelId || homeroomId)) {
    return { ok: false, message: "Choose Student for student placement.", field: "role" }
  }
  let userId: string
  try {
    const passwordHash = await hashPassword(password)
    userId = await getPrismaClient().$transaction(async tx => {
      const school = await tx.organization.findFirst({
        where: {
          id: organizationId, isActive: true,
          ...(campusId ? { campuses: { some: { id: campusId, isActive: true } } } : {}),
        },
        select: { id: true },
      })
      if (!school) throw new EnrollmentError("Choose an active school and campus.", "campusId")
      const section = sectionId ? await lockClass(tx, admin, sectionId, 1) : null
      if (section && (section.organizationId !== organizationId || (section.campusId && section.campusId !== campusId))) {
        throw new EnrollmentError("Choose a class at the student's school and campus.", "sectionId")
      }

      const placement = {
        organizationId,
        ...(campusId ? { OR: [{ campusId: null }, { campusId }] } : {}),
      }
      if (currentGradeLevelId && !await tx.gradeLevel.findFirst({
        where: { id: currentGradeLevelId, AND: [getGradeLevelWhereForAdmin(admin), placement] },
        select: { id: true },
      })) throw new EnrollmentError("Choose a grade at this school and campus.", "currentGradeLevelId")
      if (homeroomId) {
        const homeroom = await tx.homeroom.findFirst({
          where: { id: homeroomId, AND: [getHomeroomWhereForAdmin(admin), placement] },
          select: { gradeLevelId: true },
        })
        if (!homeroom || (currentGradeLevelId && homeroom.gradeLevelId && homeroom.gradeLevelId !== currentGradeLevelId)) {
          throw new EnrollmentError("Choose a homeroom for this school, campus and grade.", "homeroomId")
        }
      }
      if (!await reserveLoginId(tx, loginId)) {
        throw new EnrollmentError("This login ID is unavailable. Check Users or choose another ID.", "loginId")
      }
      if (studentNumber && await tx.studentProfile.findUnique({
        where: { organizationId_studentNumber: { organizationId, studentNumber } },
        select: { userId: true },
      })) {
        throw new EnrollmentError("This student number is already in use at this school.", "studentNumber")
      }

      const account = await tx.user.create({
        data: {
          organizationId, name, email: loginId, passwordHash, isActive,
          roleAssignments: { create: { organizationId, campusId, role } },
          studentProfile: isStudent ? { create: {
            organizationId, campusId, studentNumber: studentNumber || null, currentGradeLevelId, homeroomId,
            admissionDate: admissionYear ? new Date(`${admissionYear}-01-01T00:00:00.000Z`) : null,
          } } : undefined,
        },
        select: { id: true },
      })
      await tx.auditLog.create({
        data: {
          action: "user.create", actorUserId: admin.id, organizationId, campusId,
          entityId: account.id, entityType: "User", metadata: { role },
          summary: "Created a user account.",
        },
      })
      if (section) await enroll(tx, admin, section, [account.id])
      return account.id
    })
  } catch (error) {
    return failed(error)
  }
  refresh()
  return {
    ok: true, userId, count: sectionId ? 1 : 0,
    message: sectionId ? "Student account created and enrolled." : isStudent ? "Student account created." : "User account created.",
  }
}
