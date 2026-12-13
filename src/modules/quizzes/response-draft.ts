import { validateAssessmentAnswers } from "./answer-validation"

type Question = Parameters<typeof validateAssessmentAnswers>[0][number]

// Empty questions are allowed during editing. Nothing outside the paper is stored.
export function checkDraft(questions: Question[], answers: Record<string, string>) {
  const paper = new Set(questions.map(question => question.id))
  const form = new FormData()
  for (const [id, value] of Object.entries(answers)) {
    if (!paper.has(id) || typeof value !== "string" || value.length > 50_000) return false
    form.set(`answer_${id}`, value)
  }
  const answered = questions.filter(question => answers[question.id]?.trim())
  return !Object.keys(validateAssessmentAnswers(answered, form)).length
}

export function draftRevision(
  draft: { attemptNumber: number; revision: string } | null,
  attemptNumber: number
) {
  return draft?.attemptNumber === attemptNumber ? draft.revision : ""
}
