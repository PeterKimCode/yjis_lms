import type { ReactNode } from "react"
import { studentWorkspaceLinks } from "@/components/student-workspace-links"

import { RoleSidebarLayout } from "@/components/role-sidebar-layout"

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <RoleSidebarLayout
      description="Classes, coursework, grades, messages, and notifications."
      links={studentWorkspaceLinks}
      title="Student workspace"
      tone="student"
    >
      {children}
    </RoleSidebarLayout>
  )
}
