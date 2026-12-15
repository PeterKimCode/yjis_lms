"use client"
import { useMenuText } from "./workspace-preferences"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bell, LifeBuoy, MessageSquare } from "lucide-react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { LogoutButton } from "@/modules/auth/logout-button"
export function SidebarFooter({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const menuText = useMenuText()
  const path = usePathname()
  const linkClass = `workspace-link w-full ${compact ? "justify-center" : ""}`
  return (
    <div className="sidebar-actions shrink-0 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <nav aria-label="Communication and account">
        {([["/messages", "Messages", MessageSquare], ["/notifications", "Notifications", Bell]] as const).map(([href, label, Icon]) =>
          <Link key={href} href={href} onClick={onNavigate} title={compact ? menuText(label) : undefined}
            aria-current={path.startsWith(href) ? "page" : undefined} className={linkClass}>
            <Icon aria-hidden="true" className="size-5 shrink-0" />
            <span className={compact ? "sr-only" : ""}>{menuText(label)}</span>
          </Link>
        )}
        <Dialog>
          <DialogTrigger asChild>
            <button type="button" title={compact ? "Help & Contact" : undefined} className={linkClass}>
              <LifeBuoy aria-hidden="true" className="size-5 shrink-0" />
              <span className={compact ? "sr-only" : ""}>{menuText("Help & Contact")}</span>
            </button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>Help & Contact</DialogTitle>
            <p>B1 L2 ABCD Sunny Brooke 2 Brgy. San Francisco General Tria City Cavite</p>
            <p>(046) 402-1779 / 0917-155-1779 / 0917-175-1779</p>
            <a className="break-all text-primary underline" href="mailto:gtcc2006@gmail.com">gtcc2006@gmail.com</a>
          </DialogContent>
        </Dialog>
        <LogoutButton compact={compact} className={`${linkClass} border-transparent bg-transparent text-inherit hover:text-inherit ${compact ? "" : "justify-start"} [&_svg]:size-5`} />
      </nav>
    </div>
  )
}
