type Scope = { organizationId: string; campusId: string | null }
type Teacher = {
  organizationId: string
  instructorProfile: Scope | null
  roleAssignments: (Scope & { role: string; startsAt: Date | null; endsAt: Date | null })[]
}

// Roles here have already been limited to the class's school. A school-wide
// role may have a more specific campus in an older instructor profile.
export function matchesInstructorCampus(
  target: Scope,
  roleCampusId: string | null,
  profile: Scope | null,
) {
  if (!target.campusId) return true
  if (roleCampusId) return roleCampusId === target.campusId
  return !profile || (profile.organizationId === target.organizationId &&
    (!profile.campusId || profile.campusId === target.campusId))
}

// Homeroom selection (no target) also supports standalone profiles. Assigning
// a class requires a current role even when a matching profile still exists.
export function managementInstructorScope(user: Teacher, target?: Scope) {
  const profile = user.instructorProfile
  if (!target && profile) return profile
  if (target && user.organizationId !== target.organizationId) return null
  const now = new Date()
  return user.roleAssignments.find(role => {
    if (role.role !== "INSTRUCTOR" && role.role !== "HOMEROOM_TEACHER" && role.role !== "ACADEMIC_STAFF") return false
    if (!target) return true
    if (role.organizationId !== target.organizationId ||
        (role.startsAt && role.startsAt > now) || (role.endsAt && role.endsAt <= now)) return false
    if (role.role === "ACADEMIC_STAFF") return !target.campusId || role.campusId === target.campusId
    return matchesInstructorCampus(target, role.campusId, profile)
  })
}
