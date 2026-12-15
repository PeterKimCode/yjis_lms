import Link from "next/link"
import { redirect } from "next/navigation"
import { List } from "lucide-react"

import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { isSuperAdmin, requireAdmin } from "@/modules/admin/access"
import { QuickClassForm } from "@/modules/admin/quick-class-create-form"
import { getClassSetup } from "@/modules/admin/quick-class-create-data"

export const metadata = { title: "Create class" }

export default async function NewClassPage({ searchParams }: {
  searchParams: Promise<{ organizationId?: string; campusId?: string }>
}) {
  const admin = await requireAdmin()
  if (!isSuperAdmin(admin)) redirect("/admin/classes")
  const params = await searchParams
  const db = getPrismaClient()
  const schools = await db.organization.findMany({
    where: { isActive: true },
    select: { id: true, name: true, slug: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  })
  const school = schools.find(item => item.id === (params.organizationId || admin.organizationId)) ??
    (!params.organizationId ? schools[0] : null)
  const setup = school ? await getClassSetup(db, school.id) : null

  return (
    <div className="mx-auto w-full max-w-[1000px]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <h1 className="text-2xl font-bold sm:text-3xl">Create class</h1>
        <Button asChild variant="outline" className="px-3 max-sm:text-sm">
          <Link href="/admin/classes"><List aria-hidden />All classes</Link>
        </Button>
      </div>
      {setup ? (
        <QuickClassForm key={setup.id} setup={setup} schools={schools} initialCampus={params.campusId} />
      ) : (
        <p role="alert">
          No active school selected.{" "}
          <Link className="underline" href={schools.length ? "/admin/classes/new" : "/admin/organizations"}>
            {schools.length ? "Choose a school" : "Manage schools"}
          </Link>
        </p>
      )}
    </div>
  )
}
