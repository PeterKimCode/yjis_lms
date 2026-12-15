import type { ClassSection } from "@prisma/client"
import { calendarIndex, scheduleStatus } from "@/app/admin/academic-calendar/calendar-health"
import type { Semester, Year } from "@/app/admin/academic-calendar/calendar"
import { dateTimeLocalInTimeZone } from "@/lib/timezone"

type ScheduledClass = Pick<ClassSection, "organizationId" | "campusId" | "academicYearId" | "termId" | "startsAt" | "endsAt">

// Calendar boundaries are inclusive school-local days, whereas an explicit
// class deadline is an instant, just like the one in Classes and enrollment.
export function overviewCalendar(
  years: Omit<Year, "writable">[], terms: Semester[], timezone: string, now: Date,
) {
  const today = dateTimeLocalInTimeZone(now, timezone).slice(0, 10)
  const { byYear, yearById } = calendarIndex(years.map(y => ({ ...y, writable: false })), terms, [])
  const current = new Map<string, Semester>()
  for (const group of byYear.values()) {
    for (const term of group) {
      if (scheduleStatus(term, today) === "In progress") current.set(term.id, term)
    }
  }
  return {
    missingYears: years.filter(y => y.isActive && !byYear.has(y.id)).length,
    inSession(section: ScheduledClass) {
      if ((section.startsAt && now < section.startsAt) || (section.endsAt && now >= section.endsAt)) return false
      const year = yearById.get(section.academicYearId)
      if (!year || year.organizationId !== section.organizationId ||
          (year.campusId && year.campusId !== section.campusId) || scheduleStatus(year, today) !== "In progress") return false
      // Do not infer a whole year of teaching from an unassigned section.
      if (!section.termId) return Boolean(section.startsAt && section.endsAt)
      const term = current.get(section.termId)
      return !!term && term.academicYearId === year.id && (!term.campusId || term.campusId === section.campusId)
    },
  }
}

// Only administrative actions have display text. Audit payloads can contain
// account names, login IDs and reasons, so never expose a raw summary here.
// Deleting a school logs the event under a different, surviving school.
export const adminActivityLabels: Record<string, [string, string]> = {
  "organization.create": ["School added", "학교 추가"],
  "organization.update": ["School updated", "학교 수정"],
  "organization.login_visibility.update": ["Login visibility changed", "로그인 화면 학교 노출 변경"],
  "organization.student_home.update": ["Student home updated", "학생 첫 화면 변경"],
  "login_notice.save": ["Login notice saved", "로그인 공지 저장"],
  "academic_year.create": ["Academic year added", "학년도 추가"],
  "academic_year.update": ["Academic year updated", "학년도 수정"],
  "academic_year.delete": ["Academic year deleted", "학년도 삭제"],
  "term.create": ["Term added", "학기 추가"],
  "term.update": ["Term updated", "학기 수정"],
  "term.delete": ["Term deleted", "학기 삭제"],
  "term.academic_year.repair": ["Term linked to correct year", "학기 소속 학년도 정정"],
  "user.create": ["User added", "사용자 등록"],
  "user.update": ["User updated", "사용자 정보 수정"],
  "user.delete.request": ["User deletion requested", "사용자 삭제 요청"],
  "user.delete.approve": ["User deletion approved", "사용자 삭제 승인"],
  "user.delete.reject": ["User deletion rejected", "사용자 삭제 반려"],
  "course.delete.request": ["Subject deletion requested", "과목 삭제 요청"],
  "course.delete.approve": ["Subject deletion approved", "과목 삭제 승인"],
  "course.delete.reject": ["Subject deletion rejected", "과목 삭제 반려"],
  "classSection.delete.request": ["Class deletion requested", "수업 삭제 요청"],
  "classSection.delete.approve": ["Class deletion approved", "수업 삭제 승인"],
  "classSection.delete.reject": ["Class deletion rejected", "수업 삭제 반려"],
  "class_section.create": ["Class created", "수업 개설"],
  "class_section.update": ["Class updated", "수업 수정"],
  "class_section.instructor.assign": ["Instructor assigned", "담당 교수 배정"],
  "class_section.instructor.remove": ["Instructor removed", "담당 교수 배정 해제"],
  "class_section.student.enroll": ["Student enrollment recorded", "수강 등록"],
  "class_section.student.remove": ["Student enrollment removed", "수강 등록 해제"],
  "class.recruitment.update": ["Class recruitment updated", "수강 신청 설정 변경"],
  "student.campus.change": ["Student campus changed", "학생 캠퍼스 변경"],
  "enrollment.approved": ["Enrollment approved", "수강 신청 승인"],
  "enrollment.rejected": ["Enrollment rejected", "수강 신청 반려"],
  "grade_document.approve": ["Grade document approved", "성적 증명서 발급 승인"],
  "grade_document.reject": ["Grade document rejected", "성적 증명서 발급 반려"],
  "school-attendance.schedule": ["Check-in schedule updated", "등교 일정 수정"],
  "school-attendance.schedule.reset": ["Check-in schedule reset", "등교 일정 초기화"],
  "school-attendance.revise": ["School attendance corrected", "등교 기록 정정"],
  "school-attendance.manual-arrival": ["Arrival recorded manually", "등교 수동 확인"],
  "school-attendance.absence": ["Absence confirmed", "결석 확인"],
  "school-attendance.check-in": ["Arrival checked by QR", "QR 등교 확인"],
  "policy.attendance.save": ["Attendance policy updated", "출석 정책 수정"],
  "policy.video_completion.save": ["Video completion policy updated", "시청 완료 기준 수정"],
  "policy.grading_document.save": ["Grading and documents updated", "성적 및 증명서 정책 수정"],
  "policy.grading_scale.save": ["Grade scale updated", "평점 기준 수정"],
  "policy.defaults.initialize": ["Default policies added", "기본 정책 추가"],
}
