export function videoKey(file: Pick<File, "name" | "size" | "lastModified">) {
  return JSON.stringify([file.name, file.size, file.lastModified])
}

export function validVideo(file: Pick<File, "name" | "size">) {
  return file.size > 0 && file.size <= 500 * 1024 * 1024 && /\.(mp4|webm|mov|m4v)$/i.test(file.name)
}

export function moveVideo<T extends { saved: boolean }>(items: T[], from: number, by: -1 | 1) {
  const to = from + by
  if (!items[from] || !items[to] || items[from].saved || items[to].saved) return items
  const next = items.slice()
  next[to] = items[from]
  next[from] = items[to]
  return next
}
