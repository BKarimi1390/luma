// Storage that never throws — the root-cause fix for the "stuck on the
// loading screen" startup bug.
//
// Failure modes that previously bricked startup:
//   1. `localStorage` access itself throwing SecurityError (sandboxed iframes,
//      storage-partitioned preview wrappers, some private modes).
//   2. Corrupted JSON under the persisted key making rehydration reject, so
//      the post-rehydration callback never flipped `hydrated` to true.
//
// This module returns an in-memory fallback when the real storage is blocked
// and tolerates read/write failures of any kind. Persistence simply degrades
// for the session instead of taking the whole app down.

const memory = new Map<string, string>()

function bareStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    const s = window.localStorage
    // probe write access — some contexts expose the object but throw on use
    const probe = '__luma_probe__'
    s.setItem(probe, '1')
    s.removeItem(probe)
    return s
  } catch {
    return null
  }
}

/** True when real persistent storage is usable (used for diagnostics). */
export function persistentStorageAvailable(): boolean {
  return bareStorage() !== null
}

/** Zustand-compatible StateStorage that can never throw. */
export const safeStateStorage = {
  getItem: (name: string): string | null => {
    const s = bareStorage()
    if (s) {
      try {
        const v = s.getItem(name)
        if (v !== null) return v
      } catch {
        /* fall through to memory */
      }
    }
    return memory.get(name) ?? null
  },
  setItem: (name: string, value: string): void => {
    memory.set(name, value)
    const s = bareStorage()
    if (!s) return
    try {
      s.setItem(name, value)
    } catch {
      /* quota / blocked — memory copy already saved */
    }
  },
  removeItem: (name: string): void => {
    memory.delete(name)
    const s = bareStorage()
    if (!s) return
    try {
      s.removeItem(name)
    } catch {
      /* ignore */
    }
  },
}

/** Read + JSON.parse without ever throwing. Returns `fallback` on any failure. */
export function safeJsonRead<T>(name: string, fallback: T): T {
  const raw = safeStateStorage.getItem(name)
  if (raw === null) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}
