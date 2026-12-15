import { BentoGrid } from "@/modules/dashboards/bento-grid"
import { MetricCard } from "@/modules/dashboards/components"
import Link from "next/link"
import Image from "next/image"
import type { ReactNode } from "react"
import { Prisma, UserRole } from "@prisma/client"

import { Card, CardContent, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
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
  searchParams: Promise<{ organizationId?: string; scope?: string | string[] }>
}) {
  const [user, params] = await Promise.all([requireAdmin(), searchParams])
  if (!isSuperAdmin(user) && user.roleAssignments.some(({ role }) => role === UserRole.SCHOOL_ADMIN)) {
    return <SchoolAdminOverview admin={user} requestedScope={typeof params.scope === "string" ? params.scope : undefined} />
  }
  const admin = await getAdminData()
  const prisma = getPrismaClient()
  const canFilterOrganizations = isSuperAdmin(admin.user)
  const organizationCards = canFilterOrganizations
    ? await prisma.organization.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          slug: true,
          _count: {
            select: {
              campuses: true,
              users: true,
              courses: true,
              classSections: true,
              fileAssets: true,
            },
          },
        },
      })
    : []
  const organizationLogoRows = organizationCards.length
    ? await prisma.$queryRaw<
        Array<{ id: string; logoFileAssetId: string | null }>
      >`
        SELECT "id", "logoFileAssetId"
        FROM "Organization"
        WHERE "id" IN (${Prisma.join(organizationCards.map((organization) => organization.id))})
      `
    : []
  const roleRows = organizationCards.length
    ? await prisma.userRoleAssignment.groupBy({
        by: ["organizationId", "role"],
        where: {
          organizationId: {
            in: organizationCards.map((organization) => organization.id),
          },
        },
        _count: {
          userId: true,
        },
      })
    : []
  const logoByOrganizationId = new Map(
    organizationLogoRows.map((row) => [row.id, row.logoFileAssetId])
  )
  const roleCountsByOrganizationId = new Map<string, Map<UserRole, number>>()
  for (const row of roleRows) {
    const organizationRoles =
      roleCountsByOrganizationId.get(row.organizationId) ??
      new Map<UserRole, number>()
    organizationRoles.set(row.role, row._count.userId)
    roleCountsByOrganizationId.set(row.organizationId, organizationRoles)
  }
  const selectedOrganizationId =
    organizationCards.find(
      (organization) => organization.id === params.organizationId?.trim()
    )?.id ?? ""
  const selectedOrganization = organizationCards.find(
    (organization) => organization.id === selectedOrganizationId
  )
  const organizationFilter = selectedOrganizationId
    ? { organizationId: selectedOrganizationId }
    : {}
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
      where: {
        AND: [getCampusWhereForAdmin(admin.user), organizationFilter],
      },
    }),
    prisma.academicYear.count({
      where: {
        AND: [getAcademicYearWhereForAdmin(admin.user), organizationFilter],
      },
    }),
    prisma.course.count({
      where: {
        AND: [getCourseWhereForAdmin(admin.user), organizationFilter],
      },
    }),
    prisma.classSection.count({
      where: {
        AND: [getClassSectionWhereForAdmin(admin.user), organizationFilter],
      },
    }),
    prisma.user.count({
      where: {
        AND: [getUserWhereForAdmin(admin.user), organizationFilter],
      },
    }),
    getUnreadMessageCount(admin.user.id),
    getUnreadNotificationCount(admin.user.id),
  ])
  const organizationQuery = selectedOrganizationId
    ? `?organizationId=${selectedOrganizationId}`
    : ""

  const metrics = [
    [
      "Organizations",
      selectedOrganization ? 1 : admin.organizations.length,
      `/admin/organizations${organizationQuery}`,
    ],
    ["Campuses", campusCount, `/admin/campuses${organizationQuery}`],
    ["Academic Calendar", `${yearCount} ${yearCount === 1 ? "year" : "years"}`, `/admin/academic-calendar${organizationQuery}`],
    ["Classes", classSectionCount, `/admin/classes${organizationQuery}`],
    ["Users", userCount, `/admin/users${organizationQuery}`],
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
          title={`Welcome back, ${admin.user.name ?? "there"}`}
          description="Start with academic years, terms, and classes."
        />
        {canFilterOrganizations && <Button asChild>
          <Link href={`/admin/classes/new${organizationQuery}`}>Create class</Link>
        </Button>}
      </div>
      {selectedOrganization ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <span className="font-medium text-primary">
            Viewing: {selectedOrganization.name}
          </span>
          <Link
            className="font-medium text-primary underline-offset-4 hover:underline"
            href="/admin"
          >
            Reset organization
          </Link>
        </div>
      ) : null}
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
      {organizationCards.length ? (
        <section className="space-y-3">
          <BentoGrid storageKey={`${admin.user.id}:organizations`} title="Organizations" widgets={organizationCards.map((organization) => {
              const isSelected = organization.id === selectedOrganizationId
              const roleCounts =
                roleCountsByOrganizationId.get(organization.id) ??
                new Map<UserRole, number>()
              const logoFileAssetId = logoByOrganizationId.get(organization.id)
              const logoUrl = logoFileAssetId
                ? `/api/files/${logoFileAssetId}/download?disposition=inline&thumbnail=1`
                : "/brand/gtcc-logo.png"

              return {
                id: organization.id, title: organization.name, w: 6, h: 14, minW: 4, minH: 10,
                content: (
                <Card
                  className={`lms-card lms-card-hover ${
                    isSelected ? "border-primary ring-2 ring-primary/20" : ""
                  }`}
                  key={organization.id}
                >
                  <Link
                    className="block rounded-lg p-1 transition-colors hover:bg-primary/5"
                    href={`/admin?organizationId=${organization.id}`}
                  >
                    <div className="flex min-w-0 items-center gap-3 px-3 py-3">
                      <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full border bg-white">
                        <Image
                          alt={`${organization.name} logo`}
                          className="h-full w-full object-contain"
                          height={56}
                          src={logoUrl}
                          width={56}
                          unoptimized={Boolean(logoFileAssetId)}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <CardTitle className="truncate text-base">
                          {organization.name}
                        </CardTitle>
                        <p className="truncate text-xs text-muted-foreground">
                          {organization.slug}
                        </p>
                      </span>
                    </div>
                  </Link>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <OrgMetric
                        href={`/admin/campuses?organizationId=${organization.id}`}
                        label="Campuses"
                        value={organization._count.campuses}
                      />
                      <OrgMetric
                        href={`/admin/users?organizationId=${organization.id}`}
                        label="Users"
                        value={organization._count.users}
                      />
                      <OrgMetric
                        href={`/admin/classes?organizationId=${organization.id}`}
                        label="Classes"
                        value={organization._count.classSections}
                        detail={subjectTotal(organization._count.courses)}
                      />
                      <OrgMetric
                        href={`/admin/files?organizationId=${organization.id}`}
                        label="Files"
                        value={organization._count.fileAssets}
                      />
                    </div>
                    <div className="border-t pt-3">
                      <p className="mb-2 text-xs font-medium text-muted-foreground">
                        Users by role
                      </p>
                      <div className="grid grid-cols-2 gap-1 text-xs">
                        {organizationRoleLabels.map(([role, label]) => (
                          <OrgMetric
                            compact
                            href={`/admin/users?organizationId=${organization.id}&role=${role}`}
                            key={role}
                            label={label}
                            value={roleCounts.get(role) ?? 0}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 text-sm">
                      <OrgLink href={`/admin/users?organizationId=${organization.id}`}>
                        Users
                      </OrgLink>
                      <OrgLink
                        href={`/admin/organizations?organizationId=${organization.id}`}
                      >
                        Organization
                      </OrgLink>
                      <OrgLink
                        href={`/admin/campuses?organizationId=${organization.id}`}
                      >
                        Campuses
                      </OrgLink>
                      <OrgLink
                        href={`/admin/academic-calendar?organizationId=${organization.id}`}
                      >
                        Academic Calendar
                      </OrgLink>
                      <OrgLink href={`/admin/files?organizationId=${organization.id}`}>
                        Files
                      </OrgLink>
                    </div>
                  </CardContent>
                </Card>
                ),
              }
            })} />
        </section>
      ) : null}
    </div>
  )
}

const organizationRoleLabels: Array<[UserRole, string]> = [
  [UserRole.SUPER_ADMIN, "Super admin"],
  [UserRole.ORG_ADMIN, "Org admin"],
  [UserRole.SCHOOL_ADMIN, "School admin"],
  [UserRole.ACADEMIC_STAFF, "Staff"],
  [UserRole.INSTRUCTOR, "Instructor"],
  [UserRole.HOMEROOM_TEACHER, "Homeroom"],
  [UserRole.STUDENT, "Student"],
  [UserRole.PARENT, "Parent"],
]

function OrgMetric({
  compact = false,
  detail,
  href,
  label,
  value,
}: {
  compact?: boolean
  detail?: string
  href: string
  label: string
  value: number
}) {
  return (
    <Link
      className={`border-b border-slate-100 px-1 py-2 transition-colors hover:bg-blue-50 ${
        compact ? "flex items-center justify-between gap-2" : "block"
      }`}
      href={href}
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={compact ? "text-sm font-semibold" : "text-lg font-semibold"}>
        {value}{detail && <span className="ml-2 inline-block text-sm font-normal text-muted-foreground">{detail}</span>}
      </p>
    </Link>
  )
}

function OrgLink({
  children,
  href,
}: {
  children: ReactNode
  href: string
}) {
  return (
    <Link
      className="rounded-md border bg-background px-3 py-1.5 font-medium text-primary hover:bg-primary/5"
      href={href}
    >
      {children}
    </Link>
  )
}
