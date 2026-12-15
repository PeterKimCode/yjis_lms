"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { LessonContinuation, consumeAutoPlay, type LessonSequence } from "./lesson-continuation"
import { useProgressSave } from "./use-progress-save"
import {
  addWatchedInterval,
  getWatchedSeconds,
  isLikelySeek,
  readWatchedIntervals,
  type WatchedInterval,
} from "@/modules/learning/watch-intervals"

export function VideoProgressPlayer({
  classSectionId,
  lessonId,
  videoUrl,
  durationSeconds,
  initialLastPositionSeconds = 0,
  initialWatchedSeconds = 0,
  initialWatchedIntervals,
  initialProgressRate = 0,
  initialCompleted = false,
  sequence,
}: {
  classSectionId: string
  lessonId: string
  videoUrl: string
  durationSeconds?: number | null
  initialLastPositionSeconds?: number
  initialWatchedIntervals?: unknown
  initialWatchedSeconds?: number
  initialProgressRate?: number
  initialCompleted?: boolean
  sequence: LessonSequence
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const intervalsRef = useRef<WatchedInterval[]>(readWatchedIntervals(initialWatchedIntervals, initialWatchedSeconds))
  const lastSampleRef = useRef<number | null>(null)
  const watchedRef = useRef(Math.max(0, initialWatchedSeconds))
  const [duration, setDuration] = useState(durationSeconds || 0)
  const [lastPositionSeconds, setLastPositionSeconds] = useState(
    Math.max(0, initialLastPositionSeconds)
  )
  const [ended, setEnded] = useState(false)
  const { save, saveStatus, progressRate, completed, saved } = useProgressSave(initialProgressRate, initialCompleted)
  const [hasRestoredPosition, setHasRestoredPosition] = useState(false)

  const persist = useCallback(() => {
    const video = videoRef.current
    if (!video) return

    const previousTime = lastSampleRef.current
    if (previousTime !== null && !video.seeking && video.currentTime > previousTime && !isLikelySeek(previousTime, video.currentTime, 5)) {
      intervalsRef.current = addWatchedInterval(intervalsRef.current, previousTime, video.currentTime)
    }
    lastSampleRef.current = video.currentTime
    const measuredDuration = Number.isFinite(video.duration)
      ? Math.floor(video.duration)
      : 0
    const measuredPosition = Math.floor(video.currentTime)
    const sessionWatchedSeconds = getWatchedSeconds(intervalsRef.current)
    const nextWatchedSeconds = Math.max(
      watchedRef.current,
      sessionWatchedSeconds
    )

    if (nextWatchedSeconds <= 0 && measuredPosition <= 0) return

    watchedRef.current = nextWatchedSeconds
    return save({
      classSectionId,
      lessonId,
      watchedSeconds: nextWatchedSeconds,
      watchedIntervals: intervalsRef.current,
      durationSeconds: measuredDuration || durationSeconds || 0,
      lastPositionSeconds: measuredPosition,
    })
  }, [classSectionId, durationSeconds, lessonId, save])

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (videoRef.current && !videoRef.current.paused) void persist()
    }, 15000)

    return () => window.clearInterval(intervalId)
  }, [persist])

  return (
    <div className="space-y-3">
      <video
        className="aspect-video w-full rounded-md border bg-black"
        controls
        playsInline
        onEnded={() => { setEnded(true); void persist() }}
        onLoadedMetadata={() => {
          const video = videoRef.current
          if (!video) return
          if (Number.isFinite(video.duration)) setDuration(Math.floor(video.duration))
          if (consumeAutoPlay(sequence, lessonId)) void video.play().catch(() => { /* Use native play if blocked. */ })
          if (hasRestoredPosition || initialLastPositionSeconds <= 0) {
            return
          }
          video.currentTime = Math.min(
            initialLastPositionSeconds,
            Math.max(0, video.duration - 1)
          )
          setHasRestoredPosition(true)
        }}
        onPause={(event) => { if (!event.currentTarget.ended) void persist() }}
        onPlay={(event) => {
          setEnded(false)
          lastSampleRef.current = event.currentTarget.currentTime < 1 ? 0 : event.currentTarget.currentTime
        }}
        onSeeking={() => { lastSampleRef.current = null }}
        onSeeked={(event) => { lastSampleRef.current = event.currentTarget.currentTime }}
        onTimeUpdate={(event) => {
          const position = Math.floor(event.currentTarget.currentTime)
          const previousTime = lastSampleRef.current

          if (
            !event.currentTarget.seeking &&
            previousTime !== null &&
            event.currentTarget.currentTime > previousTime &&
            !isLikelySeek(previousTime, event.currentTarget.currentTime, 5)
          ) {
            intervalsRef.current = addWatchedInterval(
              intervalsRef.current,
              previousTime,
              event.currentTarget.currentTime
            )
            const nextWatchedSeconds = Math.max(
              watchedRef.current,
              getWatchedSeconds(intervalsRef.current)
            )
            watchedRef.current = nextWatchedSeconds
          }

          lastSampleRef.current = event.currentTarget.currentTime
          setLastPositionSeconds(position)
        }}
        ref={videoRef}
        src={videoUrl}
      />
      <LessonContinuation sequence={sequence} ended={ended} saved={saved} completed={completed}
        rate={progressRate} duration={duration} position={lastPositionSeconds}>
        {saveStatus}
      </LessonContinuation>
    </div>
  )
}
