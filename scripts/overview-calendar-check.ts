import assert from "node:assert/strict"
import { adminActivityLabels, overviewCalendar } from "../src/modules/admin/overview-rules"

const year = {
  id: "year", organizationId: "home", campusId: "north", isActive: true, name: "2028",
  startsAt: new Date("2028-01-01"), endsAt: new Date("2028-12-31"),
}
const term = {
  ...year, id: "term", academicYearId: year.id, name: "Spring", sequence: 1,
  startsAt: new Date("2028-03-01"), endsAt: new Date("2028-06-30"),
}
const section = {
  organizationId: year.organizationId, campusId: year.campusId,
  academicYearId: year.id, termId: term.id, startsAt: null, endsAt: null,
}
const instant = new Date("2028-02-29T15:30:00Z")
const seoul = overviewCalendar([year], [term], "Asia/Seoul", instant)
assert.equal(seoul.inSession(section), true)
assert.equal(overviewCalendar([year], [term], "Asia/Manila", instant).inSession(section), false)
assert.equal(seoul.inSession({ ...section, endsAt: instant }), false)
assert.equal(seoul.inSession({ ...section, startsAt: instant }), true)
assert.equal(seoul.inSession({ ...section, organizationId: "other" }), false)
assert.equal(seoul.inSession({ ...section, campusId: "other" }), false)
assert.equal(seoul.inSession({ ...section, termId: null }), false)
assert.equal(seoul.inSession({ ...section, termId: null, startsAt: instant, endsAt: year.endsAt }), true)
assert.equal(seoul.missingYears, 0)

const lastDay = new Date("2028-06-30T14:59:59Z")
assert.equal(overviewCalendar([year], [term], "Asia/Seoul", lastDay).inSession(section), true)
assert.equal(overviewCalendar([year], [term], "Asia/Seoul", new Date("2028-06-30T15:00:00Z")).inSession(section), false)
assert.equal(overviewCalendar([year], [{ ...term, isActive: false }], "Asia/Seoul", instant).inSession(section), false)
assert.equal(overviewCalendar([{ ...year, isActive: false }], [], "Asia/Seoul", instant).missingYears, 0)
for (const invalid of [
  { ...term, organizationId: "other" }, { ...term, campusId: "south" },
  { ...term, academicYearId: "other" }, { ...term, endsAt: new Date("2029-01-01") },
]) {
  const calendar = overviewCalendar([year], [invalid], "Asia/Seoul", instant)
  assert.equal(calendar.inSession(section), false)
  assert.equal(calendar.missingYears, 1)
}

assert.equal(adminActivityLabels["user.login"], undefined)
assert.equal(adminActivityLabels["organization.delete"], undefined)
assert.deepEqual(adminActivityLabels["class_section.create"], ["Class created", "수업 개설"])
console.log("Overview calendar and activity checks passed.")
