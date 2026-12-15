"use client"

import { useState } from "react"
import { signIn } from "next-auth/react"
import { LogIn } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { RecoveryDialog } from "./recovery-dialog"

const loginErrorMessages = new Map([
  ["AccountInactive", ["This account is inactive. Contact your school.", "비활성 계정입니다. 학교에 문의하세요."]],
  ["AccountLocked", ["Too many failed attempts. Try again in 15 minutes or contact your school.", "로그인 시도 횟수를 초과했습니다. 15분 뒤에 다시 시도하거나 학교에 문의하세요."]],
  ["OrganizationUnavailable", ["This school is unavailable. Contact your school.", "현재 이 학교를 이용할 수 없습니다. 학교에 문의하세요."]],
  ["expired", ["Session expired. Please log in again.", "로그인 시간이 만료됐습니다. 다시 로그인하세요."]],
  ["offline", ["Unable to connect. Check your connection and try again.", "인터넷 연결을 확인하고 다시 시도하세요."]],
  ["invalid", ["Invalid login ID or password.", "로그인 아이디와 비밀번호를 확인하세요."]],
])

export function LoginForm({
  callbackUrl,
  hasError,
  expired,
}: {
  callbackUrl: string
  hasError: boolean
  expired?: boolean
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const [error, setError] = useState(expired ? "expired" : hasError ? "invalid" : "")
  const [recovered, setRecovered] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) return
    setError("")
    setRecovered(false)
    setIsSubmitting(true)

    const formData = new FormData(event.currentTarget)
    try {
      const result = await signIn("credentials", {
        email: String(formData.get("email") ?? ""),
        password: String(formData.get("password") ?? ""),
        callbackUrl,
        redirect: false,
      })
      if (result?.ok && result.url) {
        window.location.assign(result.url)
        return
      }
      setError(result?.error && loginErrorMessages.has(result.error) ? result.error : "invalid")
    } catch {
      setError("offline")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
    <form action="/login" method="post" onSubmit={handleSubmit} className="grid gap-5" aria-busy={isSubmitting}>
      <div className="space-y-2">
        <label className="block text-base font-semibold" htmlFor="email">
          {ko ? "로그인 아이디" : "Login ID"}
        </label>
        <Input
          id="email"
          name="email"
          type="text"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="h-12 text-base md:text-base"
          required
        />
      </div>
      <div className="space-y-2">
        <label className="block text-base font-semibold" htmlFor="password">
          {ko ? "비밀번호" : "Password"}
        </label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="h-12 text-base md:text-base"
          required
        />
      </div>
      {error ? (
        <p className="text-base text-destructive" role="alert">
          {loginErrorMessages.get(error)?.[ko ? 1 : 0]}
        </p>
      ) : null}
      {recovered && <p role="status" className="text-base text-emerald-900">
        {ko ? "새 비밀번호가 저장됐습니다. 새 비밀번호로 로그인하세요." : "Password saved. Log in with your new password."}
      </p>}
      <Button className="min-h-12 w-full" type="submit" disabled={isSubmitting}>
        <LogIn />
        {isSubmitting ? (ko ? "로그인 중…" : "Logging in...") : (ko ? "로그인" : "Log in")}
      </Button>
    </form>
    <RecoveryDialog loginId={email} disabled={isSubmitting} onSuccess={loginId => {
      setEmail(loginId)
      setPassword("")
      setError("")
      setRecovered(true)
    }} />
    </>
  )
}
