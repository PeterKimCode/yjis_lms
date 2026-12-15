import { HelpTooltip } from "@/components/help-tooltip"
import Link from "next/link"
import { UserDeletionRequestStatus, UserRole } from "@prisma/client"

import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import {
  deleteAdminEntity,
  requestUserDeletion,
  reviewUserDeletionRequest,
} from "@/modules/admin/actions"
import { getClassSectionWhereForAdmin, getUserWhereForAdmin } from "@/modules/admin/access"
import {
  ActiveBadge,
  AdminPageHeader,
  EmptyState,
  DeleteStatusBanner,
  matchesSearch,
} from "@/modules/admin/components"
import { schoolFilter } from "@/lib/school-workspace"
import { getAdminData } from "@/modules/admin/data"
import { ConfirmDeleteForm, ConfirmRemoval } from "@/modules/admin/delete-button"
import { userListQuery } from "@/modules/admin/user-list-navigation"
import { UserResultFocus } from "@/modules/admin/user-result-focus"
import { hasSuperAdminRole } from "@/modules/admin/scope-rules"
import { roleName } from "@/modules/admin/role-options"

export const metadata = { title: "Users" }

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    deleted?: string
    deleteRequested?: string
    deleteError?: string
    dir?: string
    focusUser?: string
    organizationId?: string
    q?: string
    requestError?: string
    reviewed?: string
    reviewError?: string
    role?: string
    sort?: string
    status?: string
  }>
}) {
  const admin = await getAdminData()
  const params = await searchParams
  const query = userListQuery(params)
  const focus = await schoolFilter()
  if (focus) query.set("organizationId",focus)
  const q = query.get("q") ?? ""
  const organizationId = query.get("organizationId") ?? ""
  const role = query.get("role") ?? ""
  const status = query.get("status") ?? ""
  const sort = getUserSort(query.get("sort") ?? undefined)
  const dir = query.get("dir") === "desc" ? "desc" : "asc"
  const detailHref = (id: string) => `/admin/users/${encodeURIComponent(id)}${query.size ? `?${query}` : ""}`
  const canManageAdminRoles = hasSuperAdminRole(admin.user.roleAssignments)
  const isSchoolAdminOnly =
    admin.user.roleAssignments.some(
      (assignment) => assignment.role === UserRole.SCHOOL_ADMIN
    ) && !canManageAdminRoles
  const users = await getPrismaClient().user.findMany({
    where: getUserWhereForAdmin(admin.user),
    include: {
      organization: { select: { name: true } },
      _count: { select: { enrollments: { where: {
        status: "ENROLLED", classSection: getClassSectionWhereForAdmin(admin.user),
      } } } },
      studentProfile: {
        include: {
          currentGradeLevel: true,
          homeroom: true,
        },
      },
      roleAssignments: {
        select: { id: true, role: true, organizationId: true, campusId: true, campus: true, startsAt: true, endsAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { name: "asc" },
  })
  const now = new Date()
  const filteredUsers = users
    .filter((user) =>
      matchesSearch(q, [
        user.name,
        user.email,
        user.organization.name,
        user.roleAssignments.map((assignment) => assignment.role).join(" "),
        user.roleAssignments.map((assignment) => assignment.campus?.name).join(" "),
        user.studentProfile?.currentGradeLevel?.name,
        user.studentProfile?.homeroom?.name,
        user.studentProfile?.studentNumber,
      ])
    )
    .filter((user) => !organizationId || user.organizationId === organizationId)
    .filter(
      (user) =>
        (!role && status !== "current") ||
        user.roleAssignments.some(assignment =>
          (role === "TEACHING"
            ? assignment.role === "INSTRUCTOR" || assignment.role === "HOMEROOM_TEACHER"
            : !role || assignment.role === role) &&
          (status !== "current" || (
            assignment.organizationId === user.organizationId &&
            (!assignment.startsAt || assignment.startsAt <= now) &&
            (!assignment.endsAt || assignment.endsAt > now)
          )))
    )
    .filter((user) => {
      if (status === "active" || status === "current") return user.isActive
      if (status === "inactive") return !user.isActive
      return true
    })
    .sort((a, b) => compareUsers(a, b, sort, dir))
  const pendingDeletionRequests = await getPrismaClient().userDeletionRequest.findMany({
    where: {
      status: UserDeletionRequestStatus.PENDING,
      ...(organizationId ? { organizationId } : {}),
      ...(canManageAdminRoles ? {} : { requestedById: admin.user.id }),
      ...(users.length
        ? { targetUserId: { in: users.map((user) => user.id) } }
        : { targetUserId: "__none__" }),
    },
    include: {
      organization: { select: { name: true } },
      requestedBy: { select: { email: true, name: true } },
      targetUser: { select: { id: true, email: true, name: true } },
    },
    orderBy: { requestedAt: "desc" },
  })
  const pendingDeletionByUserId = new Map(
    pendingDeletionRequests
      .filter((request) => request.targetUserId)
      .map((request) => [request.targetUserId as string, request])
  )

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1216px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AdminPageHeader
          help={isSchoolAdminOnly ? <HelpTooltip>School admins can create instructor, parent, and student accounts in
            their scope. Admin accounts and user deletion require super admin
            approval.</HelpTooltip> : null}
          title="Users"
          description="School-managed users. Public registration is intentionally unavailable."
        />
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/admin">{isSchoolAdminOnly ? "School overview" : "Overview"}</Link>
          </Button>
          <Button asChild className="min-h-11">
            <Link id="create-user" className="scroll-mt-20" href={`/admin/users/new${query.size ? `?${query}` : ""}`}>Create user</Link>
          </Button>
        </div>
      </div>
      <UserFilters
        key={query.toString()}
        dir={dir}
        organizationId={organizationId}
        organizationOptions={admin.organizationOptions}
        q={q}
        role={role}
        sort={sort}
        status={status}
      />
      <DeleteStatusBanner deleted={params.deleted} deleteError={params.deleteError} />
      <UserDeletionStatusBanners params={params} />
      {canManageAdminRoles ? (
        <PendingUserDeletionRequests requests={pendingDeletionRequests} returnPath={query.size ? `/admin/users?${query}` : "/admin/users"} />
      ) : null}
      <section id="user-results" aria-labelledby="results-heading" tabIndex={-1} className="scroll-mt-20">
        {typeof params.focusUser === "string" ? <UserResultFocus userId={params.focusUser} /> : null}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-input pb-3">
          <h2 id="results-heading" className="text-xl font-semibold">Search results</h2>
          <p role="status" className="text-sm text-muted-foreground">{filteredUsers.length} of {users.length} users shown</p>
        </div>
        {!filteredUsers.length ? (
          <EmptyState label={users.length ? "No matching users. Change the filters or select Reset." : "No users are available for your scope."} />
        ) : null}
        <ul className="divide-y">
          {filteredUsers.map((user) => {
            const href = detailHref(user.id)
            const protectedUser = !canManageAdminRoles && user.roleAssignments.some(item => item.role === UserRole.SUPER_ADMIN)
            const student = user.roleAssignments.some(item => item.role === UserRole.STUDENT)
            const placement = [user.studentProfile?.currentGradeLevel?.name, user.studentProfile?.homeroom?.name].filter(Boolean)
            const classCount = user._count.enrollments
            return (
              <li key={user.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0 grow basis-64 text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link className="inline-flex min-h-11 min-w-0 max-w-full items-center text-base font-semibold text-primary underline-offset-4 hover:underline"
                      id={`user-row-${user.id}`} href={href}>
                      {user.name}
                    </Link>
                    <ActiveBadge active={user.isActive} />
                  </div>
                  <p>{[user.email, user.organization.name].filter(Boolean).join(" · ")}
                    {student ? ` · ${classCount} ${classCount === 1 ? "class" : "classes"}` : null}
                  </p>
                  <p>{user.roleAssignments.map(item => [roleName(item.role), item.campus?.name].filter(Boolean).join(" / ")).join(", ")}
                    {placement.length ? " · " + placement.join(" / ") : null}</p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2 [&_button]:min-h-11">
                  {student && !protectedUser ? <Button asChild variant="outline" className="min-h-11">
                    <Link href={href + "#student-enrollment"}>Manage classes<span className="sr-only"> for {user.name}</span></Link>
                  </Button> : null}
                  <Button asChild variant="outline" className="min-h-11">
                    <Link href={href + "#account-details"}>{protectedUser ? "View" : "Edit"}<span className="sr-only"> {user.name}</span></Link>
                  </Button>
                  {protectedUser ? null : admin.user.id === user.id ? (
                    <span className="text-sm text-muted-foreground">Your account</span>
                  ) : canManageAdminRoles ? (
                    <ConfirmDeleteForm
                      action={deleteAdminEntity}
                      entity="user"
                      id={user.id}
                      title="Delete user?"
                      confirmLabel="Delete user"
                      message={`${user.name} · ${user.email ?? user.organization.name}`}
                      returnPath="/admin/users"
                    />
                  ) : pendingDeletionByUserId.has(user.id) ? (
                    <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                      Delete requested
                    </span>
                  ) : (
                    <ConfirmDeleteForm
                      action={requestUserDeletion}
                      entity="user"
                      id={user.id}
                      label="Request delete"
                      title="Request user deletion?"
                      confirmLabel="Send deletion request"
                      pendingLabel="Sending request..."
                      message={`${user.name} · ${user.email ?? user.organization.name}`}
                      returnPath="/admin/users"
                      warning="This sends an approval request only. A super admin must approve before the user is deleted."
                    />
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

function UserDeletionStatusBanners({
  params,
}: {
  params: {
    deleteRequested?: string
    requestError?: string
    reviewed?: string
    reviewError?: string
  }
}) {
  return (
    <div className="space-y-2">
      {params.deleteRequested ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          User deletion request sent to super admins for approval.
        </div>
      ) : null}
      {params.requestError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Could not request user deletion. Check your scope or try again.
        </div>
      ) : null}
      {params.reviewed === "approved" ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          User deletion request approved and the user was deleted.
        </div>
      ) : null}
      {params.reviewed === "rejected" ? (
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
          User deletion request rejected.
        </div>
      ) : null}
      {params.reviewError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Could not review the user deletion request.
        </div>
      ) : null}
    </div>
  )
}

function PendingUserDeletionRequests({
  requests, returnPath,
}: {
  returnPath: string
  requests: Array<{
    id: string
    organization: { name: string }
    requestedAt: Date
    requestedBy: { email: string | null; name: string } | null
    targetUser: { id: string; email: string | null; name: string } | null
    targetUserLoginId: string | null
    targetUserName: string
  }>
}) {
  if (!requests.length) return null

  return (
    <section id="deletions" className="scroll-mt-36 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
      <div className="mb-3">
        <h2 className="font-semibold text-amber-950 lms-help-heading">Pending user deletion requests<HelpTooltip>Review requests from school admins before any user is deleted.</HelpTooltip></h2>
      </div>
      <div className="grid gap-2">
        {requests.map((request) => (
          <div
            className="flex flex-col gap-3 rounded-lg border bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
            key={request.id}
          >
            <div className="min-w-0">
              <p className="font-medium">
                {request.targetUser?.name ?? request.targetUserName}
              </p>
              <p className="text-sm text-muted-foreground">
                {request.targetUser?.email ?? request.targetUserLoginId ?? "-"} ·{" "}
                {request.organization.name}
              </p>
              <p className="text-xs text-muted-foreground">
                Requested by {request.requestedBy?.name ?? "Unknown admin"} on{" "}
                {request.requestedAt.toLocaleString()}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <ConfirmRemoval
                action={reviewUserDeletionRequest}
                fields={{ requestId: request.id, decision: "approve", returnPath }}
                label="Approve deletion"
                title="Approve user deletion?"
                message={`${request.targetUser?.name ?? request.targetUserName} · ${request.targetUser?.email ?? request.targetUserLoginId ?? request.organization.name}`}
                warning="Approval permanently deletes this account if there are no blocking records."
                confirmLabel="Approve and delete user"
              />
              <form action={reviewUserDeletionRequest}>
                <input name="requestId" type="hidden" value={request.id} />
                <input name="decision" type="hidden" value="reject" />
                <input name="returnPath" type="hidden" value={returnPath} />
                <Button size="sm" type="submit" variant="outline">
                  Reject
                </Button>
              </form>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

type UserRow = {
  email: string | null
  isActive: boolean
  name: string
  organization: { name: string }
  roleAssignments: { role: UserRole }[]
}

type UserSort = "email" | "name" | "organization" | "role" | "status"

function getUserSort(value: string | undefined): UserSort {
  if (
    value === "email" ||
    value === "organization" ||
    value === "role" ||
    value === "status"
  ) {
    return value
  }
  return "name"
}

function compareUsers<T extends UserRow>(
  a: T,
  b: T,
  sort: UserSort,
  dir: "asc" | "desc"
) {
  const direction = dir === "asc" ? 1 : -1
  const first = getSortValue(a, sort)
  const second = getSortValue(b, sort)
  return first.localeCompare(second, undefined, { sensitivity: "base" }) * direction
}

function getSortValue(user: UserRow, sort: UserSort) {
  if (sort === "email") return user.email ?? ""
  if (sort === "organization") return user.organization.name
  if (sort === "role") {
    return user.roleAssignments.map((assignment) => assignment.role).join(", ")
  }
  if (sort === "status") return user.isActive ? "active" : "inactive"
  return user.name
}

function UserFilters({
  dir,
  organizationId,
  organizationOptions,
  q,
  role,
  sort,
  status,
}: {
  dir: "asc" | "desc"
  organizationId: string
  organizationOptions: { id: string; label: string }[]
  q: string
  role: string
  sort: UserSort
  status: string
}) {
  const field = "h-11 min-w-0 w-full rounded-md border border-input bg-white px-3 text-base font-normal"
  const label = "grid min-w-0 gap-1 text-sm font-medium"
  return (
    <form action="/admin/users#user-results" className="space-y-3">
      <div className="grid min-w-0 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1.3fr_1fr_1.5fr_1fr_auto]">
        <label className={label}>School
          <select className={field} defaultValue={organizationId} name="organizationId">
            <option value="">All schools</option>
            {organizationOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <label className={label}>Role
          <select className={field} name="role" defaultValue={role}>
            <option value="">All roles</option>
            <option value="TEACHING">Instructors & homeroom teachers</option>
            {Object.values(UserRole).filter(item => item === role || (item !== UserRole.ORG_ADMIN && item !== UserRole.HOMEROOM_TEACHER))
              .map(item => <option key={item} value={item}>{roleName(item)}</option>)}
          </select>
        </label>
        <label className={label}>Name or login ID
          <input className={field} defaultValue={q} type="search" name="q" placeholder="Search users" />
        </label>
        <label className={label}>Account status
          <select className={field} defaultValue={status} name="status">
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="current">Active with current role</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-1">
          <Button className="min-h-11" type="submit">Search</Button>
          <Button asChild variant="outline" className="min-h-11"><Link href="/admin/users">Reset</Link></Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="sort-by">Sort by</label>
        <select name="sort" id="sort-by" defaultValue={sort} className="h-11 max-w-full rounded-md border border-input bg-white px-2">
          <option value="name">Name</option>
          <option value="email">Login ID</option>
          <option value="organization">School</option>
          <option value="role">Role</option>
          <option value="status">Status</option>
        </select>
        <select aria-label="Sort direction" name="dir" defaultValue={dir} className="h-11 max-w-full rounded-md border border-input bg-white px-2">
          <option value="asc">Ascending</option>
          <option value="desc">Descending</option>
        </select>
      </div>
    </form>
  )
}
