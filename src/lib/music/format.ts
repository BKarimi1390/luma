export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

/** Remaining time as "−m:ss" (typographic minus), ceiled so it never shows less than actual. */
export function formatRemaining(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '−0:00'
  return `−${formatTime(Math.ceil(sec))}`
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = bytes
  let u = -1
  do {
    v /= 1024
    u++
  } while (v >= 1024 && u < units.length - 1)
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[u]}`
}

export function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
  } catch {
    return '—'
  }
}

/** Deterministic 0..1 pseudo-random from string id (for decorative waveforms). */
export function hashUnit(id: string, salt = 0): number {
  let h = 2166136261 ^ salt
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 1000) / 1000
}

/** Decorative static waveform bars for cards (0..1 amplitude per bar). */
export function staticWave(id: string, bars = 24): number[] {
  const out: number[] = []
  for (let i = 0; i < bars; i++) {
    const a = hashUnit(id, i * 7 + 1)
    const b = hashUnit(id, i * 13 + 5)
    out.push(0.25 + 0.75 * (0.5 * a + 0.5 * b))
  }
  return out
}

/**
 * Localize digits for display. Language & Region → "Persian numerals"
 * renders counts and statistics with fa-IR digits; otherwise latin.
 */
export function localizeNum(value: number | string, persian: boolean): string {
  if (!persian) return String(value)
  try {
    const s = typeof value === 'number' ? value.toLocaleString('fa-IR') : value
    return s
  } catch {
    return String(value)
  }
}
