import assert from "node:assert/strict"
import { test } from "node:test"
import { assessmentAttemptDeadline } from "../src/modules/quizzes/availability"
import { submissionBlockReason } from "../src/modules/assignments/status"
import {
  dateTimeLocalInTimeZone,
  formatDateTimeInTimeZone,
  parseDateTimeLocalInTimeZone
} from "../src/lib/timezone"
import {
  resolveInstructorClassSelection,
  instructorSelectionForHash
} from "../src/modules/dashboards/instructor-class-navigation"
import { validateAssessmentAnswers } from "../src/modules/quizzes/answer-validation"
test("school schedule round trips across browser/server time zones", () => {
  const original = process.env.TZ
  try {
    for (const hostZone of ["UTC", "America/New_York", "Asia/Seoul"]) {
      process.env.TZ = hostZone
      for (const schoolZone of [
        "Asia/Seoul",
        "Asia/Manila",
        "America/New_York"
      ]) {
        const wall = "2026-10-05T00:15",
          instant = parseDateTimeLocalInTimeZone(wall, schoolZone)!
        assert.equal(dateTimeLocalInTimeZone(instant, schoolZone), wall)
        assert.match(
          formatDateTimeInTimeZone(instant, schoolZone),
          /Oct 5, 2026/
        )
      }
    }
  } finally {
    process.env.TZ = original
  }
})
test("invalid calendar dates and missing DST hours are rejected", () => {
  assert.throws(() =>
    parseDateTimeLocalInTimeZone("2026-02-31T10:00", "Asia/Seoul")
  )
  assert.throws(() =>
    parseDateTimeLocalInTimeZone("2026-03-08T02:30", "America/New_York")
  )
})
test("old quiz/exam queries and hashes converge to unified assessments", () => {
  for (const view of ["quizzes", "exams"]) {
    assert.equal(
      resolveInstructorClassSelection("assessments", view).section,
      "quizzes"
    )
    assert.equal(instructorSelectionForHash(`#${view}`)?.section, "quizzes")
  }
  assert.equal(
    resolveInstructorClassSelection("assessments", "assignments").section,
    "assignments"
  )
})
test("PDF written response is required and foreign choice IDs are refused", () => {
  const questions = [
      { id: "essay", type: "ESSAY", options: [] },
      { id: "mc", type: "MULTIPLE_CHOICE", options: [{ id: "own" }] }
    ],
    form = new FormData()
  assert.equal(
    Object.keys(validateAssessmentAnswers(questions, form)).length,
    2
  )
  form.set("answer_essay", "1. Written response")
  form.set("answer_mc", "foreign")
  assert.deepEqual(validateAssessmentAnswers(questions, form), {
    answer_mc: "Select an answer from this question."
  })
  form.set("answer_mc", "own")
  assert.deepEqual(validateAssessmentAnswers(questions, form), {})
})

import { getQuizAttemptStatus } from "../src/modules/quizzes/status"
test("written PDF responses remain awaiting grading in serialized panels",()=>{
 assert.equal(getQuizAttemptStatus({submittedAt:"2026-10-04",score:"0",answers:[{questionType:"ESSAY",score:null}]}),"Needs manual grading")
 assert.equal(getQuizAttemptStatus({submittedAt:"2026-10-04",score:"87",answers:[{questionType:"ESSAY",score:"87"}]}),"Graded")
})

test("individual exam deadline is the earlier of the timed limit and class closing time", () => {
  const started = new Date("2026-11-23T01:00:00.000Z")
  const closesAt = new Date("2026-11-23T01:05:00.000Z")
  assert.equal(assessmentAttemptDeadline({ closesAt, timeLimitMinutes: 10 }, started)?.toISOString(), closesAt.toISOString())
  assert.equal(assessmentAttemptDeadline({ closesAt, timeLimitMinutes: 2 }, started)?.toISOString(), "2026-11-23T01:02:00.000Z")
  assert.equal(assessmentAttemptDeadline({ closesAt: null, timeLimitMinutes: null }, started), null)
})

test("student assignment submissions obey school resubmission and late-window policies", () => {
  const assignment = { dueAt: "2026-11-23T01:00:00.000Z", acceptsLate: true }
  const policy = { allowResubmissionBeforeDue: false, maxLateDays: 2 }
  assert.equal(submissionBlockReason(assignment, policy, true, new Date("2026-11-23T00:59:00.000Z")), "Your first submission is final.")
  assert.equal(submissionBlockReason(assignment, policy, false, new Date("2026-11-25T01:00:00.000Z")), null)
  assert.equal(submissionBlockReason(assignment, policy, false, new Date("2026-11-25T01:00:00.001Z")), "This assignment is closed for submissions.")
})
