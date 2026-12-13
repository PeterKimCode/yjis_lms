"use server"

import { revalidatePath } from "next/cache"
import {
  AttendanceStatus,
  DeliveryMode,
  NotificationType,
  UserRole,
} from "@prisma/client"
import { z } from "zod"

import { getPrismaClient } from "@/lib/prisma"
import { parseDateTimeLocalInTimeZone } from "@/lib/timezone"
import type { ActionFeedbackState } from "@/components/action-feedback"
import { writeAuditLog } from "@/modules/audit/service"
import { canManageClassSection, requireAnyRole } from "@/modules/auth/permissions"
import {
  createNotification,
  notifyLinkedParentsForStudent,
} from "@/modules/notifications/service"
import { resolvePolicies } from "@/modules/policies/resolve"
import { activeAttendanceEnrollment } from "./enrollment"

const requiredString = z.string().trim().min(1)
const optionalString = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : ""),
  z.string().transform((value) => (value.length ? value : null))
)

function readForm(formData: FormData) {
  return Object.fromEntries(formData.entries())
}

function readStringArray(formData: FormData, name: string) {
  return formData
    .getAll(name)
    .map((value) => (typeof value === "string" ? value : ""))
}

const classSessionSchema = z.object({
  classSectionId: requiredString,
  title: optionalString,
  startsAt: requiredString,
  endsAt: optionalString,
  location: optionalString,
  meetingUrl: optionalString,
  deliveryMode: z.nativeEnum(DeliveryMode),
})

export async function createClassSession(formData: FormData) {
  await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])
  const data = classSessionSchema.parse(readForm(formData))

  if (!(await canManageClassSectionForAttendance(data.classSectionId))) {
    throw new Error("Forbidden")
  }

  const prisma = getPrismaClient()
  const classSection = await prisma.classSection.findUniqueOrThrow({
    where: { id: data.classSectionId },
    select: {
      organizationId: true,
      campusId: true,
      termId: true,
      organization: { select: { timezone: true } },
    },
  })
  const startsAt = parseDateTimeLocalInTimeZone(data.startsAt, classSection.organization.timezone)
  const endsAt = parseDateTimeLocalInTimeZone(data.endsAt, classSection.organization.timezone)
  if (!startsAt || (data.endsAt && !endsAt)) throw new Error("Enter a valid class session date and time.")

  await prisma.classSession.create({
    data: {
      organizationId: classSection.organizationId,
      campusId: classSection.campusId,
      classSectionId: data.classSectionId,
      termId: classSection.termId,
      title: data.title,
      startsAt,
      endsAt,
      location: data.location,
      meetingUrl: data.meetingUrl,
      deliveryMode: data.deliveryMode,
    },
  })

  revalidatePath(`/instructor/classes/${data.classSectionId}`)
}

const attendanceSessionSchema = z.object({
  classSectionId: requiredString,
  classSessionId: requiredString,
  title: optionalString,
})

export async function createAttendanceSession(formData: FormData): Promise<ActionFeedbackState> {
  await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])
  const data = attendanceSessionSchema.parse(readForm(formData))

  if (!(await canManageClassSectionForAttendance(data.classSectionId))) {
    throw new Error("Forbidden")
  }

  const prisma = getPrismaClient()
  const classSession = await prisma.classSession.findFirstOrThrow({
    where: {
      id: data.classSessionId,
      classSectionId: data.classSectionId,
    },
    select: {
      id: true,
      organizationId: true,
      campusId: true,
      classSectionId: true,
      title: true,
      startsAt: true,
    },
  })
  const { attendance } = await resolvePolicies({
    organizationId: classSession.organizationId,
    campusId: classSession.campusId,
    classSectionId: classSession.classSectionId,
  })
  if (!attendance.allowInstructorOverride) {
    return { ok: false, message: "School policy does not allow manual attendance for this class." }
  }
  const result = await prisma.$transaction(async (tx) => {
    const enrollments = await tx.enrollment.findMany({
      where: activeAttendanceEnrollment(classSession.classSectionId),
      select: { studentId: true },
    })
    if (!enrollments.length) return { ok: false, message: "There are no active students enrolled in this class." }

    const title = data.title ?? classSession.title ?? "Attendance"
    const attendanceSession = await tx.attendanceSession.upsert({
      where: { classSessionId: classSession.id },
      update: {},
      create: {
        organizationId: classSession.organizationId,
        campusId: classSession.campusId,
        classSectionId: classSession.classSectionId,
        classSessionId: classSession.id,
        title,
        takenAt: classSession.startsAt,
      },
    })
    if (attendanceSession.qrOpenedAt) return { ok: false, message: "Use QR attendance for this session." }
    if (attendanceSession.title !== title) {
      await tx.attendanceSession.update({ where: { id: attendanceSession.id }, data: { title } })
    }
    await tx.attendanceRecord.createMany({
      data: enrollments.map((enrollment) => ({
        organizationId: classSession.organizationId,
        campusId: classSession.campusId,
        attendanceSessionId: attendanceSession.id,
        studentId: enrollment.studentId,
        status: AttendanceStatus.PENDING,
      })),
      skipDuplicates: true,
    })
    return { ok: true, message: "Attendance sheet ready. Choose a status for each student in Manage attendance." }
  })

  revalidatePath(`/instructor/classes/${data.classSectionId}`)
  return result
}

export async function saveAttendanceRecord(formData: FormData) {
  return saveAttendanceRecords(formData)
}

const attendanceRecordBatchSchema = z.object({
  attendanceSessionId: requiredString,
  records: z
    .array(
      z.object({
        note: optionalString,
        status: z.nativeEnum(AttendanceStatus),
        studentId: requiredString,
        updatedAt: z.iso.datetime(),
      })
    )
    .min(1),
})

export async function saveAttendanceRecords(formData: FormData): Promise<ActionFeedbackState> {
  const actor = await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])

  const rowIndexValue = formData.get("recordIndex")
  const rowIndex =
    typeof rowIndexValue === "string" && rowIndexValue.length
      ? Number(rowIndexValue)
      : null
  const studentIds = readStringArray(formData, "studentId")
  const statuses = readStringArray(formData, "status")
  const notes = readStringArray(formData, "note")
  const revisions = readStringArray(formData, "recordUpdatedAt")
  const records = studentIds.map((studentId, index) => ({
    studentId,
    status: statuses[index],
    note: notes[index] ?? "",
    updatedAt: revisions[index],
  }))
  const selectedRecords =
    rowIndex === null
      ? records
      : Number.isInteger(rowIndex) && records[rowIndex]
        ? [records[rowIndex]]
        : []
  const parsed = attendanceRecordBatchSchema.safeParse({
    attendanceSessionId: formData.get("attendanceSessionId"),
    records: selectedRecords,
  })
  if (!parsed.success || new Set(studentIds).size !== studentIds.length ||
      [statuses, notes, revisions].some((values) => values.length !== studentIds.length)) {
    return { ok: false, message: "Check the attendance rows and try again." }
  }
  const data = parsed.data
  const prisma = getPrismaClient()
  const attendanceSession = await prisma.attendanceSession.findUniqueOrThrow({
    where: { id: data.attendanceSessionId },
    select: {
      id: true,
      organizationId: true,
      campusId: true,
      classSectionId: true,
      qrOpenedAt: true,
      title: true,
      classSession: {
        select: {
          title: true,
        },
      },
    },
  })

  if (!(await canManageClassSectionForAttendance(attendanceSession.classSectionId))) {
    throw new Error("Forbidden")
  }
  if (attendanceSession.qrOpenedAt) {
    return { ok: false, message: "Review this record in QR attendance." }
  }

  const { attendance: policy } = await resolvePolicies({
    organizationId: attendanceSession.organizationId,
    campusId: attendanceSession.campusId,
    classSectionId: attendanceSession.classSectionId,
  })

  if (!policy.allowInstructorOverride) {
    return { ok: false, message: "Attendance policy does not allow instructor overrides." }
  }

  const notifications = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "AttendanceSession" WHERE "id" = ${attendanceSession.id} FOR UPDATE`
    const existing = await tx.attendanceRecord.findMany({
      where: {
        attendanceSessionId: attendanceSession.id,
        studentId: { in: data.records.map((record) => record.studentId) },
      },
      select: { id: true, studentId: true, status: true, note: true, checkedInAt: true, updatedAt: true },
    })
    const byStudent = new Map(existing.map((row) => [row.studentId, row]))
    const changes = []
    for (const record of data.records) {
      const previous = byStudent.get(record.studentId)
      if (!previous) return null
      if (previous.status === record.status && previous.note === record.note) continue
      if (previous.updatedAt.toISOString() !== record.updatedAt) return null
      changes.push({ record, previous })
    }
    if (!changes.length) return []

    const activeCount = await tx.enrollment.count({
      where: {
        ...activeAttendanceEnrollment(attendanceSession.classSectionId),
        studentId: { in: changes.map(({ record }) => record.studentId) },
      },
    })
    if (activeCount !== changes.length) return null

    const now = new Date()
    const saved = []
    for (const { record, previous } of changes) {
      const { status, note } = record
      const checkedIn = status === AttendanceStatus.PRESENT || status === AttendanceStatus.LATE ||
        status === AttendanceStatus.EARLY_LEAVE
      saved.push(await tx.attendanceRecord.update({
        where: { id: previous.id, updatedAt: previous.updatedAt },
        data: status === previous.status ? { note } : {
          status,
          note,
          checkedInAt: checkedIn ? previous.checkedInAt ?? now : null,
          checkedOutAt: status === AttendanceStatus.EARLY_LEAVE ? now : null,
        },
        select: { id: true, status: true, studentId: true },
      }))
    }
    return saved
  }, { timeout: 30_000 })

  if (!notifications) {
    return { ok: false, message: "Attendance or enrollment changed. Nothing saved. Refresh and review the sheet." }
  }
  if (!notifications.length) return { ok: true, message: "No changes to save." }

  const notices = await Promise.allSettled(
    notifications.flatMap((record) => {
      const payload = {
        actorUserId: actor.id,
        actionUrl: `/student/classes/${attendanceSession.classSectionId}?tab=attendance`,
        body: `${attendanceSession.title ?? attendanceSession.classSession?.title ?? "Attendance"}: ${record.status}`,
        entityId: record.id,
        entityType: "AttendanceRecord",
        title: "Attendance updated",
        type: NotificationType.ATTENDANCE_UPDATED,
      }

      return [
        createNotification({ ...payload, userId: record.studentId }),
        notifyLinkedParentsForStudent(record.studentId, {
          ...payload,
          actionUrl: `/parent/students/${record.studentId}/classes/${attendanceSession.classSectionId}?tab=attendance`,
        }),
      ]
    })
  )

  const notificationFailures = notices.filter((notice) => notice.status === "rejected").length
  await writeAuditLog({
    action: "attendance.records.update",
    actorUserId: actor.id,
    campusId: attendanceSession.campusId,
    entityId: attendanceSession.id,
    entityType: "AttendanceSession",
    metadata: {
      changedRecordCount: notifications.length,
      classSectionId: attendanceSession.classSectionId,
      notificationFailures,
    },
    organizationId: attendanceSession.organizationId,
    summary: `Updated ${notifications.length} attendance record(s).`,
  })

  revalidatePath(`/instructor/classes/${attendanceSession.classSectionId}`)
  revalidatePath(`/student/classes/${attendanceSession.classSectionId}`)
  revalidatePath("/admin/attendance")
  revalidatePath("/notifications")
  return {
    ok: true,
    message: `Attendance records saved: ${notifications.length}.${notificationFailures ? " Some notifications could not be sent." : ""}`,
  }
}

async function canManageClassSectionForAttendance(classSectionId: string) {
  const user = await requireAnyRole([
    UserRole.SUPER_ADMIN,
    UserRole.ORG_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.ACADEMIC_STAFF,
    UserRole.INSTRUCTOR,
    UserRole.HOMEROOM_TEACHER,
  ])

  return canManageClassSection(user.id, classSectionId)
}
