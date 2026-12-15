import { redirectClassList } from "@/modules/admin/legacy-classes"

export default async function LegacyPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  redirectClassList(await searchParams, true)
}
