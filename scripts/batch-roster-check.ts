import assert from "node:assert/strict"
import { parseBatchPaste, planBatchRoster, type RosterStudent } from "../src/modules/admin/batch-roster"

const sections = [
  { id: "a", capacity: 2, enrolled: 1 },
  { id: "b", capacity: null, enrolled: 1 },
]
const students: RosterStudent[] = [
  { id: "1", name: "김하늘", loginId: "Sky", studentNumber: "001", enrollments: [], enrollmentRequests: [] },
  { id: "2", name: "이수진", loginId: "Sue", studentNumber: "002",
    enrollments: [{ classSectionId: "a", status: "ENROLLED" }], enrollmentRequests: [{ classSectionId: "b" }] },
  { id: "3", name: "Jin", loginId: "Jin", studentNumber: "003",
    enrollments: [{ classSectionId: "a", status: "DROPPED" }, { classSectionId: "b", status: "COMPLETED" }],
    enrollmentRequests: [] },
]

function preview(text: string, createMissing = false) {
  return planBatchRoster(sections, students, {
    rows: parseBatchPaste(text),
    unavailableIds: new Set(["admin", "other-campus"]),
    unavailableNumbers: new Set(["052"]),
    createMissing,
  })
}
const statuses = (plan: ReturnType<typeof preview>) => plan.rows.map(row => row.statuses.map(s => s.status))
const group = planBatchRoster(sections, students)
assert.deepEqual(statuses(group), [["ready", "ready"], ["enrolled", "pending"], ["history", "history"]])
assert.equal(group.count, 2)
assert.equal(group.created, 0)

const pasted = preview("이름\t로그인 ID\t학번\r\n김하늘\tsky\t001\r\n001\r\n002\r\nJi\tji\t004\r\nJi\tJi\t004", true)
assert.deepEqual(statuses(pasted), [
  ["ready", "ready"], ["duplicate", "duplicate"], ["enrolled", "pending"],
  ["full", "ready"], ["duplicate", "duplicate"],
])
assert.equal(pasted.rows[0].line, 2)
assert.equal(pasted.rows[0].loginId, "Sky")
assert.equal(pasted.rows[0].studentNumber, "001")
assert.equal(pasted.rows[3].create, true)
assert.equal(pasted.count, 3)
assert.equal(pasted.created, 1)
assert(!JSON.stringify(pasted.rows).includes("enrollmentRequests"))
const noSeats = planBatchRoster([sections[0]], [], { rows: parseBatchPaste("A\ta\nB\tb"), createMissing: true,
  unavailableIds: new Set(), unavailableNumbers: new Set() })
assert.equal(noSeats.created, 1)
assert.equal(noSeats.rows[1].create, false)

assert.deepEqual(statuses(preview("Unlisted\tnew")), [["ineligible", "ineligible"]])
assert.deepEqual(statuses(preview("학번\n009", true)), [["ineligible", "ineligible"]])
for (const text of ["Other\tadmin", "Other\tOTHER-CAMPUS", "Other\tother\t052"]) {
  assert.deepEqual(statuses(preview(text, true)), [["ineligible", "ineligible"]])
}
for (const text of ["Kim\tSky\t001", "김하늘\tsky\t002", "A\taa\t006\nB\tbb\t006", "A\taa\nB\tAA"]) {
  assert(statuses(preview(text, true)).flat().every(s => s === "conflict"))
}
const malformed = preview("Name\tLogin ID\tStudent number\nKim\t\t1\nLee\ttest\t4\tdiscarded", true)
assert.equal(malformed.created, 0)
assert(statuses(malformed).flat().every(s => s === "invalid"))
assert(!JSON.stringify(malformed.rows).includes("discarded"))
assert.throws(() => parseBatchPaste(" \n"))
assert.throws(() => parseBatchPaste("A\tb\n".repeat(101)))
console.log("Batch roster checks passed. Paste, group, identity, scope conflicts, deduplication, capacity and class history.")
