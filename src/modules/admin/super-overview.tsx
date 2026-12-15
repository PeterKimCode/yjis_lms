import Image from "next/image"
import Link from "next/link"
import { BookOpen, Building2, CheckCircle2, ClipboardList, GraduationCap, MapPin, Plus, School, Users, TriangleAlert, UserPlus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { schoolFilter, schoolView } from "@/lib/school-workspace"
import { dateTimeLocalInTimeZone } from "@/lib/timezone"
import { getOverviewData, type OverviewActivity, type OverviewCounts, type OverviewSchool } from "./overview-data"
import { getOverviewAttendance } from "./overview-attendance-data"
import { OverviewAttendance } from "./overview-attendance"
import { OverviewDirectory, SchoolStatus, ScopeFocus } from "./overview-directory"
import { overviewLinks } from "./overview-links"
import { roleName } from "./role-options"
import { chooseSchool, saveSchoolView } from "./school-workspace-actions"

function AllSchools({ ko }: { ko: boolean }) {
  return <form action={chooseSchool}>
    <input type="hidden" name="school" value="" />
    <Button variant="outline" type="submit"><Building2 aria-hidden />{ko ? "전체 학교" : "All schools"}</Button>
  </form>
}

function Headline({ school, ko }: { school?: OverviewSchool; ko: boolean }) {
  const links = overviewLinks(school?.id)
  return <header className="flex flex-wrap items-center justify-between gap-4">
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {school && <Image alt="" width={44} height={44} unoptimized className="size-11 shrink-0 object-contain"
          src={school.logoFileAssetId ? "/api/files/" + school.logoFileAssetId + "/download?disposition=inline&thumbnail=1" : "/icon.svg"} />}
        <h1 id="overview-title" tabIndex={-1} className="min-w-0 text-2xl font-semibold tracking-tight sm:text-3xl">
          {school?.name ?? (ko ? "전체 학교 현황" : "School overview")}
        </h1>
      </div>
      {school && <SchoolStatus school={school} ko={ko} />}
    </div>
    <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-1 max-sm:@min-[17.5rem]/overview:grid-cols-2 max-sm:[&_button]:w-full max-sm:[&_a]:px-2 max-sm:[&_a]:text-sm max-sm:[&_button]:text-sm max-sm:[&_svg]:hidden">
      {school && <AllSchools ko={ko} />}
      {school?.isActive === false ? <Button asChild>
        <Link href={links.settings}>{ko ? "학교 설정" : "School settings"}</Link>
      </Button> : <>
        <Button variant="outline" asChild><Link href={links.createUser}><UserPlus aria-hidden />
          {ko ? "사용자 등록" : "Create user"}</Link></Button>
        <Button variant={school?.enrollableClasses ? "outline" : "default"} asChild>
          <Link href={links.createClass}><Plus aria-hidden />{ko ? "수업 개설" : "Create class"}</Link>
        </Button>
        {!!school?.enrollableClasses && <Button asChild>
          <Link href={links.classes("enroll")}>{ko ? "수강 등록" : "Enroll students"}</Link>
        </Button>}
      </>}
    </div>
  </header>
}

const number = (value: number) => value.toLocaleString("en-US")

function Metrics({ schools, school, totals, ko }: {
  schools: OverviewSchool[]; school?: OverviewSchool; totals: OverviewCounts; ko: boolean
}) {
  const links = overviewLinks(school?.id)
  const active = school ? school.activeCampuses : schools.filter(s => s.isActive).length
  const metrics = [
    { Icon: school ? MapPin : School,
      label: school ? ko ? "캠퍼스" : "Campuses" : ko ? "학교" : "Schools",
      count: school ? school.campuses : schools.length, href: school ? links.campuses : "#schools",
      tone: active ? "text-[#12634B]" : undefined,
      detail: ko ? `활성 ${number(active)}` : `${number(active)} active` },
    { Icon: GraduationCap, label: ko ? "소속 학생" : "Students", count: totals.students, href: links.active("STUDENT"),
      detail: ko ? `실제 수강생 ${number(totals.enrolledStudents)}` : `${number(totals.enrolledStudents)} enrolled ${totals.enrolledStudents === 1 ? "learner" : "learners"}` },
    { Icon: Users, label: ko ? "교수" : "Instructors", count: totals.instructors, href: links.active("TEACHING"),
      detail: ko ? "담임 포함" : "Incl. homeroom teachers" },
    { Icon: BookOpen, label: ko ? "전체 수업" : "Classes", count: totals.classes, href: links.classes(),
      tone: totals.currentClasses ? "text-[#1D4ED8]" : undefined,
      detail: ko ? `진행 중 ${number(totals.currentClasses)}` : `${number(totals.currentClasses)} in progress` },
  ]
  return <div className="grid grid-cols-2 gap-y-4 rounded-lg bg-[#F7F8FA] py-4 tabular-nums @min-[45rem]/overview:grid-cols-4">
    {metrics.map(({ Icon, label, count, href, detail, tone }) => <Link key={label} href={href}
      className="group grid min-w-0 content-start gap-1 px-3 even:border-l @min-[36rem]/overview:px-5 @min-[45rem]/overview:not-first:border-l">
      <span className="flex items-center gap-2 text-sm font-semibold group-hover:underline @min-[21rem]/overview:text-base">
        <Icon className="size-[1.125rem] shrink-0 text-primary" aria-hidden />{label}
      </span>
      <strong className="text-3xl font-semibold">{number(count)}</strong>
      <span className={`text-sm ${tone ?? "text-muted-foreground"}`}>{detail}</span>
    </Link>)}
  </div>
}

function Reviews({ totals, ko, id, legacy }: {
  totals: OverviewCounts; ko: boolean; id?: string; legacy: boolean
}) {
  const links = overviewLinks(id)
  const requests = [
    { label: ko ? "수강 신청" : "Enrollment requests", count: totals.pendingEnrollments,
      href: "/admin/enrollment-requests?status=PENDING", needsFilter: true },
    { label: ko ? "성적표 발급" : "Grade documents", count: totals.pendingDocuments,
      href: "/admin/grades-documents?tab=requests&status=PENDING", needsFilter: true },
    { label: ko ? "사용자 삭제" : "User deletions", count: totals.pendingUserDeletions, href: links.deleteUsers },
    { label: ko ? "과목·수업 삭제" : "Subject or class deletions", count: totals.pendingResourceDeletions, href: links.deleteResources },
  ].filter(item => item.count)
  const issues = [
    { label: ko ? "학기 없는 학년도" : "Years without terms", count: totals.missingYears, href: links.setup },
    { label: ko ? "학기 미지정 수업" : "Classes without a term", count: totals.missingTerms, href: links.classes("no-term") },
    { label: ko ? "교수 미지정 수업" : "Classes without an instructor", count: totals.missingInstructors, href: links.classes("unassigned") },
    { label: ko ? "수강생 없는 수업" : "Classes without students", count: totals.missingStudents, href: links.classes("empty") },
  ].filter(item => item.count)
  const action = "inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-left text-sm font-medium hover:bg-white hover:underline @max-[36rem]/overview:w-full @max-[36rem]/overview:justify-between @max-[36rem]/overview:px-0"
  const allClear = <p className="flex items-center gap-1.5 text-sm font-medium text-[#12634B]">
    <CheckCircle2 className="size-4 shrink-0" aria-hidden />{ko ? "대기 중인 요청이 없습니다." : "No pending reviews."}
  </p>
  const columns = issues.length === 4 ? "@min-[72rem]/overview:grid-cols-4"
    : issues.length === 3 ? "@min-[56rem]/overview:grid-cols-3" : ""
  return <div className="space-y-3">
    {requests.length ? <section className="flex flex-wrap items-center gap-x-3 rounded-lg bg-[#F7F8FA] px-3 py-2 @max-[36rem]/overview:[&_form]:w-full sm:px-4">
      <h2 className="flex items-center gap-2 font-semibold"><ClipboardList className="size-5" aria-hidden />
        {ko ? "처리 대기" : "Pending reviews"}</h2>
      {requests.map(({ href, count, label, needsFilter }) => {
        const content = <>{label}<strong className="rounded bg-primary px-2 py-0.5 text-primary-foreground tabular-nums">{number(count)}</strong></>
        return legacy && needsFilter ? <form key={href} action={chooseSchool}>
          <input type="hidden" name="school" value={id} />
          <input type="hidden" name="from" value={href} />
          <button className={action}>{content}</button>
        </form> : <Link key={href} href={href} className={action}>{content}</Link>
      })}
    </section> : !issues.length && allClear}
    {!!issues.length && <section className={`space-y-2 rounded-lg border border-[#EFDBB7] bg-[#FFFBF2] px-3 py-2.5 sm:px-4 ${issues.length === 1 && requests.length ? "@min-[36rem]/overview:flex @min-[36rem]/overview:items-center @min-[36rem]/overview:gap-6 @min-[36rem]/overview:space-y-0" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-[#783B0B]"><TriangleAlert aria-hidden className="size-5" />
          {ko ? "확인 필요" : "Needs attention"}</h2>
        {!requests.length && allClear}
      </div>
      <div className={`grid gap-y-1 ${issues.length > 1 ? "@min-[36rem]/overview:grid-cols-2" : "max-w-sm"} ${columns}`}>
        {issues.map(item => <Link key={item.href} href={item.href}
          className="overview-issue flex min-h-11 items-center justify-between gap-2 border-[#EFDBB7] text-left text-sm font-medium text-[#523914] hover:underline @min-[36rem]/overview:text-[0.9375rem]">
          {item.label}<strong className="rounded-md bg-[#FFEDCD] px-2 py-0.5 text-base font-semibold text-[#863900] tabular-nums">{number(item.count)}</strong>
        </Link>)}
      </div>
    </section>}
  </div>
}

function RecentActivity({ items, ko, scoped }: { items: OverviewActivity[]; ko: boolean; scoped: boolean }) {
  return <section className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">{ko ? "최근 관리 기록" : "Recent activity"}</h2>
      {!scoped && <Link className="inline-flex min-h-11 items-center font-medium text-primary hover:underline"
        href="/admin/audit-logs">{ko ? "감사 로그" : "Audit logs"}</Link>}
    </div>
    {items.length ? <ul className="mt-2 divide-y">
      {items.map(item => <li key={item.id}>
        <Link href={"/admin/audit-logs/" + encodeURIComponent(item.id)} prefetch={false}
          className="group flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded py-2">
          <div className="min-w-0">
            <span className="font-medium group-hover:underline">{ko ? item.labelKo : item.label}</span>
            {!scoped && <p className="text-sm text-muted-foreground">{item.schoolName}</p>}
          </div>
          <time dateTime={item.createdAt} className="text-sm text-muted-foreground tabular-nums">
            {dateTimeLocalInTimeZone(item.createdAt, item.timezone).replace("T", " ")}
          </time>
        </Link>
      </li>)}
    </ul> : <p className="mt-3 text-muted-foreground">{ko ? "아직 관리 기록이 없습니다." : "No recent administrative activity."}</p>}
  </section>
}

const roleLabels = {
  SUPER_ADMIN: "슈퍼 관리자", ORG_ADMIN: "조직 관리자", SCHOOL_ADMIN: "학교 관리자",
  ACADEMIC_STAFF: "학사 직원", INSTRUCTOR: "교수", HOMEROOM_TEACHER: "담임", STUDENT: "학생", PARENT: "학부모",
}

async function SchoolTools({ school, ko, saved }: { school: OverviewSchool; ko: boolean; saved: boolean }) {
  const view = await schoolView(school.id)
  const links = overviewLinks(school.id)
  const actions = [
    [links.users, ko ? "사용자" : "Users", school.users],
    [links.classes(), ko ? "수업" : "Classes", school.classes],
    [links.calendar, ko ? "학사 일정" : "Academic Calendar", school.years],
    [links.campuses, ko ? "캠퍼스" : "Campuses", school.campuses],
    [links.files, ko ? "파일" : "Files", school.files],
  ] as const
  return <section className="min-w-0 space-y-4">
    <h2 className="text-xl font-semibold">{ko ? "학교 관리" : "School management"}</h2>
    <div className="flex flex-wrap gap-2">
      {actions.map(([href, label, count]) => <Button asChild key={href} variant="outline">
        <Link href={href}>{label}<strong>{number(count)}</strong></Link>
      </Button>)}
      <Button asChild variant="outline"><Link href={links.settings}>{ko ? "학교 설정" : "School settings"}</Link></Button>
    </div>
    <div>
      <h3 className="font-semibold">{ko ? "역할별 활성 사용자" : "Active users by role"}</h3>
      {Object.values(school.roles).some(Boolean) ?
        <div className="flex flex-wrap gap-x-4">{(Object.keys(roleLabels) as (keyof typeof roleLabels)[]).map(role =>
          school.roles[role] > 0 && <Link key={role} href={links.active(role)}
            className="inline-flex min-h-11 items-center gap-2 font-medium text-primary hover:underline">
            {ko ? roleLabels[role] : roleName(role)} <strong>{number(school.roles[role])}</strong>
          </Link>)}</div> :
        <p className="mt-2 text-muted-foreground">{ko ? "활성 사용자가 없습니다." : "No active users."}</p>}
    </div>
    <form action={saveSchoolView} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="school" value={school.id} />
      <label className="grid min-w-0 gap-2 font-semibold">{ko ? "학생 첫 화면 기본값" : "Default student home"}
        <select name="mode" key={school.id + view} defaultValue={view} className="h-11 min-w-0 max-w-full rounded-lg border bg-white px-2 font-normal">
          <option value="standard">{ko ? "일반 모드" : "Standard"}</option>
          <option value="simple">{ko ? "간편 모드 / 강의 우선" : "Simple / lessons first"}</option>
          <option value="campus">{ko ? "등교 출석 및 과제 우선" : "School check-in and tasks first"}</option>
          <option value="university">{ko ? "수강 신청 및 증명서 우선" : "Enrollment and documents first"}</option>
        </select>
      </label>
      <Button type="submit">{ko ? "저장" : "Save"}</Button>
      {saved && <span role="status">{ko ? "저장했습니다" : "Saved"}</span>}
    </form>
  </section>
}

export async function SuperOverview({ userId, ko, params }: {
  userId: string; ko: boolean; params: { organizationId?: string; viewSaved?: string }
}) {
  const focus = await schoolFilter()
  const id = focus || (typeof params.organizationId === "string" && params.organizationId) || undefined
  const { schools, totals, activity } = await getOverviewData(id)
  const school = id ? schools[0] : undefined
  if (id && !school) return <div className="space-y-4">
    <h1 className="text-2xl font-semibold">{ko ? "학교를 찾을 수 없습니다." : "School unavailable"}</h1>
    <AllSchools ko={ko} />
  </div>
  const attendance = await getOverviewAttendance(schools.map(row => row.id))
  const chart = <OverviewAttendance data={attendance} schoolId={id} ko={ko} />
  return <div className="@container/overview mx-auto w-full max-w-[2048px] min-w-0 space-y-6 text-[#2F3A3F] [overflow-wrap:anywhere]">
    <ScopeFocus id={id} />
    <Headline school={school} ko={ko} />
    <Metrics schools={schools} school={school} totals={totals} ko={ko} />
    <Reviews totals={totals} ko={ko} id={id} legacy={!!id && !focus} />
    {school ? chart : <OverviewDirectory userId={userId} ko={ko} rows={schools.map(row => ({
      ...row, rate: attendance.bySchool[row.id]?.rate ?? null, unconfirmed: attendance.bySchool[row.id]?.unconfirmed ?? null,
    }))} />}
    <div className={`grid min-w-0 gap-8 xl:grid-cols-2 ${school ? "border-t pt-6" : ""}`}>
      {school ? <SchoolTools school={school} ko={ko} saved={params.viewSaved === "1" && params.organizationId === id} /> : chart}
      <RecentActivity items={activity} ko={ko} scoped={!!school} />
    </div>
  </div>
}
