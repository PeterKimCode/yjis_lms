"use client"

import { useState } from "react"
import { signIn } from "next-auth/react"
import { LogIn } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"

const lockedMessage =
  "This account is temporarily locked because there were too many failed login attempts. Please wait 15 minutes or contact an administrator."
const loginErrorMessages: Record<string, string> = {
  AccountInactive:
    "This account is inactive. Please contact an administrator.",
  AccountLocked: lockedMessage,
  AccountNotConfigured:
    "This account does not have a login password configured. Please contact an administrator.",
  OrganizationUnavailable:
    "This account's organization is unavailable. Please contact an administrator to move the account to an active organization.",
}

export function LoginForm({
  callbackUrl,
  hasError,
  initialMessage,
}: {
  callbackUrl: string
  hasError: boolean
  initialMessage?: string
}) {
  const [error, setError] = useState(
    initialMessage ?? (hasError ? "Invalid login ID or password." : "")
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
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

    if (result?.error && loginErrorMessages[result.error]) {
      const message = loginErrorMessages[result.error]
      setError(message)
      window.dispatchEvent(
        new CustomEvent("lms-toast", {
          detail: { message, tone: "error" },
        })
      )
      return
    }

    const message = "Invalid login ID or password."
    setError(message)
    window.dispatchEvent(
      new CustomEvent("lms-toast", {
        detail: { message, tone: "error" },
      })
    )
    } catch {
      setError("Unable to connect. Check your connection and try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form action="/login" method="post" onSubmit={handleSubmit} className="grid gap-5" aria-busy={isSubmitting}>
      <div className="space-y-2">
        <label className="block text-base font-semibold" htmlFor="email">
          Login ID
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
          Password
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
          {error}
        </p>
      ) : null}
      <Button className="min-h-12 w-full" type="submit" disabled={isSubmitting}>
        <LogIn />
        {isSubmitting ? "Logging in..." : "Log in"}
      </Button>
    </form>
  )
}
