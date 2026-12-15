"use client"
import { useMenuText } from "./workspace-preferences"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { CalendarCheck, ClipboardList, GraduationCap, House, Layers, NotebookPen, School, Search, UserRound } from "lucide-react"
import { WorkspaceSidebar } from "./workspace-sidebar"

type SidebarLink = { href: string; label: string }
type RoleSidebarNavProps = {
  classLinks: (SidebarLink & { id: string; subLabel?: string })[]
  links: SidebarLink[]
  messageLinks: (SidebarLink & { id: string; preview: string; unreadCount: number })[]
  title: string
  tone: "instructor" | "student" | "parent"
  userName: string
}

export function RoleSidebarNav({ classLinks, links, messageLinks, title, tone, userName }: RoleSidebarNavProps) {
  const pathname = usePathname()
  const query = useSearchParams()
  const menuText = useMenuText()
  const home = `/${tone}`
  const personalLinks = links.filter(link => !["/messages", "/notifications"].includes(link.href))

  return (
    <WorkspaceSidebar home={home} role={menuText(title.replace(/ workspace$/i, ""))} userName={userName} messages={messageLinks}>
      {(compact, close) => <>
        {personalLinks.map(({ href, label }) => {
          const active = href.startsWith("/student/tasks?")
            ? pathname === "/student/tasks" && href === `/student/tasks?kind=${query.get("kind")}`
            : pathname === href || (href !== home && pathname.startsWith(`${href}/`))
          const Icon = href === home ? House :
            href === "/student/catalog" ? Search : href.endsWith("/school-attendance") ? CalendarCheck :
            href.endsWith("kind=assignments") ? NotebookPen : href.endsWith("kind=quizzes") ? ClipboardList :
            href.startsWith("/parent/students/") ? UserRound : Layers
          return (
            <Link key={href} href={href} onClick={close} aria-current={active ? "page" : undefined}
              title={compact ? menuText(label) : undefined} className={`workspace-link ${compact ? "justify-center" : ""}`}>
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className={compact ? "sr-only" : "min-w-0 [overflow-wrap:anywhere]"}>{menuText(label)}</span>
            </Link>
          )
        })}
        {!compact && classLinks.length > 0 && (
          <div role="group" aria-label="Class shortcuts" className="mt-3 grid grid-cols-1 gap-1 border-t border-sidebar-border pt-3">
            <Link href={`${home}#classes`} onClick={close} className="workspace-link">
              <GraduationCap aria-hidden className="size-5 shrink-0" />
              {menuText(tone === "student" ? "My classes" : "Classes")}
            </Link>
            {classLinks.map(link => {
              const active = pathname === link.href || pathname.startsWith(`${link.href}/`)
              return <Link key={link.id} href={link.href} onClick={close} aria-current={active ? "page" : undefined}
                className="flex min-h-11 min-w-0 items-start gap-2 rounded-md px-3 py-2 text-sm hover:bg-slate-100 aria-[current=page]:bg-white"
                title={[link.label,link.subLabel].filter(Boolean).join(" – ")}>
                <School aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block font-semibold">{link.label}</span>
                  {link.subLabel && <span className="block text-muted-foreground">{link.subLabel}</span>}
                </span>
              </Link>
            })}
          </div>
        )}
      </>}
    </WorkspaceSidebar>
  )
}
