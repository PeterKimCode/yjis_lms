import "server-only"
import { cookies } from "next/headers"
import { cache } from "react"
import { getPrismaClient } from "@/lib/prisma"
import { getCurrentUser } from "@/modules/auth/permissions"

// A personal list filter. It must never grant a role or alter record-level permissions.
export const schoolFilter = cache(async () => {
  const account = await getCurrentUser()
  if (!account?.roleAssignments.some(a => a.role === "SUPER_ADMIN")) return undefined
  const id = (await cookies()).get("lms-school-" + account.id)?.value
  if (!id) return undefined
  return (await getPrismaClient().organization.findUnique({where:{id}, select:{id:true}}))?.id
})

export const schoolViewName = "Student workspace"
export const schoolView = cache(async (organizationId:string)=>{
  const policy=await getPrismaClient().academicPolicy.findFirst({
    where:{organizationId,campusId:null,classSectionId:null,name:schoolViewName},
    select:{settings:true},orderBy:{createdAt:"desc"}
  })
  const mode=policy?.settings
  if (mode==="campus" || mode==="university" || mode==="simple") return mode
  return "standard" as const
})
