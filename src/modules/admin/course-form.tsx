"use client"

import { DeliveryMode } from "@prisma/client"
import { startTransition, useActionState, useMemo, useState } from "react"

import { ActionFeedback } from "@/components/action-feedback"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { saveCourseWithState } from "@/modules/admin/actions"
import { Field } from "@/modules/admin/components"
import { initialAdminFormState } from "@/modules/admin/form-state"

type Option = { id: string; label: string }
type ScopedOption = Option & {
  organizationId: string
  campusId?: string | null
}

export type CourseFormData = {
  organizationOptions: (Option & { allowSchoolWide?: boolean })[]
  campusOptions: ScopedOption[]
  departmentOptions: ScopedOption[]
}

export type CourseFormValue = {
  id: string
  organizationId: string
  campusId: string | null
  departmentId: string | null
  code: string | null
  title: string
  description: string | null
  credits: string
  defaultDeliveryMode: DeliveryMode
}

export function CourseForm({
  data,
  course,
  initialOrganizationId,
}: {
  data: CourseFormData
  course?: CourseFormValue
  initialOrganizationId?: string
}) {
  const [state, formAction, pending] = useActionState(
    saveCourseWithState,
    initialAdminFormState
  )
  const [organizationId, setOrganizationId] = useState(
    course?.organizationId ?? initialOrganizationId ?? data.organizationOptions[0]?.id ?? ""
  )
  const allowSchoolWide = data.organizationOptions.find(item => item.id === organizationId)?.allowSchoolWide !== false

  const campusOptions = useMemo(
    () =>
      data.campusOptions.filter(
        (option) => option.organizationId === organizationId
      ),
    [data.campusOptions, organizationId]
  )
  const [campusChoice, setCampusChoice] = useState(course?.campusId ?? "")
  const [departmentId, setDepartmentId] = useState(course?.departmentId ?? "")
  const campusId = !allowSchoolWide && campusOptions.length === 1 ? campusOptions[0].id : campusChoice
  const departmentOptions = useMemo(
    () =>
      data.departmentOptions.filter(
        (option) =>
          option.organizationId === organizationId &&
          (!option.campusId || option.campusId === campusId)
      ),
    [campusId, data.departmentOptions, organizationId]
  )
  const invalidDepartment = Boolean(departmentId && !departmentOptions.some(item => item.id === departmentId))
  function handleOrganizationChange(value: string) {
    setOrganizationId(value)
    setCampusChoice("")
  }

  return (
    <form action={formAction} onSubmit={event => {
      // Keep uncontrolled values in place if the action returns a validation error.
      event.preventDefault()
      if (pending || invalidDepartment) return
      const values = new FormData(event.currentTarget)
      startTransition(() => formAction(values))
    }} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 [&_select]:h-11 [&_input]:h-11">
      <input name="id" type="hidden" value={course?.id ?? ""} />
      <div className="col-span-full empty:hidden">
        <ActionFeedback state={state} />
      </div>
      {invalidDepartment && <p id="department-warning" role="alert" className="col-span-full rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
        This department does not match the selected school or campus. Choose a department or select None to clear it.
      </p>}
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">Organization</span>
        <select
          className="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
          name="organizationId"
          onChange={(event) => handleOrganizationChange(event.target.value)}
          required
          value={organizationId}
        >
          {data.organizationOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">Campus</span>
        <select
          className="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
          name="campusId"
          onChange={(event) => setCampusChoice(event.target.value)}
          required={!allowSchoolWide}
          value={campusId}
        >
          <option value="" disabled={!allowSchoolWide}>{allowSchoolWide ? "Organization-wide" : "Choose campus"}</option>
          {campusOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">Department</span>
        <select
          className="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
          name="departmentId"
          value={departmentId}
          onChange={event => setDepartmentId(event.target.value)}
          aria-invalid={invalidDepartment}
          aria-describedby={invalidDepartment ? "department-warning" : undefined}
        >
          {invalidDepartment && <option value={departmentId} disabled>Check department</option>}
          <option value="">None</option>
          {departmentOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <Field label="Code" name="code" defaultValue={course?.code} />
      <Field label="Subject name" name="title" defaultValue={course?.title} required />
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">Credits</span>
        <Input name="credits" type="number" step="0.01" defaultValue={course?.credits ?? ""} />
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        <span className="font-medium">Default delivery</span>
        <select
          className="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
          name="defaultDeliveryMode"
          defaultValue={course?.defaultDeliveryMode ?? DeliveryMode.OFFLINE}
        >
          {Object.values(DeliveryMode).map((mode) => (
            <option key={mode} value={mode}>
              {mode}
            </option>
          ))}
        </select>
      </label>
      <Field
        label="Description"
        name="description"
        defaultValue={course?.description}
      />
      <div className="col-span-full flex justify-end">
        <Button type="submit" disabled={pending || invalidDepartment}>{pending ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  )
}
