"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { saveQuizResponse } from "./actions"
import type { QuizPanelValue } from "./quiz-panel"

export function useResponseDraft(quiz: QuizPanelValue, attemptId: string | undefined, preview: boolean) {
  const initial = preview ? undefined : quiz.draft
  const [answers, setAnswers] = useState(initial?.answers ?? {})
  const [savedAt, setSavedAt] = useState(initial?.savedAt)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const revision = useRef(initial?.revision ?? "")
  const latest = useRef(answers)
  const inFlight = useRef<Promise<void> | null>(null)
  const finalizing = useRef(false)
  const quizId = quiz.id
  const attemptNumber = quiz.attempts.find(a => a.id === attemptId)?.attemptNumber
    ?? (1 + quiz.attempts.reduce((last, a) => Math.max(last, a.attemptNumber), 0))

  function change(id: string, value: string) {
    if (finalizing.current) return
    latest.current = { ...latest.current, [id]: value }
    setAnswers(latest.current)
    if (!preview) {
      setDirty(true)
      setError("")
    }
  }

  const save = useCallback(() => {
    if (preview || inFlight.current || finalizing.current) return
    const snapshot = latest.current
    setSaving(true)
    setError("")
    inFlight.current = saveQuizResponse({
      quizId, attemptId, attemptNumber, answers: snapshot, revision: revision.current,
    }).then(result => {
      if (!result.ok) {
        setError(result.message)
        return
      }
      revision.current = result.revision
      setSavedAt(result.savedAt)
      if (latest.current === snapshot) setDirty(false)
    }).catch(() => {
      setError("Draft save could not be confirmed. Keep this page open and retry.")
    }).finally(() => {
      inFlight.current = null
      setSaving(false)
    })
  }, [quizId, attemptId, attemptNumber, preview])

  useEffect(() => {
    if (!dirty || saving || error) return
    const timer = window.setTimeout(save, 1000)
    return () => window.clearTimeout(timer)
  }, [answers, dirty, saving, error, save])

  useEffect(() => {
    if (!dirty) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    function navigate(event: MouseEvent) {
      const anchor = event.target instanceof Element && event.target.closest("a[href]")
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" ||
          anchor.hasAttribute("download") || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (!window.confirm("Some answers are not saved. Leave this page and lose these changes?")) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    function onTraversal(event: Event) {
      if ("navigationType" in event && event.navigationType === "traverse" && event.cancelable &&
          !window.confirm("Some answers are not saved. Leave this page and lose these changes?")) {
        event.preventDefault()
      }
    }
    const navigation = (window as Window & { navigation?: EventTarget }).navigation
    navigation?.addEventListener("navigate", onTraversal)
    window.addEventListener("beforeunload", warn)
    window.addEventListener("online", save)
    document.addEventListener("click", navigate, true)
    return () => {
      navigation?.removeEventListener("navigate", onTraversal)
      window.removeEventListener("beforeunload", warn)
      window.removeEventListener("online", save)
      document.removeEventListener("click", navigate, true)
    }
  }, [dirty, save])

  // Wait for a pending autosave to publish its revision. Final submission sends all
  // current answers directly, so an interrupted autosave need not cost an attempt.
  async function submit<T extends { ok: boolean }>(data: FormData, send: (form: FormData) => Promise<T>) {
    finalizing.current = true
    try {
      await inFlight.current
      data.set("draftRevision", revision.current)
      const result = await send(data)
      if (result.ok) setDirty(false)
      return result
    } finally {
      finalizing.current = false
    }
  }

  return { answers, change, submit, attemptNumber, dirty, saving, savedAt, error, retry: save }
}
