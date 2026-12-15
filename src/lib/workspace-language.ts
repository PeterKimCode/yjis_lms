import "server-only"
import { cookies } from "next/headers"

export async function workspaceLanguage() {
  return (await cookies()).get("lms-language")?.value === "ko" ? "ko" as const : "en" as const
}
