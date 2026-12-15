import { createHmac, randomInt } from "node:crypto"
import { z } from "zod"
import { adminRoles, type AdminScopeAssignment } from "@/modules/admin/scope-rules"

export const recoveryLifetimeSeconds = 15 * 60

type Affiliation = { organizationId: string; campusId: string | null }
type RecoveryRole = AdminScopeAssignment & {
  startsAt: Date | null
  endsAt: Date | null
  organization?: { isActive: boolean }
  campus?: { organizationId: string; isActive: boolean } | null
}
type Person = {
  id: string
  organizationId: string
  roleAssignments: RecoveryRole[]
  studentProfile: Affiliation | null
  instructorProfile?: Affiliation | null
}

// A student attending a visiting class does not give its school the
// authority to reset the home account, nor does a parent/child link.
export function canIssueRecovery(actor: Pick<Person, "id" | "roleAssignments">, target: Person, now: Date) {
  const current = (role: RecoveryRole) =>
    (!role.startsAt || role.startsAt <= now) && (!role.endsAt || role.endsAt > now) &&
    role.organization?.isActive !== false &&
    (!role.campus || (role.campus.isActive && role.campus.organizationId === role.organizationId))
  if (actor.id === target.id || !target.roleAssignments.some(current)) return false
  const roles = actor.roleAssignments.filter(current)
  // An active, expired or future administrative role disqualifies an
  // account from the public code flow, even if the issuer is a Super Admin.
  if (target.roleAssignments.some(scope => adminRoles.includes(scope.role))) return false
  if (roles.some(scope => scope.role === "SUPER_ADMIN")) return true
  const affiliations = [...target.roleAssignments, target.studentProfile, target.instructorProfile]
  return roles.some(scope => scope.role === "SCHOOL_ADMIN" &&
    scope.organizationId === target.organizationId &&
    affiliations.every(item => !item || (item.organizationId === scope.organizationId &&
      (scope.campusId === null || item.campusId === scope.campusId))))
}

export function newRecoveryCode() {
  return randomInt(1_000_000_000_000).toString().padStart(12, "0")
}

export function recoveryDigest(secret: string, purpose: string, ...parts: unknown[]) {
  return createHmac("sha256", secret).update(JSON.stringify(["lms-recovery", purpose, ...parts])).digest("hex")
}

export const recoveryInput = z.object({
  loginId: z.string().trim().min(1).max(191),
  code: z.string().max(24).transform(input => input.replace(/[\s-]/g, "")).pipe(z.string().regex(/^\d{12}$/)),
  password: z.string().min(8).max(72)
    .refine(value => value === value.trim() && Buffer.byteLength(value, "utf8") <= 72),
})
