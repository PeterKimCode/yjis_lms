import { List, UserRound } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import type { QuickClass } from "./quick-enrollment-types"

export type RosterQuery = Record<string, string | string[] | undefined>

// Rebuild local return links from the allowed list filters only.
export function rosterNavigation(params: RosterQuery) {
  const list = new URLSearchParams()
  const forward = new URLSearchParams()
  for (const [from, to] of [["listQ", "q"], ["organizationId", "organizationId"], ["listPage", "page"], ["listFilter", "filter"]]) {
    const value = params[from]
    if (typeof value !== "string" || !value.trim()) continue
    forward.set(from, value)
    list.set(to, value)
  }
  return {
    classes: `/admin/classes${list.size ? `?${list}` : ""}`,
    query: forward.size ? `?${forward}` : "",
  }
}

export function rosterPath(id: string) {
  return `/admin/classes/${encodeURIComponent(id)}/enroll`
}

export function RosterHeading({
  title, subtitle, href, back = "Classes",
}: {
  title: string
  subtitle: string
  href: string
  back?: string
}) {
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-5">
      <div className="min-w-0 flex-1 basis-36">
        <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <Button asChild variant="outline" className="px-3 text-sm sm:text-base">
        <Link href={href}>{back === "Classes" && <List aria-hidden />}{back}</Link>
      </Button>
    </header>
  )
}

export function RosterContext({ section }: { section: QuickClass }) {
  return (
    <section className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border-l-4 border-[#E9B97A] bg-[#FDF9F1] p-4 sm:gap-x-6 sm:px-5">
      <h2 className="basis-full text-lg font-semibold sm:basis-auto">{section.name}</h2>
      <span className="flex min-w-0 items-center gap-2">
        <UserRound className="size-4 shrink-0" aria-hidden />{section.instructor}
      </span>
      <span className="text-sm text-muted-foreground">{[section.department, section.term].filter(Boolean).join(" · ")}</span>
      <strong className="sm:ml-auto">{section.enrolled}{section.capacity !== null && ` / ${section.capacity}`} enrolled</strong>
    </section>
  )
}
