"use client"

import { Suspense, useEffect, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { CalendarDays, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { recentCount, shortcutKey } from "./shortcuts"
import { SearchPanel, readKeys } from "./search-panel"
import { CalendarPanel } from "./calendar-panel"

type Props = { userId: string; organizationId?: string }

function RecordVisit({ storageKey }: { storageKey: string }) {
  const pathname = usePathname()
  const params = useSearchParams()
  useEffect(() => {
    function record() {
      const page = shortcutKey(location.pathname + location.search + location.hash)
      if (!page) return
      const previous = readKeys(storageKey, "recent")
      const visits = [page, ...previous.filter(path => path !== page)].slice(0, recentCount)
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(visits))
      } catch {
        // Private browsing may disable storage. Search still works independently.
      }
    }
    record()
    window.addEventListener("hashchange", record)
    return () => window.removeEventListener("hashchange", record)
  }, [storageKey, pathname, params])
  return null
}

export function WorkspaceTools({ userId, organizationId }: Props) {
  const ko = useWorkspaceLanguage() === "ko"
  const key = "lms:tools:" + userId + ":" + (organizationId || "all")
  const [open, setOpen] = useState<"search" | "favorites" | "calendar" | null>(null)
  const search = ko ? "통합 검색" : "Search"
  const calendar = ko ? "일정" : "Calendar"

  useEffect(() => {
    const favorites = () => setOpen("favorites")
    window.addEventListener("lms-open-favorites", favorites)
    return () => window.removeEventListener("lms-open-favorites", favorites)
  }, [])

  const close = () => setOpen(null)
  return <>
    <Suspense fallback={null}><RecordVisit storageKey={key} /></Suspense>
    <Dialog open={open === "search" || open === "favorites"} onOpenChange={value => setOpen(value ? "search" : null)}>
      <DialogTrigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label={search} title={search}
          className="size-10 shrink-0 sm:size-11 @min-[62rem]/toolbar:w-auto @min-[62rem]/toolbar:gap-2 @min-[62rem]/toolbar:px-2">
          <Search className="size-5" aria-hidden /><span className="hidden @min-[62rem]/toolbar:inline">{ko ? "검색" : search}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="gap-3 sm:max-w-xl" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{search}</DialogTitle></DialogHeader>
        <SearchPanel key={key} storageKey={key} organizationId={organizationId} ko={ko} close={close}
          favoritesFirst={open === "favorites"} />
      </DialogContent>
    </Dialog>
    <Dialog open={open === "calendar"} onOpenChange={value => setOpen(value ? "calendar" : null)}>
      <DialogTrigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label={calendar} title={calendar}
          className="size-10 shrink-0 sm:size-11 @min-[62rem]/toolbar:w-auto @min-[62rem]/toolbar:gap-2 @min-[62rem]/toolbar:px-2">
          <CalendarDays className="size-5" aria-hidden /><span className="hidden @min-[62rem]/toolbar:inline">{calendar}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="gap-3 sm:max-w-2xl" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{calendar}</DialogTitle></DialogHeader>
        <CalendarPanel key={key} organizationId={organizationId} ko={ko} close={close} />
      </DialogContent>
    </Dialog>
  </>
}
