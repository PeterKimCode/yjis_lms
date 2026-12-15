"use client"

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import { useSearchParams } from "next/navigation"
import { LayoutGrid, List, Search } from "lucide-react"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

const noSubscription = () => () => {}

export function ClassPanels({ role, userId, classes, widgets, documents }: {
  role: "student" | "instructor"
  userId: string
  classes: ReactNode
  widgets: ReactNode
  documents?: ReactNode
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const preference = `lms:${role}-view:${userId}`
  const [override, setOverride] = useState<boolean>()
  const [open, setOpen] = useState(false)
  const saved = useSyncExternalStore(noSubscription, () => {
    try {
      const choice = localStorage.getItem(preference)
      return choice ? choice === "widgets" : Boolean(localStorage.getItem(`lms:bento:v1:${userId}:${role}`))
    } catch { return false }
  }, () => false)
  const custom = override ?? saved
  function switchLayout() {
    if (location.hash === "#classes") history.replaceState(null, "", location.pathname + location.search)
    setOverride(!custom)
    try { localStorage.setItem(preference, custom ? "list" : "widgets") } catch { /* This visit only. */ }
  }
  // The old class list URL and mobile shortcut should show every class even
  // when the account normally prefers widgets. Only the toggle saves a choice.
  useEffect(() => {
    function followLink() {
      if (window.location.hash === "#classes") {
        setOverride(false)
        document.getElementById("classes")?.scrollIntoView()
      } else if (role === "student" && window.location.hash === "#grade-documents") {
        if (custom) document.getElementById("grade-documents")?.scrollIntoView()
        else setOpen(true)
      }
    }
    function followClassLink(event: MouseEvent) {
      // Next Link uses pushState, which does not fire hashchange.
      if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      const link = event.target instanceof Element ? event.target.closest("a") : null
      if (link?.origin === location.origin && link.pathname === location.pathname && link.hash === "#classes") {
        setOverride(false)
      }
    }
    followLink()
    window.addEventListener("hashchange", followLink)
    window.addEventListener("popstate", followLink)
    document.addEventListener("click", followClassLink)
    return () => {
      window.removeEventListener("hashchange", followLink)
      window.removeEventListener("popstate", followLink)
      document.removeEventListener("click", followClassLink)
    }
  }, [custom, role])
  return <>
    <div className="min-w-0 space-y-2">
      <div id="classes" tabIndex={-1} className="flex scroll-mt-24 flex-wrap items-center justify-between gap-x-2 gap-y-1">
        {!custom && <h2 className="text-xl font-semibold">{role === "student" ? (ko ? "내 강의" : "My classes") : (ko ? "담당 수업" : "Classes")}</h2>}
        <Button type="button" variant="ghost" onClick={switchLayout} className="min-h-11 min-w-0 max-w-full gap-1.5 px-1.5 text-sm text-primary whitespace-normal">
          {custom ? <><List aria-hidden />{ko ? "수업 목록 보기" : "Show class list"}</> : <><LayoutGrid aria-hidden />{ko ? "내 위젯 / 화면 편집" : "My widgets / Customize"}</>}
        </Button>
      </div>
      {custom ? widgets : classes}
    </div>
    {!custom && documents && <section className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{ko ? "성적표와 증명서" : "Documents"}</h2>
          <p className="text-sm text-muted-foreground">{ko ? "학기 성적표와 누적 성적증명서" : "Report cards and transcripts"}</p></div>
        <Dialog open={open} onOpenChange={next => {
          setOpen(next)
          if (!next && location.hash === "#grade-documents") {
            history.replaceState(history.state, "", location.pathname + location.search)
          }
        }}>
          <DialogTrigger asChild>
            <Button variant="outline" size="lg" className="max-w-full text-center whitespace-normal">{ko ? "발급 신청·조회" : "Request / view documents"}</Button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined} className="sm:max-w-xl">
            <DialogHeader><DialogTitle>{ko ? "성적표와 증명서" : "Documents"}</DialogTitle></DialogHeader>
            {documents}
          </DialogContent>
        </Dialog>
    </section>}
  </>
}

export function ClassList({ rows, empty, action }: {
  rows: { id: string; keywords: string; content: ReactNode }[]
  empty: string
  action?: ReactNode
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const params = useSearchParams()
  const [search, setSearch] = useState(params.get("q") ?? "")
  const terms = search.trim().toLowerCase().split(/\s+/)
  const matches = rows.filter(row => terms.every(term => row.keywords.toLowerCase().includes(term)))
  function filter(value: string) {
    setSearch(value)
    const url = new URL(location.href)
    if (value) url.searchParams.set("q", value)
    else url.searchParams.delete("q")
    history.replaceState(null, "", url)
  }
  return <section className="min-w-0" aria-label={ko ? "수업 목록" : "Class list"}>
    {(rows.length > 0 || action) && <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b pb-3">
      {rows.length > 0 && <>
        <div className="relative min-w-0 max-w-72 grow basis-44">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={search} onChange={event => filter(event.currentTarget.value)}
            aria-label={ko ? "수업 검색" : "Search classes"} placeholder={ko ? "수업 검색" : "Search classes"} className="pl-9" />
        </div>
        <span role="status" className="text-sm text-muted-foreground tabular-nums">
          {ko
            ? (search.trim() ? `전체 ${rows.length}개 중 ${matches.length}개` : `수업 ${rows.length}개`)
            : <>{search.trim() ? `${matches.length} of ${rows.length}` : rows.length} {rows.length === 1 ? "class" : "classes"}</>}
        </span>
      </>}
      {action}
    </div>}
    {matches.length ? <ul>{matches.map(row => <li key={row.id} className="min-w-0 border-b py-4">{row.content}</li>)}</ul>
      : <div className="flex flex-wrap items-center gap-3 py-4">
        <p className="text-muted-foreground">{rows.length ? (ko ? "검색한 수업이 없습니다." : "No matching classes.") : empty}</p>
        {rows.length > 0 && <Button type="button" variant="outline" onClick={() => filter("")}>{ko ? "검색 초기화" : "Clear search"}</Button>}
      </div>}
  </section>
}
