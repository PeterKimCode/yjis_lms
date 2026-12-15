import type { Prisma } from "@prisma/client"

// Login IDs are entered without a school. Keep this lock until the account
// write commits even though the database unique key also contains the school.
export async function reserveLoginId(tx: Prisma.TransactionClient, loginId: string, userId?: string | null) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(lower(${loginId}), 1))`
  const [match] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "User"
    WHERE lower("email") = lower(${loginId}) AND "id" IS DISTINCT FROM ${userId ?? null}::text
    LIMIT 1`
  return !match
}
