"use server"

import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { z } from "zod"
import { getPrismaClient } from "@/lib/prisma"
import { requireAnyRole, canManageClassSection } from "@/modules/auth/permissions"
import { createVideoDraft } from "./bulk-video-draft"

const id = z.string().trim().min(1).max(100)
const input = z.object({ classSectionId: id, assetId: id, title: z.string().trim().min(1).max(255) })

export async function saveBulkVideoDraft(request: z.infer<typeof input>) {
  const actor = await requireAnyRole(["INSTRUCTOR", "HOMEROOM_TEACHER"])
  const parsed = input.safeParse(request)
  if (!parsed.success || !await canManageClassSection(actor.id, parsed.data.classSectionId)) return null
  try {
    const lesson = await getPrismaClient().$transaction(tx => createVideoDraft(tx, actor.id, parsed.data))
    revalidatePath("/instructor")
    revalidatePath(`/instructor/classes/${parsed.data.classSectionId}`)
    return lesson
  } catch (error) {
    unstable_rethrow(error)
    return null
  }
}
