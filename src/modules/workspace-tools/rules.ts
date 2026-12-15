import type { Prisma } from "@prisma/client"
import { dateTimeLocalInTimeZone } from "@/lib/timezone"
import type { requireAuth } from "@/modules/auth/permissions"
import { getPostLoginPath } from "@/modules/auth/roles"
import type { WorkspaceEvent, WorkspaceHit } from "./types"

export type Viewer = Awaited<ReturnType<typeof requireAuth>>
export type Home = Exclude<ReturnType<typeof getPostLoginPath>, "/">

export function schoolOnly(user: Viewer) {
  return user.roleAssignments.some(a => a.role === "SCHOOL_ADMIN") &&
    !user.roleAssignments.some(a => a.role === "SUPER_ADMIN")
}

type MenuLink = [href: string, label: string, ko: string, keywords?: string]

// Menu search uses the same landing role as the authenticated workspace.
// Keep grades/documents, admissions, login notices restricted to their reviewers.
export function menuHits(user: Viewer, query: string, organizationId?: string): WorkspaceHit[] {
  const home = getPostLoginPath(user.roleAssignments)
  if (home === "/") return []
  const links: MenuLink[] = [
    [home, "Overview", "첫 화면", "홈 대시보드 home dashboard"],
    ["/messages", "Messages", "메시지", "문의 쪽지"],
    ["/notifications", "Notifications", "알림"],
  ]
  if (home === "/admin") {
    const superAdmin = user.roleAssignments.some(a => a.role === "SUPER_ADMIN")
    const staff = schoolOnly(user)
    links.push(
      ["/admin/classes", "Classes", "수업 관리", "과목 분반 수강 등록 subjects courses enroll"],
      ["/admin/attendance/today", "Attendance", "출석", "등교 출결 QR"],
      ["/admin/users", "Users", "사용자", "교수 교사 학생 student instructor"],
      ["/admin/users/new", "Create user", "사용자 등록", "학생 추가"],
      ["/admin/files", "Files", "파일"],
    )
    if (staff || superAdmin) links.push(
      ["/admin/enrollment-requests", "Enrollment requests", "수강 신청", "수강 승인"],
      ["/admin/grades-documents", "Grades & Documents", "성적 및 증명서", "발급 성적표 transcript"],
      ["/admin/login-notices", "Login notices", "로그인 공지"],
    )
    if (superAdmin) links.push(["/admin/classes/new", "Create class", "수업 개설"])
    if (!staff) links.push(
      ["/admin/boards", "Boards", "게시판"],
      ["/admin/audit-logs", "Audit logs", "감사 로그"],
      ["/admin/organizations", "Organizations", "학교", "조직"],
      ["/admin/campuses", "Campuses", "캠퍼스"],
      ["/admin/departments", "Departments", "학과"],
      ["/admin/academic-calendar", "Academic calendar", "학사 일정", "학년도 학기 term"],
      ["/admin/grade-levels", "Grade levels", "학년"],
      ["/admin/homerooms", "Homerooms", "학급"],
      ["/admin/policies", "Policies", "학교 정책"],
    )
  } else if (home === "/student") {
    links.push(
      ["/student#classes", "My classes", "내 수업", "강의 진도"],
      ["/student/tasks?kind=assignments", "Assignments", "과제"],
      ["/student/tasks?kind=quizzes", "Exams / Quiz", "시험과 퀴즈", "평가"],
      ["/student/school-attendance", "School attendance", "학교 출석", "등교 출결 QR"],
      ["/student/catalog", "Browse classes", "수업 둘러보기", "수강 신청"],
      ["/student#grade-documents", "Documents", "증명서", "성적표 발급 transcript"],
    )
  } else if (home === "/instructor") {
    links.push(["/instructor#classes", "My classes", "담당 수업", "교수 강의 과제 채점 출석 grades attendance"])
  } else {
    links.push(["/parent#family", "Linked students", "연결된 자녀", "학생"])
  }

  return links.filter(link => link.slice(1).join(" ").toLowerCase().includes(query.toLowerCase())).map(([path, title, titleKo]) => {
    if (organizationId && path === "/admin/attendance/today" && user.roleAssignments.some(a => a.role === "SUPER_ADMIN")) {
      return { kind: "menu", title, titleKo, subtitle: "", href: path + "?scope=" + encodeURIComponent("school:" + organizationId) }
    }
    const href = organizationId && home === "/admin" && path.startsWith("/admin")
      ? path + "?organizationId=" + encodeURIComponent(organizationId) : path
    return { kind: "menu", title, titleKo, subtitle: "", href }
  })
}

// Use a real roster or a current parent link, not just the learner's home school.
// Students may see previously completed classes in search, not in upcoming work.
export function learnerScope(user: Viewer, home: Home, calendar: boolean): Prisma.EnrollmentWhereInput {
  const status = { in: calendar ? ["ENROLLED"] : ["ENROLLED", "COMPLETED"] } satisfies Prisma.EnumEnrollmentStatusFilter
  if (home === "/student") return { status, studentId: user.id }
  if (home === "/parent") return {
    status, student: { isActive: true, studentParentRelations: { some: { parentId: user.id } } },
  }
  return { OR: [] }
}

export function teachingScope(user: Viewer): Prisma.ClassSectionWhereInput {
  return {
    OR: user.roleAssignments
      .filter(a => a.role === "INSTRUCTOR" || a.role === "HOMEROOM_TEACHER")
      .map(a => ({
        organizationId: a.organizationId,
        ...(a.campusId ? { OR: [{ campusId: a.campusId }, { campusId: null }] } : {}),
        AND: [{ OR: [
          { instructors: { some: { instructorId: user.id, organizationId: a.organizationId } } },
          ...(a.role === "HOMEROOM_TEACHER" ? [{ homeroom: { teacherId: user.id, organizationId: a.organizationId } }] : []),
        ] }],
      })),
  }
}

export function sectionUrl(home: Home, classId: string, child?: string) {
  const root = home === "/parent" ? "/parent/students/" + encodeURIComponent(child!) : home
  return root + "/classes/" + encodeURIComponent(classId)
}

export function eventLink(home: Home, path: string, kind: WorkspaceEvent["kind"], id: string) {
  if (home === "/admin") return path
  const key = encodeURIComponent(id)
  switch (kind) {
    case "session": return path + "?tab=attendance&view=sessions"
    case "assignment": return path + "?tab=assessments&view=assignments&assignmentId=" + key
    case "exam": return path + "?tab=assessments&view=quizzes&quizId=" + key
    case "lesson": return home === "/student" ? path + "/lessons/" + key : path + "?tab=lessons&lessonId=" + key
    default: return path
  }
}

// The UTC window covers all school offsets, even across DST. Filter to the
// actual month only after converting the instant to the class school's clock.
export function monthWindow(month: string) {
  const [year, index] = month.split("-").map(Number)
  return { gte: new Date(Date.UTC(year, index - 1, 0)), lt: new Date(Date.UTC(year, index, 2)) }
}

export function eventClock(date: Date, timeZone: string, allDay: boolean) {
  // Term and academic year dates are entered as calendar dates, stored at UTC midnight.
  if (allDay) return { day: date.toISOString().slice(0, 10), time: "" }
  const [day, time] = dateTimeLocalInTimeZone(date, timeZone).split("T")
  return { day, time }
}
