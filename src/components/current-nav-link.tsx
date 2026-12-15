"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import type { ComponentProps } from "react"

export function CurrentNavLink({ exact = false, activePath, ...props }: ComponentProps<typeof Link> & { exact?: boolean; activePath?: string }) {
  const pathname = usePathname()
  const href = activePath ?? String(props.href).split("?")[0]
  const active = pathname === href || (!exact && pathname.startsWith(`${href}/`))
  return <Link {...props} aria-current={active ? "page" : undefined} />
}
