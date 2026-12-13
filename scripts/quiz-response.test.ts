import { strict as assert } from "node:assert"
import Module from "node:module"
import { beforeEach, test } from "node:test"
import { checkDraft } from "../src/modules/quizzes/response-draft"

function stub(name: string, exports: object) {
  const filename = require.resolve(name)
  require.cache[filename] = Object.assign(new Module(filename), { filename, exports, loaded: true })
}

const questions = [
  { id: "choice", type: "MULTIPLE_CHOICE", options: [{ id: "a", isCorrect: false }] },
  { id: "essay", type: "ESSAY", options: [] },
]
type Response = {
  answers: Record<string, string>
  attemptNumber: number
  revision: string
  updatedAt: Date
}
type Attempt = { id: string; attemptNumber: number; startedAt: Date; submittedAt: Date | null }
const quiz = {
  id: "q", classSectionId: "section", organizationId: "org", isPublished: true,
  questions, attempts: [] as Attempt[], timeLimitMinutes: 0, maxAttempts: 2,
}
const previous = { ok: false, message: "" }
const input = {
  quizId: "q", answers: { essay: "임시 답안" }, attemptNumber: 1, revision: "",
}
let active = true
let draft: Response | null
const tx = {
  $queryRaw: async (sql: TemplateStringsArray) => {
    if (sql[0].includes("Enrollment")) return active ? [{ id: "enrolled" }] : []
    return [{ id: "q" }]
  },
  quiz: { findUnique: async () => quiz },
  quizResponseDraft: {
    findUnique: async () => draft,
    upsert: async ({ create }: { create: Response & { studentId: string } }) => {
      assert.equal(create.studentId, "student")
      draft = { ...create, updatedAt: new Date() }
      return draft
    },
    delete: async () => { draft = null },
  },
  quizAttempt: {
    create: async ({ data }: { data: Attempt }) => quiz.attempts.unshift(data),
    update: async ({ data }: { data: Attempt }) => Object.assign(quiz.attempts[0], data),
  },
}
stub("next/cache", { revalidatePath() {} })
stub("@/modules/quizzes/editor-service", {})
stub("@/modules/files/pdf-upload", {})
stub("@/modules/notifications/service", {})
stub("@/modules/auth/permissions", {
  requireAnyRole: async () => ({ id: "student" }), canViewClassSection: async () => true,
})
stub("@/lib/prisma", { getPrismaClient: () => ({
  ...tx, $transaction: (run: (client: typeof tx) => Promise<unknown>) => run(tx),
}) })
beforeEach(() => {
  active = true
  draft = null
  quiz.timeLimitMinutes = 0
  quiz.isPublished = true
  quiz.attempts = []
})

function submission(revision: string) {
  const data = new FormData()
  data.set("quizId", "q")
  data.set("expectedAttemptNumber", "1")
  data.set("draftRevision", revision)
  data.set("answer_choice", "a")
  data.set("answer_essay", "최종 답안")
  return data
}

test("partial answers are allowed, out-of-paper choices and oversized responses are not", () => {
  assert.ok(checkDraft(questions, { choice: "", essay: "초안" }))
  assert.ok(!checkDraft(questions, { stray: "b" }))
  assert.ok(!checkDraft(questions, { choice: "b" }))
  assert.ok(!checkDraft(questions, { essay: "x".repeat(50_001) }))
})

test("saving is separate from attempts and a stale tab cannot replace or submit a newer draft", async () => {
  const { saveQuizResponse, submitQuiz } = await import("../src/modules/quizzes/actions")
  const saved = await saveQuizResponse(input)
  assert.ok(saved.ok)
  assert.equal(quiz.attempts.length, 0)
  assert.equal(draft?.answers.essay, input.answers.essay)
  assert.deepEqual(await saveQuizResponse(input), saved)
  assert.equal((await saveQuizResponse({ ...input, answers: { essay: "old" } })).ok, false)
  assert.equal((await submitQuiz(previous, submission(""))).ok, false)
  const missing = submission(saved.revision)
  missing.delete("answer_choice")
  assert.equal((await submitQuiz(previous, missing)).ok, false)
  assert.equal(draft?.revision, saved.revision)
  assert.equal((await submitQuiz(previous, submission(saved.revision))).ok, true)
  assert.equal(draft, null)
  assert.equal((await saveQuizResponse(input)).ok, false)
  assert.equal((await submitQuiz(previous, submission(saved.revision))).ok, false)
  assert.equal(quiz.attempts.length, 1)
  assert.equal((await saveQuizResponse({ ...input, attemptNumber: 2 })).ok, true)
})

test("draft and final writes require enrollment and a published open attempt", async () => {
  const { saveQuizResponse, submitQuiz } = await import("../src/modules/quizzes/actions")
  active = false
  assert.equal((await saveQuizResponse(input)).ok, false)
  assert.equal((await submitQuiz(previous, submission(""))).ok, false)
  active = true
  quiz.isPublished = false
  assert.equal((await saveQuizResponse(input)).ok, false)
  quiz.isPublished = true
  quiz.timeLimitMinutes = 1
  assert.equal((await saveQuizResponse(input)).ok, false)
  quiz.attempts.push({ id: "started", attemptNumber: 1, startedAt: new Date(0), submittedAt: null })
  const current = { ...input, attemptId: "started" }
  assert.equal((await saveQuizResponse(current)).ok, false)
  quiz.attempts[0].startedAt = new Date()
  assert.equal((await saveQuizResponse({ ...current, attemptId: "other" })).ok, false)
  const saved = await saveQuizResponse(current)
  assert.ok(saved.ok)
  const form = submission(saved.revision)
  form.set("attemptId", "started")
  assert.equal((await submitQuiz(previous, form)).ok, true)
  assert.ok(quiz.attempts[0].submittedAt)
  assert.equal(draft, null)
})
