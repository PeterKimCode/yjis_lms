"use client"
import { usePathname } from "next/navigation"
import { useWorkspaceLanguage } from "./workspace-preferences"
import { chooseSchool } from "@/modules/admin/school-workspace-actions"

export function SchoolPicker({schools,selected}:{schools:{id:string;name:string}[];selected?:string}){
  const path=usePathname()
  const ko=useWorkspaceLanguage()==="ko"
  if(!path.startsWith("/admin")) return null
  return <form action={chooseSchool} className="min-w-0 flex-1 max-[520px]:order-last max-[520px]:basis-full max-[520px]:px-1 max-[520px]:pb-2 sm:max-w-sm">
    <input type="hidden" name="from" value={path} />
    <select className="min-h-11 w-full truncate rounded-lg border bg-white px-2 font-semibold"
      aria-label={ko?"관리할 학교 선택":"Choose school"} key={selected || "all"} name="school"
      defaultValue={selected||""} onChange={e=>e.currentTarget.form?.requestSubmit()}>
      <option value="">{ko?"전체 학교":"All schools"}</option>
      {schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  </form>
}
