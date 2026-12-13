"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { saveVideoProgress } from "./actions"
import { createProgressSaver } from "./progress-save"

export function useProgressSave(initialProgressRate: number, initialCompleted: boolean) {
  const [progress, setProgress] = useState({
    progressRate: initialProgressRate,
    completed: initialCompleted,
    savedAt: "",
  })
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed" | "retrying">("idle")
  const [{ save, retry }] = useState(() => createProgressSaver(saveVideoProgress, (event) => {
    if (event.status === "saved") {
      setProgress({ ...event.progress, savedAt: event.savedAt.toLocaleTimeString() })
    }
    setStatus((previous) => event.status === "saving" && previous === "failed" ? "retrying" : event.status)
  }))

  useEffect(() => {
    window.addEventListener("online", retry)
    return () => window.removeEventListener("online", retry)
  }, [retry])

  const saveStatus = <>
    {progress.savedAt && <span>Last saved at {progress.savedAt}</span>}
    {status === "saving" && <span>Saving progress…</span>}
    {(status === "failed" || status === "retrying") && <>
      <span role="alert" className="text-red-700">Could not save progress. Keep this page open and retry.</span>
      <Button type="button" size="sm" variant="outline" onClick={retry} disabled={status === "retrying"}>
        {status === "retrying" ? "Retrying…" : "Retry save"}
      </Button>
    </>}
  </>
  return { save, saveStatus, progressRate: progress.progressRate, completed: progress.completed }
}
