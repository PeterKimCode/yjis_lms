"use client"

import { HelpTooltip } from "@/components/help-tooltip"

import { Switch } from "@/components/ui/switch"

import { AssessmentAttachments } from "@/modules/files/assessment-attachments"
import { validateAssignmentAttachment } from "@/modules/files/upload-validation"
import { dateTimeLocalInTimeZone, formatDateTimeInTimeZone } from "@/lib/timezone"
import { useActionForm } from "@/components/use-action-form"

import { useActionState, useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { DraftNotice, useFormDraft } from "@/components/use-form-draft"

import { ActionFeedback } from "@/components/action-feedback"
import { ConfirmSubmitButton } from "@/components/confirm-submit-button"
import { FormDialog } from "@/components/form-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  deleteAssignment,
  gradeSubmission,
  saveAssignment,
  submitAssignment,
  removeAssignmentAttachment,
} from "@/modules/assignments/actions"
import { initialAssignmentActionState } from "@/modules/assignments/action-state"
import type { AssignmentPolicyValue } from "@/modules/policies/types"
import { getSubmissionStatus, submissionBlockReason } from "@/modules/assignments/status"
import {
  EmptyState,
  StatusBadge,
} from "@/modules/dashboards/components"

export type AssignmentPanelValue = {
  id: string
  timeZone: string
  title: string
  description: string | null
  dueAt: string | null
  pointsPossible: string | null
  acceptsLate: boolean
  attachments: { id: string; name: string }[]
  submissions: AssignmentSubmissionValue[]
}

type AssignmentSubmissionValue = {
  id: string
  studentId: string
  studentName: string
  studentEmail: string | null
  content: string | null
  submittedAt: string | null
  score: string | null
  feedback: string | null
  gradedAt: string | null
  attachments: { id: string; name: string }[]
}

type ResponseDraft = { content: string; needsFile: boolean }

export function AssignmentPanel({
  assignments,
  classSectionId,
  policy,
  mode,
  now,
  userId,
}: {
  assignments: AssignmentPanelValue[]
  classSectionId: string
  policy: AssignmentPolicyValue
  mode: "instructor" | "student"
  now: string
  userId: string
}) {
  const query = useSearchParams()
  const [closedTaskDialogs, setClosedTaskDialogs] = useState<string[]>([])
  // Only keep text and the fact that a file was selected while this class is open.
  const [drafts, setDrafts] = useState<Record<string, ResponseDraft>>({})

  function updateDraft(key: string, value: ResponseDraft | null) {
    setDrafts((previous) => {
      if (value) return { ...previous, [key]: value }
      const next = { ...previous }
      delete next[key]
      return next
    })
  }

  return (
    <div className="space-y-4">
      {mode === "instructor" ? (
        <>
          <FormDialog
            title="Create assignment"
            trigger="Create assignment"
          >
            <AssignmentForm
              classSectionId={classSectionId}
              defaultAcceptsLate={policy.allowLateSubmissionDefault}
            />
          </FormDialog>
        </>
      ) : null}
      {mode === "instructor" ? (
        <InstructorAssignmentList
          assignments={assignments}
          classSectionId={classSectionId}
          policy={policy}
        />
      ) : (
        <div className="min-w-0 divide-y">
          {!assignments.length && <EmptyState>No assignments yet.</EmptyState>}
          {assignments.map((assignment) => {
            const ownSubmission = assignment.submissions.find(
              (submission) => submission.studentId === userId
            )
            const draftKey = JSON.stringify([userId, classSectionId, assignment.id, ownSubmission?.submittedAt])
            const status = getSubmissionStatus({
              dueAt: assignment.dueAt,
              score: ownSubmission?.score,
              submittedAt: ownSubmission?.submittedAt,
            })

            return (
              <article className="grid min-w-0 items-center gap-3 py-4 wrap-anywhere lg:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)_9rem]" key={assignment.id}>
                <div className="min-w-0 space-y-1">
                  <h3 className="text-lg font-semibold">{assignment.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {assignment.dueAt ? `Due ${formatDateTime(assignment.dueAt, assignment.timeZone)}` : "No deadline"}
                    {ownSubmission?.score != null
                      ? ` · Score ${ownSubmission.score} / ${assignment.pointsPossible ?? "-"}`
                      : assignment.pointsPossible && ` · ${assignment.pointsPossible} points`}
                  </p>
                </div>
                <div>
                  <StatusBadge label={status} value={status.toUpperCase().replaceAll(" ", "_")} />
                </div>
                <div className="[&_button]:min-h-11 [&_button]:w-full">
                  <FormDialog
                    title={assignment.title}
                    initialOpen={query.get("assignmentId") === assignment.id && !closedTaskDialogs.includes(assignment.id)}
                    onClose={() => setClosedTaskDialogs((ids) => ids.includes(assignment.id) ? ids : [...ids, assignment.id])}
                    description="View assignment details, update your response, and upload an attachment."
                    trigger={ownSubmission ? "View / update" : "Open"}
                    variant="outline"
                  >
                    <div className="grid min-w-0 items-start gap-6 wrap-anywhere md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                      <section className="min-w-0 space-y-5">
                        <div className="flex flex-wrap gap-x-5 gap-y-2 border-b pb-4">
                          <SubmissionMeta
                            label="Due"
                            value={assignment.dueAt ? formatDateTime(assignment.dueAt, assignment.timeZone) : "No deadline"}
                          />
                          <SubmissionMeta
                            label="Max score"
                            value={assignment.pointsPossible ?? "-"}
                          />
                          <SubmissionMeta
                            label="Status"
                            value={getSubmissionStatus({
                              dueAt: assignment.dueAt,
                              score: ownSubmission?.score,
                              submittedAt: ownSubmission?.submittedAt,
                            })}
                          />
                        </div>
                        {assignment.description ? (
                          <div>
                            <h3 className="text-lg font-semibold">Instructions</h3>
                            <p className="mt-2 whitespace-pre-wrap text-base leading-relaxed">
                              {assignment.description}
                            </p>
                          </div>
                        ) : null}
                        {assignment.attachments.length ? (
                          <div>
                            <h3 className="mb-2 text-base font-semibold">Assignment PDFs</h3>
                            <AttachmentLinks attachments={assignment.attachments} />
                          </div>
                        ) : null}
                        {ownSubmission?.feedback ? (
                          <div className="border-t pt-3 text-base">
                            <h3 className="font-semibold">Feedback</h3>
                            <p className="mt-1 whitespace-pre-wrap">
                              {ownSubmission.feedback}
                            </p>
                          </div>
                        ) : null}
                      </section>
                      <section className="min-w-0 space-y-4 border-t pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-6">
                        <h3 className="text-xl font-semibold">Your submission</h3>
                        {ownSubmission?.attachments.length ? (
                          <div className="space-y-2">
                          <p className="font-medium">Submitted files</p>
                          <AttachmentLinks attachments={ownSubmission.attachments} />
                          </div>
                        ) : null}
                        <SubmissionForm
                          assignment={assignment}
                          draft={drafts[draftKey]}
                          updateDraft={(value) => updateDraft(draftKey, value)}
                          now={now}
                          submission={ownSubmission}
                          policy={policy}
                        />
                      </section>
                    </div>
                  </FormDialog>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

function InstructorAssignmentList({
  assignments,
  classSectionId,
  policy,
}: {
  assignments: AssignmentPanelValue[]
  classSectionId: string
  policy: AssignmentPolicyValue
}) {
  if (!assignments.length) {
    return <EmptyState>No assignments yet.</EmptyState>
  }

  return (
    <div className="grid gap-3">
      {assignments.map((assignment) => {
        const gradedCount = assignment.submissions.filter(
          (submission) => submission.score !== null
        ).length

        return (
          <article className="min-w-0 rounded-xl border bg-white px-4 py-3 text-sm" key={assignment.id}>
            <header className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
              <h2 className="min-w-0 break-words text-base font-semibold">{assignment.title}</h2>
              <span><span className="font-medium">Due: </span>{formatDateTime(assignment.dueAt, assignment.timeZone)}</span>
              <span className="text-muted-foreground">{assignment.pointsPossible ?? "-"} points</span>
              <span>Submissions: {assignment.submissions.length} · Graded: {gradedCount}</span>
              <StatusBadge label={assignment.acceptsLate ? "Late submissions allowed" : "No late submissions"} value={assignment.acceptsLate ? "ACTIVE" : "DRAFT"} />
            </header>
            <div className="mt-2 flex flex-wrap items-start gap-2">
              <FormDialog title={`Edit assignment: ${assignment.title}`} trigger="Edit assignment" variant="outline">
                <AssignmentForm assignment={assignment} classSectionId={classSectionId} defaultAcceptsLate={policy.allowLateSubmissionDefault} />
              </FormDialog>
              <FormDialog title={`Review submissions: ${assignment.title}`} trigger="Review / Grade" variant="outline">
                <SubmissionReview assignment={assignment} latePenalty={policy.latePenaltyPercent} />
              </FormDialog>
              {assignment.attachments.length ? (
                <FormDialog title={`Attachments: ${assignment.title}`} trigger={`Attachments · ${assignment.attachments.length}`} variant="outline">
                  <AssessmentAttachments attachments={assignment.attachments} kind="assignment" ownerId={assignment.id} />
                </FormDialog>
              ) : null}
              <DeleteAssignmentForm assignmentId={assignment.id} />
            </div>
          </article>
        )
      })}
    </div>
  )
}

function AssignmentForm({
  assignment,
  classSectionId,
  defaultAcceptsLate,
}: {
  assignment?: AssignmentPanelValue
  classSectionId: string
  defaultAcceptsLate: boolean
}) {
  const {state, pending, onSubmit} = useActionForm(
    saveAssignment,
    initialAssignmentActionState
  )
  const form = useRef<HTMLFormElement>(null)
  const draft = useFormDraft({ form, scope: `assignment:${classSectionId}:${assignment?.id ?? "new"}`, saved: state.ok })

  return (
    <>
    <form ref={form} onSubmit={onSubmit} className="grid min-w-0 gap-4 rounded-xl border border-slate-300 bg-white p-4 md:grid-cols-2 [&_input:not([type=checkbox])]:border-slate-400 [&_input:not([type=checkbox])]:bg-background [&_textarea]:border-slate-400 [&_textarea]:bg-background">
      <DraftNotice draft={draft} />
      <input name="id" type="hidden" value={assignment?.id ?? ""} />
      <input name="classSectionId" type="hidden" value={classSectionId} />
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Title</span>
        <Input name="title" required defaultValue={assignment?.title ?? ""} />
      <span role="alert" className="text-xs text-red-700">{state.fieldErrors?.title}</span></label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Due at</span>
        <Input
          name="dueAt"
          type="datetime-local"
          defaultValue={dateTimeLocalInTimeZone(assignment?.dueAt, assignment?.timeZone ?? "Asia/Seoul")}
        />
      <span role="alert" className="text-xs text-red-700">{state.fieldErrors?.dueAt}</span></label>
      <label className="grid gap-1 text-sm md:col-span-2">
        <span className="font-medium">Description</span>
        <Textarea
          name="description"
          rows={3}
          defaultValue={assignment?.description ?? ""}
        />
      <span role="alert" className="text-xs text-red-700">{state.fieldErrors?.description}</span></label>
      <label className="grid gap-1 text-sm md:col-span-2">
        <span className="font-medium lms-help-heading">PDF attachment<HelpTooltip>PDF only. Max 20MB.</HelpTooltip></span>
        <Input
          accept="application/pdf,.pdf"
          name="pdfAttachmentFile"
          type="file"
        />
      <span role="alert" className="text-xs text-red-700">{state.fieldErrors?.pdfAttachmentFile}</span></label>
      <section className="rounded-xl border border-blue-200 bg-white p-4 md:col-span-2 dark:border-blue-900 dark:bg-blue-950/30"><h3 className="text-sm font-semibold text-blue-950 dark:text-blue-100">Assignment settings</h3><div className="mt-3 grid gap-4 md:grid-cols-2">      <label className="grid gap-1 text-sm">
        <span className="font-medium">Max score</span>
        <Input
          min="0.01"
          name="pointsPossible"
          required
          step="0.01"
          type="number"
          defaultValue={assignment?.pointsPossible ?? "100"}
        />
      <span role="alert" className="text-xs text-red-700">{state.fieldErrors?.pointsPossible}</span></label>
      <label className="flex items-end gap-2 text-sm">
        <Switch
          name="acceptsLate"
          defaultChecked={assignment?.acceptsLate ?? defaultAcceptsLate}
        />
        Allow late submission
      <span role="alert" className="text-xs text-red-700">{state.fieldErrors?.acceptsLate}</span></label>
</div></section>
      <ActionFeedback closeOnSuccess state={state} />
      <div className="flex items-end justify-end border-t pt-3 md:col-span-2">
        <Button size="sm" type="submit" disabled={pending}>
          {pending ? "Saving..." : assignment ? "Save assignment" : "Create assignment"}
        </Button>
      </div>
    </form>
    {assignment?<section className="mt-4 space-y-3 rounded-xl border border-slate-300 bg-white p-4"><h3 className="text-base font-semibold">Existing attachments</h3><AssessmentAttachments attachments={assignment.attachments} kind="assignment" ownerId={assignment.id}/></section>:null}
    </>
  )
}

function DeleteAssignmentForm({ assignmentId }: { assignmentId: string }) {
  const [state, formAction, pending] = useActionState(
    deleteAssignment,
    initialAssignmentActionState
  )

  return (
    <form action={formAction} className="space-y-1">
      <input name="assignmentId" type="hidden" value={assignmentId} />
      <ActionFeedback state={state} />
      <ConfirmSubmitButton
        confirmMessage="Delete this assignment? Existing submissions may be affected."
        disabled={pending}
      >
        Delete assignment
      </ConfirmSubmitButton>
    </form>
  )
}

function SubmissionForm({
  assignment,
  draft,
  updateDraft,
  now,
  submission,
  policy,
}: {
  assignment: AssignmentPanelValue
  draft?: ResponseDraft
  updateDraft: (draft: ResponseDraft | null) => void
  now: string
  submission?: AssignmentSubmissionValue
  policy: AssignmentPolicyValue
}) {
  const form = useRef<HTMLFormElement>(null)
  const [content, setContent] = useState(draft?.content ?? submission?.content ?? "")
  const [needsFile, setNeedsFile] = useState(draft?.needsFile ?? false)
  const [attachment, setAttachment] = useState<File | null>(null)
  const attachmentInput = useRef<HTMLInputElement>(null)
  const { state, pending, onSubmit, clearFeedback } = useActionForm(
    submitAssignment,
    initialAssignmentActionState,
    {
      failureMessage: "Submission could not be confirmed. Your response is still here. Check the submission status before trying again.",
      onSuccess() {
        updateDraft(null)
        setAttachment(null)
        if (attachmentInput.current) attachmentInput.current.value = ""
      },
    }
  )
  const blocked = submissionBlockReason(assignment, policy, Boolean(submission?.submittedAt), new Date(now))
  const dirty = !state.ok && (content !== (submission?.content ?? "") || !!attachment || needsFile)
  const fileCheck = attachment && validateAssignmentAttachment(attachment)
  const fileError = attachment?.size === 0 ? "Choose a file that is not empty." : fileCheck && !fileCheck.ok ? fileCheck.message : null

  useEffect(() => {
    const element = form.current
    if (!element || (!pending && !dirty && !draft)) return
    function onClose(event: Event) {
      if (pending) {
        event.preventDefault()
        return
      }
      if (!dirty) {
        updateDraft(null)
        return
      }
      const message = "Close without submitting? Your text will stay here until you leave this page." +
        (attachment || needsFile ? " You will need to choose your file again." : "")
      if (!window.confirm(message)) {
        event.preventDefault()
        return
      }
      updateDraft({ content, needsFile: !!attachment || needsFile })
    }
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ""
    }
    element.addEventListener("lms-confirm-leave", onClose)
    if (dirty || pending) window.addEventListener("beforeunload", warnBeforeUnload)
    return () => {
      element.removeEventListener("lms-confirm-leave", onClose)
      window.removeEventListener("beforeunload", warnBeforeUnload)
    }
  }, [attachment, content, dirty, draft, needsFile, pending, updateDraft])

  return (
    <form ref={form} method="post" onSubmit={(event) => {
      event.preventDefault()
      if (pending || state.ok || needsFile || fileError || blocked) return
      const confirmation = [
        `${submission ? "Resubmit" : "Submit"} “${assignment.title}” for grading?`,
        attachment && `File: ${attachment.name}`,
        submission?.attachments.length && (attachment
          ? "This file will replace your previously submitted files."
          : "Your previously submitted files will be kept."),
        submission && "Resubmitting clears the previous score and feedback.",
        !policy.allowResubmissionBeforeDue && "You can submit only once.",
      ].filter(Boolean).join("\n")
      if (!window.confirm(confirmation)) return
      void onSubmit(event)
    }} onChange={clearFeedback} className="min-w-0 space-y-4 pb-[env(safe-area-inset-bottom)]">
      <input name="assignmentId" type="hidden" value={assignment.id} />
      {draft && dirty ? (
        <p role="status" className="text-sm">
          Response restored on this page. These changes have not been submitted.
        </p>
      ) : null}
      <label className="grid min-w-0 gap-2 text-base">
        <span className="font-medium">Text response (required, even with a file)</span>
        <Textarea
          name="content"
          required
          readOnly={pending}
          rows={6}
          className="min-h-36 scroll-my-24 text-base md:text-base"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          disabled={Boolean(blocked)}
        />
      </label>
      <label className="grid min-w-0 gap-2 text-base">
        <span className="font-medium lms-help-heading">Attachment (optional, up to 20 MB)<HelpTooltip>Allowed: PDF, Office files, text, images, CSV, ZIP.
        Executable/script files are blocked.</HelpTooltip></span>
        <Input
          name="attachmentFile"
          ref={attachmentInput}
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null
            setAttachment(file)
            if (file) setNeedsFile(false)
          }}
          type="file"
          className="min-h-11 min-w-0 scroll-my-24"
          required={needsFile}
          disabled={pending || Boolean(blocked)}
        />
      </label>
      {needsFile ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          Choose your file again. Files cannot be restored.
          <Button type="button" variant="outline" size="sm" onClick={() => setNeedsFile(false)}>
            Continue without a new file
          </Button>
        </p>
      ) : null}
      {fileError ? <p role="alert" className="text-sm text-destructive">{fileError}</p> : null}
      {attachment ? (
        <p className="flex flex-wrap items-center gap-2 break-all text-xs">Selected: {attachment.name}
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => {
            clearFeedback()
            setAttachment(null)
            if (attachmentInput.current) attachmentInput.current.value = ""
          }}>Clear selection</Button>
        </p>
      ) : null}
      {submission?.submittedAt ? (
        <p className="text-sm text-muted-foreground">
          Last submitted: {formatDateTime(submission.submittedAt, assignment.timeZone)}
        </p>
      ) : null}
      {blocked ? (
        <p
          className="text-sm text-destructive"
          role="status"
        >
          {blocked}
        </p>
      ) : null}
      {!blocked && !state.ok && (!submission || dirty) ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <strong>{submission ? "Changes not submitted." : "Not submitted."}</strong> Your text stays on this page until you leave or refresh.
        </p>
      ) : null}
      <ActionFeedback state={state} />
      <Button size="lg" className="w-full scroll-my-24" type="submit" disabled={pending || state.ok || needsFile || Boolean(fileError || blocked)}>
        {pending ? "Submitting..." : state.ok ? "Submitted" : submission ? "Resubmit assignment" : "Submit assignment"}
      </Button>
    </form>
  )
}

function SubmissionReview({ assignment, latePenalty }: { assignment: AssignmentPanelValue; latePenalty: number }) {
  if (!assignment.submissions.length) {
    return <EmptyState>No submissions yet.</EmptyState>
  }

  return (
    <div className="grid gap-4">
      {assignment.submissions.map((submission) => {
        const status = getSubmissionStatus({
          dueAt: assignment.dueAt,
          score: submission.score,
          submittedAt: submission.submittedAt,
        })

        return (
          <article
            className="min-w-0 border-b bg-white py-4 wrap-anywhere last:border-0"
            key={submission.id}
          >
            <div className="grid min-w-0 items-start gap-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {submission.studentName}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {submission.studentEmail ?? "-"}
                    </p>
                  </div>
                  <StatusBadge
                    label={status}
                    value={status.toUpperCase().replaceAll(" ", "_")}
                  />
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-2 border-b pb-4">
                  <SubmissionMeta
                    label="Submitted"
                    value={formatDateTime(submission.submittedAt, assignment.timeZone)}
                  />
                  <SubmissionMeta
                    label="Score"
                    value={
                      submission.score
                        ? `${submission.score}/${assignment.pointsPossible ?? "-"}`
                        : "-"
                    }
                  />
                  <SubmissionMeta
                    label="Graded"
                    value={formatDateTime(submission.gradedAt, assignment.timeZone)}
                  />
                </div>
                <div>
                  <div className="text-base font-semibold">
                    Response
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-base leading-relaxed">
                    {submission.content?.trim() || "No text response."}
                  </p>
                </div>
                <div>
                  <div className="text-base font-semibold">
                    Attachment
                  </div>
                  <div className="mt-2">
                    {submission.attachments.length ? (
                      <AttachmentLinks attachments={submission.attachments} />
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        No attachment.
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="min-w-0 border-t pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
                <div className="mb-3 text-lg font-semibold">
                  Grade submission
                </div>
                <GradeForm key={submission.submittedAt} assignment={assignment} submission={submission} latePenalty={latePenalty} />
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}

function SubmissionMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-sm text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 font-medium">{value}</div>
    </div>
  )
}

function AttachmentLinks({
  attachments,
  removable = false,
}: {
  attachments: { id: string; name: string }[]
  removable?: boolean
}) {
  return (
    <div className="space-y-1">
      {attachments.map((attachment) => (
        <div className="flex flex-wrap items-center gap-2" key={attachment.id}>
          <a
            className="flex min-h-11 min-w-0 flex-[1_1_10rem] items-center wrap-anywhere text-primary underline underline-offset-4"
            download
            aria-label={`Download ${attachment.name}`}
            href={`/api/files/${attachment.id}/download`}
            title={attachment.name}
          >
            {attachment.name}
          </a>
          {attachment.name.toLowerCase().endsWith(".pdf") ? (
            <Button asChild variant="outline" size="lg">
              <a href={`/api/files/${attachment.id}/download?disposition=inline`} target="_blank" rel="noopener noreferrer"
                aria-label={`View PDF: ${attachment.name}`}>View PDF</a>
            </Button>
          ) : null}
          {removable ? (
            <RemoveAssignmentAttachmentForm fileAssetId={attachment.id} />
          ) : null}
        </div>
      ))}
    </div>
  )
}

function RemoveAssignmentAttachmentForm({ fileAssetId }: { fileAssetId: string }) {
  const [state, formAction, pending] = useActionState(
    removeAssignmentAttachment,
    initialAssignmentActionState
  )

  return (
    <form action={formAction} className="inline-flex items-center gap-2">
      <input name="fileAssetId" type="hidden" value={fileAssetId} />
      <ActionFeedback state={state} />
      <ConfirmSubmitButton
        confirmMessage="Remove this PDF attachment from the assignment?"
        disabled={pending}
      >
        Remove PDF
      </ConfirmSubmitButton>
    </form>
  )
}

function GradeForm({
  assignment,
  submission,
  latePenalty,
}: {
  assignment: AssignmentPanelValue
  submission: AssignmentSubmissionValue
  latePenalty: number
}) {
  const { state, pending, onSubmit, clearFeedback } = useActionForm(
    gradeSubmission,
    initialAssignmentActionState,
    { failureMessage: "The grade could not be confirmed. Your score and feedback are still here. Check the recorded grade before trying again." }
  )

  const late = assignment.dueAt && submission.submittedAt && new Date(submission.submittedAt) > new Date(assignment.dueAt)
  return (
    <form key={submission.gradedAt} method="post" onSubmit={onSubmit} onChange={clearFeedback} className="min-w-0 space-y-2">
      <input name="submissionId" type="hidden" value={submission.id} />
      <input name="submittedAt" type="hidden" value={submission.submittedAt ?? ""} />
      <label className="grid gap-2 text-base font-medium">
        Score{assignment.pointsPossible ? ` out of ${assignment.pointsPossible}` : ""}
        <Input
          aria-label="Score"
          className="min-h-11 scroll-my-24 text-base md:text-base"
          max={assignment.pointsPossible ?? undefined}
          min="0"
          name="score"
          placeholder="Score"
          step="0.01"
          type="number"
          required
          readOnly={pending}
          defaultValue={submission.score ?? ""}
        />
      </label>
      <label className="grid gap-2 text-base font-medium">
        Feedback
        <Textarea
          aria-label="Feedback"
          className="min-h-28 scroll-my-24 text-base font-normal md:text-base"
          readOnly={pending}
          name="feedback"
          placeholder="Feedback"
          rows={4}
          defaultValue={submission.feedback ?? ""}
        />
      </label>
      {late && latePenalty > 0 ? <label className="flex items-center gap-2 text-sm">
        <Switch name="applyLatePenalty" disabled={pending} defaultChecked={!submission.gradedAt} />
        Apply {latePenalty}% late penalty to the entered score
      </label> : null}
      <p className="text-sm text-muted-foreground">This saves the assignment score. Review and publish final grades in Grades.</p>
      <ActionFeedback state={state} />
      <Button size="lg" type="submit" className="w-full scroll-my-24" disabled={pending}>
        {pending ? "Saving..." : "Save grade and feedback"}
      </Button>
    </form>
  )
}

function formatDateTime(value: string | null | undefined, timeZone = "Asia/Seoul") {
  return formatDateTimeInTimeZone(value?new Date(value):null,timeZone)
}
