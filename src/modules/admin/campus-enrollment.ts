import "server-only"

import { createHash } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { getPrismaClient } from "@/lib/prisma"
import { availableStudentWhere } from "./quick-enrollment-data"
import type { CampusCandidate, CampusSearch, QuickClass } from "./quick-enrollment-types"

export class EnrollmentError extends Error {
  constructor(message: string, readonly field?: string) {
    super(message)
  }
}

type Target = Pick<QuickClass, "id" | "name" | "organizationId" | "campusId">
type Tx = Prisma.TransactionClient
type Decision = {
  studentId: string
  version: string
  decision: "CHANGE_CAMPUS" | "CLASS_ONLY"
  gradeId?: string
  roomId?: string
}
const campus = { select: { name: true, organizationId: true } } as const
const placement = { select: { id: true, name: true, campusId: true, organizationId: true } } as const
const studentFields = {
  id: true, name: true, email: true, organizationId: true,
  organization: { select: { name: true } },
  roleAssignments: {
    where: { role: "STUDENT" },
    select: { id: true, organizationId: true, campusId: true, campus, startsAt: true, endsAt: true },
  },
  studentProfile: { select: {
    organizationId: true, campusId: true, campus, studentNumber: true,
    currentGradeLevel: placement, homeroom: placement,
  } },
} satisfies Prisma.UserSelect
type Student = Prisma.UserGetPayload<{ select: typeof studentFields }>

function candidates(section: Target, external: boolean): Prisma.UserWhereInput {
  const now = new Date()
  return {
    organizationId: external ? { not: section.organizationId } : section.organizationId,
    organization: { isActive: true }, isActive: true,
    roleAssignments: {
      some: { role: "STUDENT", AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ] },
      none: { role: "SUPER_ADMIN" },
    },
    enrollments: { none: { classSectionId: section.id } },
    enrollmentRequests: { none: { classSectionId: section.id, status: "PENDING" } },
    ...(!external ? { NOT: availableStudentWhere(section) } : {}),
  }
}

function review(student: Student, section: Target): CampusCandidate | null {
  const profile = student.studentProfile
  const now = new Date()
  const roles = student.roleAssignments.filter(role => role.organizationId === student.organizationId &&
    (!role.startsAt || role.startsAt <= now) && (!role.endsAt || role.endsAt > now))
  const role = roles[0]
  const external = student.organizationId !== section.organizationId
  // Do not guess which of several placements should move, or combine two inconsistent records.
  if (!role || roles.length !== 1 || (profile && profile.organizationId !== student.organizationId) ||
    (role.campusId && profile?.campusId && role.campusId !== profile.campusId) ||
    (role.campus && role.campus.organizationId !== student.organizationId) ||
    (profile?.campus && profile.campus.organizationId !== student.organizationId) ||
    (!external && (!section.campusId || (role.campusId ?? profile?.campusId) === section.campusId))) return null
  const grade = profile?.currentGradeLevel
  const room = profile?.homeroom
  const replaceGrade = !external && grade && (grade.organizationId !== section.organizationId ||
    (grade.campusId && grade.campusId !== section.campusId))
  const replaceRoom = !external && room && (room.organizationId !== section.organizationId ||
    (room.campusId && room.campusId !== section.campusId))
  // Optimistic review version. Authorization and eligibility are checked independently on save.
  const version = createHash("sha256").update(JSON.stringify([
    section.id, section.name, section.organizationId, section.campusId,
    student.id, student.name, student.email, student.organizationId, student.organization.name,
    role.id, role.campusId, role.campus?.name, profile?.campusId, profile?.campus?.name,
    profile?.studentNumber, grade?.id, grade?.campusId, room?.id, room?.campusId,
  ])).digest("hex")
  return {
    id: student.id, name: student.name, loginId: student.email ?? "", studentNumber: profile?.studentNumber ?? null,
    school: student.organization.name, campus: role.campus?.name ?? profile?.campus?.name ?? "Not assigned",
    external, version,
    gradeToReplace: replaceGrade ? grade.name : undefined,
    roomToReplace: replaceRoom ? room.name : undefined,
    retainedGradeId: replaceRoom && !replaceGrade ? grade?.id : undefined,
  }
}

function placementScope(section: Target) {
  return { organizationId: section.organizationId, OR: [{ campusId: section.campusId }, { campusId: null }] }
}

export async function campusSearch(section: Target, query: string): Promise<CampusSearch> {
  const db = getPrismaClient()
  const text = { contains: query, mode: "insensitive" } as const
  const limit = 20
  async function find(external: boolean) {
    const rows = await db.user.findMany({
      where: {
        ...candidates(section, external),
        ...(query ? { OR: [{ name: text }, { email: text }, { studentProfile: { studentNumber: text } },
          { organization: { name: text } }] } : {}),
      },
      select: studentFields, orderBy: [{ name: "asc" }, { id: "asc" }], take: limit + 1,
    })
    return rows.flatMap(student => review(student, section) ?? [])
  }
  // Do not load a directory of unrelated schools on initial open.
  const [local, remote] = await Promise.all([section.campusId ? find(false) : [], query ? find(true) : []])
  const students = [...local, ...remote].slice(0, limit)
  const fields = { id: true, name: true, academicYear: { select: { name: true } } } as const
  const where = placementScope(section)
  const [grades, rooms] = await Promise.all([
    students.some(s => s.gradeToReplace) ? db.gradeLevel.findMany({ where, select: fields, orderBy: { name: "asc" } }) : [],
    students.some(s => s.roomToReplace) ? db.homeroom.findMany({
      where, select: { ...fields, gradeLevelId: true }, orderBy: { name: "asc" },
    }) : [],
  ])
  const label = (item: { id: string; name: string; academicYear: { name: string } | null }) =>
    ({ id: item.id, name: [item.name, item.academicYear?.name].filter(Boolean).join(" · ") })
  return { students, more: local.length + remote.length > limit, grades: grades.map(label),
    rooms: rooms.map(room => ({ ...label(room), gradeId: room.gradeLevelId })) }
}

export async function enrollReviewedStudent(tx: Tx, actorUserId: string, section: Target, input: Decision) {
  const external = input.decision === "CLASS_ONLY"
  const { organizationId, campusId } = section
  const studentId = input.studentId
  const stale = "Student or class details changed. No changes were saved. Cancel and search again."
  // The class row and capacity have already been locked. Serialize with account edits too.
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${studentId} FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "UserRoleAssignment" WHERE "userId" = ${studentId} AND "role" = 'STUDENT' ORDER BY "id" FOR UPDATE`
  await tx.$queryRaw`SELECT "id" FROM "StudentProfile" WHERE "userId" = ${studentId} FOR UPDATE`
  const student = await tx.user.findFirst({
    where: { id: studentId, ...candidates(section, external) }, select: studentFields,
  })
  const verified = student && review(student, section)
  if (!student || !verified || verified.external !== external || verified.version !== input.version) {
    throw new EnrollmentError(stale)
  }
  const profile = student.studentProfile
  const prevGrade = profile?.currentGradeLevel?.id
  const prevRoom = profile?.homeroom?.id
  if (!!input.gradeId !== !!verified.gradeToReplace || !!input.roomId !== !!verified.roomToReplace) {
    throw new EnrollmentError("Review the student's grade and homeroom.")
  }
  if (!external) {
    if (!campusId || !await tx.campus.count({ where: { id: campusId, organizationId, isActive: true } })) {
      throw new EnrollmentError(stale)
    }
    const scope = placementScope(section)
    if (input.gradeId && !await tx.gradeLevel.count({ where: { id: input.gradeId, ...scope } })) {
      throw new EnrollmentError("Choose a grade at the new campus.")
    }
    const gradeId = input.gradeId ?? prevGrade
    const roomId = input.roomId ?? prevRoom
    if (roomId && (input.gradeId || input.roomId)) {
      const room = await tx.homeroom.findFirst({ where: { id: roomId, ...scope }, select: { gradeLevelId: true } })
      if (!room || (gradeId && room.gradeLevelId && room.gradeLevelId !== gradeId)) {
        throw new EnrollmentError("Choose a homeroom that matches the grade at this campus.")
      }
    }
    const now = new Date()
    const role = student.roleAssignments.find(r => r.organizationId === organizationId &&
      (!r.startsAt || r.startsAt <= now) && (!r.endsAt || r.endsAt > now))
    if (!role) throw new EnrollmentError(stale)
    await tx.userRoleAssignment.update({ where: { id: role.id }, data: { campusId } })
    await tx.studentProfile.upsert({
      where: { userId: studentId },
      create: { userId: studentId, organizationId, campusId },
      update: { campusId, currentGradeLevelId: input.gradeId, homeroomId: input.roomId },
    })
    await tx.auditLog.create({ data: {
      actorUserId, organizationId, campusId, action: "student.campus.change", entityType: "User", entityId: studentId,
      metadata: { classSectionId: section.id, previousCampusId: role.campusId ?? profile?.campusId ?? null,
        campusId, previousGradeId: prevGrade ?? null, gradeId: gradeId ?? null, previousRoomId: prevRoom ?? null, roomId: roomId ?? null },
      summary: "Changed student campus during enrollment.",
    } })
  }
  const entry = await tx.enrollment.create({
    data: { studentId, organizationId, campusId, classSectionId: section.id, status: "ENROLLED" },
    select: { id: true },
  })
  await tx.auditLog.create({ data: {
    actorUserId, organizationId, campusId, action: "class_section.student.enroll", entityType: "ClassSection", entityId: section.id,
    metadata: { studentIds: [studentId], enrollmentId: entry.id, decision: input.decision, status: "ENROLLED" },
    summary: external ? "Super Admin enrolled a visiting student in this class only." : "Enrolled student after campus change.",
  } })
  await tx.notification.create({ data: {
    userId: studentId, organizationId: student.organizationId, type: "SYSTEM_NOTICE",
    title: `Enrolled in ${section.name}`, actionUrl: `/student/classes/${section.id}`,
    body: external ? "Your school and campus have not changed." : "Your home campus was updated to the class campus.",
  } })
  return `${student.name} enrolled in ${section.name}. ${external ? "School and campus unchanged." : "Campus updated."}`
}
