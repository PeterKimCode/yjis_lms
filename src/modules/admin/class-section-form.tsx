"use client"

import { useState } from "react"
import { useFormStatus } from "react-dom"
import { DeliveryMode } from "@prisma/client"

import { Button } from "@/components/ui/button"
import { saveClassSection } from "@/modules/admin/actions"
import {
  Field,
  FormCard,
} from "@/modules/admin/components"

type SelectOption = {
  id: string
  label: string
}

type ScopedOption = SelectOption & {
  organizationId: string
  campusId?: string | null
}

type CourseOption = SelectOption & {
  campusId: string | null
  code: string | null
  defaultDeliveryMode: DeliveryMode
  organizationId: string
  title: string
}

type ClassSectionFormValue = {
  academicYearId?: string | null
  campusId?: string | null
  capacity?: number | null
  courseId?: string | null
  deliveryMode?: DeliveryMode | null
  gradeLevelId?: string | null
  homeroomId?: string | null
  id?: string | null
  name?: string | null
  organizationId?: string | null
  sectionCode?: string | null
  termId?: string | null
}

export function ClassSectionClientForm({
  academicYearOptions,
  campusOptions,
  courseOptions,
  gradeLevelOptions,
  homeroomOptions,
  organizationOptions,
  section,
  termOptions,
}: {
  academicYearOptions: ScopedOption[]
  campusOptions: ScopedOption[]
  courseOptions: CourseOption[]
  gradeLevelOptions: (ScopedOption & { academicYearId: string | null })[]
  homeroomOptions: (ScopedOption & { academicYearId: string })[]
  organizationOptions: (SelectOption & { allowSchoolWide: boolean })[]
  section?: ClassSectionFormValue
  termOptions: (ScopedOption & { academicYearId: string })[]
}) {
  const initialCourse = courseOptions.find((course) => course.id === section?.courseId)
  const [organizationId, setOrganizationId] = useState(
    section?.organizationId ??
      initialCourse?.organizationId ??
      organizationOptions[0]?.id ??
      ""
  )
  const [campusChoice, setCampusChoice] = useState(
    section?.id ? section.campusId ?? "" : initialCourse?.campusId ?? ""
  )
  const [yearChoice, setYearChoice] = useState(section?.academicYearId ?? "")
  const [termId, setTermId] = useState(section?.termId ?? "")
  const [gradeId, setGradeId] = useState(section?.gradeLevelId ?? "")
  const [homeroomId, setHomeroomId] = useState(section?.homeroomId ?? "")
  const [courseId, setCourseId] = useState(section?.courseId ?? "")
  const [deliveryMode, setDeliveryMode] = useState(
    section?.deliveryMode ?? initialCourse?.defaultDeliveryMode ?? DeliveryMode.OFFLINE
  )
  const [name, setName] = useState(section?.name ?? initialCourse?.title ?? "")
  const [sectionCode, setSectionCode] = useState(
    section?.id ? section.sectionCode ?? "" : initialCourse?.code ?? ""
  )
  const scopedCampusOptions = campusOptions.filter(option => option.organizationId === organizationId)
  const allowSchoolWide = organizationOptions.find(item => item.id === organizationId)?.allowSchoolWide
  const campusId = !allowSchoolWide && scopedCampusOptions.length === 1 ? scopedCampusOptions[0].id : campusChoice
  const inScope = (item: ScopedOption) => item.organizationId === organizationId &&
    (!item.campusId || item.campusId === campusId)
  const scopedCourseOptions = courseOptions.filter(inScope)
  const scopedAcademicYearOptions = academicYearOptions.filter(inScope)
  const academicYearId = yearChoice || (scopedAcademicYearOptions.length === 1 ? scopedAcademicYearOptions[0].id : "")
  const inYear = (item: ScopedOption & { academicYearId: string | null }) =>
    inScope(item) && (item.academicYearId === null || item.academicYearId === academicYearId)
  const scopedTermOptions = termOptions.filter(inYear)
  const scopedGradeLevelOptions = gradeLevelOptions.filter(inYear)
  const scopedHomeroomOptions = homeroomOptions.filter(inYear)

  // Keep linked IDs until the user explicitly resolves a stale or out-of-scope choice.
  // A browser otherwise selects the first available option and silently clears data.
  const invalid = (id: string, options: SelectOption[]) => Boolean(id && !options.some(item => item.id === id))
  const badYear = invalid(academicYearId, scopedAcademicYearOptions)
  const badTerm = invalid(termId, scopedTermOptions)
  const badGrade = invalid(gradeId, scopedGradeLevelOptions)
  const badHomeroom = invalid(homeroomId, scopedHomeroomOptions)
  const badSubject = invalid(courseId, scopedCourseOptions)
  const blocked = badYear || badTerm || badGrade || badHomeroom || badSubject

  function handleOrganizationChange(value: string) {
    setOrganizationId(value)
    setCampusChoice("")
  }

  function handleCourseChange(nextCourseId: string) {
    setCourseId(nextCourseId)
    const course = courseOptions.find((item) => item.id === nextCourseId)
    if (!course) return

    setDeliveryMode(course.defaultDeliveryMode)
    setName(course.title)
    setSectionCode(course.code ?? "")
  }

  return (
    <FormCard title={section?.id ? "Edit class" : "Class details"}>
      <form
        action={saveClassSection}
        onSubmit={event => { if (blocked) event.preventDefault() }}
        className="space-y-3 [&_select]:h-11 [&_input]:h-11 [&_input]:min-w-0 [&_select]:min-w-0"
      >
        <input name="id" type="hidden" value={section?.id ?? ""} />
        {blocked && <p role="alert" id="class-scope-warning" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          {badTerm && "The selected term does not match this school, campus or academic year. "}
          {(badGrade || badHomeroom) && "Check that the grade level and homeroom match this school, campus and academic year. "}
          Choose a valid value for each field marked “Check” before saving. Choose None to clear an optional field.
        </p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="grid min-w-0 gap-1 text-sm">
            <span className="font-medium">Organization</span>
            <select
              className="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
              name="organizationId"
              onChange={(event) => handleOrganizationChange(event.target.value)}
              required
              value={organizationId}
            >
              {organizationOptions.map((option) => (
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
              {scopedCampusOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <ClassChoice
            label="Academic year"
            name="academicYearId"
            options={scopedAcademicYearOptions}
            value={academicYearId}
            onChange={setYearChoice}
            invalid={badYear}
            required={scopedAcademicYearOptions.length > 0}
            empty={scopedAcademicYearOptions.length ? "Choose academic year" : "Use default academic year"}
          />
          <ClassChoice
            label="Term"
            name="termId"
            options={scopedTermOptions}
            value={termId}
            onChange={setTermId}
            invalid={badTerm}
          />
        </div>

        <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <ClassChoice
            label="Subject"
            name="courseId"
            options={scopedCourseOptions}
            value={courseId}
            onChange={handleCourseChange}
            invalid={badSubject}
            empty="Select a subject"
            required
          />
          <ClassChoice
            label="Grade level"
            name="gradeLevelId"
            options={scopedGradeLevelOptions}
            value={gradeId}
            onChange={setGradeId}
            invalid={badGrade}
          />
          <ClassChoice
            label="Homeroom"
            name="homeroomId"
            options={scopedHomeroomOptions}
            value={homeroomId}
            onChange={setHomeroomId}
            invalid={badHomeroom}
          />
          <label className="grid min-w-0 gap-1 text-sm">
            <span className="font-medium">Title</span>
            <input
              className="h-8 rounded-lg border border-input bg-background px-3 text-sm"
              name="name"
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
          </label>
        </div>

        <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="grid min-w-0 gap-1 text-sm">
            <span className="font-medium">Section code</span>
            <input
              className="h-8 rounded-lg border border-input bg-background px-3 text-sm"
              name="sectionCode"
              onChange={(event) => setSectionCode(event.target.value)}
              value={sectionCode}
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Delivery mode</span>
            <select
              className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              name="deliveryMode"
              onChange={(event) => setDeliveryMode(event.target.value as DeliveryMode)}
              value={deliveryMode}
            >
              {Object.values(DeliveryMode).map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Capacity (max students)"
            name="capacity"
            type="number"
            defaultValue={section?.capacity}
            placeholder="Example: 24"
          />
          <div className="flex items-end">
            <SaveClassButton blocked={blocked} />
          </div>
        </div>
      </form>
    </FormCard>
  )
}

function ClassChoice({
  label, name, options, value, onChange, invalid, empty = "None", required = false,
}: {
  label: string
  name: string
  options: SelectOption[]
  value: string
  onChange: (id: string) => void
  invalid: boolean
  empty?: string | null
  required?: boolean
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <select className="rounded-lg border border-input bg-background px-2 text-sm aria-invalid:border-red-700"
        name={name} value={value} onChange={event => onChange(event.target.value)} required={required}
        aria-invalid={invalid} aria-describedby={invalid ? "class-scope-warning" : undefined}>
        {invalid && <option value={value} disabled>Check {label.toLowerCase()}</option>}
        {empty && <option value="" disabled={required}>{empty}</option>}
        {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>
  )
}

function SaveClassButton({ blocked }: { blocked: boolean }) {
  const { pending } = useFormStatus()
  return <Button type="submit" disabled={pending || blocked}>{pending ? "Saving…" : "Save"}</Button>
}
