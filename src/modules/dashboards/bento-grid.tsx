"use client"

import { useId, useState, type ReactNode } from "react"
import GridLayout, { useContainerWidth, verticalCompactor, type Layout, type LayoutItem } from "react-grid-layout"
import { ArrowDown, ArrowUp, Check, Columns2, GripVertical, Maximize2, Minimize2, MoreHorizontal, Pencil, RotateCcw, Rows2 } from "lucide-react"
import { Bell, BookOpen, Building2, CalendarDays, ClipboardList, FileText, GraduationCap, Link2, Mail, School, Users, Video, type LucideIcon } from "lucide-react"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

export type BentoWidget = {
  id: string
  title: string
  help?: ReactNode
  content: ReactNode
  w?: number
  h?: number
  minW?: number
  minH?: number
  kind?: "metric" | "content"
  accent?: "blue" | "mint" | "rose" | "neutral"
}
const icons: Record<string, LucideIcon> = {
  organizations: Building2, campuses: School, "academic-years": CalendarDays,
  "class-sections": BookOpen, users: Users, messages: Mail, notifications: Bell,
  classes: BookOpen, "class-list": BookOpen, "student-list": Users, students: GraduationCap,
  "primary-links": Link2, "class-enrollments": Users, "assignments-quizzes": ClipboardList,
  lessons: Video, assignments: ClipboardList, documents: FileText,
}

type SavedLayouts = Record<string, Layout>
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function dimensions(widget: BentoWidget, cols: number) {
  const minW = cols === 2 ? 2 : Math.min(cols, Math.max(3, Math.ceil((widget.minW ?? 3) * cols / 12)))
  const minH = widget.minH ?? (widget.kind === "metric" ? 4 : 6)
  return { minW, minH, maxW: cols, maxH: 24 }
}

function pack(items: Layout, cols: number): Layout {
  let x = 0, y = 0, rowHeight = 0
  return items.map((item) => {
    if (x + item.w > cols) { x = 0; y += rowHeight; rowHeight = 0 }
    const next = { ...item, x, y }
    x += item.w
    rowHeight = Math.max(rowHeight, item.h)
    return next
  })
}

function normalize(widgets: BentoWidget[], saved: unknown, cols: number): Layout {
  const defaults = pack(widgets.map((widget) => {
    const bounds = dimensions(widget, cols)
    return { i: widget.id, x: 0, y: 0, w: clamp(Math.ceil((widget.w ?? 4) * cols / 12), bounds.minW, cols), h: clamp(widget.h ?? 4, bounds.minH, 24), ...bounds }
  }), cols)
  if (!Array.isArray(saved)) return defaults
  const byId = new Map(saved.filter((item) => item && typeof item.i === "string").map((item) => [item.i, item]))
  // Stored preferences never control widget content, permissions, or size bounds.
  const result = defaults.map((fallback) => {
    const item = byId.get(fallback.i)
    if (!item || !["x", "y", "w", "h"].every((key) => Number.isSafeInteger(item[key]))) return fallback
    const w = clamp(item.w, fallback.minW!, cols)
    return { ...fallback, x: clamp(item.x, 0, cols - w), y: clamp(item.y, 0, 1000), w, h: clamp(item.h, fallback.minH!, 24) }
  })
  return verticalCompactor.compact(result, cols)
}

type BentoGridProps = {
  widgets: BentoWidget[]
  storageKey: string
  title?: string
}

export function BentoGrid(props: BentoGridProps) {
  return <BentoGridContent key={props.storageKey} {...props} />
}

function BentoGridContent({ widgets, storageKey, title = "Overview" }: BentoGridProps) {
  const { width, containerRef, mounted, measureWidth } = useContainerWidth({ measureBeforeMount: true })
  const cols = width >= 840 ? 12 : width >= 560 ? 6 : 2
  const headingId = useId()
  const ko = useWorkspaceLanguage() === "ko"
  const key = `lms:bento:v1:${storageKey}`
  const [saved, setSaved] = useState<SavedLayouts>(() => {
    if (typeof window === "undefined") return {}
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? "{}")
      if (value && typeof value === "object" && !Array.isArray(value)) return value as SavedLayouts
    } catch { /* Unavailable or outdated preferences use the default layout. */ }
    return {}
  })
  const [editing, setEditing] = useState(false)
  const [message, setMessage] = useState("")
  // Server and initial client markup share the static fallback until measured.
  const ready = mounted
  const automatic = !ready || (!editing && !Array.isArray(saved[cols]))
  const layout = normalize(widgets, saved[cols], cols)
  const orderedLayout = [...layout].sort((a, b) => a.y - b.y || a.x - b.x)
  const widgetById = new Map(widgets.map((widget) => [widget.id, widget]))

  function toggleEditing() {
    // A resize observer can still be one frame behind a screen rotation.
    if (!editing) measureWidth()
    setEditing(!editing)
  }

  function persist(nextLayout: Layout) {
    const next = { ...saved, [cols]: normalize(widgets, nextLayout, cols) }
    setSaved(next)
    try { localStorage.setItem(key, JSON.stringify(next)); setMessage(ko ? "배치를 저장했습니다" : "Layout saved") }
    catch { setMessage(ko ? "브라우저에 배치를 저장할 수 없습니다." : "Layout changed. Browser storage is unavailable.") }
  }
  function move(id: string, direction: number) {
    const ordered = [...orderedLayout]
    const index = ordered.findIndex((item) => item.i === id)
    const destination = index + direction
    if (destination < 0 || destination >= ordered.length) return
    ;[ordered[index], ordered[destination]] = [ordered[destination], ordered[index]]
    persist(pack(ordered, cols))
  }
  function resize(id: string, axis: "w" | "h", delta: number) {
    const changed = layout.map((item) => item.i !== id ? item : {
      ...item, [axis]: clamp(item[axis] + delta, axis === "w" ? item.minW! : item.minH!, axis === "w" ? cols : 24),
    })
    persist(pack([...changed].sort((a, b) => a.y - b.y || a.x - b.x), cols))
  }
  function reset() {
    setSaved({})
    try { localStorage.removeItem(key); setMessage(ko ? "기본 배치로 복원했습니다" : "Default layout restored") }
    catch { setMessage(ko ? "이번 방문에만 기본 배치가 적용됩니다." : "Default restored for this visit. Browser storage is unavailable.") }
  }
  function widgetBody(widget: BentoWidget, item?: LayoutItem) {
    const Icon = icons[widget.id]
    return <>
      <div className="bento-widget-header">
        {editing ? <button type="button" className="bento-drag-handle" aria-label={ko ? `${widget.title} 이동` : `Move ${widget.title}`} title={ko ? "드래그하거나 방향키를 눌러 이동" : "Drag or use arrow keys to reorder"}
          onKeyDown={(event) => {
            if (["ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"].includes(event.key)) {
              event.preventDefault(); move(widget.id, ["ArrowUp", "ArrowLeft"].includes(event.key) ? -1 : 1)
            }
          }}><GripVertical className="size-4" /></button> : Icon ? <Icon className="size-4 shrink-0 text-[#92482D]" aria-hidden="true" /> : null}
        <h3 className="lms-help-heading min-w-0 flex-1 text-sm font-medium">
          <span className="min-w-0 wrap-anywhere">{widget.title}</span>{widget.help}
        </h3>
        {editing && item ? <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="icon" className="size-11" variant="ghost" aria-label={ko ? `${widget.title} 배치` : `Arrange ${widget.title}`} title={ko ? "위젯 설정" : "Widget options"}><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem disabled={orderedLayout[0]?.i === widget.id} onSelect={() => move(widget.id, -1)}><ArrowUp />{ko ? "앞으로 이동" : "Move earlier"}</DropdownMenuItem>
            <DropdownMenuItem disabled={orderedLayout.at(-1)?.i === widget.id} onSelect={() => move(widget.id, 1)}><ArrowDown />{ko ? "뒤로 이동" : "Move later"}</DropdownMenuItem>
            <DropdownMenuItem disabled={item.w >= cols} onSelect={() => resize(widget.id, "w", 1)}><Columns2 />{ko ? "너비 늘리기" : "Wider"}</DropdownMenuItem>
            <DropdownMenuItem disabled={item.w <= item.minW!} onSelect={() => resize(widget.id, "w", -1)}><Minimize2 />{ko ? "너비 줄이기" : "Narrower"}</DropdownMenuItem>
            <DropdownMenuItem disabled={item.h >= 24} onSelect={() => resize(widget.id, "h", 1)}><Maximize2 />{ko ? "높이 늘리기" : "Taller"}</DropdownMenuItem>
            <DropdownMenuItem disabled={item.h <= item.minH!} onSelect={() => resize(widget.id, "h", -1)}><Rows2 />{ko ? "높이 줄이기" : "Shorter"}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu> : null}
      </div>
      <div className="bento-widget-body">{widget.content}</div>
    </>
  }
  return <section aria-labelledby={headingId} className="bento-section">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 id={headingId} className="text-lg font-semibold">{title}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="max-w-48 text-sm text-muted-foreground empty:sr-only">{message}</span>
        {editing ? <Button variant="ghost" size="icon" className="size-11" onClick={reset} aria-label={ko ? "기본 배치 복원" : "Restore default layout"} title={ko ? "기본 배치 복원" : "Restore default layout"}><RotateCcw /></Button> : null}
        <Button className="min-h-11" disabled={!ready} variant={editing ? "default" : "outline"} onClick={toggleEditing} aria-pressed={editing}>
          {editing ? <Check /> : <Pencil />}{editing ? (ko ? "완료" : "Done") : (ko ? "배치 변경" : "Customize")}
        </Button>
      </div>
    </div>
    <div ref={containerRef} data-auto={automatic} className={`bento-container ${editing ? "is-editing" : ""}`}>
      {ready ? <GridLayout
        width={width} layout={layout} gridConfig={{ cols, rowHeight: 32, margin: [18, 18], containerPadding: [0, 0] }}
        dragConfig={{ enabled: editing, handle: ".bento-drag-handle", threshold: 6 }}
        resizeConfig={{ enabled: editing, handles: ["se"] }}
        onDragStop={(next) => persist(next)} onResizeStop={(next) => persist(next)}
      >
        {orderedLayout.map((item) => {
          const widget = widgetById.get(item.i)!
          return <div key={widget.id} className="bento-widget" data-cols={widget.w ?? 4} data-kind={widget.kind ?? "content"} data-accent={widget.accent ?? "neutral"}>
            {widgetBody(widget, item)}
          </div>
        })}
      </GridLayout> : <div className="bento-placeholder">
        {widgets.map((widget) => <div key={widget.id} className="bento-widget" data-cols={widget.w ?? 4} data-kind={widget.kind ?? "content"} data-accent={widget.accent ?? "neutral"}>{widgetBody(widget)}</div>)}
      </div>}
    </div>
  </section>
}
