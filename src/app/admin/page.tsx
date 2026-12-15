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
import { AdminPageHeader, subjectTotal } from "@/modules/admin/components"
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
  const metrics = [
    [
      "Organizations",
      admin.organizations.length,
      "/admin/organizations",
    ],
    ["Campuses", campusCount, "/admin/campuses"],
    ["Academic Calendar", `${yearCount} ${yearCount === 1 ? "year" : "years"}`, "/admin/academic-calendar"],
    ["Classes", classSectionCount, "/admin/classes"],
    ["Users", userCount, "/admin/users"],
    ["Messages", unreadMessages ? `${unreadMessages} unread` : "Open", "/messages"],
    [
      "Notifications",
      unreadNotifications ? `${unreadNotifications} unread` : "Open",
      "/notifications",
    ],
  ] as const

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AdminPageHeader
          title={ko ? `${admin.user.name ?? "학사 직원"}님, 환영합니다` : `Welcome back, ${admin.user.name ?? "there"}`}
          description="Start with academic years, terms, and classes."
        />
      </div>
      <BentoGrid storageKey={`${admin.user.id}:admin`} title="Workspace overview" widgets={metrics.map(([label, value, href], index) => ({
        // Reuse the previous widget ID so a customized class position survives.
        id: label === "Classes" ? "class-sections" : label === "Academic Calendar" ? "academic-years" : label.toLowerCase().replaceAll(" ", "-"),
        title: label, kind: "metric", w: index < 2 ? 6 : 4, h: 4,
        accent: index === 0 ? "blue" : index === 1 ? "mint" : "neutral",
        content: label === "Classes" ? (
          <Link href={href} className="lms-card-hover">
            <span className="sr-only">Classes </span>
            <span className="block text-[32px] leading-[1.2] font-semibold">{value}</span>
            <span className="mt-2 block text-sm text-muted-foreground">{subjectTotal(courseCount)}</span>
          </Link>
        ) : <MetricCard label={label} value={value} href={href} />,
      }))} />
    </div>
  )
}
