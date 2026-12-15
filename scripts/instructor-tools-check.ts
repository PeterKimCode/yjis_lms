import assert from "node:assert/strict"
import { gradeCsv, parseGradeSheet } from "../src/modules/instructor-tools/grade-sheet"
import { teachingInput } from "../src/modules/instructor-tools/types"
import { moveVideo, validVideo, videoKey } from "../src/modules/learning/bulk-video-queue"

const students = [
  { enrollmentId: "1", name: '김 "Lee", 학생', status: "", score: "" },
  { enrollmentId: "2", name: "=1+1", status: "DRAFT", score: "77.00" },
  { enrollmentId: "3", name: "Kim", status: "PUBLISHED", score: "80.00" },
  { enrollmentId: "4", name: "Kim", status: "FINALIZED", score: "75.00" },
]
const csv = gradeCsv(students)
assert(csv.startsWith("\uFEFF"))
assert(csv.includes(`"'=1+1"`))
assert.throws(() => parseGradeSheet(csv, students), /No changed/)
assert.deepEqual(parseGradeSheet(csv.replace('"77.00"', '"90.5"'), students), [{ enrollmentId: "2", score: "90.50" }])
assert.deepEqual(parseGradeSheet(csv.replace('"",""', '"0",""'), students), [{ enrollmentId: "1", score: "0.00" }])
assert.deepEqual(parseGradeSheet("Enrollment\tStudent\tScore\nLMS-2\t'=1+1\t100", students), [{ enrollmentId: "2", score: "100.00" }])
for (const raw of ["-5", "101", "100.01", "1e2", "=10+2", "0.001", "NaN"]) {
  assert.throws(() => parseGradeSheet("LMS-2\t'=1+1\t" + raw, students), /0 to 100/)
}
assert.throws(() => parseGradeSheet("LMS-1\tKim\t0", students), /matching enrollment/)
assert.throws(() => parseGradeSheet("LMS-9\tKim\t0", students), /matching enrollment/)
assert.throws(() => parseGradeSheet("LMS-2\t'=1+1\t0\nLMS-2\t'=1+1\t1", students), /duplicate/)
assert.throws(() => parseGradeSheet('LMS-1,"student,99', students), /quotation/)
assert.throws(() => parseGradeSheet("LMS-3,Kim,99,DRAFT", students), /only draft/)
assert.throws(() => parseGradeSheet("LMS-4,Kim,99,DRAFT", students), /only draft/)
const publish = { kind: "assignments", classSectionId: "A", targetId: "B", assignments: [{ id: "1", dueAt: "" }] }
assert(!teachingInput.safeParse(publish).success)
assert(!teachingInput.safeParse({ ...publish, publish: false }).success)
assert(teachingInput.safeParse({ ...publish, publish: true }).success)

const video = { name: "강의1.MP4", size: 500 * 1024 * 1024, lastModified: 100 }
assert(validVideo(video))
assert(!validVideo({ ...video, name: "image.png" }))
assert(!validVideo({ ...video, size: 0 }))
assert(!validVideo({ ...video, size: video.size + 1 }))
assert.equal(videoKey(video), videoKey({ ...video }))
const queue = [{ saved: true, n: 0 }, { saved: false, n: 1 }, { saved: false, n: 2 }]
assert.deepEqual(moveVideo(queue, 1, 1).map(item => item.n), [0, 2, 1])
assert.deepEqual(moveVideo(queue, 1, -1), queue)
assert.deepEqual(moveVideo(queue, 2, 1), queue)
console.log("Grade sheet, publication opt-in and video queue checks passed.")
