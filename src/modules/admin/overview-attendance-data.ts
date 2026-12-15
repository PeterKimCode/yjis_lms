import "server-only"
import { UserRole } from "@prisma/client"
import { getPrismaClient } from "@/lib/prisma"
import { requireAnyRole } from "@/modules/auth/permissions"
import { getSchoolAttendanceDay, schoolStudents } from "@/modules/attendance/school-data"
import { emptySchoolAttendanceCounts, schoolAttendanceRate } from "@/modules/attendance/school-report-rules"
import { dailyStatuses, minuteLabel } from "@/modules/attendance/school-rules"
import { attendanceSeries, attendanceWindow } from "./overview-attendance-rules"

export async function getOverviewAttendance(organizationIds: string[]) {
  await requireAnyRole([UserRole.SUPER_ADMIN])
  const db = getPrismaClient()
  const schools = await db.organization.findMany({
    where: { id: { in: organizationIds }, isActive: true },
    select: {
      id: true, name: true, timezone: true,
      schoolAttendanceSchedules: { where: { OR: [{ campusId: null }, { campus: { isActive: true } }] } },
    },
  })
  const now = new Date()
  const rosters = schools.map(({ id, name, timezone, schoolAttendanceSchedules }) => {
    const scope = { organizationId: id, campusId: null }
    const day = getSchoolAttendanceDay(scope, timezone, schoolAttendanceSchedules, now)
    return { id, name, day, students: schoolStudents(scope, now), span: attendanceWindow(day.time.date) }
  })

  // Read only. Students without a QR record are still unconfirmed on scheduled
  // days. Use the same active roster and campus overrides as the attendance page.
  // Previous dates retain the recorded history even after a student transfers.
  const pendingQuery = db.user.groupBy({
    by: ["organizationId"],
    where: { OR: rosters.map(({ day, students }) => ({
      ...students, AND: [day.schoolDay], schoolAttendanceRecords: { none: day.settled },
    })) },
    _count: { _all: true },
  })
  const recordsQuery = db.schoolAttendanceRecord.groupBy({
    by: ["organizationId", "schoolDate", "status"],
    where: {
      status: { in: [...dailyStatuses] },
      OR: rosters.map(({ id, span, students }) => ({
        organizationId: id, OR: [
          { schoolDate: { gte: span.start, lt: span.date } },
          { schoolDate: span.date, student: students },
        ],
      })),
    },
    _count: { _all: true },
  })
  const [pending, records] = rosters.length
    ? await db.$transaction([pendingQuery, recordsQuery], { isolationLevel: "RepeatableRead" })
    : [[], []]
  const pendingBySchool = new Map(pending.map(row => [row.organizationId, row._count._all]))
  const { days, months, today } = attendanceSeries(new Map(rosters.map(r => [r.id, r.span])), records)
  const bySchool = Object.fromEntries(rosters.map(({ id, name, day, span }) => {
    const counts = today.get(id) ?? emptySchoolAttendanceCounts()
    const unconfirmed = pendingBySchool.get(id) ?? 0
    const hasRoster = unconfirmed > 0 || Object.values(counts).some(n => n > 0)
    return [id, {
      name, date: span.date, counts, rate: schoolAttendanceRate(counts),
      unconfirmed: hasRoster ? unconfirmed : null,
      scannersOpen: day.scannersOpen, checkInClosed: day.canReview && !day.hasOverrides,
      needsSetup: !day.schedule && !day.hasOverrides,
      opensAt: !day.hasOverrides && day.phase === "before" && day.schedule ? minuteLabel(day.schedule.opensMinute) : null,
    }] as const
  }))
  return { bySchool, days, months }
}

export type OverviewAttendanceData = Awaited<ReturnType<typeof getOverviewAttendance>>
