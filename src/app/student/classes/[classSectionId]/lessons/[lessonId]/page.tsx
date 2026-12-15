import { HelpTooltip } from "@/components/help-tooltip"
import { UserRole, VideoProvider } from "@prisma/client"
import { cookies } from "next/headers"
import { notFound } from "next/navigation"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { getPrismaClient } from "@/lib/prisma"
import { formatDateTimeInTimeZone } from "@/lib/timezone"
import { AttendanceBadge } from "@/modules/attendance/status-display"
import { EmptyState } from "@/modules/dashboards/components"
import { getPublishedLessonForStudent } from "@/modules/dashboards/data"
import { requireAnyRole } from "@/modules/auth/permissions"
import { markLessonViewed } from "@/modules/learning/actions"
import { VideoProgressPlayer } from "@/modules/learning/video-progress-player"
import { YouTubePlayer } from "@/modules/learning/youtube-player"
import { parseYouTubeVideoId } from "@/modules/learning/video"

export default async function StudentLessonPage({
  params,
}: {
  params: Promise<{ classSectionId: string; lessonId: string }>
}) {
  const user = await requireAnyRole([UserRole.STUDENT])
  const { classSectionId, lessonId } = await params
  const lesson = await getPublishedLessonForStudent({
    studentId: user.id,
    classSectionId,
    lessonId,
  })

  if (!lesson) {
    notFound()
  }

  if (lesson.contentType !== "VIDEO") {
    await markLessonViewed({ classSectionId, lessonId: lesson.id })
  }

  const overview = await getPrismaClient().classSection.findUnique({
    where: { id: classSectionId },
    select: {
      organization: { select: { timezone: true } },
      lessons: {
        where: { isPublished: true },
        orderBy: [{ week: { sort: "asc", nulls: "last" } }, { sequence: "asc" }, { id: "asc" }],
        select: {
          id: true, title: true, week: true, contentType: true, availableFrom: true, availableUntil: true,
          videoProgress: {
            where: { studentId: user.id },
            select: { completed: true, progressRate: true },
            take: 1,
          },
        },
      },
      attendanceSessions: {
        where: { records: { some: { studentId: user.id } } },
        orderBy: { takenAt: "desc" },
        take: 3,
        select: {
          id: true, title: true, takenAt: true,
          records: { where: { studentId: user.id }, select: { status: true }, take: 1 },
        },
      },
    },
  })
  if (!overview) notFound()
  const now = new Date()
  const index = overview.lessons.findIndex(item => item.id === lesson.id)
  const next = index < 0 ? undefined : overview.lessons.slice(index + 1).find(item =>
    (!item.availableFrom || item.availableFrom <= now) && (!item.availableUntil || item.availableUntil >= now))
  const preference = "lms-autoplay-" + user.id
  const sequence = {
    preference, auto: (await cookies()).get(preference)?.value === "1",
    next: next ? {
      id: next.id, title: next.title, video: next.contentType === "VIDEO",
      href: `/student/classes/${classSectionId}/lessons/${next.id}`,
    } : null,
  }
  const groups = lesson.classSection.lessonGroupTitles as Record<string, string> | null
  const finished = overview.lessons.filter((item) => item.videoProgress[0]?.completed).length
  const progress = lesson.videoProgress[0]
  const youtubeVideoId =
    lesson.videoProvider === VideoProvider.YOUTUBE && lesson.videoUrl
      ? parseYouTubeVideoId(lesson.videoUrl)
      : null
  const html5VideoUrl =
    lesson.videoProvider === VideoProvider.HTML5
      ? lesson.videoUrl ??
        (lesson.videoFileAsset
          ? `/api/files/${lesson.videoFileAsset.id}/download`
          : null)
      : null

  return (
    <main className="role-student-surface flex-1 px-4 py-8">
      <div className="mx-auto min-w-0 w-full max-w-6xl space-y-6 wrap-anywhere">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{lesson.classSection.course.title}</h1>
            <p className="text-sm text-muted-foreground">{lesson.classSection.name}</p>
          </div>
          <nav className="flex flex-wrap gap-2" aria-label="Lesson navigation">
            <Button asChild variant="outline">
              <Link href="/student">Overview</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/student/classes/${classSectionId}`}>Back to class</Link>
            </Button>
          </nav>
        </div>
        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className="min-w-0 space-y-4">
            <h2 className="text-xl font-semibold">{lesson.title}</h2>
            {lesson.description && (lesson.contentType === "FILE" || lesson.contentType === "VIDEO") ? (
              <p className="whitespace-pre-wrap leading-relaxed">{lesson.description}</p>
            ) : null}
            {lesson.contentType === "FILE" ? (
              lesson.videoFileAsset ? (
                <div className="rounded-lg border bg-white p-4">
                  <p className="font-medium lms-help-heading">{lesson.videoFileAsset.originalName}<HelpTooltip>Download or open the lesson file through the LMS.</HelpTooltip></p>
                  <Button asChild className="mt-3" size="sm">
                    <Link
                      href={`/api/files/${lesson.videoFileAsset.id}/download`}
                      target="_blank"
                    >
                      Download file
                    </Link>
                  </Button>
                </div>
              ) : (
                <EmptyState>No file has been attached to this lesson yet.</EmptyState>
              )
            ) : lesson.contentType !== "VIDEO" ? (
              <div className="rounded-lg border bg-white p-4">
                <p className="font-medium">Marked complete</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Opening this {lesson.contentType.toLowerCase()} lesson records it
                  as completed.
                </p>
                {lesson.description ? (
                  <p className="mt-4 whitespace-pre-wrap leading-relaxed">
                    {lesson.description}
                  </p>
                ) : null}
              </div>
            ) : youtubeVideoId ? (
              <YouTubePlayer
                classSectionId={classSectionId}
                key={lesson.id}
                sequence={sequence}
                initialCompleted={progress?.completed ?? false}
                initialDurationSeconds={
                  progress?.durationSeconds ?? lesson.durationSeconds ?? 0
                }
                initialPositionSeconds={progress?.lastPositionSeconds ?? 0}
                initialProgressRate={Number(progress?.progressRate ?? 0)}
                initialWatchedSeconds={progress?.watchedSeconds ?? 0}
                initialWatchedIntervals={progress?.watchedIntervals}
                lessonId={lesson.id}
                videoId={youtubeVideoId}
              />
            ) : lesson.videoProvider === VideoProvider.YOUTUBE ? (
              <EmptyState>This YouTube lesson has an invalid video URL.</EmptyState>
            ) : html5VideoUrl ? (
              <VideoProgressPlayer
                classSectionId={classSectionId}
                durationSeconds={lesson.durationSeconds}
                key={lesson.id}
                sequence={sequence}
                initialCompleted={progress?.completed ?? false}
                initialLastPositionSeconds={progress?.lastPositionSeconds ?? 0}
                initialProgressRate={Number(progress?.progressRate ?? 0)}
                initialWatchedSeconds={progress?.watchedSeconds ?? 0}
                initialWatchedIntervals={progress?.watchedIntervals}
                lessonId={lesson.id}
                videoUrl={html5VideoUrl}
              />
            ) : lesson.videoFileAsset ? (
              <EmptyState>
                Video file metadata exists, but playback from local MinIO is not
                configured yet.
              </EmptyState>
            ) : (
              <EmptyState>No video has been attached to this lesson yet.</EmptyState>
            )}
          </section>
          <aside className="min-w-0 space-y-5">
            <section aria-label="Lesson progress">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <h2 className="text-xl font-semibold">Lessons</h2>
                <span className="text-sm tabular-nums">{finished} / {overview.lessons.length} complete</span>
              </div>
              <ol className="max-h-[26rem] divide-y overflow-y-auto">
                {overview.lessons.map((item) => {
                  const current = item.id === lesson.id
                  const saved = item.videoProgress[0]
                  const group = groups?.[String(item.week ?? 0)] || (item.week ? `Week ${item.week}` : "")
                  return (
                    <li key={item.id} className={`flex items-center justify-between gap-2 px-2 py-3 ${current ? "bg-amber-50" : ""}`}>
                      <div className="min-w-0">
                        <p className="font-medium">{item.title}</p>
                        <p className="text-sm text-muted-foreground">
                          {group && `${group} · `}
                          {saved?.completed ? "Completed" : current && lesson.contentType === "VIDEO"
                            ? "Video lesson" : saved ? `${Number(saved.progressRate).toFixed(0)}% watched` : "Not started"}
                        </p>
                      </div>
                      {current ? <span className="text-sm font-semibold" aria-current="page">Current</span> : (
                        <Button asChild size="lg" variant="outline">
                          <Link prefetch={false} href={`/student/classes/${classSectionId}/lessons/${item.id}`}
                            aria-label={`${saved?.completed ? "Review" : "Open"} ${item.title}`}>
                            {saved?.completed ? "Review" : "Open"}
                          </Link>
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ol>
            </section>
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                <h2 className="text-xl font-semibold">Class attendance</h2>
                <Button asChild size="lg" variant="outline">
                  <Link href={`/student/classes/${classSectionId}?tab=attendance`}>All records</Link>
                </Button>
              </div>
              {overview.attendanceSessions.length ? overview.attendanceSessions.map((session) => (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b py-3" key={session.id}>
                  <div>
                    <p>{session.title ?? "Attendance"}</p>
                    <p className="text-sm text-muted-foreground">{formatDateTimeInTimeZone(session.takenAt, overview.organization.timezone)}</p>
                  </div>
                  {session.records[0] && <AttendanceBadge status={session.records[0].status} />}
                </div>
              )) : <p className="py-3 text-sm text-muted-foreground">No attendance records yet.</p>}
            </section>
          </aside>
        </div>
      </div>
    </main>
  )
}
