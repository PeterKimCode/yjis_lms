import { schoolFilter } from "@/lib/school-workspace"
import { cookies } from "next/headers"
import { WorkspaceTools } from "@/modules/workspace-tools/workspace-tools"
import { WorkspacePreferences, MenuText } from "./workspace-preferences"
import { SchoolPicker } from "./school-picker"
import { getCurrentUser } from "@/modules/auth/permissions"
import Image from "next/image"
import Link from "next/link"
import { NavigationVisibility } from "@/components/navigation-visibility"
import type { ReactNode } from "react"
import { Bell, BookOpen, Home, LogIn, MessageSquare, NotebookPen } from "lucide-react"

import { BackButton } from "@/components/back-button"
import { CurrentNavLink } from "@/components/current-nav-link"
import { GoogleTranslateControl } from "@/components/google-translate-control"
import { SessionCountdown } from "@/components/session-countdown"
import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { AvatarMenu } from "@/modules/auth/avatar-menu"
import { getCurrentSession } from "@/modules/auth/session"
import { getUnreadMessageCount } from "@/modules/messages/data"
import { getUnreadNotificationCount } from "@/modules/notifications/service"

export async function AppNavigation() {
  const session = await getCurrentSession()
  const [unreadMessages, unreadNotifications, headerUser] = session?.user
    ? await Promise.all([
        getUnreadMessageCount(session.user.id),
        getUnreadNotificationCount(session.user.id),
        getHeaderUser(session.user.id),
      ])
    : [0, 0, null]
  const roleSummary =
    session?.user.roleAssignments.map((assignment) => assignment.role).join(", ") ??
    ""
  const dashboardHref = session?.user
    ? getDashboardHref(session.user.roleAssignments.map((assignment) => assignment.role))
    : "/"
  const headerTitle = headerUser?.organization?.name ?? "Learning Management System"

  const active = session?.user && roleSummary.includes("SUPER_ADMIN") ? await getCurrentUser() : null
  const superUser=active?.roleAssignments.some(r=>r.role==="SUPER_ADMIN")
  const schools=superUser?await getPrismaClient().organization.findMany({select:{id:true,name:true},orderBy:{name:"asc"}}):[]
  const selected=superUser?await schoolFilter():undefined
  const initialSize=Number((await cookies()).get("lms-size")?.value) || 16
  const logoId = headerUser?.organization?.logoFileAssetId

  return (
    <NavigationVisibility>
      <header className="workspace-header @container/toolbar sticky top-0 z-40 flex min-h-16 items-center border-b bg-white lg:min-h-(--workspace-header-height)">
        <div className="flex w-full items-center justify-between gap-1 px-2 max-[520px]:flex-wrap sm:gap-3 sm:px-6">
          {session?.user && <div id="workspace-menu" className="shrink-0 empty:hidden lg:hidden" />}
          {schools.length>0 && <SchoolPicker schools={schools} selected={selected}/>}
          <Link href={dashboardHref} title={headerTitle} aria-label={headerTitle} className="flex min-h-16 min-w-0 flex-1 items-center gap-2 rounded-md sm:gap-3 min-[520px]:[form+&]:hidden lg:min-h-11">
            <Image src={logoId ? `/api/files/${logoId}/download?disposition=inline&thumbnail=1` : "/icon.svg"}
              alt="" width={40} height={40} unoptimized className="size-8 shrink-0 object-contain sm:size-10" />
            <span className="line-clamp-3 min-w-0 text-sm max-[520px]:hidden font-semibold leading-tight [overflow-wrap:anywhere] min-[375px]:text-base sm:line-clamp-2 lg:text-[19px]">
              {headerTitle}
            </span>
            {headerUser?.organization && <span className="hidden shrink-0 border-l pl-3 text-[15px] text-muted-foreground 2xl:@min-[72rem]/toolbar:block">Learning Management System</span>}
          </Link>
          <nav aria-label="Account navigation" className="flex shrink-0 items-center sm:gap-0.5 @min-[58rem]/toolbar:gap-2">
            {session?.user ? (
              <>
                <WorkspaceTools userId={session.user.id} organizationId={selected} />
                <WorkspacePreferences initialSize={initialSize} />
                <div className="hidden lg:@min-[40rem]/toolbar:block"><SessionCountdown compact userId={session.user.id} /></div>
                <Button
                  asChild
                  className="relative hidden size-11 md:inline-flex"
                  size="icon"
                  variant="ghost"
                >
                  <Link href="/messages" title="Messages">
                    <MessageSquare className="size-5" />
                    <span className="sr-only">Messages</span>
                    <NavBadge count={unreadMessages} />
                  </Link>
                </Button>
                <Button
                  asChild
                  className="relative size-11 max-[420px]:hidden"
                  size="icon"
                  variant="ghost"
                >
                  <Link href="/notifications" title="Notifications">
                    <Bell className="size-5" />
                    <span className="sr-only">Notifications</span>
                    <NavBadge count={unreadNotifications} />
                  </Link>
                </Button>
                <div className="hidden max-w-36 text-right lg:@min-[58rem]/toolbar:block">
                  <p className="truncate text-sm font-semibold" title={session.user.name ?? undefined}>{session.user.name}</p>
                  <p className="truncate text-sm text-muted-foreground" title={roleSummary}>{roleSummary.replaceAll("_", " ")}</p>
                </div>
                <AvatarMenu
                  avatarUrl={
                    headerUser?.avatarFileAsset
                      ? `/api/files/${headerUser.avatarFileAsset.id}/download?disposition=inline&thumbnail=1`
                      : null
                  }
                  roleSummary={roleSummary}
                  userName={session.user.name ?? session.user.email ?? "User"}
                />
                <BackButton
                  className="hidden size-11 md:inline-flex"
                  showLabel={false}
                />
              </>
            ) : (
              <>
                <BackButton
                  className="border-slate-300 bg-white text-zinc-800 hover:bg-slate-100"
                  showLabel={false}
                />
                <details className="relative sm:hidden">
                  <summary className="cursor-pointer rounded-md px-2 py-2 text-sm">Language</summary>
                  <div className="absolute right-0 top-full mt-2 rounded-md border bg-white p-2"><GoogleTranslateControl /></div>
                </details>
                <GoogleTranslateControl className="hidden sm:flex" />
                <Button asChild size="sm">
                  <Link href="/login">
                    <LogIn />
                    Log In
                  </Link>
                </Button>
              </>
            )}
          </nav>
          {session?.user && <span className="order-last w-full px-2 pb-2.5 text-sm font-medium wrap-anywhere min-[520px]:hidden [form~&]:hidden">{headerTitle}</span>}
        </div>
      </header>
      {session?.user ? (
        <MobileBottomNavigation
          classHref={getClassHref(dashboardHref)}
          dashboardHref={dashboardHref}
          unreadMessages={unreadMessages}
          unreadNotifications={unreadNotifications}
        />
      ) : null}
    </NavigationVisibility>
  )
}

async function getHeaderUser(userId: string) {
  const user = await getPrismaClient().user.findUnique({
    where: { id: userId },
    select: {
      avatarFileAsset: {
        select: { id: true },
      },
      organization: {
        select: { name: true, logoFileAssetId: true },
      },
    },
  })

  return user
}

function NavBadge({ count }: { count: number }) {
  return count ? (
    <span className="absolute right-0 top-0 flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none text-primary-foreground ring-2 ring-white">
      {count > 99 ? "99+" : count}
    </span>
  ) : null
}

function MobileBottomNavigation({
  classHref,
  dashboardHref,
  unreadMessages,
  unreadNotifications,
}: {
  classHref: string
  dashboardHref: string
  unreadMessages: number
  unreadNotifications: number
}) {
  return (
    <nav aria-label="Mobile navigation" className="mobile-navigation fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-white pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
      <MobileNavLink href={dashboardHref} icon={<Home />} label="Home" />
      <MobileNavLink href={classHref} icon={<BookOpen />} label={dashboardHref === "/parent" ? "Children" : "Classes"}
        activePath={dashboardHref === "/parent" ? "/parent/students" : `${dashboardHref}/classes`} />
      {dashboardHref === "/student" && <MobileNavLink href="/student/tasks" icon={<NotebookPen />} label="Tasks" />}
      <MobileNavLink
        badge={unreadMessages}
        href="/messages"
        icon={<MessageSquare />}
        label="Messages"
      />
      {dashboardHref !== "/student" && <MobileNavLink
        badge={unreadNotifications}
        href="/notifications"
        icon={<Bell />}
        label="Alerts"
      />}
    </nav>
  )
}

function MobileNavLink({
  activePath,
  badge,
  href,
  icon,
  label,
}: {
  activePath?: string
  badge?: number
  href: string
  icon: ReactNode
  label: string
}) {
  return (
    <CurrentNavLink
      activePath={activePath}
      exact={label === "Home"}
      className="relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-md py-1 text-[13px] font-medium hover:bg-sidebar aria-[current=page]:bg-sidebar aria-[current=page]:text-primary"
      href={href}
    >
      <span className="[&_svg]:size-5">{icon}</span>
      <span className="truncate"><MenuText label={label}/></span>
      {badge ? (
        <span className="absolute right-1 top-0 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
    </CurrentNavLink>
  )
}

function getDashboardHref(roles: string[]) {
  if (
    roles.some((role) =>
      ["SUPER_ADMIN", "ORG_ADMIN", "SCHOOL_ADMIN", "ACADEMIC_STAFF"].includes(
        role
      )
    )
  ) {
    return "/admin"
  }
  if (roles.some((role) => ["INSTRUCTOR", "HOMEROOM_TEACHER"].includes(role))) {
    return "/instructor"
  }
  if (roles.includes("STUDENT")) return "/student"
  if (roles.includes("PARENT")) return "/parent"

  return "/"
}

function getClassHref(dashboardHref: ReturnType<typeof getDashboardHref>) {
  if (dashboardHref === "/parent") return "/parent#family"
  if (dashboardHref === "/student" || dashboardHref === "/instructor") return `${dashboardHref}#classes`
  if (dashboardHref === "/") return "/"
  return `${dashboardHref}/classes`
}
