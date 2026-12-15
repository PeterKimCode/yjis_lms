"use client"

import { useEffect, useId, useRef, useState, type ComponentProps } from "react"
import { Eye, EyeOff } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"

export function PasswordInput({
  id,
  className,
  disabled,
  ...props
}: Omit<ComponentProps<"input">, "type" | "ref">) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const inputRef = useRef<HTMLInputElement>(null)
  const [visible, setVisible] = useState(false)
  const ko = useWorkspaceLanguage() === "ko"
  const toggleLabel = visible ? (ko ? "비밀번호 숨기기" : "Hide password") : (ko ? "비밀번호 보기" : "Show password")
  const Icon = visible ? EyeOff : Eye

  useEffect(() => {
    const form = inputRef.current?.form
    if (!form) return

    const hide = () => setVisible(false)
    form.addEventListener("submit", hide)
    form.addEventListener("reset", hide)
    return () => {
      form.removeEventListener("submit", hide)
      form.removeEventListener("reset", hide)
    }
  }, [])

  return (
    <div className="relative min-w-0">
      <Input
        {...props}
        ref={inputRef}
        id={inputId}
        type={visible ? "text" : "password"}
        className={cn("pe-12 [&::-ms-reveal]:hidden", className)}
        disabled={disabled}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="absolute inset-e-1 inset-y-0 my-auto size-8"
        aria-label={toggleLabel}
        aria-controls={inputId}
        title={toggleLabel}
        disabled={disabled}
        onClick={() => setVisible((value) => !value)}
      >
        <Icon aria-hidden="true" />
      </Button>
    </div>
  )
}
