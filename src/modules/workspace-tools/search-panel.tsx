"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { searchWorkspace, workspaceShortcuts } from "./actions"
import { favoriteCount, recentCount, shortcutKey } from "./shortcuts"
import type { WorkspaceHit } from "./types"

type Props = {
  ko: boolean
  storageKey: string
  organizationId?: string
  favoritesFirst: boolean
  close: () => void
}

export function readKeys(key: string, kind: "favorites" | "recent"): string[] {
  try {
    const data: unknown = JSON.parse((kind === "recent" ? sessionStorage : localStorage).getItem(key) || "[]")
    if (!Array.isArray(data)) return []
    return [...new Set(data.filter((item): item is string =>
      typeof item === "string" && item.length <= 180 && !!item && shortcutKey(item) === item
    ))].slice(0, kind === "recent" ? recentCount : favoriteCount)
  } catch {
    return []
  }
}

export function SearchPanel({ ko, storageKey, organizationId, close, favoritesFirst }: Props) {
  const [query, setQuery] = useState("")
  const [favorites, setFavorites] = useState(() => readKeys(storageKey, "favorites"))
  const [recent] = useState(() => readKeys(storageKey, "recent"))
  const [undo, setUndo] = useState<string[] | null>(null)
  const [message, setMessage] = useState("")
  const [saved, setSaved] = useState<WorkspaceHit[] | null>(null)
  const [added, setAdded] = useState<WorkspaceHit[]>([])
  const [matches, setMatches] = useState<{ text: string; items: WorkspaceHit[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const text = query.trim()
  // Resolve on opening. Raw browser entries are never used as links.
  const [keys] = useState(() => [...favorites, ...recent])
  const loaded = !!saved
  useEffect(() => {
    if (!text && loaded) return
    let active = true
    const timer = window.setTimeout(async () => {
      try {
        if (text) {
          const items = await searchWorkspace(text, organizationId)
          if (active) setMatches({ text, items })
        } else {
          const hits = await workspaceShortcuts(keys, organizationId)
          if (active) {
            setSaved(hits)
            setFavorites(prev => prev.filter(key => !keys.includes(key) || hits.some(hit => shortcutKey(hit.href) === key)))
          }
        }
      } catch {
        if (active) setError(text)
      }
    }, text ? 240 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [text, keys, loaded, organizationId, retry])

  const add = ko ? "즐겨찾기 추가" : "Add favorite"
  const remove = ko ? "즐겨찾기 삭제" : "Remove favorite"
  function save(next: string[], note: string, undoChange = false) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setUndo(undoChange ? null : favorites)
      setFavorites(next)
      setMessage(note)
    } catch {
      setMessage(ko ? "이 브라우저에서 즐겨찾기를 저장할 수 없습니다." : "Favorites can't be saved in this browser.")
    }
  }
  function toggle(item: WorkspaceHit) {
    const key = shortcutKey(item.href)
    const active = favorites.includes(key)
    if (!active && favorites.length >= favoriteCount) {
      setMessage(ko ? "즐겨찾기는 최대 10개입니다." : "Remove a favorite before adding more than 10.")
      return
    }
    const next = active ? favorites.filter(entry => entry !== key) : [key, ...favorites]
    if (!active) setAdded(prev => [item, ...prev.filter(entry => entry.href !== item.href)].slice(0, favoriteCount + 1))
    save(next, active ? ko ? "즐겨찾기에서 삭제했습니다." : "Favorite removed."
      : ko ? "즐겨찾기에 추가했습니다." : "Favorite added.")
  }

  function group(title: string, items: WorkspaceHit[], empty?: string) {
    if (!items.length && !empty) return null
    return <section>
      <h3 className="font-semibold">{title}</h3>
      {items.length ? <ul className="divide-y">
        {items.map((item, index) => {
          const key = shortcutKey(item.href)
          const active = favorites.includes(key)
          const name = ko && item.titleKo ? item.titleKo : item.title
          // An instructor/student name may lead to a shared class, not a profile.
          const canSave = key && !(item.kind === "person" && key.includes("/classes/"))
          return <li key={item.href + ":" + index} className="flex min-w-0 items-center gap-2">
            <Link href={item.href} prefetch={false} onNavigate={close}
              className="flex min-h-12 min-w-0 flex-1 flex-col justify-center gap-1 rounded-md py-2 text-base wrap-anywhere hover:underline">
              <span className="font-medium text-primary">{name}</span>
              {item.subtitle && <span className="text-sm text-muted-foreground">{item.subtitle}</span>}
            </Link>
            {canSave && <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0"
              aria-label={(active ? remove : add) + " " + name} title={active ? remove : add}
              aria-pressed={active} onClick={() => toggle(item)}>
              <Star aria-hidden className="size-5" fill={active ? "currentColor" : "none"} />
            </Button>}
          </li>
        })}
      </ul> : <p className="mt-2 text-muted-foreground">{empty}</p>}
    </section>
  }

  const savedItems = (paths: string[]) => paths.flatMap(key => [...added, ...(saved ?? [])].find(item => shortcutKey(item.href) === key) ?? [])
  const ready = text ? matches?.text === text : !!saved
  const items = matches?.items ?? []
  return <>
    <label className="grid gap-2 text-base">
      {ko ? "메뉴, 수업, 이름" : "Menu, class or name"}
      <Input type="search" value={query} autoComplete="off" maxLength={100} className="h-12 md:text-base"
        onChange={event => {
          if (text !== event.target.value.trim()) setMatches(null)
          setQuery(event.target.value)
          setError(null)
        }} />
    </label>
    {message && <div className="flex flex-wrap items-center justify-between gap-1" role="status">
      <span>{message}</span>
      {undo && <Button type="button" variant="outline" onClick={() => save(undo, ko ? "취소했습니다." : "Change undone.", true)}>
        {ko ? "실행 취소" : "Undo"}</Button>}
    </div>}
    <div className="min-h-32 space-y-4 overflow-y-auto overscroll-contain pr-1 max-h-[56dvh]">
      {error === text ? <div role="alert" className="grid gap-2">
        {ko ? "검색을 불러올 수 없습니다." : "Could not load search results."}
        <Button type="button" variant="outline" onClick={() => { setError(null); setRetry(v => v + 1) }}>{ko ? "다시 시도" : "Retry"}</Button>
      </div> : !ready ? <p role="status">{ko ? "검색 중…" : "Searching…"}</p>
        : text ? <>
          {!items.length && <p role="status">{ko ? "검색 결과가 없습니다. 다른 이름을 입력하세요." : "No matches. Try another name."}</p>}
          {group(ko ? "메뉴" : "Menus", items.filter(item => item.kind === "menu"))}
          {group(ko ? "수업" : "Classes", items.filter(item => item.kind === "class"))}
          {group(ko ? "사용자" : "People", items.filter(item => item.kind === "person"))}
        </> : <>
          {group(ko ? "즐겨찾기" : "Favorites", savedItems(favorites),
            favoritesFirst || !favorites.length ? (ko ? "별표를 누르면 여기에 저장됩니다." : "Use a star to add a favorite.") : undefined)}
          {group(ko ? "최근 방문" : "Recently visited", savedItems(recent.filter(key => !favorites.includes(key))))}
          {group(ko ? "메뉴" : "Menus", (saved ?? []).filter(item => item.kind === "menu" && !favorites.includes(shortcutKey(item.href)) && !recent.includes(shortcutKey(item.href))))}
        </>}
    </div>
  </>
}
