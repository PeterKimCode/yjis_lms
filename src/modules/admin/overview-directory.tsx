"use client"

import Image from "next/image"
import Link from "next/link"
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { ArrowUpDown, ChevronDown, CircleAlert, CircleCheck, CircleMinus, Search, Star, TriangleAlert } from "lucide-react"

import { HelpTooltip } from "@/components/help-tooltip"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { chooseSchool } from "./school-workspace-actions"
import { overviewLinks, schoolStatus } from "./overview-links"
import type { OverviewSchool } from "./overview-data"

type Row = OverviewSchool & { rate: number | null; unconfirmed: number | null }

const statusStyles = {
  ready: { Icon: CircleCheck, colors: "bg-[#E3F7ED] text-[#096045]" },
  review: { Icon: TriangleAlert, colors: "bg-[#FFF1D6] text-[#914306]" },
  setup: { Icon: CircleAlert, colors: "bg-[#FFEFEF] text-[#A5282C]" },
  inactive: { Icon: CircleMinus, colors: "bg-[#F1F3F5] text-[#515967]" },
}

function names(ko: boolean) {
  return ko ? { ready: "정상", review: "확인 필요", setup: "설정 필요", inactive: "비활성" } :
    { ready: "Ready", review: "Review", setup: "Setup needed", inactive: "Inactive" }
}

function statusReason(school: OverviewSchool, ko: boolean) {
  const { missingYears, missingTerms, missingInstructors, missingStudents } = school
  if (!school.isActive) return
  if (!school.classes) return ko ? "수업 없음" : "No classes"
  if (!school.years) return ko ? "학년도 없음" : "No academic year"
  if (missingYears) return ko ? `학기 없는 학년도 ${missingYears}개` :
    `${missingYears} ${missingYears === 1 ? "year" : "years"} without terms`
  if (missingTerms) return ko ? `학기 미지정 수업 ${missingTerms}개` :
    `${missingTerms} ${missingTerms === 1 ? "class" : "classes"} without a term`
  if (missingInstructors) return ko ? `교수 미지정 수업 ${missingInstructors}개` :
    `${missingInstructors} ${missingInstructors === 1 ? "class needs" : "classes need"} an instructor`
  if (missingStudents) return ko ? `수강생 없는 수업 ${missingStudents}개` :
    `${missingStudents} empty ${missingStudents === 1 ? "class" : "classes"}`
}

export function SchoolStatus({ school, ko, showReason = false }: { school: OverviewSchool; ko: boolean; showReason?: boolean }) {
  const state = schoolStatus(school)
  const { Icon, colors } = statusStyles[state]
  const reason = showReason && statusReason(school, ko)
  const badge = <span className={`inline-flex w-fit items-center gap-1.5 rounded-md px-2 py-1 text-sm font-semibold ${colors}`}>
    <Icon aria-hidden className="size-4 shrink-0" />{names(ko)[state]}
  </span>
  if (!reason) return badge
  return <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @min-[36rem]:flex-col @min-[36rem]:items-start">
    {badge}
    <span className="text-[0.8125rem] leading-snug text-[#585F6A]">{reason}</span>
  </span>
}

// Server actions can redirect to the same URL. Reset the viewport only on
// school changes, never when the attendance data is refreshed.
export function ScopeFocus({ id }: { id?: string }) {
  const last = useRef(id)
  useLayoutEffect(() => {
    if (last.current === id) return
    last.current = id
    window.scrollTo({ top: 0, behavior: "instant" })
    document.getElementById("overview-title")?.focus({ preventScroll: true })
  }, [id])
  return null
}

const event = "lms-school-favorites"
function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh)
  window.addEventListener(event, refresh)
  return () => {
    window.removeEventListener("storage", refresh)
    window.removeEventListener(event, refresh)
  }
}

function useFavorites(userId: string) {
  const key = "lms:favorite-schools:" + userId
  const [temporary, setTemporary] = useState<string>()
  const raw = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key) || "" } catch { return "" }
  }, () => "")
  const ids = new Set((temporary ?? raw).split(",").filter(Boolean))
  function toggle(id: string) {
    const next = new Set(ids)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    const value = [...next].join(",")
    try {
      localStorage.setItem(key, value)
      setTemporary(undefined)
      window.dispatchEvent(new Event(event))
    } catch { setTemporary(value) }
  }
  return { ids, toggle, temporary: temporary !== undefined }
}

function Actions({ row, ko }: { row: Row; ko: boolean }) {
  const links = overviewLinks(row.id)
  const canEnroll = row.isActive && row.enrollableClasses > 0
  const options = [
    [links.users, ko ? "사용자" : "Users"],
    [links.classes(), ko ? "수업 목록" : "Classes"],
    [links.calendar, ko ? "학사 일정" : "Academic Calendar"],
    ...(row.isActive ? [
      [links.createUser, ko ? "사용자 등록" : "Create user"],
      ...(canEnroll ? [[links.createClass, ko ? "수업 개설" : "Create class"]] : []),
    ] : []),
    [links.settings, ko ? "학교 설정" : "School settings"],
  ]
  return <div className="flex min-w-0 flex-wrap items-center justify-start gap-2 @min-[36rem]:justify-end">
    {row.isActive && <Button asChild variant="outline" className="px-3 text-sm">
      <Link prefetch={false} href={canEnroll ? links.classes("enroll") : links.createClass}>
        {canEnroll ? ko ? "수강 등록" : "Enroll students" : ko ? "수업 개설" : "Create class"}
        <span className="sr-only"> {row.name}</span>
      </Link>
    </Button>}
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="px-3 text-sm text-[#495360] hover:bg-[#F7F8FA] aria-expanded:bg-[#F7F8FA]">{ko ? "관리" : "Manage"}
          <span className="sr-only"> {row.name}</span><ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-[90vw] min-w-48">
        {options.map(([href, label]) => <DropdownMenuItem asChild key={href} className="min-h-11 text-base">
          <Link href={href} prefetch={false}>{label}</Link>
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
}

const grid = "grid gap-2 @min-[60rem]:items-center @min-[60rem]:grid-cols-[minmax(0,1fr)_6rem_5.5rem_4.5rem_6.5rem_15.5rem] @min-[75rem]:grid-cols-[minmax(0,2.65fr)_minmax(7rem,1fr)_minmax(6rem,1fr)_minmax(5rem,0.8fr)_minmax(7.5rem,1.15fr)_minmax(9rem,1.25fr)_minmax(16rem,1.65fr)]"

function DirectoryRow({ row, ko, favorite, toggle }: {
  row: Row; ko: boolean; favorite: boolean; toggle: () => void
}) {
  const links = overviewLinks(row.id)
  const favoriteLabel = (ko ? "즐겨찾기 " : "Favorite ") + row.name
  const open = ko ? row.name + " 관리 화면 열기" : "Open " + row.name
  const counts = [
    { title: ko ? "소속 학생" : "Students", count: row.students, enrolled: row.enrolledStudents, url: links.active("STUDENT") },
    { title: ko ? "교수" : "Instructors", count: row.instructors, url: links.active("TEACHING") },
    { title: ko ? "수업" : "Classes", count: row.classes, url: links.classes() },
  ]
  return <li className={`${grid} grid-cols-3 py-3 hover:bg-[#FBFCFD] focus-within:bg-[#FBFCFD] @min-[36rem]:grid-cols-4 @min-[60rem]:px-3 @min-[60rem]:py-2`}>
    <div className="col-span-full flex min-w-0 items-center gap-1 @min-[60rem]:col-span-1">
      <button type="button" aria-label={favoriteLabel} aria-pressed={favorite} title={favoriteLabel}
        className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted" onClick={toggle}>
        <Star className={`size-5 ${favorite ? "fill-[#E9B97A] text-[#8D472F]" : ""}`} aria-hidden />
      </button>
      <div className="min-w-0">
        <form action={chooseSchool} className="min-w-0">
          <input type="hidden" name="school" value={row.id} />
          <button aria-label={open} title={open}
            className="flex min-h-11 min-w-0 max-w-full items-center gap-3 rounded-sm text-left font-semibold hover:underline">
            <Image alt="" width={36} height={36} unoptimized
              src={row.logoFileAssetId ? "/api/files/" + row.logoFileAssetId + "/download?disposition=inline&thumbnail=1" : "/icon.svg"}
              className="size-9 shrink-0 object-contain" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{row.name}</span>
          </button>
        </form>
        <div className="hidden pl-12 @min-[60rem]:block @min-[75rem]:hidden"><SchoolStatus school={row} ko={ko} showReason /></div>
      </div>
    </div>
    {counts.map(item => <Link key={item.title} href={item.url} prefetch={false}
      className="flex min-h-11 min-w-0 flex-col items-center justify-start rounded-md tabular-nums @min-[60rem]:justify-center hover:bg-muted hover:underline">
      <span className="sr-only">{row.name} </span>
      <span className="text-sm text-muted-foreground @min-[60rem]:sr-only">{item.title}</span>
      <strong className="font-semibold">{item.count.toLocaleString("en-US")}</strong>
      {item.enrolled !== undefined && <span className="text-sm text-muted-foreground">
        {ko ? `수강생 ${item.enrolled}` : `${item.enrolled} enrolled`}
      </span>}
    </Link>)}
    <div className="col-span-2 flex min-w-0 flex-wrap items-center justify-start gap-x-2 tabular-nums @min-[36rem]:col-span-1 @min-[36rem]:flex-col @min-[36rem]:justify-center">
      <span className="text-sm text-muted-foreground @min-[60rem]:sr-only">{ko ? "오늘 출석률" : "Today"}</span>
      <span className={row.rate == null ? "font-semibold text-[#68717B]" : "font-semibold"}>{row.rate == null ? "—" : row.rate.toFixed(1) + "%"}</span>
      {row.unconfirmed !== null && <span className={row.unconfirmed ? "text-sm text-[#914306]" : "text-sm text-muted-foreground"}>
        {ko ? `미확인 ${row.unconfirmed}` : `${row.unconfirmed} pending`}
      </span>}
    </div>
    <div className="col-span-full flex min-w-0 items-center @min-[36rem]:col-span-2 @min-[60rem]:hidden @min-[75rem]:col-span-1 @min-[75rem]:flex">
      <SchoolStatus school={row} ko={ko} showReason />
    </div>
    <div className="col-span-full @min-[36rem]:col-span-2 @min-[60rem]:col-span-1"><Actions row={row} ko={ko} /></div>
  </li>
}

const control = "min-h-11 min-w-0 max-w-full rounded-md border border-input bg-white px-2 text-base"

export function OverviewDirectory({ rows, userId, ko }: { rows: Row[]; userId: string; ko: boolean }) {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [order, setOrder] = useState("name")
  const favorites = useFavorites(userId)
  const query = search.normalize().trim().toLowerCase()
  const visible = rows.filter(row => row.name.normalize().toLowerCase().includes(query)
    && (!status || (status === "favorite" ? favorites.ids.has(row.id) : schoolStatus(row) === status)))
  const collator = new Intl.Collator(ko ? "ko" : "en", { numeric: true, sensitivity: "base" })
  visible.sort((a, b) => {
    const pin = Number(favorites.ids.has(b.id)) - Number(favorites.ids.has(a.id))
    if (order === "name" && pin) return pin
    const compare = order === "rate" ? (b.rate ?? -1) - (a.rate ?? -1)
      : order === "students" || order === "instructors" || order === "classes" ? b[order] - a[order] : 0
    return compare || collator.compare(a.name, b.name) || a.id.localeCompare(b.id)
  })
  const columns = ko ? ["학교", "소속 학생", "교수", "수업", "오늘 출석률", "상태", "바로가기"] :
    ["School", "Students", "Instructors", "Classes", "Attendance", "Status", "Actions"]
  const searchLabel = ko ? "학교 검색" : "Search schools"
  return <section id="schools" aria-labelledby="directory-heading" className="@container min-w-0 scroll-mt-36">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 id="directory-heading" className="flex flex-wrap items-center gap-1 text-xl font-semibold">
        {ko ? "학교별 현황" : "Schools"} <span className="ml-1 text-base font-medium text-muted-foreground" aria-live="polite">
          {visible.length === rows.length ? rows.length : `${visible.length} / ${rows.length}`}
        </span>
        <HelpTooltip label={ko ? "학교별 집계와 상태 기준" : "How school counts and status work"}>
          {ko ? "소속 학생은 이 학교의 활성 학생입니다. 수강생은 다른 학교 학생을 포함해 이 학교 수업에 등록된 사람을 한 번씩 셉니다. 오늘 출석률은 학교 현지 기준이며 기록이 없으면 —로 표시합니다. 학년도·학기·수업 설정이 필요하면 설정 필요, 학기·교수·수강생이 빠진 수업이 있으면 확인 필요로 표시합니다." :
            "Students are active students at their home school. Enrolled learners include students from other schools, counted once per school. Attendance is for today in each school’s local time. A dash means no rate yet. Setup needed flags missing years, terms or classes. Review flags classes without a term, instructor or students."}
        </HelpTooltip>
      </h2>
      <div role="search" className="grid w-full min-w-0 grid-cols-1 gap-2 @min-[21rem]:grid-cols-[0.88fr_1.12fr] @min-[40rem]:w-auto @min-[40rem]:grid-cols-[minmax(14rem,1fr)_auto_auto]">
        <label className="relative col-span-full min-w-0 @min-[40rem]:col-span-1">
          <Search aria-hidden className="absolute top-3 left-3 size-5 text-muted-foreground" />
          <Input type="search" className="min-h-11 pl-10" aria-label={searchLabel} placeholder={searchLabel}
            value={search} onChange={e => setSearch(e.target.value)} />
        </label>
        <select className={control} aria-label={ko ? "학교 상태" : "School status"} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">{ko ? "전체 상태" : "All statuses"}</option>
          {Object.entries(names(ko)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          <option value="favorite">{ko ? "즐겨찾기" : "Favorites"}</option>
        </select>
        <label className="flex min-w-0 items-center gap-1 [&_select]:flex-1">
          <ArrowUpDown className="hidden size-4 shrink-0 text-muted-foreground @min-[40rem]:block" aria-hidden />
          <select className={control} aria-label={ko ? "학교 정렬" : "Sort schools"} value={order} onChange={e => setOrder(e.target.value)}>
            <option value="name">{ko ? "즐겨찾기 · 이름순" : "Favorites & name"}</option>
            <option value="students">{ko ? "학생 많은 순" : "Most students"}</option>
            <option value="instructors">{ko ? "교수 많은 순" : "Most instructors"}</option>
            <option value="classes">{ko ? "수업 많은 순" : "Most classes"}</option>
            <option value="rate">{ko ? "오늘 출석률 높은 순" : "Highest attendance"}</option>
          </select>
        </label>
      </div>
    </div>
    {favorites.temporary && <p role="status">{ko ? "현재 창에서만 즐겨찾기가 유지됩니다." : "Favorites will only be kept while this page is open."}</p>}
    {visible.length ? <>
      <div aria-hidden className={`${grid} hidden rounded-md bg-[#F7F8FA] px-3 py-3 text-center text-sm font-semibold @min-[60rem]:grid`}>
        {columns.map((label, i) => <span key={label} className={!i ? "pl-12 text-left" : i === 5 ? "hidden text-left @min-[75rem]:block" : i === 6 ? "text-right" : ""}>{label}</span>)}
      </div>
      <ul className="divide-y border-b max-xl:border-t">{visible.map(row => <DirectoryRow key={row.id} row={row} ko={ko}
        favorite={favorites.ids.has(row.id)} toggle={() => favorites.toggle(row.id)} />)}</ul>
    </> : <div className="flex flex-wrap items-center justify-between gap-2 border-y py-6">
      <p role="status">{rows.length ? ko ? "조건에 맞는 학교가 없습니다." : "No schools match your filters." :
        ko ? "등록된 학교가 없습니다." : "No schools yet."}</p>
      {rows.length ? <Button variant="outline" onClick={() => { setStatus(""); setSearch(""); setOrder("name") }}>
        {ko ? "초기화" : "Reset"}
      </Button> : <Button asChild><Link href="/admin/organizations">{ko ? "학교 등록" : "Add school"}</Link></Button>}
    </div>}
  </section>
}
