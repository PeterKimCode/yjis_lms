import { BentoGrid } from "@/modules/dashboards/bento-grid"
import { MetricCard } from "@/modules/dashboards/components"
import Link from "next/link"
import Image from "next/image"

import { Prisma, UserRole } from "@prisma/client"

import { schoolView } from "@/lib/school-workspace"
import { workspaceLanguage } from "@/lib/workspace-language"
import { chooseSchool, saveSchoolView } from "@/modules/admin/school-workspace-actions"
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
  searchParams: Promise<{ organizationId?: string; viewSaved?:string; scope?: string | string[] }>
}) {
  const [user, params] = await Promise.all([requireAdmin(), searchParams])
  if (!isSuperAdmin(user) && user.roleAssignments.some(({ role }) => role === UserRole.SCHOOL_ADMIN)) {
    return <SchoolAdminOverview admin={user} requestedScope={typeof params.scope === "string" ? params.scope : undefined} />
  }
  const admin = await getAdminData()
  const prisma = getPrismaClient()
  const ko=await workspaceLanguage()==="ko"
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
      (organization) => organization.id === (admin.focus || params.organizationId?.trim())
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

  if(canFilterOrganizations) {
    const [enrollments,documents,view]=await Promise.all([
      prisma.enrollmentRequest.count({where:{status:"PENDING",classSection:organizationFilter}}),
      prisma.gradeDocumentRequest.count({where:{status:"PENDING",student:organizationFilter}}),
      selectedOrganizationId?schoolView(selectedOrganizationId):"standard",
    ])
    const rows=organizationCards.filter(org=>!selectedOrganization||org.id===selectedOrganizationId)
    const actions=[
      [ko?"수강 신청":"Enrollment requests",enrollments,"/admin/enrollment-requests?status=PENDING"],
      [ko?"증명서 발급":"Grade documents",documents,"/admin/grades-documents?tab=requests&status=PENDING"],
    ] as const
    return <div className="mx-auto w-full max-w-[1120px] space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold sm:text-3xl">{ko?"학교 관리":"School management"}</h1>
        <Button asChild><Link href={`/admin/classes/new${organizationQuery}`}>{ko?"수업 개설":"Create class"}</Link></Button>
      </div>
      <section>
        <h2 className="mb-3 text-xl font-semibold">{ko?"처리할 일":"Pending reviews"}</h2>
        {actions.map(([label,num,url])=><div key={url} className="flex flex-wrap items-center justify-between gap-2 border-b py-3">
          <span className="font-medium">{label} <strong className="ml-2 tabular-nums">{num}</strong></span>
          <Button asChild variant="outline"><Link href={url} aria-label={(ko ? "검토 " : "Review ") + label}>{ko?"검토":"Review"}</Link></Button>
        </div>)}
      </section>
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">{ko?"학교별 현황":"Schools"} ({rows.length})</h2>
          {selectedOrganization && <form action={chooseSchool}><input type="hidden" name="school" value="" />
            <Button variant="outline">{ko?"전체 학교 보기":"Reset organization"}</Button></form>}
        </div>
        <div className="hidden grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,0.6fr))_minmax(0,1.6fr)] gap-3 rounded-md bg-sidebar px-3 py-3 font-medium xl:grid">
          {(ko?["학교","학생","교수","수업","바로가기"]:["School","Students","Instructors","Classes","Actions"]).map(label=><span key={label}>{label}</span>)}
        </div>
        {rows.map(org=>{
          const roles=roleCountsByOrganizationId.get(org.id)
          const logo=logoByOrganizationId.get(org.id)
          const suffix="?organizationId="+org.id
          return <div key={org.id} className="grid grid-cols-3 items-center gap-3 border-b py-4 tabular-nums sm:px-3 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,0.6fr))_minmax(0,1.6fr)]">
            <form className="col-span-full xl:col-span-1" action={chooseSchool}>
              <input type="hidden" name="school" value={org.id} />
              <button type="submit" className="flex min-h-11 items-center gap-3 text-left font-semibold break-words hover:underline">
                <Image alt="" width={40} height={40} unoptimized src={logo?"/api/files/"+logo+"/download?disposition=inline&thumbnail=1":"/icon.svg"} className="size-10 shrink-0 object-contain"/>
                <span className="wrap-anywhere">{org.name}<span className="block text-sm font-normal text-muted-foreground">{org.slug}</span></span>
              </button>
            </form>
            {([["STUDENT",ko?"학생":"Students"],["INSTRUCTOR",ko?"교수":"Instructors"],["",ko?"수업":"Classes"]] as const).map(([role,label])=>
              <Link key={label} className="flex min-h-11 min-w-0 flex-col items-start gap-1 font-semibold text-primary hover:underline sm:flex-row sm:flex-wrap sm:items-center" href={role?"/admin/users"+suffix+"&role="+role:"/admin/classes"+suffix} aria-label={org.name+" "+label}>
                <span className="text-sm font-normal text-foreground wrap-anywhere xl:sr-only">{label}</span>
                {role?roles?.get(role)??0:org._count.classSections}
              </Link>)}
            <div className="col-span-full flex flex-wrap gap-2 xl:col-span-1">
              <Button variant="outline" asChild><Link href={"/admin/users"+suffix}>{ko?"사용자":"Users"}</Link></Button>
              <Button variant="outline" asChild><Link href={"/admin/classes"+suffix}>{ko?"수강 등록":"Enroll students"}</Link></Button>
            </div>
          </div>
        })}
        {!rows.length && <p>{ko?"등록된 학교가 없습니다.":"No schools yet."}</p>}
      </section>
      {selectedOrganization && <>
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">{selectedOrganization.name}</h2>
          <div className="flex flex-wrap gap-4">{metrics.slice(0,5).map(([label,value,url],i)=><Link key={url} className="inline-flex min-h-11 items-center gap-2 text-primary hover:underline" href={url}>
            {ko?["학교","캠퍼스","학사 일정","수업","사용자"][i]:label} {value}</Link>)}
            <Link href={"/admin/files"+organizationQuery} className="inline-flex min-h-11 items-center text-primary">{ko?"파일":"Files"} {selectedOrganization._count.fileAssets}</Link>
          </div>
          <div className="flex flex-wrap gap-4">{organizationRoleLabels.map(([role,label],i)=>{
            const count=roleCountsByOrganizationId.get(selectedOrganizationId)?.get(role)
            return count?<Link key={role} href={"/admin/users"+organizationQuery+"&role="+role} className="text-primary hover:underline">
              {ko?["슈퍼 관리자","조직 관리자","학교 관리자","학사 직원","교수","담임","학생","학부모"][i]:label} {count}</Link>:null
          })}</div>
          <form action={saveSchoolView} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="school" value={selectedOrganizationId} />
            <label className="grid min-w-0 gap-2 font-semibold">{ko?"학생 첫 화면 기본값":"Default student home"}
              <select name="mode" key={selectedOrganizationId+view} defaultValue={view} className="h-11 min-w-0 max-w-full rounded-lg border bg-white px-2 font-normal">
                <option value="standard">{ko?"일반 모드":"Standard"}</option>
                <option value="simple">{ko?"간편 모드 / 강의 우선":"Simple / lessons first"}</option>
                <option value="campus">{ko?"등교 출석 및 과제 우선":"School check-in and tasks first"}</option>
                <option value="university">{ko?"수강 신청 및 증명서 우선":"Enrollment and documents first"}</option>
              </select>
            </label>
            <Button type="submit">{ko?"저장":"Save"}</Button>
            {params.viewSaved==="1" && <span role="status">{ko?"저장했습니다":"Saved"}</span>}
          </form>
        </section>
      </>}
    </div>
  }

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
