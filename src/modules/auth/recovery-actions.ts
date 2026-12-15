"use server"

import type { Prisma } from "@prisma/client"
import type Redis from "ioredis"
import { z } from "zod"
import { getPrismaClient } from "@/lib/prisma"
import { clearLoginAttempts, getRateLimitRedis } from "./auth"
import { hashPassword } from "./password"
import { requireAnyRole } from "./permissions"
import {
  canIssueRecovery, newRecoveryCode, recoveryDigest, recoveryInput, recoveryLifetimeSeconds,
} from "./recovery-rules"

const invalid = { ok: false, reason: "invalid", message: "Check your login ID and code, or ask the school for a new code." } as const
const unavailable = { ok: false, reason: "unavailable", message: "Password setup is unavailable. Contact your school." } as const
const denied = { ok: false, reason: "denied", message: "Cannot issue a code for this account. Check your access and verify the account." } as const
const issueInput = z.object({
  userId: z.string().min(1).max(191), identityVerified: z.literal(true),
  loginId: z.string().min(1).max(191), name: z.string().min(1),
})
const challenge = z.object({
  actorId: z.string(), userId: z.string(), receipt: z.string(), binding: z.string(), expiresAt: z.number(),
})
const limitPrefix = "lms:recovery:limit:"

async function withinLimit(redis: Redis, bucket: string, max: number) {
  // Separate from password login. Invalid recovery attempts must not lock the user out.
  const count = await redis.eval(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return n",
    1, limitPrefix + bucket, recoveryLifetimeSeconds,
  )
  return typeof count === "number" && count <= max
}

async function verifiedTarget(tx: Prisma.TransactionClient, secret: string, actorId: string, userId: string) {
  // Serialize a new issuance, redemption and concurrent edits of either account.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id IN (${actorId}, ${userId}) ORDER BY id FOR UPDATE`
  await tx.$queryRaw`SELECT id FROM "UserRoleAssignment" WHERE "userId" IN (${actorId}, ${userId}) ORDER BY id FOR UPDATE`
  const affiliation = { select: { organizationId: true, campusId: true } }
  const accounts = await tx.user.findMany({
    where: { id: { in: [actorId, userId] }, isActive: true, organization: { isActive: true } },
    select: {
      id: true, email: true, name: true, organizationId: true, passwordHash: true,
      studentProfile: affiliation, instructorProfile: affiliation,
      roleAssignments: {
        select: {
          role: true, organizationId: true, campusId: true, startsAt: true, endsAt: true,
          campus: { select: { organizationId: true, isActive: true } },
          organization: { select: { isActive: true } },
        },
        orderBy: { id: "asc" },
      },
    },
  })
  const actor = accounts.find(item => item.id === actorId)
  const target = accounts.find(item => item.id === userId)
  if (!actor || !target?.email || !canIssueRecovery(actor, target, new Date())) return null
  return {
    loginId: target.email, name: target.name,
    passwordHash: target.passwordHash,
    binding: recoveryDigest(secret, "binding", actor, target),
    audit: {
      entityId: userId, entityType: "User", organizationId: target.organizationId,
      campusId: target.roleAssignments[0].campusId,
    },
  }
}

// The administrator has checked the person's identity independently. No
// password, new password link or recovery code is ever emailed or logged.
export async function issueRecoveryCode(input: z.input<typeof issueInput>) {
  const actor = await requireAnyRole(["SUPER_ADMIN", "SCHOOL_ADMIN"])
  const parsed = issueInput.safeParse(input)
  if (!parsed.success) return denied
  const { userId } = parsed.data
  const secret = process.env.NEXTAUTH_SECRET
  try {
    const redis = getRateLimitRedis()
    if (!secret || !redis) return unavailable
    return await getPrismaClient().$transaction(async tx => {
      const target = await verifiedTarget(tx, secret, actor.id, userId)
      if (!target || target.loginId !== parsed.data.loginId || target.name !== parsed.data.name) return denied
      if (!await withinLimit(redis, "issue:" + userId, 5)) {
        return { ok: false, reason: "limit", message: "Too many codes issued. Try again in 15 minutes." } as const
      }
      const code = newRecoveryCode()
      const expiresAt = Date.now() + recoveryLifetimeSeconds * 1000
      const key = recoveryDigest(secret, "code", target.loginId, code)
      const receipt = await tx.auditLog.create({
        data: {
          ...target.audit, actorUserId: actor.id, action: "auth.recovery.issue",
          summary: "Issued a single-use password setup code after identity verification.",
        },
        select: { id: true },
      })
      const payload = JSON.stringify({
        actorId: actor.id, userId, receipt: receipt.id, binding: target.binding, expiresAt,
      })
      const saved = await redis.multi()
        .set("lms:recovery:code:" + key, payload, "EX", recoveryLifetimeSeconds)
        .set("lms:recovery:latest:" + userId, receipt.id, "EX", recoveryLifetimeSeconds)
        // An independently verified new code gets a fresh attempt budget.
        .set(limitPrefix + recoveryDigest(secret, "attempt", target.loginId), "0", "EX", recoveryLifetimeSeconds)
        .exec()
      if (!saved?.every(([err, result]) => !err && result === "OK")) throw new Error("Recovery store unavailable")
      return { ok: true, code: code.match(/.{4}/g)!.join(" "), expiresAt } as const
    })
  } catch {
    return unavailable
  }
}

export async function resetPasswordWithCode(input: z.input<typeof recoveryInput>) {
  const parsed = recoveryInput.safeParse(input)
  if (!parsed.success) {
    if (parsed.error.issues.some(issue => issue.path[0] === "password")) {
      return { ok: false, reason: "password", message: "Use at least 8 characters, up to 72 UTF-8 bytes, with no spaces at either end." } as const
    }
    return invalid
  }
  const { loginId, code, password } = parsed.data
  const secret = process.env.NEXTAUTH_SECRET
  try {
    const redis = getRateLimitRedis()
    if (!secret || !redis) return unavailable
    // An unknown ID and a wrong code take the same path without an account lookup.
    if (!await withinLimit(redis, recoveryDigest(secret, "attempt", loginId), 10)) return invalid
    const key = recoveryDigest(secret, "code", loginId, code)
    const raw = await redis.getdel("lms:recovery:code:" + key)
    if (!raw) return invalid
    const { actorId, userId, receipt, binding, expiresAt } = challenge.parse(JSON.parse(raw))
    const passwordHash = await hashPassword(password)
    const saved = await getPrismaClient().$transaction(async tx => {
      const target = await verifiedTarget(tx, secret, actorId, userId)
      if (!target || target.loginId !== loginId || target.binding !== binding ||
          await redis.get("lms:recovery:latest:" + userId) !== receipt ||
          !await tx.auditLog.count({ where: {
            id: receipt, ...target.audit, actorUserId: actorId, action: "auth.recovery.issue",
          } }) || expiresAt <= Date.now()) return false
      const updated = await tx.user.updateMany({
        where: { id: userId, email: loginId, isActive: true, passwordHash: target.passwordHash },
        data: { passwordHash },
      })
      if (updated.count !== 1) return false
      await tx.auditLog.create({
        data: { ...target.audit, action: "auth.password.reset", summary: "Password set using school verification." },
      })
      return true
    })
    if (!saved) return invalid
    await clearLoginAttempts(loginId)
    return { ok: true } as const
  } catch {
    return unavailable
  }
}
