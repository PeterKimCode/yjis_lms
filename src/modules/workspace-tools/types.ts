export type WorkspaceHit = {
  kind: "menu" | "class" | "person"
  title: string
  titleKo?: string
  subtitle: string
  href: string
}

export type WorkspaceEvent = {
  id: string
  kind: "lesson" | "session" | "assignment" | "exam" | "school"
  edge: "start" | "end" | "due" | "date"
  title: string
  titleKo?: string
  subtitle: string
  day: string
  /** School-local HH:mm. Empty for a calendar day without a time. */
  time: string
  timeZone: string
  href: string
}

export type WorkspaceCalendar = {
  month: string
  today: string
  events: WorkspaceEvent[]
  truncated: boolean
}
