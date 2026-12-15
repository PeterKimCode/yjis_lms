import { TeachingError } from "./types"

export type SheetRow = {
  enrollmentId: string
  name: string
  score: string
  status: string
}

// Bind each spreadsheet line to one enrollment, even with identical names or
// duplicate student numbers across schools. Never include login IDs or email.
const header = ["Enrollment", "Student", "Score", "Status"]

function safeCell(value: string) {
  const clean = value.replace(/[\r\n\t]/g, " ").trim()
  return /^[=+\-@＝＋－＠]/.test(clean.normalize("NFKC").trim()) ? "'" + clean : clean
}

function line(fields: string[]) {
  return fields.map(field => '"' + safeCell(field).replaceAll('"', '""') + '"').join(",")
}

export function gradeCsv(rows: SheetRow[]) {
  return "\uFEFF" + [line(header), ...rows.map(row =>
    line(["LMS-" + row.enrollmentId, row.name, row.score, row.status]))].join("\r\n") + "\r\n"
}

// Names and IDs in the template are single-line. Parse one quoted CSV record
// or an Excel clipboard row and reject any ambiguous/malformed input.
function cells(value: string, separator: string, number: number) {
  const result: string[] = []
  let cell = ""
  let quoted = false
  let closed = false
  const invalid = () => new TeachingError(`Row ${number}: check the quotation marks.`)
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    if (quoted) {
      if (char !== '"') cell += char
      else if (value[i + 1] === '"') { cell += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (char === separator) {
      result.push(cell.trim())
      cell = ""
      closed = false
    } else if (closed) throw invalid()
    else if (char === '"' && !cell) quoted = true
    else if (char === '"' && separator !== "\t") throw invalid()
    else cell += char
  }
  if (quoted) throw invalid()
  result.push(cell.trim())
  return result
}

export function parseGradeSheet(sheet: string, roster: SheetRow[]) {
  const rows = sheet.replace(/^\uFEFF/, "").split(/\r\n?|\n/)
  const separator = rows[0]?.includes("\t") ? "\t" : ","
  const first = cells(rows[0], separator, 1)
  const start = first[0] === header[0] ? 1 : 0
  if (start && (first.length < 3 || first.length > 4 || first.some((field, i) => field !== header[i]))) {
    throw new TeachingError("Keep the column order from the exported class spreadsheet.")
  }
  const students = new Map(roster.map(row => ["LMS-" + row.enrollmentId, row]))
  const seen = new Set<string>()
  const changes: Array<{ enrollmentId: string; score: string }> = []
  for (let i = start; i < rows.length; i++) {
    if (!rows[i].trim()) continue
    const row = cells(rows[i], separator, i + 1)
    const [code, name, raw] = row
    const student = students.get(code)
    if (row.length < 3 || row.length > 4 || !student || safeCell(student.name) !== name) {
      throw new TeachingError(`Row ${i + 1}: use a matching enrollment and student from this class.`)
    }
    if (seen.has(code)) throw new TeachingError(`Row ${i + 1}: duplicate enrollment.`)
    seen.add(code)
    // Empty cells never clear scores. Zero is an explicit grade.
    if (!raw) continue
    if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(raw) || Number(raw) > 100) {
      throw new TeachingError(`Row ${i + 1}: use a score from 0 to 100 with at most two decimal places.`)
    }
    const score = Number(raw).toFixed(2)
    if (student.score && score === Number(student.score).toFixed(2)) continue
    if (student.status !== "DRAFT" && student.status !== "") {
      throw new TeachingError(`Row ${i + 1}: only draft grades can be changed.`)
    }
    changes.push({ enrollmentId: student.enrollmentId, score })
  }
  if (!changes.length) throw new TeachingError("No changed scores. Empty cells keep the current grades.")
  return changes
}
