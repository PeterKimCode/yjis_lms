"use client"

import { createContext, useContext, useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Settings2, Smartphone, Star } from "lucide-react"
import { Dialog, DialogContent, DialogTrigger, DialogTitle } from "./ui/dialog"
import { Button } from "./ui/button"

type Language = "ko" | "en"
const LanguageContext = createContext<Language>("en")
export const WorkspaceLanguageProvider = LanguageContext.Provider
export const useWorkspaceLanguage = () => useContext(LanguageContext)

export function savePreference(key: string, value: string) {
  document.cookie = key + "=" + encodeURIComponent(value) + "; Path=/; SameSite=Lax; Max-Age=31536000"
}

export function LanguageSwitch() {
  const language = useWorkspaceLanguage()
  const router = useRouter()
  return <label className="inline-flex flex-wrap items-center gap-2 font-medium">
    {language === "ko" ? "언어" : "Language"}
    <select className="h-11 rounded-lg border bg-white px-3" value={language} onChange={event => {
      const reload = !!document.querySelector(".goog-te-combo")
      savePreference("lms-language",event.target.value)
      document.cookie = "googtrans=; Path=/; Max-Age=0"
      if (reload) window.location.reload()
      else router.refresh()
    }}>
      <option value="en">English</option><option value="ko">한국어</option>
    </select>
  </label>
}

type InstallEvent = Event & { prompt: () => Promise<void> }
export function WorkspacePreferences({initialSize}: {initialSize:number}) {
  const ko = useWorkspaceLanguage() === "ko"
  const [size,setSize] = useState(initialSize)
  const [open,setOpen] = useState(false)
  const [install,setInstall] = useState<InstallEvent>()
  useEffect(() => {
    const capture = (event:Event) => { event.preventDefault(); setInstall(event as InstallEvent) }
    const clear = () => setInstall(undefined)
    window.addEventListener("beforeinstallprompt", capture)
    window.addEventListener("appinstalled",clear)
    return () => {
      window.removeEventListener("beforeinstallprompt",capture)
      window.removeEventListener("appinstalled",clear)
    }
  },[])
  const label = ko ? "화면 설정" : "Display settings"
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button aria-label={label} title={label} variant="ghost" size="icon" className="size-11"><Settings2 className="size-5" /></Button></DialogTrigger>
    <DialogContent aria-describedby={undefined}>
      <DialogTitle>{label}</DialogTitle>
      <LanguageSwitch />
      <fieldset className="space-y-2">
        <legend className="font-semibold">{ko ? "글자 크기" : "Text size"}</legend>
        <div className="flex flex-wrap gap-2">
        {[16,18,20].map((px,i)=><Button key={px} variant={size===px?"default":"outline"} aria-pressed={size===px}
          onClick={()=>{
            savePreference("lms-size", String(px))
            document.documentElement.style.fontSize = px + "px"
            setSize(px)
          }}>{(ko ? ["보통","크게","아주 크게"] : ["Regular","Large","Extra large"])[i]}</Button>)}
        </div>
      </fieldset>
      <Button variant="outline" className="justify-start" onClick={()=>{
        setOpen(false)
        requestAnimationFrame(()=>window.dispatchEvent(new Event("lms-open-favorites")))
      }}><Star />{ko?"즐겨찾기와 최근 방문":"Favorites and recent visits"}</Button>
      {install ? <Button onClick={()=>{void install.prompt(); setInstall(undefined)}}><Smartphone />{ko?"홈 화면에 추가":"Install LMS"}</Button>
        : <p className="border-t pt-3 text-sm">{ko?"휴대폰에서 브라우저의 공유 또는 메뉴를 열고 ‘홈 화면에 추가’를 선택하세요.":"On your phone, open Share or the browser menu and choose Add to Home Screen."}</p>}
    </DialogContent>
  </Dialog>
}

const labels:Record<string,string> = {
  "Overview":"첫 화면", "Family overview":"우리 아이 학교생활", "Home":"홈", "Classes":"수업", "My classes":"내 수업",
  "Tasks":"할 일", "Messages":"메시지", "Children":"자녀", "Alerts":"알림","Notifications":"알림","School attendance":"학교 출석",
  "Assignments":"과제","Exams / Quiz":"시험 / 퀴즈","Browse classes":"수업 둘러보기","Help & Contact":"도움말 및 문의","Logout":"로그아웃",
  "School operations":"학교 운영","Communication & resources":"소통 및 자료","System":"시스템",
  "Academic setup":"학사 설정","Grades & Documents":"성적 및 증명서","Enrollment requests":"수강 신청","Login notices":"로그인 공지",
  "Users":"사용자","Attendance":"출석","Boards":"게시판","Files":"파일","Audit Logs":"감사 기록","Organizations":"학교",
  "Campuses":"캠퍼스","Departments":"학과","Grade Levels":"학년","Homerooms":"반","Policies":"학교 정책","Academic Calendar":"학사 일정",
  "Super Admin":"슈퍼 관리자","School Admin":"학교 관리자","Academic Staff":"학사 직원","Instructor":"교수","Student":"학생","Parent":"학부모",
}
export function useMenuText(){
  const ko=useWorkspaceLanguage()==="ko"
  return (label:string)=>ko ? label.replace(/^([^()]+?)( \(\d+\))?$/,(_,name,count)=>(labels[name]??name)+(count??"")):label
}
export function MenuText({label}:{label:string}){
  const text=useMenuText()
  return <>{text(label)}</>
}
