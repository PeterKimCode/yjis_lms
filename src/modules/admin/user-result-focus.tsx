"use client"

import { useEffect } from "react"

export function UserResultFocus({ userId }: { userId: string }) {
  useEffect(() => {
    // Wait for ResponsiveTable to choose the mobile or desktop layout after hydration.
    const frame = requestAnimationFrame(() => {
      const result = document.getElementById(`user-row-${userId}`) ?? document.getElementById("user-results")
      result?.scrollIntoView({ block: "center", inline: "nearest" })
      result?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [userId])
  return null
}
