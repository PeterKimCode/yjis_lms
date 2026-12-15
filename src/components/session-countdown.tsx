"use client"

import { useEffect, useState } from "react"
import { signOut, useSession } from "next-auth/react"
import { Clock } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { clearUserDrafts } from "@/lib/browser-preferences"

const warningThresholdSeconds = 5 * 60

export function SessionCountdown({ compact = false, userId }: { compact?: boolean; userId?: string }) {
  const { data: session, status, update } = useSession()
  const ko = useWorkspaceLanguage() === "ko"
  const [now, setNow] = useState(() => Date.now())
  const expiresAt =
    typeof session?.fixedSessionExpiresAt === "number"
      ? session.fixedSessionExpiresAt
      : session?.expires
        ? new Date(session.expires).getTime()
        : null
  const remainingSeconds = expiresAt
    ? Math.max(0, Math.floor((expiresAt - now) / 1000))
    : null
  const isWarning =
    remainingSeconds !== null && remainingSeconds <= warningThresholdSeconds

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    // AppNavigation owns expiration for both counters. Its server-provided
    // ID survives revocation, which intentionally removes session.user.
    if (!userId || status !== "authenticated" || remainingSeconds === null) return
    if (remainingSeconds > 0) return

    window.dispatchEvent(
      new CustomEvent("lms-toast", {
        detail: {
          message: ko ? "로그인 시간이 만료됐습니다. 다시 로그인하세요." : "Session expired. Please log in again.",
          tone: "error",
        },
      })
    )
    clearUserDrafts(userId)
    void signOut({ callbackUrl: "/login?expired=1" })
  }, [remainingSeconds, status, userId, ko])

  async function extendSession() {
    try {
      const refreshed = await update()
      if (!refreshed?.user?.id) return
      setNow(Date.now())
      window.dispatchEvent(
        new CustomEvent("lms-toast", {
          detail: { message: ko ? "로그인 시간이 연장됐습니다." : "Session extended.", tone: "success" },
        })
      )
    } catch {
      window.dispatchEvent(
        new CustomEvent("lms-toast", {
          detail: {
            message: ko ? "시간을 연장할 수 없습니다. 다시 로그인하세요." : "Could not extend the session. Please log in again.",
            tone: "error",
          },
        })
      )
    }
  }

  if (status !== "authenticated" || remainingSeconds === null) return null

  return (
    <div
      className={`flex items-center gap-2 rounded-md border px-2 py-1 text-xs ${
        isWarning
          ? "border-amber-300 bg-amber-50 text-amber-800"
          : "border-slate-200 bg-slate-50 text-slate-700"
      }`}
      title={ko ? "1시간 후 자동으로 로그아웃됩니다." : "Session automatically expires after 1 hour."}
    >
      <Clock className="h-3.5 w-3.5" />
      <span>{formatRemaining(remainingSeconds)}</span>
      <Button
        className={`h-6 px-2 text-xs ${compact ? "hidden sm:inline-flex" : ""}`}
        onClick={extendSession}
        size="sm"
        type="button"
        variant={isWarning ? "default" : "outline"}
      >
        {ko ? "연장" : "Extend"}
      </Button>
    </div>
  )
}

function formatRemaining(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, "0")}`
}
