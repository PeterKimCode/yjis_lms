import type { AttendanceStatus } from "@prisma/client"
import { Check, CircleHelp, Clock, FileText, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { dailyLabels } from "./school-rules"
import { attendanceLabels } from "./smart-shared"

const confirmed = { icon: Check, surface: "border-emerald-300 bg-emerald-50 text-emerald-900", fill: "bg-emerald-600" }
const late = { icon: Clock, surface: "border-amber-300 bg-amber-50 text-amber-950", fill: "bg-amber-500" }
const excused = { icon: FileText, surface: "border-sky-300 bg-sky-50 text-sky-900", fill: "bg-sky-600" }
export const attendanceStyle = {
  PRESENT: confirmed,
  LATE: late,
  EARLY_LEAVE: late,
  ABSENT: { icon: X, surface: "border-rose-300 bg-rose-50 text-rose-900", fill: "bg-rose-600" },
  EXCUSED: excused,
  SICK_LEAVE: excused,
  OFFICIAL_ABSENCE: excused,
  PENDING: { icon: CircleHelp, surface: "border-slate-300 bg-slate-100 text-slate-800", fill: "bg-slate-500" },
} satisfies Record<AttendanceStatus, { icon: typeof Check; surface: string; fill: string }>

export const schoolStatusOrder = ["PRESENT", "LATE", "PENDING", "ABSENT", "EXCUSED"] as const
export const koreanStatus = { PRESENT: "출석", LATE: "지각", PENDING: "미확인", ABSENT: "결석", EXCUSED: "인정 결석",
  EARLY_LEAVE: "조퇴", SICK_LEAVE: "병결", OFFICIAL_ABSENCE: "공결" }

export function AttendanceStatusLabel({ status, school = false, ko }: { status: AttendanceStatus; school?: boolean; ko?: boolean }) {
  const Icon = attendanceStyle[status].icon
  const label = ko ? koreanStatus[status] : school && status in dailyLabels ? dailyLabels[status as keyof typeof dailyLabels] : attendanceLabels[status]
  return <span className="inline-flex items-center gap-1.5"><Icon aria-hidden="true" className="size-4 shrink-0" />{label}</span>
}

export function AttendanceBadge({ status, school, ko }: { status: AttendanceStatus; school?: boolean; ko?: boolean }) {
  return <span className={cn("inline-flex w-fit max-w-full rounded-full border px-2.5 py-1 text-xs font-semibold leading-tight", attendanceStyle[status].surface)}>
    <AttendanceStatusLabel status={status} school={school} ko={ko} />
  </span>
}
