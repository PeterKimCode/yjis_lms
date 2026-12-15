import { z } from "zod"

export const sectionId = z.string().trim().min(1).max(100)
const target = { classSectionId: sectionId, targetId: sectionId }
export const teachingInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("copy"), ...target,
    lessonIds: z.array(sectionId).max(100),
    quizIds: z.array(sectionId).max(100),
  }),
  z.object({
    kind: z.literal("assignments"), ...target,
    assignments: z.array(z.object({
      id: sectionId,
      dueAt: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
    })).min(1).max(100),
    publish: z.literal(true),
  }),
  z.object({
    kind: z.literal("reminder"), classSectionId: sectionId,
    itemType: z.enum(["lesson", "assignment"]), itemId: sectionId,
  }),
  z.object({
    kind: z.literal("grades"), classSectionId: sectionId,
    sheet: z.string().min(1).max(500_000),
  }),
])

export type TeachingInput = z.infer<typeof teachingInput>
export type ToolItem = { id: string; title: string }
export type TeachingOptions = {
  className: string
  timeZone: string
  destinations: ToolItem[]
  lessons: Array<ToolItem & { canRemind: boolean }>
  quizzes: ToolItem[]
  assignments: Array<ToolItem & { canRemind: boolean }>
}
export type TeachingReview = {
  reviewKey: string; count: number; summary: string; details: string[]
  summaryKo: string; detailsKo?: string[]
}
export type ToolResult<T> = ({ ok: true } & T) | { ok: false; message: string }

export class TeachingError extends Error {}
