"use server"

import { revalidatePath } from "next/cache"
import { getPrismaClient } from "@/lib/prisma"
import { requireAnyRole } from "@/modules/auth/permissions"
import {
  BatchRosterError, type BatchRosterInput, type BatchRosterPreview, type BatchRosterResult,
} from "./batch-roster"
import { batchOptions, reviewBatch, saveBatch } from "./batch-roster-server"

export async function loadBatchRosterOptions(sectionId: string) {
  const admin = await requireAnyRole(["SUPER_ADMIN", "SCHOOL_ADMIN"])
  return batchOptions(getPrismaClient(), admin, sectionId)
}

export async function previewBatchRoster(input: BatchRosterInput): Promise<BatchRosterPreview> {
  const admin = await requireAnyRole(["SUPER_ADMIN", "SCHOOL_ADMIN"])
  try {
    const { rows, sections, count, created, version } = await reviewBatch(getPrismaClient(), admin, input)
    return { ok: true, rows, sections, count, created, version }
  } catch (error) {
    return { ok: false, message: error instanceof BatchRosterError ? error.message : "Could not load the roster. Please retry." }
  }
}

export async function commitBatchRoster(input: BatchRosterInput, version: string): Promise<BatchRosterResult> {
  const admin = await requireAnyRole(["SUPER_ADMIN", "SCHOOL_ADMIN"])
  let result
  try {
    result = await getPrismaClient().$transaction(tx => saveBatch(tx, admin, input, version), { timeout: 15000 })
  } catch (error) {
    return { ok: false, message: error instanceof BatchRosterError
      ? error.message : "Could not confirm the registration. Refresh and review the roster before retrying." }
  }
  for (const path of ["/admin", "/student", "/instructor", "/parent"]) revalidatePath(path, "layout")
  return { ok: true, ...result }
}
