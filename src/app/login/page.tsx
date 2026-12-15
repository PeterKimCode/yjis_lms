import { redirect } from "next/navigation"
import Image from "next/image"
import Link from "next/link"
import { getPrismaClient } from "@/lib/prisma"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { LoginForm } from "@/modules/auth/login-form"
import { getPostLoginPath } from "@/modules/auth/roles"
import { getCurrentSession } from "@/modules/auth/session"
import { LanguageSwitch } from "@/components/workspace-preferences"
import { workspaceLanguage } from "@/lib/workspace-language"

export async function generateMetadata() {
  const ko = await workspaceLanguage() === "ko"
  return { title: ko ? "로그인" : "Log in", description: ko ? "학교 공지와 온라인 학습" : "School news and learning, together in one place." }
}
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ organization?: string; error?: string; expired?: string; notice?: string }> }) {
  const session = await getCurrentSession(), params = await searchParams
  if (session?.user?.id) redirect(getPostLoginPath(session.user.roleAssignments))
  const ko = await workspaceLanguage() === "ko"
  function noticeDate(value: Date, zone: string) {
    return ko ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: zone || "Asia/Seoul" }).format(value) :
      formatDateTimeInTimeZone(value, zone)
  }
  const prisma = getPrismaClient(), now = new Date()
  const organizations = await prisma.organization.findMany({ where: { isActive: true, showOnLogin: true }, select: { id: true, slug: true, name: true, logoFileAssetId: true }, orderBy: { name: "asc" } })
  const selected = organizations.find(o => o.slug === params.organization)
  const notices = await prisma.loginNotice.findMany({ where: { isPublished: true, organization: { isActive: true, showOnLogin: true }, ...(selected ? { organizationId: selected.id } : {}), AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] }, select: { id: true, title: true, body: true, createdAt: true, organization: { select: { name: true, timezone: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] })
  function filterUrl(slug?: string) { const q = new URLSearchParams(); if (slug) q.set("organization", slug); if (params.error) q.set("error", params.error); if (params.expired) q.set("expired", params.expired); return `/login${q.size ? `?${q}` : ""}` }
  const openNotice = notices.find(n => n.id === params.notice)
  const currentUrl = filterUrl(selected?.slug)
  const tabClass = (active: boolean) => `flex h-full min-h-14 min-w-0 items-center gap-3 rounded-[7px] border px-3 py-2 text-[15px] font-medium leading-snug ${active ? "border-primary bg-sidebar font-semibold shadow-[inset_0_-2px_var(--primary)]" : "border-[#bbc4c8] hover:bg-slate-50"}`
  const logo = (school?: typeof selected) => school?.logoFileAssetId
    ? `/api/public/organizations/${school.id}/logo` : "/icon.svg"

  return (
    <main className="flex-1 bg-white px-4 py-6 sm:px-6 md:py-16">
      <div className="mx-auto grid max-w-[1100px] items-start gap-7 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-12">
        <section aria-labelledby="login-title" className="min-w-0 space-y-5 rounded-lg border bg-white p-5 shadow-[0_6px_20px_#1b2f3f0a] sm:p-6 md:col-start-2 md:row-start-1">
          <div className="flex items-center gap-3 [overflow-wrap:anywhere]">
            <Image src={logo(selected)} alt="" width={44} height={44} unoptimized className="size-11 shrink-0 object-contain" />
            <div className="min-w-0">
              {selected && <p className="text-lg font-semibold">{selected.name}</p>}
              <p className={selected ? "text-sm text-muted-foreground" : "text-lg font-semibold"}>{ko ? "학습 관리 시스템" : "Learning Management System"}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 id="login-title" className="text-[25px] font-semibold leading-tight lg:text-[30px]">{ko ? "로그인" : "Log in"}</h1>
            <LanguageSwitch />
          </div>
          <LoginForm callbackUrl="/login/redirect" hasError={params.error === "CredentialsSignin"} expired={params.expired === "1"} />
        </section>

        <section aria-labelledby="login-notices" className="min-w-0 [overflow-wrap:anywhere] md:col-start-1 md:row-start-1">
          <h2 id="login-notices" className="mb-3 text-[21px] font-semibold">{ko ? "학교 공지" : "School notices"}</h2>
          <nav aria-label={ko ? "학교별 공지" : "School notices by organization"} className="grid grid-cols-1 gap-3 border-b pb-5 lg:grid-cols-2">
            <Link href={filterUrl()} aria-current={!selected ? "page" : undefined} className={tabClass(!selected)}>
              {ko ? "전체 학교" : "All schools"}
            </Link>
            {organizations.map(o =>
              <Link key={o.id} href={filterUrl(o.slug)} aria-current={selected?.id === o.id ? "page" : undefined} className={tabClass(selected?.id === o.id)}>
                <Image src={logo(o)} alt="" width={32} height={32} unoptimized className="size-8 shrink-0 object-contain" />
                <span className="min-w-0">{o.name}</span>
              </Link>
            )}
          </nav>
          {openNotice ? (
            <article className="space-y-3 py-4">
              <Link href={currentUrl} className="inline-flex min-h-11 items-center rounded-md border px-3 font-medium hover:bg-slate-50">{ko ? "공지 목록" : "Back to notices"}</Link>
              <h3 className="text-xl font-semibold">{openNotice.title}</h3>
              <p className="text-sm text-muted-foreground">{openNotice.organization.name} · {noticeDate(openNotice.createdAt, openNotice.organization.timezone)}</p>
              <p className="whitespace-pre-wrap text-base leading-relaxed">{openNotice.body}</p>
            </article>
          ) : (
            <div className="divide-y border-b">
              {notices.map(n =>
                <Link key={n.id} href={`${currentUrl}${currentUrl.includes("?") ? "&" : "?"}notice=${encodeURIComponent(n.id)}`} className="flex items-center justify-between gap-4 py-4 hover:bg-slate-50">
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-base font-semibold">{n.title}</h3>
                    <p className="text-sm text-muted-foreground">{n.organization.name} · {noticeDate(n.createdAt, n.organization.timezone)}</p>
                  </div>
                  <span className="inline-flex min-h-11 shrink-0 items-center rounded-[7px] border border-[#bbc4c8] px-3 font-medium">{ko ? "읽기" : "Read"}</span>
                </Link>
              )}
              {!notices.length && <p className="py-5 text-muted-foreground">{ko ? "등록된 공지가 없습니다." : "No public notices at the moment."}</p>}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
