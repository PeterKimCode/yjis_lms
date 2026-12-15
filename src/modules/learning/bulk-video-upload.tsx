"use client"

import { useEffect, useRef, useState } from "react"
import { unstable_rethrow } from "next/navigation"
import { ArrowDown, ArrowUp, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { uploadVideoInParts } from "./upload-video"
import { saveBulkVideoDraft } from "./bulk-video-actions"
import { moveVideo, validVideo, videoKey } from "./bulk-video-queue"

type Video = {
  file: File
  id: string
  title: string
  progress: number
  saved: boolean
  assetId?: string
  error?: string
}

const control = "min-h-11 h-auto max-w-full whitespace-normal"
const accept = ".mp4,.webm,.mov,.m4v"

export function BulkVideoUpload({ classSectionId }: { classSectionId: string }) {
  const ko = useWorkspaceLanguage() === "ko"
  const [rows, setRows] = useState<Video[]>([])
  const [running, setRunning] = useState("")
  const [warning, setWarning] = useState("")
  const form = useRef<HTMLFormElement>(null)
  const lock = useRef<AbortController | null>(null)
  const pending = rows.filter(row => !row.saved)
  const incomplete = pending.length > 0
  const busy = Boolean(running)
  const tr = (en: string, kr: string) => ko ? kr : en
  const select = tr("Select videos", "영상 선택")
  const retry = pending.some(row => row.error)

  useEffect(() => {
    const target = form.current
    if (!incomplete) return
    function close(event: Event) {
      if (lock.current || !window.confirm(ko ? "남은 목록을 닫을까요? 저장된 초안은 유지됩니다." :
        "Discard the remaining queue? Saved drafts will stay in the class.")) event.preventDefault()
    }
    function unload(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true }
    target?.addEventListener("lms-confirm-leave", close)
    window.addEventListener("beforeunload", unload)
    return () => {
      target?.removeEventListener("lms-confirm-leave", close)
      window.removeEventListener("beforeunload", unload)
    }
  }, [incomplete, ko])
  useEffect(() => () => lock.current?.abort(), [classSectionId])

  function add(files: File[]) {
    if (lock.current || !files.length) return
    const keys = new Set(rows.map(row => row.id))
    const accepted: Video[] = []
    for (const file of files) {
      const id = videoKey(file)
      if (keys.has(id) || !validVideo(file)) continue
      keys.add(id)
      accepted.push({ id, file, progress: 0, title: file.name.replace(/\.[^.]+$/, "").slice(0, 255), saved: false })
    }
    setRows([...rows, ...accepted])
    const skipped = files.length - accepted.length
    setWarning(skipped ? tr(skipped + " skipped. Check duplicates, video formats or file size.",
      skipped + "개를 제외했습니다. 중복, 형식, 용량을 확인하세요.") : "")
  }

  function patch(id: string, change: Partial<Video>) {
    setRows(list => list.map(item => item.id === id ? { ...item, ...change } : item))
  }

  async function upload() {
    if (lock.current || !incomplete || pending.some(row => !row.title.trim())) return
    const controller = new AbortController()
    lock.current = controller
    setWarning("")
    try {
      // Stop on a failure to keep the reviewed lesson order intact. A retry
      // skips finished rows and reuses any completed multipart upload.
      for (const row of pending) {
        if (controller.signal.aborted) break
        let assetId = row.assetId
        setRunning(row.id)
        patch(row.id, { error: undefined, progress: assetId ? 100 : 0 })
        try {
          if (!assetId) {
            const asset = await uploadVideoInParts(row.file, classSectionId, controller.signal,
              progress => patch(row.id, { progress }))
            assetId = asset.id
            patch(row.id, { assetId, progress: 100 })
          }
          if (controller.signal.aborted) break
          const result = await saveBulkVideoDraft({ classSectionId, assetId, title: row.title })
          if (!result) throw new Error("Draft unconfirmed")
          patch(row.id, { saved: true, title: result.title })
        } catch (error) {
          unstable_rethrow(error)
          const message = assetId
            ? tr("Video uploaded. Draft not confirmed. Retry to check and save it once.",
              "영상은 올라갔지만 초안 저장을 확인하지 못했습니다. 다시 시도하면 중복을 확인합니다.")
            : controller.signal.aborted
              ? tr("Upload paused. Retry to restart this file.", "업로드를 중지했습니다. 다시 시도하면 이 파일부터 시작합니다.")
              : tr("Upload failed. Check your connection and retry.", "영상을 올리지 못했습니다. 연결을 확인하고 다시 시도하세요.")
          patch(row.id, { error: message })
          break
        }
      }
    } finally {
      lock.current = null
      setRunning("")
    }
  }

  return <form ref={form} onSubmit={event => { event.preventDefault(); void upload() }} className="min-w-0 space-y-4 text-base wrap-anywhere">
    <label className="block min-w-0 space-y-2 rounded-lg border-2 border-dashed p-4"
      onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); add(Array.from(event.dataTransfer.files)) }}>
      <span className="block font-semibold">{select}</span>
      <span className="block text-sm text-muted-foreground">MP4, WebM, MOV, M4V · {tr("500 MB per file", "파일당 최대 500MB")}</span>
      <Input type="file" multiple accept={accept} disabled={busy} className="h-auto min-h-11 max-w-full py-2"
        onChange={event => { add(Array.from(event.target.files ?? [])); event.target.value = "" }} />
    </label>
    {warning && <p role="alert" className="text-amber-900">{warning}</p>}
    <p>{tr("Review titles and order. Videos will be saved as unpublished lessons.",
      "제목과 순서를 확인하세요. 각 영상은 미공개 강의 초안으로 저장됩니다.")}</p>
    <ol className="divide-y">
      {rows.map(({ id, file, title, saved, assetId, progress, error }, index) => {
        const current = running === id
        const up = tr("Move up", "위로")
        const down = tr("Move down", "아래로")
        return <li key={id} className="grid min-w-0 gap-3 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div className="grid min-w-0 gap-2">
            <label className="grid min-w-0 gap-1">
              <span className="text-sm text-muted-foreground">{index + 1}. {file.name}</span>
              {saved ? <strong>{title}</strong> :
                <Input required value={title} maxLength={255} disabled={busy} className="min-h-11 text-base"
                  aria-label={tr("Lesson title ", "강의 제목 ") + (index + 1)}
                  onChange={event => patch(id, { title: event.target.value })} />}
            </label>
            {saved && <p className="font-medium text-emerald-800">{tr("Draft saved", "초안 저장 완료")}</p>}
            {current && <div className="flex items-center gap-3">
              <progress max={100} value={progress} className="min-w-0 flex-1" aria-label={file.name} />
              <span>{assetId ? tr("Saving…", "저장 중…") : progress + "%"}</span>
            </div>}
            {error && <p role="alert" className="text-red-800">{error}</p>}
          </div>
          {!saved && <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="size-11" aria-label={up + " " + file.name} title={up}
              disabled={busy || index === 0 || rows[index - 1].saved} onClick={() => setRows(moveVideo(rows, index, -1))}>
              <ArrowUp aria-hidden />
            </Button>
            <Button type="button" variant="outline" className="size-11" aria-label={down + " " + file.name} title={down}
              disabled={busy || index === rows.length - 1} onClick={() => setRows(moveVideo(rows, index, 1))}>
              <ArrowDown aria-hidden />
            </Button>
            <Button type="button" variant="outline" className={control} disabled={busy}
              aria-label={tr("Remove ", "제외 ") + file.name}
              onClick={() => setRows(rows.filter(item => item.id !== id))}>{tr("Remove", "제외")}</Button>
          </div>}
        </li>
      })}
    </ol>
    {rows.length > 0 && <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t bg-white py-3">
      <p role="status">{tr("Drafts saved", "저장된 초안")} {rows.length - pending.length} / {rows.length}</p>
      {busy ? <Button type="button" variant="outline" className={control} onClick={() => lock.current?.abort()}>
        {tr("Stop uploads", "업로드 중지")}
      </Button> : incomplete && <Button type="submit" className={control} disabled={pending.some(row => !row.title.trim())}>
        <Upload aria-hidden />{retry ? tr("Retry and continue", "다시 시도 후 계속") : tr("Upload as drafts", "초안으로 올리기")}
      </Button>}
    </div>}
  </form>
}
