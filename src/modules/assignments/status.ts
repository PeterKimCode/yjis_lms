export function getSubmissionStatus({
  dueAt,
  score,
  submittedAt,
}: {
  dueAt?: Date | string | null
  score?: unknown
  submittedAt?: Date | string | null
}) {
  if (score !== null && score !== undefined) {
    return "Graded"
  }

  if (!submittedAt) {
    return dueAt && new Date(dueAt).getTime() < Date.now()
      ? "Missing"
      : "Not submitted"
  }

  if (dueAt && new Date(submittedAt).getTime() > new Date(dueAt).getTime()) {
    return "Late"
  }

  return "Submitted"
}

export function submissionBlockReason(
  assignment: { dueAt: Date | string | null; acceptsLate: boolean },
  policy: { allowResubmissionBeforeDue: boolean; maxLateDays: number | null },
  previouslySubmitted: boolean,
  now: Date
) {
  if (previouslySubmitted && !policy.allowResubmissionBeforeDue) return "Your first submission is final."
  if (!assignment.dueAt) return null
  const deadline = new Date(assignment.dueAt).getTime()
  if (now.getTime() <= deadline) return null
  const maxLate = policy.maxLateDays
  if (!assignment.acceptsLate || (maxLate !== null && now.getTime() > deadline + maxLate * 86_400_000)) {
    return "This assignment is closed for submissions."
  }
  return null
}
