import assert from "node:assert/strict"
import { attendanceSeries, attendanceWindow } from "../src/modules/admin/overview-attendance-rules"
import { schoolTime } from "../src/modules/attendance/school-rules"

const instant = new Date("2028-02-29T15:30:00Z")
const seoul = attendanceWindow(schoolTime(instant, "Asia/Seoul").date)
const manila = attendanceWindow(schoolTime(instant, "Asia/Manila").date)
assert.equal(seoul.date, "2028-03-01")
assert.equal(manila.date, "2028-02-29")
assert.equal(seoul.days[5], manila.date)
assert.equal(seoul.start, "2027-10-01")

const count = (organizationId: string, schoolDate: string, status: string, n: number) =>
  ({ organizationId, schoolDate, status, _count: { _all: n } })
const rows = [
  count("seoul", seoul.date, "PRESENT", 4),
  count("seoul", seoul.date, "LATE", 2),
  count("seoul", seoul.date, "ABSENT", 3),
  count("manila", manila.date, "ABSENT", 1),
  count("manila", manila.date, "EXCUSED", 12),
  count("manila", manila.date, "PENDING", 11),
  count("seoul", "2028-02-29", "ABSENT", 1),
  count("seoul", "2028-02-28", "EXCUSED", 1),
  count("seoul", "2027-10-01", "LATE", 1),
  count("seoul", "2027-09-30", "ABSENT", 1),
  count("manila", "2028-03-01", "LATE", 1),
  count("other", seoul.date, "PRESENT", 99),
]
const combined = attendanceSeries(new Map([["seoul", seoul], ["manila", manila]]), rows)
assert.deepEqual(combined.days.at(-1), { label: null, rate: 60 })
assert.equal(combined.days.at(-2)?.rate, 0)
assert.equal(combined.days.at(-3)?.rate, null)
assert.equal(combined.months[0].rate, 100)
assert.deepEqual(combined.months.at(-1), { label: null, rate: 60 })
assert.equal(combined.today.has("other"), false)
assert.deepEqual(combined.today.get("manila"), { PRESENT: 0, LATE: 0, ABSENT: 1, EXCUSED: 12 })
const single = attendanceSeries(new Map([["seoul", seoul]]), rows)
assert.equal(single.days.at(-1)?.label, seoul.date)
assert.deepEqual(single.months.at(-2), { label: "2028-02", rate: 0 })
assert.ok(attendanceSeries(new Map(), rows).days.every(point => point.rate === null))
console.log("School-local day and month boundaries, weighted attendance, excused and missing data passed.")
