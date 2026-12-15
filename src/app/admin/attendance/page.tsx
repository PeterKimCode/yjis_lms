import { getPrismaClient } from "@/lib/prisma"
import { schoolFilter } from "@/lib/school-workspace"
import { workspaceLanguage } from "@/lib/workspace-language"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { AdminAttendanceTabs } from "@/modules/attendance/admin-tabs"
import { AttendanceBadge, AttendanceStatusLabel, attendanceStyle, koreanStatus } from "@/modules/attendance/status-display"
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
  const ko = await workspaceLanguage() === "ko"
  const q = (await searchParams).q?.trim() ?? ""
  const sessions = await getPrismaClient().attendanceSession.findMany({
    where: {
      organizationId: await schoolFilter(),
      classSection: getClassSectionWhereForAdmin(admin),
      OR: [{ qrOpenedAt: null }, { qrFinalizedAt: { not: null } }],
    },
    select: {
      takenAt: true,
      organization: { select: { timezone: true } },
      classSection: {
        select: {
          name: true,
          campus: { select: { name: true } },
          course: { select: { title: true } },
          term: { select: { name: true } },
        },
      },
      records: {
        select: {
          id: true, status: true,
          student: { select: { name: true, email: true } },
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
      termName: session.classSection.term?.name ?? (ko ? "학기 미지정" : "No term"),
      campusName: session.classSection.campus?.name ?? (ko ? "학교 전체" : "Organization-wide"),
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
      koreanStatus[row.status],
    ])
  )

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={ko ? "수업 출석부" : "Attendance"}
        description={ko ? "수업, 학생, 학기, 캠퍼스별 출석 현황" : "Scoped attendance overview by class, student, term, and campus."}
      />
      <AdminAttendanceTabs view="records" />
      <SearchForm q={q} placeholder={ko ? "출석 상태, 수업, 학생 검색" : "Search attendance, classes, students..."} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <SummaryCard label={ko ? "전체 수업 횟수" : "Total sessions"} value={sessions.length} />
        <SummaryCard ko={ko} status="PRESENT" value={summary.presentCount} />
        <SummaryCard ko={ko} status="LATE" value={summary.lateCount} />
        <SummaryCard ko={ko} status="ABSENT" value={summary.absentCount} />
        <SummaryCard
          label={ko ? "출석률" : "Attendance rate"}
          value={summary.totalSessions ? `${summary.attendanceRate.toFixed(1)}%` : (ko ? "기록 없음" : "No records")}
        />
      </div>
      <DataTable
        empty={ko ? "조회할 출석 기록이 없습니다." : "No attendance sessions are available for your scope."}
        headers={ko ? ["수업", "학생", "상태", "과목", "학기", "캠퍼스", "수업 일시"] : ["Class", "Student", "Status", "Course", "Term", "Campus", "Session time"]}
        minWidth="min-w-[900px]"
        rows={filteredRows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="font-medium">{row.className}</TableCell>
            <TableCell>
              <div className="font-medium">{row.studentName}</div>
              <div className="text-xs text-muted-foreground">{row.studentEmail}</div>
            </TableCell>
            <TableCell><AttendanceBadge ko={ko} status={row.status} /></TableCell>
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
  ko,
}: {
  label?: string
  ko?: boolean
  value: string | number
  status?: AttendanceStatus
}) {
  return (
    <div className={`rounded-lg border p-4 ${status ? attendanceStyle[status].surface : "bg-white"}`}>
      <div className="text-sm">{status ? <AttendanceStatusLabel ko={ko} status={status} /> : label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  )
}
