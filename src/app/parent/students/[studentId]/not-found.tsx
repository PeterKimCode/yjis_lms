import Link from "next/link"
import { Button } from "@/components/ui/button"
import { workspaceLanguage } from "@/lib/workspace-language"

export default async function StudentNotFound() {
  const ko = await workspaceLanguage() === "ko"
  return <main className="mx-auto w-full max-w-3xl space-y-5 px-4 py-10">
    <h1 className="text-2xl font-semibold">{ko ? "404 · 학생 정보를 열 수 없습니다" : "404 · Student records unavailable"}</h1>
    <p>{ko ? "학부모 첫 화면에서 연결된 자녀를 선택해 주세요." : "Choose a linked student on the family overview."}</p>
    <Button asChild><Link href="/parent">{ko ? "우리 아이 학교생활" : "Family overview"}</Link></Button>
  </main>
}
