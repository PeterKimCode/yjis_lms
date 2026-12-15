import { RecoveryIssueDialog } from "@/modules/auth/recovery-dialog"
import { canIssueRecovery } from "@/modules/auth/recovery-rules"
import { Switch } from "@/components/ui/switch"
import Link from "next/link"
import { notFound } from "next/navigation"
import type { ReactNode } from "react"
import { UserRole } from "@prisma/client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { requireAdmin } from "@/modules/admin/access"
import { getAdminUserDetail } from "@/modules/admin/data"
import { getStudentSummary, studentEnrollmentsInScope } from "@/modules/admin/student-summary"
import { StudentSummaryPanel } from "@/modules/admin/student-summary-panel"
import { hasSuperAdminRole } from "@/modules/admin/scope-rules"
import { TranscriptDownloadButton } from "@/modules/documents/transcript-download-button"
import {
  ActiveBadge,
  AdminPageHeader,
  DataTable,
  Field,
  FormCard,
  SubmitButton,
  TableCell,
  TableRow,
} from "@/modules/admin/components"
import {
  removeParentStudentRelation,
  saveParentStudentRelation,
} from "@/modules/admin/actions"
import { AdminUserAvatarForm } from "@/modules/admin/user-avatar-form"
import { UserForm } from "@/modules/admin/user-form"
import { getUserEnrollmentData } from "@/modules/admin/user-enrollment-data"
import { UserEnrollmentPanel } from "@/modules/admin/user-enrollment-panel"
import { usersReturnHref, type UserListFilters } from "@/modules/admin/user-list-navigation"

type AdminUserDetail = NonNullable<Awaited<ReturnType<typeof getAdminUserDetail>>>
type DetailUser = AdminUserDetail["user"]
type StudentEnrollment = DetailUser["enrollments"][number]

export default async function AdminUserDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>
  searchParams: Promise<UserListFilters>
}) {
  const { userId } = await params
  const currentAdmin = await requireAdmin()
  const detail = await getAdminUserDetail(userId)
  const canManageAdminRoles = hasSuperAdminRole(currentAdmin.roleAssignments)
  const isSchoolAdminOnly =
    currentAdmin.roleAssignments.some(
      (assignment) => assignment.role === UserRole.SCHOOL_ADMIN
    ) && !canManageAdminRoles

  if (!detail) {
    notFound()
  }

  const { user } = detail
  const roles = user.roleAssignments.map((assignment) => assignment.role)
  const readOnly = roles.includes(UserRole.SUPER_ADMIN) && !canManageAdminRoles
  const isParent = roles.includes(UserRole.PARENT)
  const isStudent = roles.includes(UserRole.STUDENT)
  const [enrollmentData, summary] = await Promise.all([
    getUserEnrollmentData(user.id),
    isStudent && !readOnly ? getStudentSummary(currentAdmin, user) : null,
  ])
  const enrollments = isStudent ? studentEnrollmentsInScope(currentAdmin, user) : []
  const linkedStudentIds = new Set(
    user.parentRelations.map((relation) => relation.studentId)
  )
  const linkedParentIds = new Set(
    user.studentParentRelations.map((relation) => relation.parentId)
  )
  const studentOptions = detail.studentOptions.filter(
    (option) => option.id !== user.id && !linkedStudentIds.has(option.id)
  )
  const parentOptions = detail.parentOptions.filter(
    (option) => option.id !== user.id && !linkedParentIds.has(option.id)
  )

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] space-y-6">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <AdminPageHeader
            title={user.name}
            description="Edit the user profile, role scope, student placement, family links, and student academic record."
          />
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{[user.email, user.organization.name, roles.join(", ").replaceAll("_", " ")].filter(Boolean).join(" · ")}</span>
            <ActiveBadge active={user.isActive} />
          </div>
        </div>
        <Button asChild variant="outline" className="min-h-11">
          <Link href={usersReturnHref(await searchParams, user.id)}>Back to results</Link>
        </Button>
      </div>

      {summary ? (
        <StudentSummaryPanel key={user.id} student={summary} enrollment={Boolean(enrollmentData)} family={!isSchoolAdminOnly}>
          {!isSchoolAdminOnly ? <StudentDocuments user={{ ...user, enrollments }} /> : null}
        </StudentSummaryPanel>
      ) : null}

      {enrollmentData && !readOnly ? <section id="student-enrollment" aria-labelledby="enrollment-heading" className="scroll-mt-20 space-y-4">
        <h2 id="enrollment-heading" className="border-b border-input pb-3 text-xl font-semibold">
          {enrollmentData.mode === "student" ? "Student enrollment" : "Assigned classes / Student enrollment"}
        </h2>
        <UserEnrollmentPanel key={user.id} userId={user.id} userName={user.name} data={enrollmentData} />
      </section> : null}

      {summary && !isSchoolAdminOnly ? (
        <DetailsSection title="Class academic records">
          <EnrolledClassesTable enrollments={enrollments} studentId={user.id} />
        </DetailsSection>
      ) : null}

      <div id="account-details" className="scroll-mt-20">
        <DetailsSection title="Account details" defaultOpen>
          {readOnly ? <p className="text-sm text-muted-foreground">This Super Admin account is read-only. Only Super Admins can edit it.</p> : <>
          {user.email && user.isActive && user.organization.isActive && canIssueRecovery(currentAdmin, user, new Date()) &&
            <RecoveryIssueDialog key={user.id} userId={user.id} name={user.name} loginId={user.email} school={user.organization.name} />}
          <AdminUserAvatarForm
            avatarUrl={
              user.avatarFileAsset
                ? `/api/files/${user.avatarFileAsset.id}/download?disposition=inline`
                : null
            }
            userId={user.id}
            userName={user.name}
          />
          <UserForm
            canManageAdminRoles={canManageAdminRoles}
            campusOptions={detail.campusOptions}
            gradeLevelOptions={detail.gradeLevelOptions}
            homeroomOptions={detail.homeroomOptions}
            organizationOptions={detail.organizationOptions}
            user={toUserFormValue(user)}
          />
          </>}
        </DetailsSection>
      </div>

      {isParent && !isSchoolAdminOnly ? (
        <DetailsSection title="Linked students" defaultOpen>
          <ParentLinks
            parentId={user.id}
            relations={user.parentRelations}
            studentOptions={studentOptions}
          />
        </DetailsSection>
      ) : null}

      {isStudent && !isSchoolAdminOnly ? (
        <DetailsSection id="linked-parents" title="Linked parents" defaultOpen>
          <StudentLinks
            parentOptions={parentOptions}
            relations={user.studentParentRelations}
            studentId={user.id}
          />
        </DetailsSection>
      ) : null}
    </div>
  )
}

function toUserFormValue(user: DetailUser) {
  return {
    email: user.email,
    id: user.id,
    isActive: user.isActive,
    name: user.name,
    organizationId: user.organizationId,
    roleAssignments: user.roleAssignments.map((assignment) => ({
      campusId: assignment.campusId,
      organizationId: assignment.organizationId,
      role: assignment.role,
    })),
    studentProfile: user.studentProfile
      ? {
          admissionYear:
            user.studentProfile.admissionDate?.getUTCFullYear() ?? null,
          currentGradeLevelId: user.studentProfile.currentGradeLevelId,
          homeroomId: user.studentProfile.homeroomId,
          studentNumber: user.studentProfile.studentNumber,
        }
      : null,
  }
}

function StudentDocuments({ user }: { user: DetailUser }) {
  const termOptions = [
    ...new Map(
      user.enrollments
        .map((enrollment) => enrollment.classSection.term)
        .filter((term): term is NonNullable<typeof term> => Boolean(term))
        .map((term) => [term.id, term])
    ).values(),
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <TranscriptDownloadButton studentId={user.id} variant="default">
          Generate transcript PDF
        </TranscriptDownloadButton>
        <Button asChild size="sm" variant="outline">
          <Link href={`/api/documents/report-card?studentId=${user.id}`}>
            Generate all-term report card PDF
          </Link>
        </Button>
        {termOptions.map((term) => (
          <Button asChild key={term.id} size="sm" variant="outline">
            <Link href={`/api/documents/report-card?studentId=${user.id}&termId=${term.id}`}>
              Report card: {term.name}
            </Link>
          </Button>
        ))}
      </div>
      <DataTable
        empty="No generated document history yet."
        headers={["Type", "Status", "Generated", "Storage"]}
        minWidth="min-w-[720px]"
        rows={user.generatedDocuments.map((document) => (
          <TableRow key={document.id}>
            <TableCell>{document.documentType}</TableCell>
            <TableCell>
              <Badge variant="secondary">{document.status}</Badge>
            </TableCell>
            <TableCell>
              {formatDateTimeInTimeZone(
                document.generatedAt,
                user.organization.timezone
              )}
            </TableCell>
            <TableCell>{document.fileAssetId ? "Stored" : "Direct PDF"}</TableCell>
          </TableRow>
        ))}
      />
    </div>
  )
}

function DetailsSection({
  id,
  title,
  children,
  defaultOpen = false,
}: {
  id?: string
  title: string
  children: ReactNode
  defaultOpen?: boolean
}) {
  return (
    <details
      id={id}
      className="scroll-mt-20 rounded-lg border bg-white p-4 open:space-y-4"
      open={defaultOpen}
    >
      <summary className="cursor-pointer text-sm font-semibold">{title}</summary>
      <div className="pt-4">{children}</div>
    </details>
  )
}

function EnrolledClassesTable({
  enrollments,
  studentId,
}: {
  enrollments: StudentEnrollment[]
  studentId: string
}) {
  return (
    <DataTable
      empty="No enrolled classes yet."
      headers={[
        "Course",
        "Class section",
        "Term",
        "Campus",
        "Instructors",
        "Status",
        "Actions",
      ]}
      minWidth="min-w-[1040px]"
      rows={enrollments.map((enrollment) => {
        const section = enrollment.classSection
        const recordHref = `/admin/users/${studentId}/classes/${section.id}`

        return (
          <TableRow key={enrollment.id}>
            <TableCell className="max-w-[220px] truncate font-medium">
              {section.course.title}
            </TableCell>
            <TableCell className="max-w-[220px] truncate">
              <Link
                className="font-medium underline-offset-4 hover:underline"
                href={recordHref}
              >
                {section.name}
              </Link>
            </TableCell>
            <TableCell>{section.term?.name ?? "-"}</TableCell>
            <TableCell>{section.campus?.name ?? "Organization-wide"}</TableCell>
            <TableCell className="max-w-[240px] truncate">
              {formatInstructors(section.instructors)}
            </TableCell>
            <TableCell>
              <Badge variant="secondary">{enrollment.status}</Badge>
            </TableCell>
            <TableCell>
              <Button asChild size="sm" variant="outline">
                <Link href={recordHref}>View class record</Link>
              </Button>
            </TableCell>
          </TableRow>
        )
      })}
    />
  )
}

function ParentLinks({
  parentId,
  relations,
  studentOptions,
}: {
  parentId: string
  relations: Array<{
    id: string
    studentId: string
    relation: string
    isPrimary: boolean
    student: {
      name: string
      email: string | null
      studentProfile: {
        currentGradeLevel: { name: string } | null
        homeroom: { name: string } | null
      } | null
    }
  }>
  studentOptions: { id: string; label: string }[]
}) {
  return (
    <FormCard title="Linked students">
      <div className="space-y-4">
        <form
          action={saveParentStudentRelation}
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-4"
        >
          <input name="parentId" type="hidden" value={parentId} />
          <label className="grid min-w-0 gap-1 text-sm md:col-span-2">
            <span className="font-medium">Student</span>
            <select
              className="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
              name="studentId"
              required
            >
              <option value="">
                {studentOptions.length ? "Select student" : "No available students"}
              </option>
              {studentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <Field label="Relation" name="relation" defaultValue="Guardian" />
          <label className="flex items-end gap-2 text-sm">
            <Switch name="isPrimary"  />
            Primary
          </label>
          <div className="flex items-end">
            <SubmitButton label="Link student" />
          </div>
        </form>

        <DataTable
          empty="No students are linked to this parent yet."
          headers={["Student", "Email", "Placement", "Relation", "Primary", "Actions"]}
          minWidth="min-w-[760px]"
          rows={relations.map((relation) => (
            <TableRow key={relation.id}>
              <TableCell className="font-medium">{relation.student.name}</TableCell>
              <TableCell>{relation.student.email ?? "-"}</TableCell>
              <TableCell>
                {[
                  relation.student.studentProfile?.currentGradeLevel?.name,
                  relation.student.studentProfile?.homeroom?.name,
                ]
                  .filter(Boolean)
                  .join(" / ") || "-"}
              </TableCell>
              <TableCell>{relation.relation}</TableCell>
              <TableCell>{relation.isPrimary ? "Yes" : "No"}</TableCell>
              <TableCell>
                <form action={removeParentStudentRelation}>
                  <input name="relationId" type="hidden" value={relation.id} />
                  <Button size="sm" type="submit" variant="destructive">
                    Remove
                  </Button>
                </form>
              </TableCell>
            </TableRow>
          ))}
        />
      </div>
    </FormCard>
  )
}

function StudentLinks({
  studentId,
  relations,
  parentOptions,
}: {
  studentId: string
  relations: Array<{
    id: string
    parentId: string
    relation: string
    isPrimary: boolean
    parent: {
      name: string
      email: string | null
    }
  }>
  parentOptions: { id: string; label: string }[]
}) {
  return (
    <FormCard title="Linked parents">
      <div className="space-y-4">
        <form
          action={saveParentStudentRelation}
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-4"
        >
          <input name="studentId" type="hidden" value={studentId} />
          <label className="grid min-w-0 gap-1 text-sm md:col-span-2">
            <span className="font-medium">Parent</span>
            <select
              className="h-8 min-w-0 rounded-lg border border-input bg-background px-2 text-sm"
              name="parentId"
              required
            >
              <option value="">
                {parentOptions.length ? "Select parent" : "No available parents"}
              </option>
              {parentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <Field label="Relation" name="relation" defaultValue="Guardian" />
          <label className="flex items-end gap-2 text-sm">
            <Switch name="isPrimary"  />
            Primary
          </label>
          <div className="flex items-end">
            <SubmitButton label="Link parent" />
          </div>
        </form>

        <DataTable
          empty="No parents are linked to this student yet."
          headers={["Parent", "Email", "Relation", "Primary", "Actions"]}
          minWidth="min-w-[680px]"
          rows={relations.map((relation) => (
            <TableRow key={relation.id}>
              <TableCell className="font-medium">{relation.parent.name}</TableCell>
              <TableCell>{relation.parent.email ?? "-"}</TableCell>
              <TableCell>{relation.relation}</TableCell>
              <TableCell>{relation.isPrimary ? "Yes" : "No"}</TableCell>
              <TableCell>
                <form action={removeParentStudentRelation}>
                  <input name="relationId" type="hidden" value={relation.id} />
                  <Button size="sm" type="submit" variant="destructive">
                    Remove
                  </Button>
                </form>
              </TableCell>
            </TableRow>
          ))}
        />
      </div>
    </FormCard>
  )
}

function formatInstructors(
  instructors: StudentEnrollment["classSection"]["instructors"]
) {
  if (!instructors.length) return "Unassigned"

  return instructors
    .map((item) => item.instructor.name)
    .filter(Boolean)
    .join(", ")
}
