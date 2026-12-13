import type { saveVideoProgress } from "./actions"

type Snapshot = Parameters<typeof saveVideoProgress>[0]
type SavedProgress = Awaited<ReturnType<typeof saveVideoProgress>>
type SaveEvent =
  | { status: "saving" | "failed" }
  | { status: "saved"; progress: SavedProgress; savedAt: Date }

// A snapshot includes all watched intervals. Only the latest one needs to wait
// behind an active save, and the same data can be retried while paused.
export function createProgressSaver(
  write: typeof saveVideoProgress,
  notify: (event: SaveEvent) => void
) {
  let latest: Snapshot | null = null
  let saving = false

  async function flush() {
    if (saving || !latest) return
    saving = true
    while (latest) {
      const snapshot: Snapshot = latest
      notify({ status: "saving" })
      try {
        const progress = await write(snapshot)
        notify({ status: "saved", progress, savedAt: new Date() })
        if (latest === snapshot) latest = null
      } catch {
        if (latest === snapshot) {
          notify({ status: "failed" })
          break
        }
      }
    }
    saving = false
  }

  return {
    save(snapshot: Snapshot) {
      latest = snapshot
      return flush()
    },
    retry: flush,
  }
}
