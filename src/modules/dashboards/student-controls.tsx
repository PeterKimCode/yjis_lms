"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { LayoutList, Grid2X2, QrCode } from "lucide-react"
import { useWorkspaceLanguage, savePreference } from "@/components/workspace-preferences"
import { Button } from "@/components/ui/button"
import { Dialog, DialogTrigger, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { StudentAttendanceQr } from "@/modules/attendance/student-qr"
import { issueSchoolAttendanceQr } from "@/modules/attendance/school-actions"

export function HomeMode({simple, userId}:{simple:boolean;userId:string}) {
  const ko = useWorkspaceLanguage()==="ko"
  const router=useRouter()
  const [pending,change]=useTransition()
  return <Button variant="outline" className="min-h-11" disabled={pending} onClick={()=>{
    savePreference("lms-view-"+userId,simple?"standard":"simple")
    change(()=>router.refresh())
  }}>{simple?<LayoutList/>:<Grid2X2/>}{simple?(ko?"일반 모드":"Standard mode"):(ko?"간편 모드":"Simple mode")}</Button>
}

export function SchoolQrShortcut({date,className}:{date:string;className:string}){
  const ko=useWorkspaceLanguage()==="ko"
  const router=useRouter()
  return <Dialog onOpenChange={open=>{if(!open)router.refresh()}}>
    <DialogTrigger asChild>
      <button type="button" className={className}><QrCode aria-hidden/>{ko?"등교 QR 보여주기":"Show school QR"}</button>
    </DialogTrigger>
    <DialogContent aria-describedby={undefined}>
      <DialogTitle>{ko?"교직원에게 이 화면을 보여주세요":"Show this screen to school staff"}</DialogTitle>
      <StudentAttendanceQr key={date} sessionId={date} issueAction={issueSchoolAttendanceQr} autoShow
        prompt={ko?"QR은 12초마다 바뀝니다.":"This QR changes every 12 seconds."}
        verifiedMessage={ko?"등교가 확인됐습니다.":"School check-in recorded."} />
    </DialogContent>
  </Dialog>
}
