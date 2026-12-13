"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState, useSyncExternalStore, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react"
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { SidebarFooter } from "./sidebar-footer"
import { useSidebarPreference } from "./use-sidebar-preference"

type MessageLink = { id: string; href: string; label: string; preview: string; unreadCount: number }
type Props = {
  home: string
  role: string
  userName: string
  messages: MessageLink[]
  children: (compact: boolean, close: () => void) => ReactNode
}

// The persistent header belongs to the root layout. The workspace owns its
// drawer and Radix trigger so focus returns to the same button after Escape.
const subscribe = () => () => {}
const menuSlot = () => document.getElementById("workspace-menu")
const serverSlot = () => null

export function WorkspaceSidebar({ home, role, userName, messages, children }: Props) {
  const slot = useSyncExternalStore(subscribe, menuSlot, serverSlot)
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [collapsed, toggle] = useSidebarPreference()
  const close = () => setOpen(false)

  function contents(compact: boolean, drawer = false) {
    const buttonLabel = drawer ? "Close menu" : compact ? "Expand sidebar" : "Collapse sidebar"
    const Icon = drawer ? X : compact ? PanelLeftOpen : PanelLeftClose
    return <>
      <div className="sidebar-heading flex shrink-0 items-center justify-between gap-2 p-4">
        {!compact && <Link href={home} onClick={close} title={userName} className="min-w-0 flex-1 rounded-md">
          <span className="block text-base font-semibold">{role}</span>
          <span className="block truncate text-sm text-[#ffdfa8]">{userName}</span>
        </Link>}
        <button type="button" aria-label={buttonLabel} title={buttonLabel}
          aria-expanded={drawer ? undefined : !compact} className="mx-auto grid size-11 shrink-0 place-items-center rounded-md"
          onClick={drawer ? close : toggle}>
          <Icon className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="sidebar-scroll min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-4">
        <nav aria-label={role + " navigation"} className="grid min-w-0 grid-cols-1 gap-1">
          {children(compact, close)}
        </nav>
        {!compact && pathname.startsWith("/messages") && messages.length > 0 && (
          <nav aria-label="Conversations" className="mt-4 grid grid-cols-1 gap-1 border-t border-sidebar-border pt-3">
            {messages.map(m => <Link key={m.id} href={m.href} onClick={close} aria-current={pathname === m.href ? "page" : undefined}
              className="rounded-md px-3 py-2 text-sm hover:bg-slate-100 aria-[current=page]:bg-sidebar-primary aria-[current=page]:text-white">
              <span className="block truncate font-semibold">{m.label}{m.unreadCount ? ` (${m.unreadCount})` : ""}</span>
              <span className="block truncate">{m.preview}</span>
            </Link>)}
          </nav>
        )}
      </div>
      <SidebarFooter compact={compact} onNavigate={close} />
    </>
  }
  const width = collapsed ? "w-20" : "w-[244px]"
  return <>
    <div aria-hidden="true" className={`hidden shrink-0 lg:block ${width}`} />
    <aside data-compact={collapsed} className={`workspace-sidebar fixed bottom-0 left-0 top-[68px] z-30 hidden flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex ${width}`}>
      {contents(collapsed)}
    </aside>
    <Dialog open={open} onOpenChange={setOpen}>
      {slot && createPortal(
        <DialogTrigger type="button" aria-label="Open sidebar menu" className="grid size-11 place-items-center rounded-md hover:bg-sidebar">
          <Menu className="size-5" aria-hidden="true" />
        </DialogTrigger>, slot
      )}
      <DialogContent showCloseButton={false} aria-describedby={undefined}
        className="workspace-drawer fixed top-0 bottom-0 left-0 right-auto flex h-dvh max-h-dvh w-[min(310px,90vw)] translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-sidebar p-0 text-sidebar-foreground">
        <DialogTitle className="sr-only">{role} menu</DialogTitle>
        {contents(false, true)}
      </DialogContent>
    </Dialog>
  </>
}
