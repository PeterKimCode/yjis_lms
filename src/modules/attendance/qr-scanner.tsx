"use client"

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Camera, ScanLine, Volume2, VolumeX } from "lucide-react"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { ArrivalByName, type ArrivalScope } from "./arrival-by-name"
import { Button } from "@/components/ui/button"
import type { recordSchoolAttendanceQr } from "./school-actions"
import type { DailyStatus } from "./school-rules"
import { AttendanceBadge } from "./status-display"
import { confirmAttendanceIdentity, inspectAttendanceQr } from "./smart-actions"
import { qrPrefix } from "./smart-shared"

type Review = { studentId: string; studentName: string; receipt: string }

type ScannerProps = { classSessionId: string; recordAction?: never; manual?: never } |
  { recordAction: (code: string) => ReturnType<typeof recordSchoolAttendanceQr>; classSessionId?: never; manual: ArrivalScope }

function cameraHelp(reason: string, ko: boolean) {
  if (reason === "NotAllowedError" || reason === "SecurityError") return ko
    ? "카메라 사용이 차단되었습니다. 주소창의 사이트 설정에서 카메라를 허용하세요. 휴대폰 설정에서도 사용 중인 브라우저의 카메라 권한을 확인한 뒤 다시 시도하세요."
    : "Camera access is blocked. Allow the camera in the address bar’s site settings and in your phone’s permissions for this browser. Then try again."
  if (reason === "NotFoundError" || reason === "OverconstrainedError") return ko
    ? "카메라를 찾을 수 없습니다. 카메라를 연결하거나 휴대폰에서 이 페이지를 여세요."
    : "No camera found. Connect a camera or open this page on a phone."
  if (reason === "NotReadableError" || reason === "AbortError") return ko
    ? "카메라를 시작할 수 없습니다. 카메라를 사용하는 다른 앱이나 화상회의를 닫고 다시 시도하세요."
    : "The camera may be busy. Close other camera apps or video calls and try again."
  return ko ? "카메라를 열 수 없습니다. Chrome 또는 Safari에서 LMS 보안 주소(https)를 직접 열어 주세요." :
    "Camera unavailable. Open the secure LMS address (https) directly in Chrome or Safari."
}

function qrError(message: string, ko: boolean) {
  if (!ko) return message
  if (message.includes("already checked in.")) return "이미 출석 처리되었습니다."
  if (message.includes("expired")) return "QR이 만료되었거나 출석 대상과 다릅니다. 학생의 최신 QR을 확인하세요."
  if (message.includes("window")) return "지금은 QR 출석 시간이 아닙니다."
  if (message.includes("school or campus")) return "선택한 학교 또는 캠퍼스와 학생의 소속을 확인하세요."
  if (message.includes("no longer enrolled")) return "현재 수강생이 아닙니다."
  return "출석을 확인할 수 없습니다. 학생의 현재 출석 QR을 다시 찍어 주세요."
}

export function AttendanceQrScanner({ classSessionId, recordAction, manual }: ScannerProps) {
  const ko = useWorkspaceLanguage() === "ko"
  const router = useRouter()
  const video = useRef<HTMLVideoElement>(null)
  const audio = useRef<AudioContext | null>(null)
  const [sound, setSound] = useState(false)
  const [cameraError, setCameraError] = useState("")
  const [camera, setCamera] = useState(false)
  const [review, setReview] = useState<Review | null>(null)
  const [message, setMessage] = useState("")
  const [lastArrival, setLastArrival] = useState<{ studentName: string; status: DailyStatus } | null>(null)
  const [pending, startTransition] = useTransition()
  const automatic = Boolean(recordAction)

  useEffect(() => () => { void audio.current?.close() }, [])

  function toggleSound() {
    if (sound) return setSound(false)
    const unavailable = () => {
      setSound(false)
      setMessage(ko ? "소리를 재생할 수 없습니다. 출석 결과를 화면에서 확인하세요." :
        "Sound unavailable. Check the on-screen result.")
    }
    try {
      audio.current ??= new AudioContext()
      setSound(true)
      void audio.current.resume().catch(unavailable)
    } catch { unavailable() }
  }

  function playConfirmation() {
    const ctx = audio.current
    if (!sound || !ctx || ctx.state !== "running") return
    const tone = ctx.createOscillator()
    const gain = ctx.createGain()
    tone.frequency.value = 760
    gain.gain.setValueAtTime(0.12, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22)
    tone.connect(gain).connect(ctx.destination)
    tone.start()
    tone.stop(ctx.currentTime + 0.23)
  }

  function recorded(result: { studentName: string; status: DailyStatus }) {
    setLastArrival({ studentName: result.studentName, status: result.status })
    setMessage("")
    playConfirmation()
  }

  function stopCamera() {
    setCamera(false)
    setMessage("")
    setCameraError("")
    setLastArrival(null)
  }

  const scanForReview = useEffectEvent((code: string) => {
    if (!classSessionId) return
    setCamera(false)
    setMessage(ko ? "QR 확인 중…" : "Checking QR…")
    startTransition(async () => {
      try {
        const result = await inspectAttendanceQr(classSessionId, code)
        if ("error" in result && result.error) setMessage(qrError(result.error, ko))
        else if (result.studentId && result.studentName && result.receipt) {
          setReview({ studentId: result.studentId, studentName: result.studentName, receipt: result.receipt })
          setMessage("")
        }
      } catch {
        setMessage(ko ? "출석 정보를 읽지 못했습니다. 다시 찍어 주세요." : "Could not read attendance. Try scanning again.")
      }
    })
  })

  const recordScan = useEffectEvent(async (code: string, isActive: () => boolean) => {
    if (!recordAction) return
    setLastArrival(null)
    setMessage(ko ? "출석 확인 중…" : "Checking in…")
    try {
      const result = await recordAction(code)
      if (!isActive()) return
      if ("ok" in result) {
        recorded(result)
      } else {
        setMessage(qrError(result.error, ko))
      }
    } catch {
      if (isActive()) setMessage(ko ? "명단에서 출석 결과를 확인한 뒤 필요한 경우 새 QR을 찍어 주세요." :
        "Check the roster, then scan the student's next QR if needed.")
    }
  })

  useEffect(() => {
    if (!camera || !video.current) return
    const player = video.current
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d", { willReadFrequently: true })
    let stream: MediaStream | undefined
    let timer: number | undefined
    let stopped = false
    let lastCode: string | undefined

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !context) throw new Error("Camera unavailable")
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 960 } },
        })
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        player.srcObject = stream
        await player.play()
        const { default: decodeQr } = await import("jsqr")
        if (stopped) return
        setMessage(ko ? (automatic ? "학생 본인 확인 후 QR을 비추면 바로 출석 처리됩니다." : "학생이 보여 주는 QR을 카메라에 비춰 주세요.") : automatic
          ? "Check the student's identity, then scan their QR to record attendance."
          : "Point the camera at the QR on the student's screen.")

        const frame = () => {
          if (stopped) return
          try {
            if (player.readyState >= 2 && player.videoWidth && player.videoHeight) {
              const scale = Math.min(1, 640 / Math.max(player.videoWidth, player.videoHeight))
              const width = Math.round(player.videoWidth * scale)
              const height = Math.round(player.videoHeight * scale)
              if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width
                canvas.height = height
              }
              context.drawImage(player, 0, 0, width, height)
              const pixels = context.getImageData(0, 0, width, height)
              const code = decodeQr(pixels.data, width, height, { inversionAttempts: "dontInvert" })?.data
              if (code?.startsWith(qrPrefix)) {
                if (!automatic) {
                  scanForReview(code)
                  return
                }
                if (code !== lastCode) {
                  lastCode = code
                  void recordScan(code, () => !stopped).finally(() => {
                    if (!stopped) timer = window.setTimeout(frame, 160)
                  })
                  return
                }
              }
            }
            timer = window.setTimeout(frame, 160)
          } catch {
            setCamera(false)
            setMessage(ko ? "카메라가 멈췄습니다. 다시 시작하세요." : "The camera stopped. Start the scanner again.")
          }
        }
        frame()
      } catch (error) {
        if (stopped) return
        setCamera(false)
        setMessage("")
        setCameraError(error instanceof Error ? error.name : "unknown")
      }
    }

    void start()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
      player.srcObject = null
    }
  }, [automatic, camera, ko])

  function confirm() {
    if (!review || !classSessionId) return
    startTransition(async () => {
      try {
        const input = { studentId: review.studentId, receipt: review.receipt }
        const result = await confirmAttendanceIdentity({ classSessionId, ...input })
        if ("error" in result && result.error) setMessage(qrError(result.error, ko))
        else {
          setMessage(ko ? `${review.studentName} 님 출석 완료` : `${review.studentName} checked in.`)
          playConfirmation()
        }
        setReview(null)
        router.refresh()
      } catch {
        setMessage(ko ? "저장 결과를 확인하지 못했습니다. 명단을 확인한 뒤 다시 찍으세요." : "Could not save the check-in. Scan again if the roster has not changed.")
      }
    })
  }

  return (
    <section aria-labelledby="attendance-scan-heading" className="space-y-3 rounded-lg border bg-white p-4">
      <h2 id="attendance-scan-heading" className="flex items-center gap-2 font-semibold"><ScanLine className="size-4" />{ko ? "학생 QR 찍기" : "Scan student QR"}</h2>
      {camera && <video ref={video} className="aspect-video w-full max-w-lg rounded-lg bg-zinc-900 object-contain" muted playsInline aria-label={ko ? "QR 출석 카메라" : "QR scanner camera"} />}
      {cameraError && <p role="alert" className="text-base text-red-800">{cameraHelp(cameraError, ko)}</p>}
      {!review && <div className="flex flex-wrap gap-2 [&_button]:min-h-11 max-sm:[&_button]:w-full">
        {camera ? <Button variant="outline" onClick={stopCamera}>{ko ? "카메라 끄기" : "Stop camera"}</Button> :
          <Button disabled={pending} variant={cameraError && manual ? "outline" : "default"} onClick={() => {
            setLastArrival(null)
            setCameraError("")
            setMessage(ko ? "카메라 사용 요청이 보이면 허용을 눌러 주세요." : "Choose Allow if the browser asks to use the camera.")
            setCamera(true)
          }}><Camera />{cameraError ? (ko ? "카메라 다시 시도" : "Try camera again") :
            (ko ? "학생 QR 찍기" : "Start camera")}</Button>}
        {manual && <ArrivalByName manual={manual} stop={stopCamera} onSaved={recorded} primary={Boolean(cameraError)} />}
        <Button variant="ghost" aria-pressed={sound} onClick={toggleSound}>
          {sound ? <Volume2 /> : <VolumeX />}{ko ? (sound ? "확인음 켜짐" : "확인음 꺼짐") : (sound ? "Sound on" : "Sound off")}
        </Button>
      </div>}
      {review ? (
        <div className="space-y-3 rounded-lg border bg-background p-4">
          <p className="break-words text-lg font-semibold">{review.studentName}</p>
          <p className="text-sm">{ko ? "학생증이나 이름을 확인하고 본인이 맞을 때 출석을 확정하세요." :
            "Confirm the person in front of you is this student. If unsure, check their school ID or verify their identity before accepting."}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={confirm}>{ko ? "본인 확인 후 출석 확정" : "Identity verified · Check in"}</Button>
            <Button disabled={pending} variant="outline" onClick={() => { setReview(null); setMessage(ko ? "건너뛰었습니다." : "Check-in skipped.") }}>{ko ? "건너뛰기" : "Skip check-in"}</Button>
          </div>
        </div>
      ) : null}
      <div role="status" aria-atomic="true" className="space-y-2 text-base">
        {lastArrival ? <p className="flex flex-wrap items-center gap-2 font-semibold"><span className="wrap-anywhere">{lastArrival.studentName}</span><AttendanceBadge status={lastArrival.status} school ko={ko} /></p> : null}
        {message ? <p>{message}</p> : null}
      </div>
    </section>
  )
}
