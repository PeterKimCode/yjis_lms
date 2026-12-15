"use client"

import Link from "next/link"
import { unstable_rethrow, useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PasswordInput } from "@/components/ui/password-input"
import { Switch } from "@/components/ui/switch"
import { createUserAccount } from "./quick-enrollment-actions"
import type { QuickClass, QuickSchool, UserCreationOptions } from "./quick-enrollment-types"
import { RosterContext, RosterHeading, rosterPath, type rosterNavigation } from "./quick-roster-shared"
import { roleName } from "./role-options"

const fieldClass = "flex min-w-0 flex-col gap-2 text-[15px] font-semibold"
const inputClass = "h-[46px] font-normal md:text-base"
const selectClass = "h-[46px] w-full min-w-0 rounded-lg border border-input bg-white px-2 text-base font-normal"
const schoolWide = "_school_wide"

function campusOptions(school?: QuickSchool) {
  if (!school) return []
  const all = { id: schoolWide, name: "Organization-wide" }
  return school.allowSchoolWide ? [...school.campuses, all] : school.campuses
}

function onlyCampus(school?: QuickSchool) {
  const sites = campusOptions(school)
  return sites.length === 1 ? sites[0].id : ""
}

function isFull(section: QuickClass) {
  return section.capacity !== null && section.enrolled >= section.capacity
}

type Placement = UserCreationOptions["grades"][number]

function placementLabel(item: Placement) {
  return [item.name, item.academicYear?.name, item.campus?.name].filter(Boolean).join(" / ")
}

export function UserCreationForm({ options, navigation, initialOrganizationId, usersQuery }: {
  options: UserCreationOptions
  navigation: ReturnType<typeof rosterNavigation>
  initialOrganizationId?: string
  usersQuery?: string
}) {
  const router = useRouter()
  const { schools, section, classes, roles } = options
  const studentOnly = roles.length === 1
  const [role, setRole] = useState<typeof roles[number]>("STUDENT")
  const [active, setActive] = useState(true)
  const [grade, setGrade] = useState("")
  const isStudent = role === "STUDENT"
  const initial = schools.find(s => s.id === (section?.organizationId || initialOrganizationId))
    ?? (schools.length === 1 ? schools[0] : undefined)
  const [schoolId, setSchoolId] = useState(initial?.id ?? "")
  const school = schools.find(item => item.id === schoolId)
  const campuses = campusOptions(school)
  const [campusChoice, setCampusChoice] = useState(() => section ? section.campusId ?? schoolWide : onlyCampus(initial))
  const [classId, setClassId] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ field?: string; message: string } | null>(null)
  const campus = campuses.find(item => item.id === campusChoice)
  const campusId = campusChoice === schoolWide ? null : campusChoice
  const schoolName = section?.organizationName || school?.name
  const campusName = campus?.name || section?.campusName
  const showSchool = !section && schools.length > 1
  const showCampus = !section?.campusId && school && campuses.length > 1
  const withinCampus = (item: Placement) => item.organizationId === schoolId &&
    (!campusId || !item.campusId || item.campusId === campusId)
  const grades = options.grades.filter(withinCampus)
  const homerooms = options.homerooms.filter(item =>
    withinCampus(item) && (!grade || !item.gradeLevelId || item.gradeLevelId === grade))
  const available = classes.filter(item => item.organizationId === schoolId && (!item.campusId || item.campusId === campusId))
  const target = section ?? available.find(item => item.id === classId)
  const usersSuffix = usersQuery ? `?${usersQuery}` : ""
  const users = `/admin/users${usersSuffix}`
  const back = section ? rosterPath(section.id) + navigation.query : usersQuery !== undefined ? users : navigation.classes
  const full = target && isFull(target)

  function invalid(field: string) {
    return error?.field === field ? { "aria-invalid": true, "aria-describedby": "invalid" } as const : {}
  }

  function fail(message: string, field?: string) {
    setPending(false)
    setError({ message, field })
    requestAnimationFrame(() => {
      const input = field && document.querySelector<HTMLElement>(`#student-form [name="${field}"]`)
      if (input && !input.matches(":disabled")) input.focus()
      else document.getElementById("invalid")?.focus()
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || full) return
    if (!schoolId) return fail("Choose a school.", "organizationId")
    if (!campusChoice) return fail("Choose a campus.", "campusId")
    if (classId && !target) return fail("Choose the class again.", "sectionId")
    const form = new FormData(event.currentTarget)
    const name = String(form.get("name") ?? "").trim()
    const loginId = String(form.get("loginId") ?? "").trim()
    if (!name) return fail("Enter a name.", "name")
    if (!loginId) return fail("Enter a login ID.", "loginId")
    setError(null)
    setPending(true)
    try {
      const result = await createUserAccount({
        organizationId: schoolId, campusId, sectionId: target?.id ?? null, name, loginId,
        role, isActive: active,
        studentNumber: String(form.get("studentNumber") ?? "").trim() || undefined,
        currentGradeLevelId: isStudent && grade ? grade : undefined,
        homeroomId: String(form.get("homeroomId") ?? "") || undefined,
        admissionYear: String(form.get("admissionYear") ?? "").trim() || undefined,
        password: String(form.get("password") ?? ""),
      })
      if (!result.ok) return fail(result.message, result.field)
      window.dispatchEvent(new CustomEvent("lms-toast", { detail: { message: result.message, tone: "success" } }))
      if (target) {
        const params = new URLSearchParams(navigation.query)
        params.set("tab", "enrolled")
        router.replace(`${rosterPath(target.id)}?${params}`)
      } else {
        router.replace(result.userId ? `/admin/users/${encodeURIComponent(result.userId)}${usersSuffix}` : users)
      }
    } catch (cause) {
      unstable_rethrow(cause)
      fail("Could not confirm the save. Check Users for this login ID before trying again.")
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1000px] min-w-0 wrap-anywhere">
      <RosterHeading title={studentOnly ? "New student" : "Create user"} subtitle={[schoolName, campusName].filter(Boolean).join(" / ")}
        href={back} back={section ? "Back to class" : usersQuery !== undefined ? "Users" : "Classes"} />
      {section && <RosterContext section={section} />}
      {full && <p className="mb-4 rounded-md bg-amber-50 p-3 text-amber-900" role="alert">This class is full. No student can be added.</p>}
      {!schools.length ? <p>No school is available for registration.</p> : (
        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] xl:gap-9">
          <form id="student-form" method="post" autoComplete="off" aria-busy={pending} onSubmit={submit}>
            <fieldset className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2" disabled={pending || full}>
              {!studentOnly && (
                <label className={`${fieldClass} col-span-full`} htmlFor="role">
                  Role
                  <select id="role" name="role" className={selectClass} required value={role} {...invalid("role")}
                    onChange={event => {
                      setRole(event.target.value as typeof role)
                      setGrade("")
                      setClassId("")
                      setError(null)
                    }}>
                    {roles.map(item => <option key={item} value={item}>{roleName(item)}</option>)}
                  </select>
                </label>
              )}
              {showSchool && (
                <label className={showCampus ? fieldClass : `${fieldClass} col-span-full`} htmlFor="school">
                  School
                  <select id="school" name="organizationId" className={selectClass} required value={schoolId} {...invalid("organizationId")}
                    onChange={event => {
                      const next = schools.find(item => item.id === event.target.value)
                      setSchoolId(next?.id ?? "")
                      setCampusChoice(onlyCampus(next))
                      setGrade("")
                      setClassId("")
                      setError(null)
                    }}>
                    <option value="">Choose school</option>
                    {schools.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
              )}
              {showCampus && (
                <label className={showSchool ? fieldClass : `${fieldClass} col-span-full`} htmlFor="campus">
                  {section ? "Student campus" : "Campus"}
                  <select id="campus" name="campusId" className={selectClass} required value={campusChoice} {...invalid("campusId")}
                    onChange={event => { setCampusChoice(event.target.value); setGrade(""); setClassId(""); setError(null) }}>
                    <option value="">Choose campus</option>
                    {campuses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
              )}
              <label className={`${fieldClass} col-span-full`} htmlFor="student-name">
                {isStudent ? "Student name" : "Name"}
                <Input id="student-name" name="name" className={inputClass} required maxLength={191} {...invalid("name")} />
              </label>
              <label className={fieldClass} htmlFor="login">
                Login ID
                <Input id="login" name="loginId" className={inputClass} required maxLength={191}
                  autoCapitalize="none" spellCheck={false} autoComplete="off" {...invalid("loginId")} />
              </label>
              <div className={fieldClass}>
                <label htmlFor="password">Password <span className="text-sm font-normal text-muted-foreground">(8+ characters)</span></label>
                <PasswordInput id="password" name="password" className={inputClass} required minLength={8} maxLength={72}
                  autoComplete="new-password" {...invalid("password")} />
              </div>
              {isStudent && (
                <>
                  <label className={fieldClass} htmlFor="number">
                    <span>Student number <span className="text-sm font-normal text-muted-foreground">(optional)</span></span>
                    <Input id="number" name="studentNumber" className={inputClass} maxLength={191} {...invalid("studentNumber")} />
                  </label>
                  <label className={fieldClass} htmlFor="admission-year">
                    <span>Admission year <span className="text-sm font-normal text-muted-foreground">(optional)</span></span>
                    <Input id="admission-year" name="admissionYear" inputMode="numeric" pattern="[1-9][0-9]{3}"
                      title="Enter a four-digit year" className={inputClass} maxLength={4} {...invalid("admissionYear")} />
                  </label>
                  <label className={fieldClass} htmlFor="grade">
                    Student grade
                    <select id="grade" name="currentGradeLevelId" className={selectClass} aria-label="Student grade"
                      disabled={!campusChoice || !grades.length} value={grade} {...invalid("currentGradeLevelId")}
                      onChange={event => { setGrade(event.target.value); setError(null) }}>
                      <option value="">None</option>
                      {grades.map(item => <option key={item.id} value={item.id}>{placementLabel(item)}</option>)}
                    </select>
                  </label>
                  <label className={fieldClass} htmlFor="homeroom">
                    Student homeroom
                    <select key={`${schoolId}-${campusChoice}-${grade}`} id="homeroom" name="homeroomId" className={selectClass}
                      defaultValue="" disabled={!campusChoice || !homerooms.length} {...invalid("homeroomId")}>
                      <option value="">None</option>
                      {homerooms.map(item => <option key={item.id} value={item.id}>{placementLabel(item)}</option>)}
                    </select>
                  </label>
                </>
              )}
              {isStudent && !section && options.canEnroll && active && (
                <label className={`${fieldClass} col-span-full`} htmlFor="course">
                  <span>Class <span className="text-sm font-normal text-muted-foreground">(optional)</span></span>
                  <select id="course" name="sectionId" className={selectClass} value={classId} disabled={!campusChoice}
                    onChange={event => { setClassId(event.target.value); setError(null) }} {...invalid("sectionId")}>
                    <option value="">Account only</option>
                    {available.map(item => (
                      <option key={item.id} value={item.id} disabled={isFull(item)}>
                        {[item.name, item.department, item.instructor, item.term].filter(Boolean).join(" / ")}{isFull(item) ? " (full)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!studentOnly && (
                <label className="col-span-full flex min-h-11 items-center gap-2 text-sm font-medium">
                  <Switch name="isActive" checked={active} onChange={event => {
                    setActive(event.target.checked)
                    setClassId("")
                    setError(null)
                  }} />
                  Active
                </label>
              )}
              {error && <p id="invalid" role="alert" tabIndex={-1} className="col-span-full rounded-md bg-red-50 p-3 text-red-800">{error.message}</p>}
            </fieldset>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
              <Button variant="outline" asChild><Link href={back} onNavigate={event => { if (pending) event.preventDefault() }}>Cancel</Link></Button>
              <Button id="save-student" type="submit" disabled={pending || full} className="min-w-0 flex-1 sm:min-w-44 sm:flex-none">
                {pending ? "Saving…" : target ? "Create & enroll" : isStudent ? "Create student" : "Create user"}
              </Button>
            </div>
          </form>
          <section className="rounded-lg border-l-4 border-[#E9B97A] bg-[#FDF9F1] p-5 sm:p-6">
            <h2 className="text-sm font-medium text-muted-foreground">Account preview</h2>
            <p className="mt-3 text-xl font-semibold sm:text-2xl">{schoolName || "Choose school"}</p>
            {campusName && <p className="mt-2">{campusName}</p>}
            <dl className="mt-5 divide-y border-t">
              <div className="flex justify-between gap-2 py-3"><dt className="text-sm text-muted-foreground">Role</dt><dd className="font-medium">{roleName(role)}</dd></div>
              <div className="flex justify-between gap-2 py-3"><dt className="text-sm text-muted-foreground">Status</dt><dd className="font-medium">{active ? "Active" : "Inactive"}</dd></div>
              {isStudent && !section && <div className="pt-3"><dt className="text-sm text-muted-foreground">Class</dt>
                <dd className="font-medium">{target?.name ?? "Account only"}</dd>
                {target && <dd className="mt-1 text-sm">{[target.department, target.instructor, target.term].filter(Boolean).join(" · ")}</dd>}
              </div>}
            </dl>
          </section>
        </div>
      )}
    </div>
  )
}
