"use server"

import { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getPrismaClient } from "@/lib/prisma"
import { hashPassword } from "@/modules/auth/password"
import { requireAnyRole } from "@/modules/auth/permissions"
import { canReview } from "@/modules/catalog/rules"
import { reserveLoginId } from "./login-availability"
import {
  availableStudentWhere,
  getQuickClassWhere,
  getQuickEnrollment,
  hasQuickInstructor,
  quickInstructors,
} from "./quick-enrollment-data"
import type { QuickEnrollmentFilters, QuickEnrollmentResult } from "./quick-enrollment-types"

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
const studentSchema = z.object({
  organizationId: id,
  campusId: id.nullable(),
  sectionId: id.nullish(),
  name: z.string().trim().min(1, "Enter a student name.").max(80),
  loginId: z.string().trim().min(1, "Enter a login ID.").max(191),
  studentNumber: z.string().trim().max(30).optional(),
  password: z.string().min(8, "Use at least 8 characters.")
    .refine(password => password === password.trim(), "Remove spaces at the beginning or end of the password.")
    .refine(password => Buffer.byteLength(password, "utf8") <= 72, "Use a shorter password (up to 72 bytes)."),
})

class EnrollmentError extends Error {
  constructor(message: string, readonly field?: string) {
    super(message)
  }
}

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
    select: { id: true, organizationId: true, campusId: true, capacity: true, instructors: quickInstructors },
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
  for (const path of ["/admin", "/student", "/instructor", "/parent"]) revalidatePath(path, "layout")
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

export async function createQuickStudent(input: z.input<typeof studentSchema>): Promise<QuickEnrollmentResult> {
  const admin = await requireAnyRole(["SUPER_ADMIN", "SCHOOL_ADMIN"])
  const parsed = studentSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, field: String(issue.path[0]), message: issue.message }
  }
  const { organizationId, campusId, sectionId, name, loginId, studentNumber, password } = parsed.data
  if (!canReview(admin.roleAssignments, { organizationId, campusId })) {
    return { ok: false, message: "Choose a school and campus you manage.", field: "campusId" }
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

      if (!await reserveLoginId(tx, loginId)) {
        throw new EnrollmentError("This login ID is unavailable. Choose another ID or select an existing student.", "loginId")
      }
      if (studentNumber && await tx.studentProfile.findUnique({
        where: { organizationId_studentNumber: { organizationId, studentNumber } },
        select: { userId: true },
      })) {
        throw new EnrollmentError("This student number is already in use at this school.", "studentNumber")
      }

      const student = await tx.user.create({
        data: {
          organizationId, name, email: loginId, passwordHash, isActive: true,
          roleAssignments: { create: { organizationId, campusId, role: "STUDENT" } },
          studentProfile: { create: { organizationId, campusId, studentNumber: studentNumber || null } },
        },
        select: { id: true },
      })
      await tx.auditLog.create({
        data: {
          action: "user.create", actorUserId: admin.id, organizationId, campusId,
          entityId: student.id, entityType: "User", metadata: { role: "STUDENT" },
          summary: "Created a student account from Classes.",
        },
      })
      if (section) await enroll(tx, admin, section, [student.id])
      return student.id
    })
  } catch (error) {
    return failed(error)
  }
  refresh()
  return {
    ok: true, userId, count: sectionId ? 1 : 0,
    message: sectionId ? "Student account created and enrolled." : "Student account created.",
  }
}
