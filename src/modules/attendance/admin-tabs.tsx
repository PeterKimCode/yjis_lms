import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"

import { workspaceLanguage } from "@/lib/workspace-language"

export async function AdminAttendanceTabs({ view }: { view: "records" | "qr" | "today" }) {
  const ko = await workspaceLanguage() === "ko"
  return (
    <nav aria-label={ko ? "출석 메뉴" : "Attendance views"} className="flex flex-wrap gap-2">
      <Link href="/admin/attendance/today" aria-current={view === "today" ? "page" : undefined}
        className={buttonVariants({ variant: view === "today" ? "default" : "outline" })}>{ko ? "등교 출석" : "School attendance"}</Link>
      <Link href="/admin/attendance" aria-current={view === "records" ? "page" : undefined}
        className={buttonVariants({ variant: view === "records" ? "default" : "outline" })}>{ko ? "수업 출석부" : "Class records"}</Link>
      <Link href="/admin/attendance/qr" aria-current={view === "qr" ? "page" : undefined}
        className={buttonVariants({ variant: view === "qr" ? "default" : "outline" })}>{ko ? "수업 QR 출석" : "Class QR sessions"}</Link>
    </nav>
  )
}
