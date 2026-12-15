"use client"

import { BookOpen, ClipboardCheck, FileText, GraduationCap, ListChecks, MessageSquare } from "lucide-react"
import Link from "next/link"
import { type ReactNode, useActionState, useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { AttendanceBadge, attendanceStyle } from "@/modules/attendance/status-display"
import { startConversation } from "@/modules/messages/actions"
import { initialMessageActionState, MESSAGE_BODY_MAX_LENGTH } from "@/modules/messages/types"
import type { StudentSummary } from "./student-summary"

const areas = [
  ["classes", "Classes", "수강", BookOpen],
  ["attendance", "Attendance", "출석", ClipboardCheck],
  ["grades", "Grades", "성적", GraduationCap],
  ["tasks", "Assignments", "과제", ListChecks],
  ["documents", "Documents", "문서", FileText],
  ["messages", "Messages", "메시지", MessageSquare],
] as const

type Area = (typeof areas)[number][0]
type ClassRow = StudentSummary["classes"][number]
const gradeLabels = {
  DRAFT: "초안", SUBMITTED: "제출", REVIEWED: "검토", PUBLISHED: "공개",
  FINALIZED: "확정", CORRECTION_REQUESTED: "정정 요청", CORRECTED: "정정",
}
const schoolLabels = {
  PRESENT: "등교", LATE: "지각", ABSENT: "결석", EXCUSED: "출석 인정",
  EARLY_LEAVE: "조퇴", SICK_LEAVE: "병결", OFFICIAL_ABSENCE: "공결", PENDING: "미확인",
}

export function StudentSummaryPanel({ student, enrollment, family, children }: {
  student: StudentSummary
  enrollment: boolean
  family: boolean
  children?: ReactNode
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const [area, setArea] = useState<Area>("classes")
  const [message, send, sending] = useActionState(startConversation, initialMessageActionState)
  const [body, setBody] = useState("")
  const rows = student.classes.filter((row) => area === "grades" || row.status === "ENROLLED")
  const title = areas.find(([key]) => key === area)
  return <section aria-labelledby="student-summary-heading" className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 id="student-summary-heading" className="text-xl font-semibold">{ko ? "학생 정보" : "Student overview"}</h2>
        <p className="text-sm text-muted-foreground">
          {[student.placement, student.studentNumber && (ko ? "학번 " : "Student no. ") + student.studentNumber].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {enrollment && <Button asChild className="min-h-11"><a href="#student-enrollment">{ko ? "수강 등록·변경" : "Manage enrollment"}</a></Button>}
        <Button asChild variant="outline" className="min-h-11"><a href="#account-details">{ko ? "계정 정보" : "Account details"}</a></Button>
        {family && <Button asChild variant="outline" className="min-h-11"><a href="#linked-parents">{ko ? "학부모 연결" : "Linked parents"}</a></Button>}
      </div>
    </div>
    <div role="group" aria-label={ko ? "학생 정보" : "Student overview"} className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {areas.map(([key, en, kr, Icon]) => key === "documents" && !student.documents && !children ? null :
        <Button type="button" key={key} className="h-auto min-h-11 min-w-0 whitespace-normal px-2.5"
          aria-pressed={area === key} aria-controls="student-summary-content" variant={area === key ? "default" : "outline"}
          onClick={() => setArea(key)}>
          <Icon aria-hidden="true" className="size-4" />{ko ? kr : en}
        </Button>
      )}
    </div>
    <div id="student-summary-content" className="min-w-0 space-y-3">
      <h3 className="text-lg font-semibold">
        {area === "classes" ? (ko ? "수강 중인 수업" : "Current classes") : title?.[ko ? 2 : 1]}
      </h3>
      {area === "documents" ? <>
        {student.documents && (student.documents.length ? <ul className="divide-y border-y">
          {student.documents.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <div className="font-medium">
                {item.documentType === "TRANSCRIPT" ? (ko ? "성적증명서" : "Transcript") : (ko ? "학기 성적표" : "Report card")} {item.termLabel}
              </div>
              <p className="text-sm text-muted-foreground">{item.date} · {ko ? { PENDING: "대기", APPROVED: "승인", REJECTED: "반려" }[item.status] : item.status}</p>
            </div>
            <Button asChild variant="outline" className="min-h-11">
              <Link href={`/admin/grades-documents?tab=requests&status=${item.status}&requestId=${item.id}`}>{ko ? "발급 요청 보기" : "View request"}</Link>
            </Button>
          </li>)}
        </ul> : <p>{ko ? "발급 요청이 없습니다." : "No document requests yet."}</p>)}
        {children}
      </> : area === "messages" ? <>
        <Button asChild className="min-h-11" variant="outline">
          <Link href={`/messages?q=${encodeURIComponent(student.login || student.name)}`}>{ko ? "기존 대화 찾기" : "Find conversations"}</Link>
        </Button>
        {student.canWrite && <form action={send} className="max-w-xl space-y-2">
          <input type="hidden" name="mode" value="DIRECT" />
          <input type="hidden" name="recipientUserId" value={student.id} />
          <label htmlFor="student-message" className="font-medium">{ko ? "받는 학생 " : "To "}{student.name}</label>
          <Textarea id="student-message" name="body" required maxLength={MESSAGE_BODY_MAX_LENGTH} readOnly={sending}
            value={body} onChange={(event) => setBody(event.currentTarget.value)} />
          {!message.ok && message.message && <p role="alert">{message.message}</p>}
          <Button type="submit" className="min-h-11" disabled={sending || !body.trim()}>{ko ? "메시지 보내기" : "Send message"}</Button>
        </form>}
      </> : <>
        {area === "attendance" && <>
          <h4 className="font-medium">{ko ? "최근 등교 기록" : "Recent school attendance"}</h4>
          {student.school.length ? <ul className="flex flex-wrap gap-3">
            {student.school.map((day) => <li key={day.schoolDate} className="flex flex-wrap items-center gap-2 text-sm">
              {day.schoolDate} {day.checkedIn}
              {ko ? <span className={`rounded-full border px-2 py-1 font-medium ${attendanceStyle[day.status].surface}`}>{schoolLabels[day.status]}</span> :
                <AttendanceBadge status={day.status} school />}
            </li>)}
          </ul> : <p className="text-sm text-muted-foreground">{ko ? "등교 기록이 없습니다." : "No school attendance records."}</p>}
          <h4 className="pt-2 font-medium">{ko ? "수업 출석" : "Class attendance"}</h4>
        </>}
        {rows.length ? <>
          <p className="text-sm font-medium">{totalLabel(area, rows, ko)}</p>
          <ul className="divide-y border-y">
            {rows.map((row) => <li className="flex flex-wrap items-center justify-between gap-3 py-3" key={row.id}>
              <div className="min-w-0 basis-full sm:flex-1">
                <h4 className="font-semibold">{row.name}</h4>
                <p className="text-sm text-muted-foreground">{[row.term, row.instructor, row.status === "COMPLETED" && (ko ? "이수" : "Completed")].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="min-w-0 text-sm">{rowLabel(area, row, ko)}</div>
              <Button asChild variant="outline" className="min-h-11">
                <Link href={`/admin/users/${student.id}/classes/${row.id}`}>
                  {area === "classes" ? (ko ? "진도 보기" : "View progress") : (ko ? "수업 기록" : "Class record")}
                  <span className="sr-only"> {row.name}</span>
                </Link>
              </Button>
            </li>)}
          </ul>
        </> : <p className="text-sm text-muted-foreground">{ko ? "표시할 수업이 없습니다." : "No classes to show."}</p>}
      </>}
    </div>
  </section>
}

function totalLabel(area: Area, rows: ClassRow[], ko: boolean) {
  const sum = (value: (row: ClassRow) => number) => rows.reduce((total, row) => total + value(row), 0)
  if (area === "attendance") {
    const sessions = sum((row) => row.attendance.totalSessions)
    const credits = sum((row) => row.attendance.totalSessions * row.attendance.attendanceRate)
    return sessions ? (ko ? "출석률 " : "Attendance rate ") + (credits / sessions).toFixed(1) + "%" : null
  }
  if (area === "grades") {
    const count = rows.filter(({ grade }) => grade?.status === "PUBLISHED" || grade?.status === "FINALIZED").length
    return (ko ? "공개·확정 " : "Published or finalized ") + count + " / " + rows.length
  }
  if (area === "tasks") return (ko ? "제출 " : "Submitted ") + sum((row) => row.submitted) + " / " + sum((row) => row.assignments)
  const lessons = sum((row) => row.lessons)
  const percent = lessons ? (sum((row) => row.completed) * 100 / lessons).toFixed(1) + "%" : "—"
  return [rows.length + (ko ? "개 수업" : " classes"), (ko ? "강의 완료율 " : "Lesson completion ") + percent,
    (ko ? "시험 응시 " : "Quiz attempts ") + sum((row) => row.attempts)].join(" · ")
}

function rowLabel(area: Area, row: ClassRow, ko: boolean) {
  if (area === "attendance") {
    const { totalSessions, attendanceRate, presentCount, lateCount, absentCount, excusedCount } = row.attendance
    return [totalSessions ? attendanceRate.toFixed(1) + "%" : (ko ? "집계 전" : "Not counted"),
      (ko ? "출석 " : "Present ") + presentCount, (ko ? "지각 " : "Late ") + lateCount,
      (ko ? "결석·병결·공결 " : "Absent incl. leave ") + absentCount, (ko ? "출석 인정 " : "Excused ") + excusedCount].join(" · ")
  }
  if (area === "grades") return row.grade ? [row.grade.score, row.grade.letter, ko ? gradeLabels[row.grade.status] : row.grade.status.replaceAll("_", " ")].filter(Boolean).join(" · ") :
    (ko ? "미입력" : "Not entered")
  if (area === "tasks") return (ko ? "제출 " : "Submitted ") + row.submitted + " / " + row.assignments +
    (row.missing ? (ko ? " · 기한 초과 미제출 " : " · Missing after deadline ") + row.missing : "")
  return row.lessons ? row.completed + " / " + row.lessons + (ko ? "강 완료" : " lessons completed") : (ko ? "공개 강의 없음" : "No published lessons")
}
