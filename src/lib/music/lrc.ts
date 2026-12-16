// .lrc lyrics parser + sync helpers.

export interface LrcLine {
  time: number // seconds
  text: string
}

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

/** Parse LRC text into sorted timed lines. Returns [] when no time tags exist. */
export function parseLrc(text: string): LrcLine[] {
  if (!text) return []
  const lines: LrcLine[] = []
  for (const raw of text.split(/\r\n|\n|\r/)) {
    TIME_TAG.lastIndex = 0
    const stamps: number[] = []
    let m: RegExpExecArray | null
    let lastEnd = 0
    while ((m = TIME_TAG.exec(raw)) !== null) {
      const min = parseInt(m[1], 10)
      const sec = parseInt(m[2], 10)
      const fracRaw = m[3] ?? '0'
      const frac = parseInt(fracRaw, 10) / Math.pow(10, fracRaw.length)
      if (Number.isFinite(min) && Number.isFinite(sec)) {
        stamps.push(min * 60 + sec + frac)
      }
      lastEnd = TIME_TAG.lastIndex
    }
    if (!stamps.length) continue
    const content = raw.slice(lastEnd).trim()
    for (const t of stamps) {
      lines.push({ time: t, text: content })
    }
  }
  lines.sort((a, b) => a.time - b.time)
  return lines
}

/** Index of the active line for playback time t (-1 before first line). */
export function activeLrcIndex(lines: LrcLine[], t: number): number {
  let lo = 0
  let hi = lines.length - 1
  let res = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].time <= t) {
      res = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return res
}

/** True when embedded lyrics text looks like LRC (starts with a time tag). */
export function looksLikeLrc(text: string): boolean {
  return /^\s*\[\d{1,3}:\d{1,2}/.test(text)
}

/** Split plain lyrics (no timestamps) into display lines. */
export function plainLyricsLines(text: string): string[] {
  return text
    .split(/\r\n|\n|\r/)
    .map((l) => l.trim())
    .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''))
}
