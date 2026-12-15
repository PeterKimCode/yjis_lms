import type { QuickClass } from "./quick-enrollment-types"

export const batchLimits = { rows: 100, sections: 10 } as const

export type BatchRosterOptions = {
  classes: QuickClass[]
  grades: { id: string; name: string }[]
  homerooms: { id: string; name: string; gradeId: string | null }[]
}
export type BatchRosterInput = {
  sectionIds: string[]
  source: "paste" | "group"
  text?: string
  gradeId?: string
  homeroomId?: string
  createMissing?: boolean
}
export const batchStatusLabels = {
  ready: { ko: "등록 가능", en: "Ready" },
  duplicate: { ko: "명단 중복", en: "Repeated entry" },
  conflict: { ko: "학생 정보 불일치", en: "Check student details" },
  ineligible: { ko: "학생 또는 소속 확인 필요", en: "Check student or campus" },
  enrolled: { ko: "이미 등록됨", en: "Already enrolled" },
  history: { ko: "이전 수강 기록 있음", en: "Previous enrollment" },
  pending: { ko: "신청 처리 대기", en: "Application pending" },
  full: { ko: "정원 초과", en: "No seats remaining" },
  invalid: { ko: "입력 형식 오류", en: "Invalid format" },
} as const
export type BatchStatus = keyof typeof batchStatusLabels
type Entry = { line: number; name: string; loginId: string; studentNumber: string }
export type BatchRosterRow = Entry & {
  create: boolean
  statuses: { sectionId: string; status: BatchStatus }[]
}
type BatchFailure = { ok: false; message: string }
type BatchSummary = { ok: true; count: number; created: number }
export type BatchRosterPreview = BatchFailure | (BatchSummary & { rows: BatchRosterRow[]; sections: QuickClass[]; version: string })
export type BatchRosterResult = BatchFailure | BatchSummary

export class BatchRosterError extends Error {}

type Source = Entry & { invalid?: boolean }
export type RosterStudent = Omit<Entry, "line"> & {
  id: string
  enrollments: { classSectionId: string; status: string }[]
  enrollmentRequests: { classSectionId: string }[]
}

function isHeader(columns: string[]) {
  const [name, login, number] = columns.map(value => value.toLowerCase().replace(/\s/g, ""))
  if (columns.length === 1) return ["studentnumber", "studentno.", "학번"].includes(name)
  return columns.length <= 3 && ["name", "이름", "성명"].includes(name) &&
    ["loginid", "로그인id", "아이디", "로그인아이디"].includes(login) &&
    (!number || ["studentnumber", "studentno.", "학번"].includes(number))
}

// Only the documented tab-separated columns are accepted. An extra column
// (e.g. an accidentally pasted password) is never included in the preview.
export function parseBatchPaste(text: string): Source[] {
  const rows: Source[] = []
  let first = true
  for (const [index, raw] of text.split(/\r\n?|\n/).entries()) {
    if (!raw.trim()) continue
    const columns = raw.split("\t").map(value => value.trim())
    const header = first && isHeader(columns)
    first = false
    if (header) continue
    if (rows.length === batchLimits.rows) throw new BatchRosterError("Paste up to 100 students at once.")
    const single = columns.length === 1
    const [name, loginId, studentNumber = ""] = single ? ["", "", columns[0]] : columns
    const invalid = columns.length > 3 || (!single && (!name || !loginId)) ||
      columns.some(value => value.length > 191 || /\p{Cc}/u.test(value))
    rows.push(invalid ? { line: index + 1, name: "", loginId: "", studentNumber: "", invalid: true }
      : { line: index + 1, name, loginId, studentNumber })
  }
  if (!rows.length) throw new BatchRosterError("Paste names and login IDs or student numbers.")
  return rows
}

type Availability = {
  // Availability conflicts outside this campus are opaque. No foreign identities are returned.
  unavailableIds: Set<string>
  unavailableNumbers: Set<string>
}

export function planBatchRoster(
  sections: Pick<QuickClass, "id" | "capacity" | "enrolled">[],
  students: RosterStudent[],
  paste?: { rows: Source[]; createMissing: boolean } & Availability,
) {
  const seats = sections.map(s => s.capacity === null ? Infinity : s.capacity - s.enrolled)
  const used = new Set<string>()
  const rows: BatchRosterRow[] = []
  const studentIds: (string | null)[] = []
  let count = 0
  let created = 0

  function add(entry: Entry, student: RosterStudent | undefined, problem?: BatchStatus) {
    const { line, loginId, studentNumber, name } = entry
    const key = student ? student.id : "new:" + loginId.toLowerCase()
    if (!problem && used.has(key)) problem = "duplicate"
    if (!problem) used.add(key)
    const statuses = sections.map(({ id: sectionId }, i) => {
      const prior = student?.enrollments.find(x => x.classSectionId === sectionId)
      const pending = student?.enrollmentRequests.some(x => x.classSectionId === sectionId)
      const status: BatchStatus = problem ?? (prior ? prior.status === "ENROLLED" ? "enrolled" : "history"
        : pending ? "pending" : seats[i] <= 0 ? "full" : "ready")
      if (status === "ready") { count++; seats[i]-- }
      return { sectionId, status }
    })
    const create = !student && statuses.some(s => s.status === "ready")
    if (create) created++
    const identity = !problem && student ? student : { loginId, studentNumber, name }
    rows.push({ line, name: identity.name, loginId: identity.loginId, studentNumber: identity.studentNumber, create, statuses })
    studentIds.push(student?.id ?? null)
  }

  if (paste) {
    // A reused ID or student number must not silently create the wrong account.
    const conflicts = new Set<string>()
    const identities = new Map<string, string>()
    for (const row of paste.rows) {
      if (!row.loginId) continue
      const login = row.loginId.toLowerCase()
      const signature = JSON.stringify([row.name, login, row.studentNumber])
      for (const key of ["id:" + login, ...(row.studentNumber ? ["no:" + row.studentNumber] : [])]) {
        if (identities.has(key) && identities.get(key) !== signature) conflicts.add(key)
        identities.set(key, signature)
      }
    }
    for (const row of paste.rows) {
      const login = row.loginId.toLowerCase()
      const number = row.studentNumber
      const matches = students.filter(s => login ? s.loginId.toLowerCase() === login : s.studentNumber === number)
      const student = matches[0]
      if (row.invalid) add(row, undefined, "invalid")
      else if (matches.length > 1 || conflicts.has("id:" + login) || conflicts.has("no:" + number) ||
        (student && ((row.name && row.name !== student.name) || (number && number !== student.studentNumber)))) {
        add(row, undefined, "conflict")
      } else if (student) add(row, student)
      else if (!paste.createMissing || !login || paste.unavailableIds.has(login) || paste.unavailableNumbers.has(number)) {
        add(row, undefined, "ineligible")
      } else add(row, undefined)
    }
  } else {
    students.forEach((student, i) => add({ line: i + 1, ...student }, student))
  }
  // Keep the server-only id array separate from rows returned to the browser.
  return { rows, studentIds, count, created }
}
