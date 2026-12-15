import type { DefaultSession } from "next-auth"
import type { DefaultJWT } from "next-auth/jwt"

import type { SessionRoleAssignment } from "@/modules/auth/auth"

declare module "next-auth" {
  interface Session {
    fixedSessionExpiresAt: number | null
    user: {
      id: string
      roleAssignments: SessionRoleAssignment[]
    } & DefaultSession["user"]
  }

  interface User {
    roleAssignments?: SessionRoleAssignment[]
    credentialVersion?: string
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    id: string
    credentialVersion?: string
    fixedSessionExpiresAt?: number | null
    roleAssignments?: SessionRoleAssignment[]
  }
}
