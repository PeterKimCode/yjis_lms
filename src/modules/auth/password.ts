import bcrypt from "bcryptjs"
import { createHash } from "node:crypto"

// Private JWT claim only. Never put a bcrypt hash in session data.
export function credentialVersion(userId: string, passwordHash: string) {
  return createHash("sha256").update(JSON.stringify([userId, passwordHash])).digest("base64url")
}

// Older sessions have no password fingerprint. Only upgrade one if the
// entire account row predates the session. Edits through Users and code
// recovery both update that row. An unrelated recent profile edit may
// therefore require this account to sign in once after the release.
export function canUpgradeLegacySession(updatedAt: Date, expiresAt: number | null | undefined, lifetimeSeconds: number) {
  return typeof expiresAt === "number" && Number.isFinite(expiresAt) &&
    updatedAt.getTime() < expiresAt - lifetimeSeconds * 1000
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash)
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12)
}
