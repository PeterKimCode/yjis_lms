import assert from "node:assert/strict"
import type { UserRole } from "@prisma/client"
import { canUpgradeLegacySession, credentialVersion } from "../src/modules/auth/password"
import {
  canIssueRecovery, newRecoveryCode, recoveryDigest, recoveryInput,
} from "../src/modules/auth/recovery-rules"

const when = new Date("2026-12-01T00:00:00Z")
const home = { organizationId: "home", campusId: "campus" }
const role = (role: UserRole) => ({ ...home, role, startsAt: null, endsAt: null })
const actor = { id: "school", roleAssignments: [role("SCHOOL_ADMIN")] }
const target = { id: "student", organizationId: "home", studentProfile: home, roleAssignments: [role("STUDENT")] }
assert(canIssueRecovery(actor, target, when))
assert(!canIssueRecovery({ ...actor, id: "student" }, target, when))
for (const forbidden of ["ORG_ADMIN", "SCHOOL_ADMIN", "SUPER_ADMIN", "ACADEMIC_STAFF"] as const) {
  assert(!canIssueRecovery(actor, { ...target, roleAssignments: [...target.roleAssignments, role(forbidden)] }, when))
  assert(!canIssueRecovery({ ...actor, roleAssignments: [role("SUPER_ADMIN")] }, {
    ...target, roleAssignments: [...target.roleAssignments, { ...role(forbidden), startsAt: new Date(when.getTime() + 1) }],
  }, when))
}
for (const forbidden of ["ORG_ADMIN", "ACADEMIC_STAFF", "INSTRUCTOR", "STUDENT", "PARENT"] as const) {
  assert(!canIssueRecovery({ ...actor, roleAssignments: [role(forbidden)] }, target, when))
}
assert(!canIssueRecovery({ ...actor, roleAssignments: [{ ...role("SCHOOL_ADMIN"), endsAt: when }] }, target, when))
assert(!canIssueRecovery({ ...actor, roleAssignments: [{ ...role("SCHOOL_ADMIN"), campus: {
  organizationId: "home", isActive: false,
} }] }, target, when))
assert(!canIssueRecovery(actor, { ...target, organizationId: "away" }, when))
assert(!canIssueRecovery(actor, { ...target, studentProfile: { ...home, campusId: "away" } }, when))
assert(!canIssueRecovery(actor, { ...target, roleAssignments: [{ ...role("STUDENT"), campusId: null }] }, when))
assert(!canIssueRecovery(actor, { ...target, roleAssignments: [{ ...role("STUDENT"), endsAt: when }] }, when))
assert(canIssueRecovery({ ...actor, roleAssignments: [role("SUPER_ADMIN")] }, target, when))
assert.match(newRecoveryCode(), /^\d{12}$/)
const input = { loginId: "no-email", code: "0001 0020 0300", password: "a".repeat(12) }
assert.equal(recoveryInput.parse(input).code, "000100200300")
assert(!recoveryInput.safeParse({ ...input, code: "12" }).success)
assert(!recoveryInput.safeParse({ ...input, password: "가".repeat(25) }).success)
assert(!recoveryInput.safeParse({ ...input, password: "short" }).success)
assert.notEqual(credentialVersion("a", "1"), credentialVersion("a", "2"))
assert.notEqual(credentialVersion("a", "1"), credentialVersion("b", "1"))
const expiry = when.getTime() + 3_600_000
assert(canUpgradeLegacySession(new Date(when.getTime() - 1), expiry, 3600))
assert(!canUpgradeLegacySession(when, expiry, 3600))
assert(!canUpgradeLegacySession(new Date(when.getTime() + 1), expiry, 3600))
assert(!canUpgradeLegacySession(when, undefined, 3600))
assert.notEqual(recoveryDigest("secret", "code", "a", "1"), recoveryDigest("secret", "code", "b", "1"))
console.log("Recovery scope, code and password checks passed")
