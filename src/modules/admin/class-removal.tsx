import { getPrismaClient } from "@/lib/prisma"
import { isSuperAdmin, type requireAdmin } from "./access"
import { DeleteStatusBanner } from "./components"
import {
  PendingResourceDeletionRequests, ResourceDeleteControl, ResourceDeletionStatusBanners,
} from "./resource-deletion-components"

type Entity = "course" | "classSection"
const list = "/admin/classes"

export async function ClassRemoval({ id, name, admin, entity = "classSection" }: {
  id: string
  name: string
  admin: Awaited<ReturnType<typeof requireAdmin>>
  entity?: Entity
}) {
  const db = getPrismaClient()
  const direct = isSuperAdmin(admin)
  const requested = !direct && await db.resourceDeletionRequest.findFirst({
    where: { entityId: id, entityType: entity, status: "PENDING", requestedById: admin.id },
    select: { id: true },
  })
  const label = entity === "course" ? "subject" : "class"
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
      <h2 className="font-semibold">{direct ? "Delete" : "Request deletion of"} {label}</h2>
      <ResourceDeleteControl canDeleteDirectly={direct} entity={entity} id={id}
        isRequested={!!requested} label={name} returnPath={list} />
    </section>
  )
}

export async function ClassNotices({ query, superAdmin, organizationId, classIds, subjectIds }: {
  query: Record<string, string | string[] | undefined>
  superAdmin: boolean
  organizationId?: string
  classIds: string[]
  subjectIds: string[]
}) {
  const value = (key: string) => typeof query[key] === "string" ? query[key] : undefined
  const params = {
    deleteRequested: value("deleteRequested"), requestError: value("requestError"),
    reviewed: value("reviewed"), reviewError: value("reviewError"),
  }
  const label = (params.deleteRequested || params.requestError || params.reviewError || value("entity")) === "course"
    ? "Subject" : "Class"
  const returnPath = organizationId ? `${list}?organizationId=${encodeURIComponent(organizationId)}` : list
  const pending = superAdmin ? await getPrismaClient().resourceDeletionRequest.findMany({
    where: { status: "PENDING", organizationId: organizationId || undefined, OR: [
      { entityType: "course", entityId: { in: subjectIds } },
      { entityType: "classSection", entityId: { in: classIds } },
    ] },
    select: {
      id: true, entityType: true, entityName: true, entityId: true, requestedAt: true,
      organization: { select: { name: true } }, requestedBy: { select: { name: true, email: true } },
    },
    orderBy: { requestedAt: "desc" },
  }) : []
  return <>
    <DeleteStatusBanner deleted={value("deleted")} deleteError={value("deleteError")} />
    <ResourceDeletionStatusBanners entityLabel={label} params={params} />
    {value("saveError") && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{value("saveError")?.slice(0, 300)}</p>}
    {pending.length > 0 && <div id="deletions" tabIndex={-1} className="scroll-mt-32 space-y-3">
      {(["classSection", "course"] as const).map(entity => (
        <PendingResourceDeletionRequests key={entity} requests={pending.filter(p => p.entityType === entity)}
          returnPath={returnPath} title={entity === "course" ? "Subject deletion requests" : "Class deletion requests"} />
      ))}
    </div>}
  </>
}
