"use client"
import { useMenuText } from "./workspace-preferences"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Home, GraduationCap, Users, FileText, Layers, Settings, Building2,
  MapPin, Network, CalendarDays, ListOrdered, School, ShieldCheck,
  ScrollText, Megaphone, ClipboardList, CheckSquare, ListChecks,
} from "lucide-react"
import { adminPrimaryMenu, adminPrimaryLinks, adminSetupLinks } from "@/modules/admin/components"
import { WorkspaceSidebar } from "./workspace-sidebar"

type MessageLink = { id: string; href: string; label: string; preview: string; unreadCount: number }
type MenuLinks = readonly (readonly [string, string])[]
const icons = {
  Overview: Home, Classes: GraduationCap,
  Attendance: CheckSquare, Users, Files: FileText, Boards: Layers,
  "Audit Logs": ScrollText, Organizations: Building2, Campuses: MapPin,
  Departments: Network, "Academic Calendar": CalendarDays,
  "Grade Levels": ListOrdered, Homerooms: School, Policies: ShieldCheck,
  "Login notices": Megaphone, "Grades & Documents": ClipboardList,
}

export function AdminSidebar({ role, userName, superAdmin, schoolOnly, messages = [], pendingRequests = 0 }: {
  role: string; userName: string; superAdmin: boolean; schoolOnly: boolean; messages?: MessageLink[]
  pendingRequests?: number
}) {
  const pathname = usePathname()
  const menuText = useMenuText()
  const { overview, classes, attendance, users, boards, files, audit } = adminPrimaryMenu
  const reviews: MenuLinks = [
    ["/admin/grades-documents", "Grades & Documents"],
    ["/admin/enrollment-requests", `Enrollment requests${pendingRequests ? ` (${pendingRequests})` : ""}`],
  ]
  const notices = ["/admin/login-notices", "Login notices"] as const
  const primary = superAdmin ? [overview] : schoolOnly
    ? [overview, classes, attendance, users, files, ...reviews, notices]
    : adminPrimaryLinks
  const sections: { title: string; links: MenuLinks }[] = []
  if (superAdmin) {
    sections.push(
      { title: "School operations", links: [classes, attendance, users, ...reviews] },
      { title: "Communication", links: [boards, notices, files] },
    )
  }
  if (!schoolOnly) sections.push({ title: "Academic setup", links: adminSetupLinks })
  if (superAdmin) sections.push({ title: "System", links: [audit] })

  function group(links: MenuLinks, compact: boolean, close: () => void) {
    return links.map(([href, label]) => {
      const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`)) ||
        (label === "Classes" && /^\/admin\/(courses|class-sections)(\/|$)/.test(pathname)) ||
        (label === "Attendance" && (pathname === "/admin/attendance" || pathname.startsWith("/admin/attendance/")))
      const Icon = href === "/admin/enrollment-requests" ? ListChecks : icons[label as keyof typeof icons] ?? Settings
      return (
        <Link key={href} href={href} onClick={close} title={compact ? menuText(label) : undefined}
          aria-current={active ? "page" : undefined} className={`workspace-link ${compact ? "justify-center" : ""}`}>
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          <span className={compact ? "sr-only" : "min-w-0 [overflow-wrap:anywhere]"}>{menuText(label)}</span>
        </Link>
      )
    })
  }

  return (
    <WorkspaceSidebar home="/admin" role={menuText(role)} userName={userName} messages={messages}>
      {(compact, close) => <>
        {group(primary, compact, close)}
        {sections.map(({ title, links }) => (
          <div key={title} role="group" aria-label={menuText(title)}
            className="mt-2 grid min-w-0 grid-cols-1 gap-1 border-t border-sidebar-border pt-2 lg:mt-1 lg:gap-0.5 lg:pt-1">
            {!compact && <span className="px-3 py-1 text-sm font-semibold text-[#685e50] [overflow-wrap:anywhere] lg:text-[0.8125rem] lg:leading-snug">{menuText(title)}</span>}
            {group(links, compact, close)}
          </div>
        ))}
      </>}
    </WorkspaceSidebar>
  )
}
