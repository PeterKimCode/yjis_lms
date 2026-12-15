"use client"

import { CircleCheck, Plus, Search, UserPlus } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useRef, useState, useTransition, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useWorkspaceLanguage } from "@/components/workspace-preferences"
import type { QuickClass } from "./quick-enrollment-types"
import { rosterPath } from "./quick-roster-shared"

type Common = {
  id: string; name: string; organizationId: string; organizationName: string; campusName: string
  code: string | null; department?: string; credits?: string; mode: string
}
type Entry = Common & QuickClass & {
  subject: string; status: string; quickEnroll: boolean; missingTerm: boolean; sectionCode: string | null
}
type Subject = Common & { count: number; description: string | null }
type School = { id: string; name: string; isActive: boolean }
const pageSize = 25
const filters = [
  ["", "All", "전체"], ["classes", "Classes only", "개설된 수업"], ["open", "Available seats", "정원 여유"],
  ["unassigned", "Instructor needed", "교수 배정 필요"], ["empty", "No students enrolled", "수강생 없음"],
  ["no-term", "No term assigned", "학기 미지정"], ["ended", "Ended", "종료"],
  ["unused", "Not yet offered", "미개설 과목"], ["subjects", "Subject settings", "과목 설정"],
]
const koStatuses: Record<string, string> = {
  Ended: "종료", Inactive: "비활성", Unassigned: "교수 미배정", "Check instructor": "교수 확인 필요",
}
const isFull = (c: Entry) => c.capacity !== null && c.enrolled >= c.capacity

export function QuickClassList({ superAdmin, canRegister, schools, classes, subjects, children }: {
  superAdmin: boolean
  canRegister: boolean
  schools: School[]
  classes: Entry[]
  subjects: Subject[]
  children: ReactNode
}) {
  const params = useSearchParams()
  const ko = useWorkspaceLanguage() === "ko"
  const router = useRouter()
  const [switching, startTransition] = useTransition()
  const [query, setQuery] = useState(params.get("q") ?? "")
  const field = useRef<HTMLInputElement>(null)
  const created = superAdmin ? classes.find(c => c.id === params.get("created")) : undefined
  const requestedSchool = created?.organizationId ?? params.get("organizationId")
  const school = requestedSchool ? schools.find(s => s.id === requestedSchool) : schools.length === 1 ? schools[0] : undefined
  const enrolling = canRegister && params.get("filter") === "enroll"
  const filter = enrolling ? "enroll" : filters.find(([value]) => value === params.get("filter"))?.[0] ?? ""
  const needle = query.trim().toLowerCase()
  const matches = (item: Entry | Subject) =>
    (!school || item.organizationId === school.id) &&
    [item.name, item.code, item.department, item.organizationName, item.campusName,
      ...("subject" in item ? [item.subject, item.instructor, item.term, item.sectionCode] : [item.description])]
      .some(text => text?.toLowerCase().includes(needle))
  const filtered: (Entry | Subject)[] = [
    ...classes.filter(c => {
      if (!matches(c)) return false
      if (enrolling) return c.quickEnroll && !isFull(c)
      if (filter === "classes") return true
      if (filter === "open") return !c.status && !isFull(c)
      if (filter === "unassigned") return c.status === "Unassigned" || c.status === "Check instructor"
      if (filter === "empty") return c.enrolled === 0
      if (filter === "no-term") return c.missingTerm
      if (filter === "ended") return c.status === "Ended"
      return !filter
    }),
    ...subjects.filter(s => matches(s) && (filter === "subjects" || ((!filter || filter === "unused") && !s.count))),
  ]
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1))
  const schoolQuery = school ? `?organizationId=${encodeURIComponent(school.id)}` : ""
  const enrollment = new URLSearchParams(schoolQuery)
  if (needle) enrollment.set("listQ", query.trim())
  if (page > 1) enrollment.set("listPage", String(page))
  if (filter) enrollment.set("listFilter", filter)
  const returnQuery = enrollment.size ? `?${enrollment}` : ""
  const enrolledQuery = new URLSearchParams(enrollment)
  enrolledQuery.set("tab", "enrolled")
  function update(nextQuery: string, schoolId = school?.id, nextPage = 1, nextFilter = filter) {
    const selection = new URLSearchParams()
    if (schoolId) selection.set("organizationId", schoolId)
    if (nextQuery.trim()) selection.set("q", nextQuery)
    if (nextPage > 1) selection.set("page", String(nextPage))
    if (nextFilter) selection.set("filter", nextFilter)
    setQuery(nextQuery)
    const href = `/admin/classes${selection.size ? `?${selection}` : ""}`
    // Switching school also changes the server-rendered deletion approval queue.
    if (schoolId !== school?.id) startTransition(() => router.replace(href, { scroll: false }))
    else window.history.replaceState(null, "", href)
    if (nextPage !== page) field.current?.focus()
  }

  if (requestedSchool && !school) {
    return <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{ko ? "수업" : "Classes"}</h1>
      <p role="alert">{ko ? "현재 선택한 학교에서 이 목록을 열 수 없습니다." : "This list is unavailable for the current school."}</p>
      <Button asChild variant="outline"><Link href="/admin/classes">{ko ? "전체 수업" : "All classes"}</Link></Button>
    </div>
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] [overflow-wrap:anywhere]">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <div className="min-w-0 flex-1 basis-44">
          <h1 className="text-2xl font-semibold sm:text-3xl">
            {enrolling ? ko ? "수강 등록" : "Enroll students" : ko ? "수업" : "Classes"}
          </h1>
          {school && <p className="mt-2 text-sm text-muted-foreground">{school.name}</p>}
        </div>
        {enrolling ? <Button variant="outline" disabled={switching} onClick={() => {
          update("", school?.id, 1, ""); field.current?.focus()
        }}>
          {ko ? "전체 수업" : "All classes"}
        </Button> : schools.length > 0 && <div className="flex flex-wrap items-center gap-2">
          {canRegister && !superAdmin && <Button asChild>
            <Link href={`/admin/classes/student/new${returnQuery}`}><UserPlus aria-hidden />{ko ? "학생 추가" : "New student"}</Link>
          </Button>}
          <Button asChild variant={superAdmin || !canRegister ? "default" : "outline"} className="max-sm:px-3 max-sm:text-sm">
            <Link href={`/admin/classes/${superAdmin ? "new" : "setup"}${returnQuery}`}><Plus aria-hidden className="max-sm:hidden" />{ko ? "수업 개설" : "Create class"}</Link>
          </Button>
          {(filter === "subjects" || filter === "unused" || !subjects.length) && <Button asChild variant="outline">
            <Link href={`/admin/classes/subjects/new${returnQuery}`}>{ko ? "과목 추가" : "Add subject"}</Link>
          </Button>}
        </div>}
      </header>
      <div className="mb-4 space-y-3">
        {!enrolling && !switching && children}
        {params.get("unavailable") === "1" && (
          <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-950">
            {ko ? "이 수업을 열 수 없습니다. 관리 가능한 다른 수업을 선택하세요." : "This class is unavailable. Choose a class you manage from the list below."}
          </p>
        )}
        {created && <p role="status" className="flex items-start gap-2 rounded-lg bg-emerald-50 p-4 text-emerald-900">
          <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
          {ko ? `${created.name} 수업을 개설했습니다. 담당 교수는 ${created.instructor}입니다.`
            : `${created.name} created. ${created.instructor} assigned as instructor.`}
        </p>}
      </div>
      {enrolling && <h2 className="mb-3 text-lg font-semibold">{ko ? "수강 등록할 수업 선택" : "Choose a class with available seats"}</h2>}
      <div role="search" className="mb-4 flex flex-col gap-3 sm:flex-row">
        {schools.length > 1 && <select aria-label={ko ? "학교" : "School"} className="min-h-11 min-w-0 rounded-lg border border-input bg-background px-3 sm:w-1/3"
          disabled={switching} value={school?.id ?? ""} onChange={event => update(query, event.target.value)}>
          <option value="">{ko ? "전체 학교" : "All schools"}</option>
          {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>}
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-3 left-3 size-5 text-muted-foreground" />
          <Input ref={field} type="search" maxLength={150} aria-label={ko ? "수업, 과목, 교수, 학과로 검색" : "Search by class, subject, instructor or department"}
            placeholder={ko ? "수업, 과목, 교수, 학과" : "Class, subject, instructor or dept."} className="pl-10 md:text-base"
            readOnly={switching} value={query} onChange={event => update(event.target.value)} />
        </div>
        {!enrolling && <select aria-label={ko ? "수업 필터" : "Filter classes"} className="min-h-11 min-w-0 rounded-lg border border-input bg-background px-3 sm:max-w-[30%]"
          disabled={switching} value={filter} onChange={event => update(query, school?.id, 1, event.target.value)}>
          {filters.map(([key, label, translated]) => <option value={key} key={key}>{ko ? translated : label}</option>)}
        </select>}
      </div>
      <p className="text-sm text-muted-foreground" role="status">
        {switching ? ko ? "학교를 불러오는 중…" : "Loading school…" :
          ko ? `총 ${filtered.length}건` : `${filtered.length} ${filtered.length === 1 ? "result" : "results"}`}
      </p>
      {!switching && !filtered.length && <div className="space-y-3 border-b py-6">
        <p>{enrolling && !needle ? ko ? "현재 수강 등록할 수 있는 수업이 없습니다." : "No classes are currently available for enrollment."
          : needle || filter ? ko ? "검색 결과가 없습니다." : "No matching results."
          : ko ? "아직 수업이나 과목이 없습니다." : "No classes or subjects yet."}</p>
        {(needle || (filter && !enrolling)) && <Button variant="outline" onClick={() => {
          update("", school?.id, 1, enrolling ? "enroll" : ""); field.current?.focus()
        }}>{ko ? "검색 초기화" : "Clear filters"}</Button>}
      </div>}
      {!switching && <ul>
        {filtered.slice((page - 1) * pageSize, page * pageSize).map(c => {
          const section = "subject" in c
          const full = section && isFull(c)
          const detail = `/admin/classes/${section ? "" : "subjects/"}${encodeURIComponent(c.id)}${returnQuery}`
          const roster = rosterPath(c.id) + (full ? `?${enrolledQuery}` : returnQuery)
          const activeSchool = schools.find(s => s.id === c.organizationId)?.isActive
          const createQuery = new URLSearchParams(enrollment)
          createQuery.set("organizationId", c.organizationId)
          createQuery.set("subjectId", c.id)
          const create = `/admin/classes/${superAdmin && activeSchool ? "new" : "setup"}?${createQuery}`
          return <li key={`${section ? "class" : "subject"}-${c.id}`} className="grid min-w-0 items-center gap-x-5 gap-y-2 border-b py-5 sm:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_9rem_18rem]">
            <div>
              <h2 className="text-lg font-semibold">
                {enrolling ? c.name : <Link prefetch={false} className="underline-offset-4 hover:underline" href={detail}>{c.name}</Link>}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{[!school && c.organizationName,
                ko && c.campusName === "Organization-wide" ? "학교 전체" : c.campusName, c.department].filter(Boolean).join(" · ")}</p>
              {!enrolling && <p className="mt-1 text-sm text-muted-foreground">{[
                section && !c.name.includes(c.subject) && c.subject, c.code, c.mode[0] + c.mode.slice(1).toLowerCase(),
                c.credits && (ko ? `${c.credits}학점` : `${c.credits} credits`),
              ].filter(Boolean).join(" · ")}</p>}
            </div>
            <div className="sm:col-start-1 xl:col-start-auto">
              {section ? <>
                <span className="font-semibold">{c.instructor}</span>
                <p className="mt-1 text-sm text-muted-foreground">{c.term}</p>
                {c.missingTerm && <p className="mt-1 text-sm text-amber-900">{ko ? "학기 미지정" : "No term assigned"}</p>}
              </> : <span className="font-medium">{c.count ? ko ? `수업 ${c.count}개` : `${c.count} ${c.count === 1 ? "class" : "classes"}`
                : ko ? "미개설 과목" : "Not yet offered"}</span>}
            </div>
            <div className="font-medium tabular-nums sm:col-start-1 xl:col-start-auto">
              {section && <>
                <p>{c.enrolled}{c.capacity !== null && ` / ${c.capacity}`}{ko ? "명 등록" : " enrolled"}{full && (ko ? " · 마감" : " · Full")}</p>
                {c.status && <p className="mt-1 text-sm text-amber-900">{ko ? koStatuses[c.status] ?? c.status : c.status}</p>}
              </>}
            </div>
            <div className="flex flex-wrap items-center gap-2 max-sm:mt-1 sm:col-start-2 sm:row-span-3 sm:row-start-1 sm:justify-end xl:col-auto xl:row-auto">
              {!enrolling && <Button asChild variant="outline">
                <Link prefetch={false} href={detail}>{section ? ko ? "관리" : "Manage" : ko ? "과목 수정" : "Edit subject"}<span className="sr-only"> {c.name}</span></Link>
              </Button>}
              {section && c.quickEnroll && <Button asChild variant={enrolling || created?.id === c.id ? "default" : "outline"}>
                <Link prefetch={false} href={roster}>
                  <UserPlus aria-hidden />{full ? ko ? "명단 보기" : "View roster" : ko ? "수강 등록" : "Enroll students"}
                  <span className="sr-only">{ko ? " " : " for "}{c.name} · {c.instructor}</span>
                </Link>
              </Button>}
              {!section && <Button asChild variant="outline">
                <Link prefetch={false} href={create}>{ko ? "수업 개설" : "Create class"}<span className="sr-only">{ko ? " " : " for "}{c.name}</span></Link>
              </Button>}
            </div>
          </li>
        })}
      </ul>}
      {!switching && pages > 1 && <nav className="mt-5 flex flex-wrap items-center justify-between gap-2" aria-label={ko ? "수업 목록 페이지" : "Class pages"}>
        <Button variant="outline" disabled={page <= 1} onClick={() => update(query, school?.id, page - 1)}>{ko ? "이전" : "Previous"}</Button>
        <span>{page} / {pages}</span>
        <Button variant="outline" disabled={page >= pages} onClick={() => update(query, school?.id, page + 1)}>{ko ? "다음" : "Next"}</Button>
      </nav>}
    </div>
  )
}
