import { BentoGrid } from "@/modules/dashboards/bento-grid"
import { MetricCard } from "@/modules/dashboards/components"
import Link from "next/link"

import { UserRole } from "@prisma/client"

import { SuperOverview } from "@/modules/admin/super-overview"
import { workspaceLanguage } from "@/lib/workspace-language"
import { getPrismaClient } from "@/lib/prisma"
import {
  getAcademicYearWhereForAdmin,
  getCampusWhereForAdmin,
  getClassSectionWhereForAdmin,
  getCourseWhereForAdmin,
  getUserWhereForAdmin,
  isSuperAdmin,
  requireAdmin,
} from "@/modules/admin/access"
import { getAdminData } from "@/modules/admin/data"
import { subjectTotal } from "@/modules/admin/components"
import { SchoolAdminOverview } from "@/modules/admin/school-overview"
import { getUnreadMessageCount } from "@/modules/messages/data"
import { getUnreadNotificationCount } from "@/modules/notifications/service"

export const metadata = { title: "Admin overview" }

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ organizationId?: string; viewSaved?:string; scope?: string | string[] }>
}) {
  const [user, params] = await Promise.all([requireAdmin(), searchParams])
  if (!isSuperAdmin(user) && user.roleAssignments.some(({ role }) => role === UserRole.SCHOOL_ADMIN)) {
    return <SchoolAdminOverview admin={user} requestedScope={typeof params.scope === "string" ? params.scope : undefined} />
  }
  const ko = await workspaceLanguage() === "ko"
  if (isSuperAdmin(user)) {
    return <SuperOverview userId={user.id} ko={ko} params={params} />
  }
  const admin = await getAdminData()
  const prisma = getPrismaClient()
  const [
    campusCount,
    yearCount,
    courseCount,
    classSectionCount,
    userCount,
    unreadMessages,
    unreadNotifications,
  ] = await Promise.all([
    prisma.campus.count({
      where: getCampusWhereForAdmin(admin.user),
    }),
    prisma.academicYear.count({
      where: getAcademicYearWhereForAdmin(admin.user),
    }),
    prisma.course.count({
      where: getCourseWhereForAdmin(admin.user),
    }),
    prisma.classSection.count({
      where: getClassSectionWhereForAdmin(admin.user),
    }),
    prisma.user.count({
      where: getUserWhereForAdmin(admin.user),
    }),
    getUnreadMessageCount(admin.user.id),
    getUnreadNotificationCount(admin.user.id),
  ])
  const inbox = (count: number) => ko
    ? count ? `읽지 않음 ${count}건` : "열기"
    : count ? `${count} unread` : "Open"
  // Widget IDs stay the same across language changes and renamed admin tools.
  const metrics = [
    ["organizations", ko ? "학교" : "Organizations", admin.organizations.length, "/admin/organizations"],
    ["campuses", ko ? "캠퍼스" : "Campuses", campusCount, "/admin/campuses"],
    ["academic-years", ko ? "학사 일정" : "Academic Calendar", ko ? `학년도 ${yearCount}개` : `${yearCount} ${yearCount === 1 ? "year" : "years"}`, "/admin/academic-calendar"],
    ["class-sections", ko ? "수업" : "Classes", classSectionCount, "/admin/classes"],
    ["users", ko ? "사용자" : "Users", userCount, "/admin/users"],
    ["messages", ko ? "메시지" : "Messages", inbox(unreadMessages), "/messages"],
    ["notifications", ko ? "알림" : "Notifications", inbox(unreadNotifications), "/notifications"],
  ] as const

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] space-y-5 text-[#2F3A3F]">
      <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl">
        {ko ? `${admin.user.name ?? "학사 직원"}님, 환영합니다` : `Welcome back, ${admin.user.name ?? "there"}`}
      </h1>
      <BentoGrid storageKey={`${admin.user.id}:admin`} title={ko ? "업무 현황" : "Workspace overview"} widgets={metrics.map(([id, label, value, href], index) => ({
        id,
        title: label, kind: "metric", w: index < 4 ? 3 : 4, h: 4,
        accent: index === 0 ? "blue" : index === 1 ? "mint" : "neutral",
        content: id === "class-sections" ? (
          <Link href={href} className="block min-h-11 hover:underline">
            <span className="sr-only">{label} </span>
            <span className="block text-2xl font-semibold tabular-nums">{value}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{ko ? `과목 ${courseCount}개` : subjectTotal(courseCount)}</span>
          </Link>
        ) : <MetricCard label={label} value={value} href={href} />,
      }))} />
    </div>
  )
}
