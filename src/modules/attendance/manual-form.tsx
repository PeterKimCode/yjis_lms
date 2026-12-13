"use client"

import type { ReactNode } from "react"
import { ActionFeedback, type ActionFeedbackState } from "@/components/action-feedback"
import { useActionForm } from "@/components/use-action-form"

export function ManualAttendanceForm({
  action, children,
}: {
  action: (formData: FormData) => Promise<ActionFeedbackState>
  children: ReactNode
}) {
  // Saving a single row must preserve other students' unsaved edits.
  const { state, pending, onSubmit } = useActionForm<ActionFeedbackState>(
    (_, data) => action(data),
    { ok: false, message: "" },
    { failureMessage: "Save could not be confirmed. Check your connection and review attendance before retrying." }
  )

  return (
    <form method="post" aria-busy={pending} onSubmit={onSubmit}>
      {pending ? <p role="status" className="text-sm">Saving attendance…</p> : <ActionFeedback state={state} />}
      <fieldset className="min-w-0 space-y-3" disabled={pending}>{children}</fieldset>
    </form>
  )
}
