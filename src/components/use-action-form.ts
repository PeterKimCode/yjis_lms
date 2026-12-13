"use client"

import { unstable_rethrow } from "next/navigation"
import { useEffect, useRef, useState, type FormEvent } from "react"

// React's form action resets uncontrolled fields even when the action returns
// { ok: false }. Only the caller knows which fields to clear after success.
export function useActionForm<
  T extends {
    ok: boolean
    message: string
    fieldErrors?: Record<string, string>
  }
>(
  action: (state: T, data: FormData) => Promise<T>,
  initial: T,
  options?: {
    failureMessage?: string
    onSuccess?: (form: HTMLFormElement) => void
  }
) {
  const [state, setState] = useState(initial)
  const [pending, setPending] = useState(false)
  const lock = useRef(false)
  const submittedForm = useRef<HTMLFormElement | null>(null)

  // Wait until inputs disabled during submission are usable again.
  useEffect(() => {
    const form = submittedForm.current
    if (!form || pending || state.ok || !state.fieldErrors) return
    for (const name of Object.keys(state.fieldErrors)) {
      const named = form.elements.namedItem(name)
      const candidates = named instanceof RadioNodeList ? Array.from(named) : [named]
      const field = candidates.find((item) =>
        item instanceof HTMLElement && !item.matches(":disabled, [type=hidden]")
      )
      if (!(field instanceof HTMLElement)) continue
      const details = field.closest("details")
      if (details) details.open = true
      field.focus()
      break
    }
  }, [state, pending])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current) return
    const form = event.currentTarget
    submittedForm.current = form
    const data = new FormData(form, (event.nativeEvent as SubmitEvent).submitter)
    lock.current = true
    setPending(true)
    setState(initial)
    let result: T
    try {
      result = await action(initial, data)
    } catch (error) {
      unstable_rethrow(error)
      setState({
        ...initial,
        ok: false,
        message: options?.failureMessage ??
          "Could not save. Your changes are still here. Please try again."
      })
      return
    } finally {
      lock.current = false
      setPending(false)
    }
    setState(result)
    if (result.ok) options?.onSuccess?.(form)
  }
  return { state, pending, onSubmit, clearFeedback: () => setState(initial) }
}
