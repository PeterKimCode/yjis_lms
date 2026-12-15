"use client"

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react"
import { KeyRound } from "lucide-react"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Switch } from "@/components/ui/switch"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { issueRecoveryCode, resetPasswordWithCode } from "./recovery-actions"

const field = "grid min-w-0 gap-1.5 font-medium"
const control = "h-12 text-base md:text-base"

export function RecoveryDialog({ loginId, disabled, onSuccess }: {
  loginId: string; disabled: boolean; onSuccess: (loginId: string) => void
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const title = ko ? "비밀번호 찾기" : "Forgot password?"
  const saved = useRef(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const id = String(data.get("loginId")).trim()
    const password = String(data.get("password"))
    const code = String(data.get("code"))
    function issue(name: string, message: string) {
      setError(message)
      form.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus()
    }
    if (!id) return issue("loginId", ko ? "로그인 아이디를 입력하세요." : "Enter your login ID.")
    if (!/^\d{12}$/.test(code.replace(/[\s-]/g, ""))) return issue("code", ko ? "숫자 12자리를 입력하세요." : "Enter the 12 digits.")
    if (password !== password.trim() || new TextEncoder().encode(password).length > 72) {
      return issue("password", ko ? "앞뒤 공백 없이 72바이트 이내로 입력하세요." : "Use up to 72 UTF-8 bytes with no outer spaces.")
    }
    if (password !== data.get("confirmation")) {
      return issue("confirmation", ko ? "두 비밀번호가 일치하지 않습니다." : "Passwords do not match.")
    }
    setError("")
    start(async () => {
      try {
        const result = await resetPasswordWithCode({ loginId: id, code, password })
        if (!result.ok) {
          if (result.reason === "unavailable") {
            setError(ko ? "지금은 설정할 수 없습니다. 학교에 문의하세요." : result.message)
          } else {
            issue("code", ko ? "아이디와 코드를 확인하거나 학교에서 새 코드를 받으세요." : result.message)
          }
          return
        }
        saved.current = true
        setOpen(false)
        onSuccess(id)
      } catch {
        setError(ko ? "연결이 끊겼습니다. 새 비밀번호로 로그인해 보고, 안 되면 학교에 새 코드를 요청하세요." :
          "Connection lost. Try your new password. If it does not work, ask the school for a new code.")
      }
    })
  }

  return <Dialog open={open} onOpenChange={value => {
    if (!pending) { setError(""); setOpen(value) }
  }}>
    <DialogTrigger asChild>
      <Button type="button" variant="outline" className="min-h-11 w-full" disabled={disabled}>{title}</Button>
    </DialogTrigger>
    <DialogContent translate="no" className="notranslate text-base sm:max-w-md" showCloseButton={!pending} onCloseAutoFocus={event => {
      if (!saved.current) return
      event.preventDefault()
      saved.current = false
      document.getElementById("password")?.focus()
    }}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="text-base">
          {ko ? "학교에서 본인 확인 후 받은 코드를 입력하세요. 새 계정의 첫 비밀번호도 여기서 설정합니다. 관리 권한이 있는 계정은 학교 전산 담당자에게 문의하세요." :
            "Ask your school to verify your identity and give you a code for first-time setup or reset. For accounts with administrative access, contact school IT."}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} method="post" className="grid min-w-0 gap-4" aria-busy={pending}>
        <label className={field}>{ko ? "로그인 아이디" : "Login ID"}
          <Input className={control} name="loginId" defaultValue={loginId} autoComplete="username" maxLength={191} required readOnly={pending} />
        </label>
        <label className={field}>{ko ? "일회용 코드 (15분 이내)" : "One-time code (valid for 15 minutes)"}
          <Input className={control} name="code" autoComplete="one-time-code" inputMode="numeric" placeholder="0000 0000 0000" maxLength={24} required readOnly={pending} />
        </label>
        <div className={field}><label htmlFor="new-password">{ko ? "새 비밀번호 (8자 이상)" : "New password (at least 8 characters)"}</label>
          <PasswordInput className={control} id="new-password" name="password" autoComplete="new-password" minLength={8} maxLength={72} required readOnly={pending} />
        </div>
        <div className={field}><label htmlFor="confirm-password">{ko ? "새 비밀번호 확인" : "Confirm new password"}</label>
          <PasswordInput className={control} id="confirm-password" name="confirmation" autoComplete="new-password" minLength={8} maxLength={72} required readOnly={pending} />
        </div>
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <DialogFooter>
          <DialogClose asChild><Button type="button" disabled={pending} variant="outline">{ko ? "취소" : "Cancel"}</Button></DialogClose>
          <Button type="submit" disabled={pending}>{pending ? (ko ? "저장 중…" : "Saving…") : (ko ? "비밀번호 저장" : "Save password")}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

export function RecoveryIssueDialog({ userId, name, loginId, school }: {
  userId: string; name: string; loginId: string; school: string
}) {
  const ko = useWorkspaceLanguage() === "ko"
  const [verified, setVerified] = useState(false)
  const [pending, start] = useTransition()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [issued, setIssued] = useState<{ code: string; expiresAt: number }>()
  const title = ko ? "비밀번호 설정 코드 발급" : "Issue password setup code"

  useEffect(() => {
    if (!issued) return
    const timer = window.setTimeout(() => {
      setIssued(undefined)
      setVerified(false)
      setError(ko ? "코드가 만료되었습니다. 본인 확인 후 다시 발급하세요." : "Code expired. Verify the person before issuing another code.")
    }, 15 * 60 * 1000)
    return () => window.clearTimeout(timer)
  }, [issued, ko])

  function issue() {
    if (pending || !verified || issued) return
    setError("")
    start(async () => {
      try {
        const result = await issueRecoveryCode({ userId, identityVerified: true, loginId, name })
        if (result.ok) setIssued(result)
        else setError(!ko ? result.message : result.reason === "limit" ? "발급 횟수를 초과했습니다. 15분 뒤 다시 시도하세요." :
          result.reason === "denied" ? "이 계정의 코드를 발급할 수 없습니다. 사용자와 관리 권한을 확인하세요." : "발급할 수 없습니다. 잠시 뒤 다시 시도하세요.")
      } catch {
        setError(ko ? "발급 결과를 확인하지 못했습니다. 다시 발급하세요." : "Could not verify the result. Request a new code.")
      }
    })
  }

  return <Dialog open={open} onOpenChange={value => {
    if (pending) return
    setOpen(value)
    setIssued(undefined)
    setVerified(false)
    setError("")
  }}>
    <DialogTrigger asChild><Button type="button" variant="outline" className="mb-4 h-auto min-h-11 max-w-full whitespace-normal">
      <KeyRound aria-hidden />{title}
    </Button></DialogTrigger>
    <DialogContent translate="no" className="notranslate text-base sm:max-w-md" showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="wrap-anywhere text-base">
          {school}<br />{name} ({loginId})
        </DialogDescription>
      </DialogHeader>
      {issued ? <div className="space-y-3" role="status">
        <p className="text-center text-2xl font-semibold tabular-nums" translate="no">{issued.code}</p>
        <p>{ko ? "본인에게만 알려주세요. 로그인 화면의 ‘비밀번호 찾기’에서 한 번 사용할 수 있습니다." :
          "Share only with the verified person. Enter it once under Forgot password? on the login page."}</p>
        <p>{ko ? "기기 시간 기준 만료 " : "Expires in your local time "}
          {new Date(issued.expiresAt).toLocaleString(ko ? "ko-KR" : "en-US", { dateStyle: "short", timeStyle: "short" })}
        </p>
      </div> : <>
        <p>{ko ? "코드는 15분간 유효하며 기존 코드는 만료됩니다. 사용자가 비밀번호를 저장하면 이전 로그인이 종료됩니다." :
          "A new code expires in 15 minutes and replaces the previous one. Saving a password ends earlier sessions for this account."}</p>
        <label className="flex min-h-11 items-center gap-3">
          <Switch checked={verified} disabled={pending} onChange={event => setVerified(event.currentTarget.checked)} />
          {ko ? "학교 절차에 따라 본인 확인을 마쳤습니다." : "I verified this person's identity using the school's procedure."}
        </label>
        {error && <p role="alert" className="text-red-800">{error}</p>}
      </>}
      <DialogFooter>
        <DialogClose asChild><Button variant="outline" disabled={pending}>
          {issued ? (ko ? "닫기" : "Close") : (ko ? "취소" : "Cancel")}
        </Button></DialogClose>
        {!issued && <Button type="button" disabled={pending || !verified} onClick={issue}>
          {pending ? (ko ? "발급 중…" : "Issuing…") : (ko ? "코드 발급" : "Issue code")}
        </Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
