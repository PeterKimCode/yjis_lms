"use server"

import { DeliveryMode } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"

import { getPrismaClient } from "@/lib/prisma"
import { isSuperAdmin, requireAdmin } from "./access"
import { getClassSetup } from "./quick-class-create-data"
import { campusOptions, normalized, sectionOptions, subjectOptions } from "./quick-class-create-rules"

const id = z.string().trim().min(1).max(128)
const fields = z.object({
  organizationId: id,
  campusId: id.transform(value => value === "all" ? null : value),
  academicYearId: id,
  termId: id,
  instructorId: id,
  title: z.string().trim().min(1).max(512),
  courseId: z.union([z.literal(""), id]),
  copyFrom: id.optional(),
  department: z.string().trim().max(512),
  departmentId: z.union([z.literal(""), id]),
  sectionCode: z.string().trim().min(1).max(12),
  capacity: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1).max(9999)]),
  deliveryMode: z.enum(DeliveryMode),
  additional: z.enum(["yes", "no"]),
})

export async function createQuickClass(_previous: { message: string }, form: FormData) {
  const actor = await requireAdmin()
  if (!isSuperAdmin(actor)) return { message: "Only a Super Admin can create a class here." }
  const input = fields.safeParse(Object.fromEntries(form))
  if (!input.success) return { message: "Check the required fields and class options." }
  const { organizationId, campusId, courseId, departmentId, department, title, academicYearId, termId, instructorId,
    sectionCode, capacity, deliveryMode, additional } = input.data
  const scope = { organizationId, campusId }
  let createdId: string
  try {
    const result = await getPrismaClient().$transaction(async tx => {
      // There are no unique keys for department/course names or section codes.
      // Serialize quick creates within one school before checking for matches.
      await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id" = ${organizationId} FOR NO KEY UPDATE`
      const setup = await getClassSetup(tx, organizationId, { academicYearId, termId, instructorId })
      if (!setup || (campusId && !setup.campuses.some(campus => campus.id === campusId))) {
        return { message: "This school or campus is no longer available. Choose another." }
      }
      const options = campusOptions(setup, campusId)
      const year = options.years.find(item => item.id === academicYearId)
      const term = year?.terms.find(item => item.id === termId)
      if (!term) return { message: "Select a term and academic year from this school and campus." }
      if (!options.instructors.some(t => t.id === instructorId)) {
        return { message: "Select an active instructor from this school and campus." }
      }
      const departments = options.departments.filter(d => normalized(d.name) === normalized(department))
      const existing = departments.find(d => d.id === departmentId)
      if (!existing && (departmentId || departments.length)) {
        return { message: "The department changed. Refresh the options and check the subject." }
      }
      // Detailed setup can explicitly link a campus class to a school-wide
      // subject. Preserve that link only when copying that particular class.
      const copyFrom = input.data.copyFrom
      if (copyFrom && (!campusId || !courseId || !await tx.classSection.findFirst({
        where: { ...scope, id: copyFrom, courseId }, select: { id: true },
      }))) {
        return { message: "The source class changed. Open the class again to copy it." }
      }
      const { matches } = subjectOptions(options.courses, campusId, department, departmentId, title,
        copyFrom ? courseId : undefined)
      const course = matches.find(c => c.id === courseId)
      if (!course && (courseId || matches.length)) {
        return { message: "The subject list changed. Refresh the options and select the subject again." }
      }
      const sections = sectionOptions(options.sections, courseId, termId, instructorId, sectionCode)
      if (sections.duplicate || (sections.assigned && additional !== "yes")) {
        return { message: "This class is already open. Refresh the options to review it or add a different section." }
      }

      // All checks are complete before the first write. Any later failure
      // rolls back the department, course, section, assignment and audit.
      const selectedDepartment = existing ?? (department && !course
        ? await tx.department.create({ data: { ...scope, name: department } })
        : null)
      const selectedCourse = course ?? await tx.course.create({
        data: { ...scope, title, defaultDeliveryMode: deliveryMode, departmentId: selectedDepartment?.id },
      })
      const section = await tx.classSection.create({
        data: {
          ...scope, courseId: selectedCourse.id, termId, academicYearId: term.academicYearId,
          sectionCode, capacity, deliveryMode,
          name: `${selectedCourse.title} (${sectionCode})`,
          instructors: { create: { organizationId, instructorId, roleLabel: "PRIMARY", isPrimary: true } },
        },
        select: { id: true },
      })
      const audit = { ...scope, actorUserId: actor.id, entityId: section.id, entityType: "ClassSection" }
      await tx.auditLog.createMany({
        data: [
          { ...audit, action: "class_section.create", summary: "Created a class with a primary instructor.",
            metadata: { courseId: selectedCourse.id, departmentId: selectedDepartment?.id ?? null, academicYearId, termId,
              createdCourse: !course, createdDepartment: !!selectedDepartment && !existing } },
          { ...audit, action: "class_section.instructor.assign", summary: "Assigned instructor to class section.",
            metadata: { instructorId, roleLabel: "PRIMARY" } },
        ],
      })
      return section
    }, { timeout: 15000 })
    if ("message" in result) return result
    createdId = result.id
  } catch (error) {
    console.error("Class creation failed", { organizationId, campusId, type: error instanceof Error ? error.name : "unknown" })
    return { message: "Could not save the class. Your entries are still here. Refresh the options and try again." }
  }
  for (const path of ["/admin", "/admin/classes", "/admin/departments", "/admin/academic-calendar"]) {
    revalidatePath(path)
  }
  revalidatePath("/instructor", "layout")
  redirect(`/admin/classes?created=${encodeURIComponent(createdId)}`)
}
