import type { ReactNode } from "react"
import { requireAdmin, isSuperAdmin } from "@/modules/admin/access"
import { getConversationSidebarLinksForUser } from "@/modules/messages/data"
import { AdminSidebar } from "./admin-sidebar"
import { getPrismaClient } from "@/lib/prisma"
import { reviewScope } from "@/modules/catalog/rules"

export async function AdminWorkspace({ children, communication = false }: { children: ReactNode; communication?: boolean }) {
  const user = await requireAdmin()
  const canManageAdmissions = user.roleAssignments.some(a => a.role === "SUPER_ADMIN" || a.role === "SCHOOL_ADMIN")
  const pendingRequests = canManageAdmissions ? await getPrismaClient().enrollmentRequest.count({ where: { status: "PENDING", classSection: reviewScope(user.roleAssignments) } }) : 0
  const messages = communication ? await getConversationSidebarLinksForUser(user.id) : []
  const schoolOnly = !isSuperAdmin(user) && user.roleAssignments.some(a => a.role === "SCHOOL_ADMIN")
  const role = isSuperAdmin(user) ? "Super Admin" : schoolOnly ? "School Admin" :
    user.roleAssignments.some(a => a.role === "ORG_ADMIN") ? "Organization Admin" : "Academic Staff"
  return <div className="role-admin-surface flex min-w-0 flex-1 flex-col lg:flex-row">
    <AdminSidebar canManageAdmissions={canManageAdmissions} pendingRequests={pendingRequests} role={role}
      userName={user.name || user.email || ""} schoolOnly={schoolOnly} messages={messages} />
    {communication ? <section className="flex min-w-0 flex-1 flex-col">{children}</section> :
      <main className="flex min-w-0 flex-1 flex-col px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</main>}
  </div>
}
