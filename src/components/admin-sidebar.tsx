"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  Home, BookOpen, GraduationCap, Users, FileText, Layers, Settings, Building2,
  MapPin, Network, CalendarDays, CalendarRange, ListOrdered, School, ShieldCheck,
  ScrollText, Megaphone, ClipboardList, CheckSquare, ListChecks,
} from "lucide-react"
import { adminPrimaryLinks, adminSetupLinks } from "@/modules/admin/components"
import { WorkspaceSidebar } from "./workspace-sidebar"

type MessageLink = { id: string; href: string; label: string; preview: string; unreadCount: number }
const icons = {
  Overview: Home, Classes: GraduationCap, Courses: BookOpen, "Class Sections": GraduationCap,
  Attendance: CheckSquare, Users, Files: FileText, Boards: Layers,
  "Audit Logs": ScrollText, Organizations: Building2, Campuses: MapPin,
  Departments: Network, "Academic Years": CalendarDays, Terms: CalendarRange,
  "Grade Levels": ListOrdered, Homerooms: School, Policies: ShieldCheck,
  "Login notices": Megaphone, "Grades & Documents": ClipboardList,
}

export function AdminSidebar({ role, userName, schoolOnly, messages = [], canManageAdmissions = false, pendingRequests = 0 }: {
  role: string; userName: string; schoolOnly: boolean; messages?: MessageLink[]
  canManageAdmissions?: boolean; pendingRequests?: number
}) {
  const pathname = usePathname()
  const primary = adminPrimaryLinks.flatMap<readonly [string, string]>(([href, label]) => {
    if (canManageAdmissions && label === "Courses") return [["/admin/classes", "Classes"]]
    if (canManageAdmissions && label === "Class Sections") return []
    if (schoolOnly && !["Overview", "Attendance", "Users", "Files"].includes(label)) return []
    return [[href, label]]
  })

  function group(links: readonly (readonly [string, string])[], compact: boolean, close: () => void) {
    return links.map(([href, label]) => {
      const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`)) ||
        (label === "Classes" && /^\/admin\/(courses|class-sections)(\/|$)/.test(pathname)) ||
        (label === "Attendance" && (pathname === "/admin/attendance" || pathname.startsWith("/admin/attendance/")))
      const Icon = href === "/admin/enrollment-requests" ? ListChecks : icons[label as keyof typeof icons] ?? Settings
      return (
        <Link key={href} href={href} onClick={close} title={compact ? label : undefined}
          aria-current={active ? "page" : undefined} className={`workspace-link ${compact ? "justify-center" : ""}`}>
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          <span className={compact ? "sr-only" : "min-w-0 [overflow-wrap:anywhere]"}>{label}</span>
        </Link>
      )
    })
  }

  return (
    <WorkspaceSidebar home="/admin" role={role} userName={userName} messages={messages}>
      {(compact, close) => <>
        {group(primary, compact, close)}
        {canManageAdmissions && group([
          ["/admin/grades-documents", "Grades & Documents"],
          ["/admin/enrollment-requests", `Enrollment requests${pendingRequests ? ` (${pendingRequests})` : ""}`],
          ["/admin/login-notices", "Login notices"],
        ], compact, close)}
        {!schoolOnly && (
          <div role="group" aria-label="Academic setup" className="mt-3 grid grid-cols-1 gap-1 border-t border-sidebar-border pt-3">
            {!compact && <span className="px-3 py-1 text-sm font-semibold text-muted-foreground">Academic setup</span>}
            {group(adminSetupLinks, compact, close)}
          </div>
        )}
      </>}
    </WorkspaceSidebar>
  )
}
