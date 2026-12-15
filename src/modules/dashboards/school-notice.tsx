import { Megaphone } from "lucide-react"
import { FormDialog } from "@/components/form-dialog"
import { getPrismaClient } from "@/lib/prisma"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { workspaceLanguage } from "@/lib/workspace-language"

// Only the same public notices as on the login page. Do not use internal board posts.
export async function SchoolNotice({ organizationId }: { organizationId?: string | null }) {
  if (!organizationId) return null
  const now = new Date()
  const [notice] = await getPrismaClient().loginNotice.findMany({
    where: {
      organizationId, isPublished: true, organization: { isActive: true, showOnLogin: true },
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    },
    select: { title: true, body: true, createdAt: true, organization: { select: { name: true, timezone: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 1,
  })
  if (!notice) return null
  const ko = await workspaceLanguage() === "ko"
  const title = ko ? "학교 공지" : "School notice"
  return <section aria-label={title} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-[#F3F6F5] px-4 py-2">
    <Megaphone aria-hidden className="size-5 shrink-0 text-[#22624C]" />
    <div className="min-w-0 flex-1 basis-56 wrap-anywhere text-base">
      <h2 className="mr-3 inline font-semibold">{title}</h2>
      {notice.title}
    </div>
    <FormDialog trigger={ko ? "공지 읽기" : "Read notice"} variant="outline" title={notice.title}
      triggerClassName="min-h-11 border-transparent bg-transparent text-primary underline underline-offset-4 shadow-none">
      <p className="mb-4 text-sm text-muted-foreground">{notice.organization.name} · {ko
        ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: notice.organization.timezone || "Asia/Seoul" }).format(notice.createdAt)
        : formatDateTimeInTimeZone(notice.createdAt, notice.organization.timezone)}</p>
      <p className="whitespace-pre-wrap wrap-anywhere text-base leading-relaxed">{notice.body}</p>
    </FormDialog>
  </section>
}
