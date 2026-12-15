"use server"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { requireAnyRole } from "@/modules/auth/permissions"
import { getPrismaClient } from "@/lib/prisma"
import { schoolViewName } from "@/lib/school-workspace"

export async function chooseSchool(form:FormData) {
  const user=await requireAnyRole(["SUPER_ADMIN"])
  const id=form.get("school")
  if (typeof id!=="string" || (id && !await getPrismaClient().organization.findUnique({where:{id}, select:{id:true}}))) return
  const jar=await cookies()
  jar.set("lms-school-"+user.id,id,{httpOnly:true,sameSite:"lax",path:"/",maxAge:id?31536000:0})
  // Stay on lists, but drop filters and record IDs from the previous school.
  const path = form.get("from")
  const lists = ["/admin/users", "/admin/classes", "/admin/attendance", "/admin/attendance/today",
    "/admin/attendance/qr", "/admin/academic-calendar", "/admin/boards", "/admin/files",
    "/admin/grades-documents", "/admin/enrollment-requests",
    "/admin/grades-documents?tab=requests&status=PENDING", "/admin/enrollment-requests?status=PENDING",
    "/admin/login-notices", "/admin/campuses",
    "/admin/departments", "/admin/grade-levels", "/admin/homerooms", "/admin/organizations"]
  redirect(typeof path === "string" && lists.includes(path) ? path : "/admin")
}
export async function saveSchoolView(form:FormData) {
  const user=await requireAnyRole(["SUPER_ADMIN"])
  const organizationId=form.get("school"), mode=form.get("mode")
  if (typeof organizationId!=="string" || typeof mode!=="string" || !["standard","simple","university","campus"].includes(mode)) return
  await getPrismaClient().$transaction(async tx=>{
    await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id"=${organizationId} FOR UPDATE`
    const where={organizationId,campusId:null,classSectionId:null,name:schoolViewName}
    const current=await tx.academicPolicy.findFirst({where,orderBy:{createdAt:"desc"}})
    if (current) await tx.academicPolicy.update({where:{id:current.id},data:{settings:mode}})
    else await tx.academicPolicy.create({data:{...where,settings:mode}})
    await tx.auditLog.create({data:{actorUserId:user.id,organizationId,entityId:organizationId,
      action:"organization.student_home.update",entityType:"Organization",metadata:{mode}}})
  })
  revalidatePath("/student")
  revalidatePath("/admin")
  redirect("/admin?organizationId="+encodeURIComponent(organizationId)+"&viewSaved=1")
}
