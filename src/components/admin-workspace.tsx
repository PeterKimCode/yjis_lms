import type { ReactNode } from "react"
import { requireAdmin, isSuperAdmin } from "@/modules/admin/access"
import { getConversationSidebarLinksForUser } from "@/modules/messages/data"
import { AdminSidebar } from "./admin-sidebar"
import { getPrismaClient } from "@/lib/prisma"
import { schoolFilter } from "@/lib/school-workspace"
import { reviewScope } from "@/modules/catalog/rules"

export async function AdminWorkspace({ children, communication = false }: { children: ReactNode; communication?: boolean }) {
  const user = await requireAdmin()
  const superAdmin = isSuperAdmin(user)
  const schoolOnly = !superAdmin && user.roleAssignments.some(a => a.role === "SCHOOL_ADMIN")
  const canManageAdmissions = superAdmin || schoolOnly
  const organizationId = superAdmin ? await schoolFilter() : undefined
  const pendingRequests = canManageAdmissions ? await getPrismaClient().enrollmentRequest.count({
    where: {
      status: "PENDING",
      classSection: { AND: [reviewScope(user.roleAssignments), organizationId ? { organizationId } : {}] },
    },
  }) : 0
  const messages = communication ? await getConversationSidebarLinksForUser(user.id) : []
  const role = superAdmin ? "Super Admin" : schoolOnly ? "School Admin" :
    user.roleAssignments.some(a => a.role === "ORG_ADMIN") ? "Organization Admin" : "Academic Staff"
  return <div className="role-admin-surface flex min-w-0 flex-1 flex-col lg:flex-row">
    <AdminSidebar superAdmin={superAdmin} pendingRequests={pendingRequests} role={role}
      userName={user.name || user.email || ""} schoolOnly={schoolOnly} messages={messages} />
    {communication ? <section className="flex min-w-0 flex-1 flex-col">{children}</section> :
      <main className="flex min-w-0 flex-1 flex-col px-4 py-8 sm:px-6 lg:px-10 lg:py-10">{children}</main>}
  </div>
}
