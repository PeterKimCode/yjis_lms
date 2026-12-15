"use client"

import { useEffect, useState } from "react"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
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

  const ko = useWorkspaceLanguage() === "ko"
  const saveStatus = <>
    {progress.savedAt && <span>{ko ? "마지막 저장" : "Last saved at"} {progress.savedAt}</span>}
    {status === "saving" && <span>{ko ? "진도 저장 중…" : "Saving progress…"}</span>}
    {(status === "failed" || status === "retrying") && <>
      <span role="alert" className="text-red-700">{ko ? "진도를 저장하지 못했습니다. 이 화면에서 다시 저장해 주세요." : "Could not save progress. Keep this page open and retry."}</span>
      <Button type="button" size="sm" variant="outline" onClick={retry} disabled={status === "retrying"}>
        {status === "retrying" ? (ko ? "저장 중…" : "Retrying…") : (ko ? "다시 저장" : "Retry save")}
      </Button>
    </>}
  </>
  return { save, saveStatus, saved: status === "saved", progressRate: progress.progressRate, completed: progress.completed }
}
