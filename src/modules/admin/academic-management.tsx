import { EnrollmentStatus } from "@prisma/client"

import { Button } from "@/components/ui/button"
import { HelpTooltip } from "@/components/help-tooltip"
import {
  assignClassSectionInstructor,
  assignStudentToHomeroom,
  enrollHomeroomInClassSection,
  removeClassSectionInstructor,
  removeEnrollment,
  removeStudentFromHomeroom,
  saveEnrollment,
  saveHomeroom,
} from "@/modules/admin/actions"
import { ClassSectionClientForm } from "@/modules/admin/class-section-form"
import { datesInYear } from "@/modules/admin/calendar-writes"
import { ConfirmRemoval } from "@/modules/admin/delete-button"
import { SearchableSelect } from "@/modules/admin/searchable-select"
import { CampusEnrollmentDialog } from "@/modules/admin/campus-enrollment-dialog"
import {
  AdminSelect,
  DataTable,
  Field,
  FormCard,
  SubmitButton,
  TableCell,
  TableRow,
} from "@/modules/admin/components"
import { getAcademicSetupOptions } from "@/modules/admin/data"
import { canAccessAdminScope } from "@/modules/admin/scope-rules"
import { canReview } from "@/modules/catalog/rules"

export type AdminData = Awaited<ReturnType<typeof getAcademicSetupOptions>>
export type ClassSection = AdminData["classSections"][number]
export type Homeroom = AdminData["homerooms"][number]

export function ClassSectionForm({
  data,
  section,
  initialOrganizationId,
  initialCourseId,
}: {
  data: AdminData
  section?: ClassSection
  initialOrganizationId?: string
  initialCourseId?: string
}) {
  const years = new Map(data.academicYears.map(year => [year.id, year]))
  const terms = new Map<string, NonNullable<ClassSection["term"]>>(data.terms.map(term => [term.id, term]))
  const departmentNames = new Map(data.departments.map(department => [department.id, department.name]))
  if (section?.term) terms.set(section.term.id, section.term)
  const sectionValue = section
    ? {
        academicYearId: section.academicYearId,
        campusId: section.campusId,
        capacity: section.capacity,
        courseId: section.courseId,
        deliveryMode: section.deliveryMode,
        gradeLevelId: section.gradeLevelId,
        homeroomId: section.homeroomId,
        id: section.id,
        name: section.name,
        organizationId: section.organizationId,
        sectionCode: section.sectionCode,
        termId: section.termId,
      }
    : { organizationId: initialOrganizationId, courseId: initialCourseId }

  return (
    <ClassSectionClientForm
      academicYearOptions={data.academicYearOptions}
      campusOptions={data.campuses.map((campus) => ({
        id: campus.id,
        label: `${campus.name} (${campus.organization.name})`,
        organizationId: campus.organizationId,
      }))}
      courseOptions={data.courses.map((course) => ({
        campusId: course.campusId,
        code: course.code,
        defaultDeliveryMode: course.defaultDeliveryMode,
        id: course.id,
        label: [
          `${course.title}${course.code ? ` (${course.code})` : ""}`,
          course.departmentId && departmentNames.get(course.departmentId),
          course.campus?.name ?? "Organization-wide",
        ].filter(Boolean).join(" · "),
        organizationId: course.organizationId,
        title: course.title,
      }))}
      gradeLevelOptions={data.gradeLevelOptions}
      homeroomOptions={data.homeroomOptions}
      organizationOptions={data.organizationOptions.map(option => ({
        ...option,
        allowSchoolWide: canAccessAdminScope(data.user.roleAssignments, { organizationId: option.id, campusId: null }),
      }))}
      section={sectionValue}
      termOptions={data.termOptions.flatMap(option => {
        const term = terms.get(option.id)
        const year = term && years.get(term.academicYearId)
        return term && year && datesInYear(term, year)
          ? [{ ...option, academicYearId: term.academicYearId }] : []
      })}
    />
  )
}

export function InstructorManagement({
  data,
  section,
}: {
  data: AdminData
  section: ClassSection
}) {
  const instructorOptions = data.instructorOptions

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
      <FormCard title="Assigned instructors">
        <DataTable
          empty="No instructors assigned."
          headers={["Name", "Email", "Role", "Action"]}
          minWidth="min-w-[640px]"
          rows={section.instructors.map((assignment) => (
            <TableRow key={assignment.id}>
              <TableCell className="font-medium">
                {assignment.instructor.name}
              </TableCell>
              <TableCell>{assignment.instructor.email ?? "-"}</TableCell>
              <TableCell className="whitespace-nowrap">
                {assignment.roleLabel ??
                  (assignment.isPrimary ? "PRIMARY" : "ASSISTANT")}
              </TableCell>
              <TableCell>
                <form action={removeClassSectionInstructor}>
                  <input
                    name="assignmentId"
                    type="hidden"
                    value={assignment.id}
                  />
                  <Button size="sm" type="submit" variant="outline">
                    Remove
                  </Button>
                </form>
              </TableCell>
            </TableRow>
          ))}
        />
      </FormCard>
      <FormCard title="Assign instructor">
        <form
          action={assignClassSectionInstructor}
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1"
        >
          <input name="classSectionId" type="hidden" value={section.id} />
          <SearchableSelect
            label="Instructor"
            name="instructorId"
            options={instructorOptions}
            required
            searchPlaceholder="Search instructors by name or email..."
          />
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Role</span>
            <select
              className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              name="roleLabel"
              defaultValue="PRIMARY"
            >
              {["PRIMARY", "ASSISTANT", "TA"].map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={!instructorOptions.length}>Assign</Button>
        </form>
      </FormCard>
    </div>
  )
}

export function EnrollmentManagement({
  data,
  section,
  listQuery,
}: {
  data: AdminData
  section: ClassSection
  listQuery: string
}) {
  const studentOptions = data.studentOptions
  const listFilters = <input type="hidden" name="listQuery" value={listQuery} />

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
      <FormCard title="Enrolled students">
        <DataTable
          empty="No students enrolled."
          headers={["Student", "Email", "Grade", "Homeroom", "Status", "Action"]}
          minWidth="min-w-[860px]"
          rows={section.enrollments.map((enrollment) => {
            const external = enrollment.student.organizationId !== section.organizationId
            const home = enrollment.student.studentProfile
            const hideHomeDetails = !data.isSuperAdmin && (external || (home && !canAccessAdminScope(data.user.roleAssignments, home)))
            const canManage = !hideHomeDetails || (external && canReview(data.user.roleAssignments, section) &&
              section.enrollmentRequests.some(item => item.studentId === enrollment.studentId && item.reviewedAt && item.reviewedAt >= enrollment.enrolledAt))
            const canUpdate = canManage && (!external || enrollment.status === EnrollmentStatus.ENROLLED)
            return (
              <TableRow key={enrollment.id}>
                <TableCell className="font-medium">
                  {enrollment.student.name}
                </TableCell>
                <TableCell>{hideHomeDetails ? (external ? "External student" : "Other campus") : enrollment.student.email ?? "-"}</TableCell>
                <TableCell>
                  {hideHomeDetails ? "-" : enrollment.student.studentProfile?.currentGradeLevel?.name ??
                    "-"}
                </TableCell>
                <TableCell>
                  {hideHomeDetails ? "-" : enrollment.student.studentProfile?.homeroom?.name ?? "-"}
                </TableCell>
                <TableCell>
                  {canUpdate ? <form action={saveEnrollment} className="flex flex-wrap gap-2">
                    {listFilters}
                    <input name="enrollmentId" type="hidden" value={enrollment.id} />
                    <input
                      name="classSectionId"
                      type="hidden"
                      value={section.id}
                    />
                    <input
                      name="studentId"
                      type="hidden"
                      value={enrollment.studentId}
                    />
                    <select
                      aria-label={`Enrollment status for ${enrollment.student.name}`}
                      className="h-9 max-w-full rounded-lg border border-input bg-background px-2 text-sm"
                      name="status"
                      defaultValue={external ? "" : enrollment.status}
                      required
                    >
                      {Object.values(EnrollmentStatus).map((status) => (
                        <option key={status} value={external && status === EnrollmentStatus.ENROLLED ? "" : status}>
                          {status}
                        </option>
                      ))}
                    </select>
                    <Button size="sm" type="submit" variant="outline">
                      Update
                    </Button>
                  </form> : <span>{enrollment.status}</span>}
                </TableCell>
                <TableCell>
                  {canManage && <ConfirmRemoval
                    action={removeEnrollment}
                    fields={{ enrollmentId: enrollment.id }}
                    label="Remove record"
                    title="Delete enrollment record?"
                    message={`${enrollment.student.name} · ${section.name}`}
                    warning={canUpdate
                      ? "This permanently removes the enrollment. To keep the record, cancel and update the status to WITHDRAWN or DROPPED."
                      : "This permanently removes the enrollment record, including its status."}
                    confirmLabel="Delete enrollment record"
                    pendingLabel="Removing..."
                  />}
                </TableCell>
              </TableRow>
            )
          })}
        />
      </FormCard>
      <div className="space-y-4">
        <FormCard title="Enroll student" help={
          <HelpTooltip label="Student eligibility">
            {data.isSuperAdmin ? "To review a campus change or visiting student, choose Other campuses & schools. " :
              "Check the school and campus. Ask a Super Admin to review students outside this list. "}
            Use the existing enrollment to change status, or Enrollment requests for a pending application.
          </HelpTooltip>
        }>
          <p className="mb-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {section.organization.name} · {section.campus?.name ?? "All campuses"}
          </p>
          {data.isSuperAdmin && <div className="mb-3">
            <CampusEnrollmentDialog section={{
              id: section.id, name: section.name, organizationId: section.organizationId,
              organizationName: section.organization.name, campusId: section.campusId,
              campusName: section.campus?.name ?? "Organization-wide",
            }} />
          </div>}
          {studentOptions.length ? <form action={saveEnrollment} className="grid gap-3">
            {listFilters}
            <input name="classSectionId" type="hidden" value={section.id} />
            <SearchableSelect
              label="Student"
              name="studentId"
              options={studentOptions}
              required
              searchPlaceholder="Search students by name, email, or homeroom..."
            />
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Status</span>
              <select
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
                name="status"
                defaultValue={EnrollmentStatus.ENROLLED}
              >
                {Object.values(EnrollmentStatus).map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
            <SubmitButton label="Enroll" />
          </form> : <p className="text-sm">No available students. Check existing records or pending enrollment requests.</p>}
        </FormCard>
        <FormCard title="Bulk enroll homeroom">
          {data.homeroomOptions.length ? <form action={enrollHomeroomInClassSection} className="grid gap-3">
            {listFilters}
            <input name="classSectionId" type="hidden" value={section.id} />
            <AdminSelect
              includeEmpty={false}
              label="Homeroom"
              name="homeroomId"
              options={data.homeroomOptions}
              required
            />
            <SubmitButton label="Enroll all" />
          </form> : <p className="text-sm">No homerooms for this school and campus.</p>}
        </FormCard>
      </div>
    </div>
  )
}

export function HomeroomForm({
  data,
  homeroom,
}: {
  data: AdminData
  homeroom?: Homeroom
}) {
  return (
    <FormCard title={homeroom ? "Edit homeroom" : "Create homeroom"}>
      <form
        action={saveHomeroom}
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <input name="id" type="hidden" value={homeroom?.id ?? ""} />
        <AdminSelect
          includeEmpty={false}
          label="Organization"
          name="organizationId"
          options={data.organizationOptions}
          defaultValue={homeroom?.organizationId}
          required
        />
        <AdminSelect
          label="Campus"
          name="campusId"
          options={data.campusOptions}
          defaultValue={homeroom?.campusId}
        />
        <AdminSelect
          includeEmpty={false}
          label="Academic year"
          name="academicYearId"
          options={data.academicYearOptions}
          defaultValue={homeroom?.academicYearId}
          required
        />
        <AdminSelect
          label="Grade level"
          name="gradeLevelId"
          options={data.gradeLevelOptions}
          defaultValue={homeroom?.gradeLevelId}
        />
        <AdminSelect
          label="Teacher"
          name="teacherId"
          options={data.instructorOptions}
          defaultValue={homeroom?.teacherId}
        />
        <Field label="Name" name="name" defaultValue={homeroom?.name} required />
        <div className="flex items-end">
          <SubmitButton />
        </div>
      </form>
    </FormCard>
  )
}

export function HomeroomStudentManagement({
  data,
  homeroom,
}: {
  data: AdminData
  homeroom: Homeroom
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
      <FormCard title="Assigned students">
        <DataTable
          empty="No students assigned."
          headers={["Student", "Email", "Grade", "Action"]}
          minWidth="min-w-[680px]"
          rows={homeroom.studentProfiles.map((profile) => (
            <TableRow key={profile.id}>
              <TableCell className="font-medium">{profile.user.name}</TableCell>
              <TableCell>{profile.user.email ?? "-"}</TableCell>
              <TableCell>{homeroom.gradeLevel?.name ?? "-"}</TableCell>
              <TableCell>
                <form action={removeStudentFromHomeroom}>
                  <input name="studentId" type="hidden" value={profile.userId} />
                  <input name="homeroomId" type="hidden" value={homeroom.id} />
                  <Button size="sm" type="submit" variant="outline">
                    Remove
                  </Button>
                </form>
              </TableCell>
            </TableRow>
          ))}
        />
      </FormCard>
      <FormCard title="Assign student">
        <form action={assignStudentToHomeroom} className="grid gap-3">
          <input name="homeroomId" type="hidden" value={homeroom.id} />
          <AdminSelect
            includeEmpty={false}
            label="Student"
            name="studentId"
            options={data.studentOptions}
            required
          />
          <SubmitButton label="Assign" />
        </form>
      </FormCard>
    </div>
  )
}
