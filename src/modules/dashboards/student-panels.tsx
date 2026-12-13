"use client"

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import { LayoutGrid, List } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

const noSubscription = () => () => {}

export function StudentPanels({ studentId, overview, widgets, documents }: {
  studentId: string
  overview: ReactNode
  widgets: ReactNode
  documents: ReactNode
}) {
  const preference = `lms:student-view:${studentId}`
  const [override, setOverride] = useState<boolean>()
  const [open, setOpen] = useState(false)
  const saved = useSyncExternalStore(noSubscription, () => {
    try {
      const choice = localStorage.getItem(preference)
      return choice ? choice === "widgets" : Boolean(localStorage.getItem(`lms:bento:v1:${studentId}:student`))
    } catch { return false }
  }, () => false)
  const custom = override ?? saved
  function switchLayout() {
    setOverride(!custom)
    try { localStorage.setItem(preference, custom ? "list" : "widgets") } catch { /* This visit only. */ }
  }
  // Existing document approval notifications point to /student#grade-documents.
  useEffect(() => {
    function followDocumentLink() {
      if (window.location.hash === "#grade-documents") {
        if (custom) document.getElementById("grade-documents")?.scrollIntoView()
        else setOpen(true)
      }
    }
    followDocumentLink()
    window.addEventListener("hashchange", followDocumentLink)
    return () => window.removeEventListener("hashchange", followDocumentLink)
  }, [custom])
  return <>
    {custom ? widgets : <>
      {overview}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Documents</h2>
          <p className="text-sm text-muted-foreground">Report cards and transcripts</p></div>
        <Dialog open={open} onOpenChange={next => {
          setOpen(next)
          if (!next && location.hash === "#grade-documents") {
            history.replaceState(history.state, "", location.pathname + location.search)
          }
        }}>
          <DialogTrigger asChild>
            <Button variant="outline" size="lg">Request / view documents</Button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined} className="sm:max-w-xl">
            <DialogHeader><DialogTitle>Documents</DialogTitle></DialogHeader>
            {documents}
          </DialogContent>
        </Dialog>
      </section>
    </>}
    <Button type="button" variant="ghost" onClick={switchLayout} className="min-h-11 self-start text-primary">
      {custom ? <><List />Show class list</> : <><LayoutGrid />My widgets / Customize</>}
    </Button>
  </>
}
