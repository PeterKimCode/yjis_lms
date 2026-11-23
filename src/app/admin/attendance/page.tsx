import { getPrismaClient } from "@/lib/prisma"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { AdminAttendanceTabs } from "@/modules/attendance/admin-tabs"
import { AttendanceBadge, AttendanceStatusLabel, attendanceStyle } from "@/modules/attendance/status-display"
import type { AttendanceStatus } from "@prisma/client"
import {
  getClassSectionWhereForAdmin,
  requireAdmin,
} from "@/modules/admin/access"
import {
  AdminPageHeader,
  DataTable,
  SearchForm,
  TableCell,
  TableRow,
  matchesSearch,
} from "@/modules/admin/components"
import {
  getAttendanceSummary,
  normalizeAttendancePolicy,
} from "@/modules/attendance/summary"

export default async function AdminAttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>
}) {
  const admin = await requireAdmin()
  const q = (await searchParams).q?.trim() ?? ""
  const sessions = await getPrismaClient().attendanceSession.findMany({
    where: {
      classSection: getClassSectionWhereForAdmin(admin),
      OR: [{ qrOpenedAt: null }, { qrFinalizedAt: { not: null } }],
    },
    include: {
      organization: { select: { timezone: true } },
      classSection: {
        include: {
          campus: true,
          course: true,
          term: true,
        },
      },
      classSession: true,
      records: {
        include: {
          student: true,
        },
      },
    },
    orderBy: { takenAt: "desc" },
  })
  const records = sessions.flatMap((session) => session.records)
  const summary = getAttendanceSummary(records, normalizeAttendancePolicy(null))
  const recordRows = sessions.flatMap((session) =>
    session.records.map((record) => ({
      id: record.id,
      className: session.classSection.name,
      courseName: session.classSection.course.title,
      termName: session.classSection.term?.name ?? "No term",
      campusName: session.classSection.campus?.name ?? "Organization-wide",
      studentName: record.student.name,
      studentEmail: record.student.email ?? "-",
      status: record.status,
      takenAt: session.takenAt,
      timezone: session.organization.timezone,
    }))
  )
  const filteredRows = recordRows.filter((row) =>
    matchesSearch(q, [
      row.className,
      row.courseName,
      row.termName,
      row.campusName,
      row.studentName,
      row.studentEmail,
      row.status,
    ])
  )

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Attendance"
        description="Scoped attendance overview by class, student, term, and campus."
      />
      <AdminAttendanceTabs view="records" />
      <SearchForm q={q} placeholder="Search attendance, classes, students..." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard label="Total sessions" value={sessions.length} />
        <SummaryCard label="Present" status="PRESENT" value={summary.presentCount} />
        <SummaryCard label="Late" status="LATE" value={summary.lateCount} />
        <SummaryCard label="Absent" status="ABSENT" value={summary.absentCount} />
        <SummaryCard
          label="Attendance rate"
          value={summary.totalSessions ? `${summary.attendanceRate.toFixed(1)}%` : "No records"}
        />
      </div>
      <DataTable
        empty="No attendance sessions are available for your scope."
        headers={["Class", "Student", "Status", "Course", "Term", "Campus", "Session time"]}
        minWidth="min-w-[900px]"
        rows={filteredRows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="font-medium">{row.className}</TableCell>
            <TableCell>
              <div className="font-medium">{row.studentName}</div>
              <div className="text-xs text-muted-foreground">{row.studentEmail}</div>
            </TableCell>
            <TableCell><AttendanceBadge status={row.status} /></TableCell>
            <TableCell>{row.courseName}</TableCell>
            <TableCell>{row.termName}</TableCell>
            <TableCell>{row.campusName}</TableCell>
            <TableCell>{formatDateTimeInTimeZone(row.takenAt, row.timezone)}</TableCell>
          </TableRow>
        ))}
      />
    </div>
  )
}

function SummaryCard({
  label,
  value,
  status,
}: {
  label: string
  value: string | number
  status?: AttendanceStatus
}) {
  return (
    <div className={`rounded-lg border p-4 ${status ? attendanceStyle[status].surface : "bg-white"}`}>
      <div className="text-sm">{status ? <AttendanceStatusLabel status={status} /> : label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  )
}
