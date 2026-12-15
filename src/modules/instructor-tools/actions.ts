"use server"

import { createHmac, randomBytes } from "node:crypto"
import { revalidatePath } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { Prisma } from "@prisma/client"
import { getPrismaClient } from "@/lib/prisma"
import { requireAnyRole } from "@/modules/auth/permissions"
import { teachingContext, teachingOptions, type Plan, type Tx } from "./context"
import { copyPlan } from "./copies"
import { exportGrades, gradePlan } from "./grades"
import { reminderPlan } from "./reminders"
import { sectionId, teachingInput, TeachingError, type TeachingInput, type ToolResult } from "./types"

const secret = process.env.NEXTAUTH_SECRET || randomBytes(32)
const stale = "Class details changed. Review again before continuing."

async function authorized<T>(action: (actorId: string) => Promise<T>): Promise<ToolResult<T>> {
  try {
    const actor = await requireAnyRole(["INSTRUCTOR", "HOMEROOM_TEACHER"])
    return { ok: true, ...await action(actor.id) }
  } catch (error) {
    unstable_rethrow(error)
    return { ok: false, message: error instanceof TeachingError ? error.message :
      "Unable to finish. Check your class and permissions, then try again." }
  }
}

export async function getTeachingTools(classSectionId: string) {
  return authorized(async actorId => {
    const context = await teachingContext(getPrismaClient(), actorId, sectionId.parse(classSectionId))
    return { options: await teachingOptions(context) }
  })
}

export async function exportGradeSheet(classSectionId: string) {
  return authorized(async actorId => {
    const context = await teachingContext(getPrismaClient(), actorId, sectionId.parse(classSectionId))
    return { csv: await exportGrades(context) }
  })
}

async function review(tx: Tx, actorId: string, input: TeachingInput) {
  const context = await teachingContext(tx, actorId, input.classSectionId)
  const plan: Plan = input.kind === "grades" ? await gradePlan(context, input.sheet)
    : input.kind === "reminder" ? await reminderPlan(context, input)
    : await copyPlan(context, input)
  const { summary, summaryKo, count, details, detailsKo } = plan
  const snapshot = JSON.stringify(
    ["instructor-tools-v1", actorId, input, context.section, summary, count, details, plan.snapshot, plan.files?.sources],
    (_, value) => typeof value === "bigint" ? value.toString() : value,
  )
  const reviewKey = createHmac("sha256", secret).update(snapshot).digest("hex")
  return { context, plan, preview: { summary, summaryKo, count, details, detailsKo, reviewKey } }
}

export async function reviewTeachingAction(input: TeachingInput) {
  return authorized(async actorId => {
    const result = await review(getPrismaClient(), actorId, teachingInput.parse(input))
    return result.preview
  })
}

export async function confirmTeachingAction(request: TeachingInput, reviewKey: string) {
  return authorized(async actorId => {
    const db = getPrismaClient()
    const input = teachingInput.parse(request)
    const { classSectionId, kind } = input
    const target = "targetId" in input ? input.targetId : classSectionId
    const initial = await review(db, actorId, input)
    if (initial.preview.reviewKey !== reviewKey) throw new TeachingError(stale)
    const files = initial.plan.files
    try {
      await files?.stage()
      await db.$transaction(async tx => {
        // Lock classes consistently with enrollment and final grade actions.
        await tx.$queryRaw`SELECT id FROM "ClassSection" WHERE id IN (${classSectionId}, ${target}) ORDER BY id FOR UPDATE`
        if (kind === "reminder" && input.itemType === "assignment") {
          await tx.$queryRaw`SELECT id FROM "Assignment" WHERE id = ${input.itemId} AND "classSectionId" = ${classSectionId} FOR UPDATE`
        }
        const { plan, preview, context } = await review(tx, actorId, input)
        if (preview.reviewKey !== reviewKey) throw new TeachingError(stale)
        const assets = await files?.attach(tx)
        await plan.save(assets ?? new Map<string, string>())
        await tx.auditLog.create({ data: {
          actorUserId: actorId, organizationId: context.scope.organizationId, campusId: context.section.campusId,
          action: "instructor." + kind, entityType: "ClassSection", entityId: target,
          metadata: { sourceClassSectionId: classSectionId, count: plan.count,
            ...(kind === "reminder" && { itemType: input.itemType, itemId: input.itemId }) },
          summary: "Instructor confirmed " + kind + " for " + plan.count + " items.",
        } })
      }, { timeout: 30_000, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted })
    } catch (error) {
      await files?.discard()
      throw error
    }
    revalidatePath("/instructor")
    revalidatePath(`/instructor/classes/${target}`)
    if (kind === "assignments" || kind === "grades") {
      revalidatePath("/student", "layout")
      revalidatePath("/parent", "layout")
    }
    if (kind === "assignments" || kind === "reminder") revalidatePath("/notifications")
    const message = {
      grades: "Draft grades saved.", copy: "Drafts copied.", assignments: "Assignments published.", reminder: "Reminders sent.",
    }[kind]
    return { message }
  })
}
