// Library resolution layer: directory-handle registry + permission flow,
// lazy object-URL caches for audio & cover art, lyrics loading.

import { activeLrcIndex, looksLikeLrc, parseLrc, plainLyricsLines, type LrcLine } from './lrc'
import { idbGet, STORE_ART, STORE_FILES, STORE_MISC } from './idb'
import type { Track } from './types'

// ---- TypeScript-friendly shapes for File System Access permission APIs ----

export interface PermissionCapableHandle {
  queryPermission?(desc?: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
  requestPermission?(desc?: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
}

interface DirHandleLike extends PermissionCapableHandle {
  kind: string
  name: string
  getDirectoryHandle(name: string): Promise<DirHandleLike>
  getFileHandle(name: string): Promise<{ getFile(): Promise<File> }>
}

export type ResolveResult =
  | { ok: true; src: string }
  | { ok: false; reason: 'missing' | 'permission' | 'error' }

/** folderId -> saved directory handle (fsa folders only). */
const handles = new Map<string, FileSystemDirectoryHandle>()

export function registerHandle(folderId: string, handle: FileSystemDirectoryHandle) {
  handles.set(folderId, handle)
}

export function unregisterHandle(folderId: string) {
  handles.delete(folderId)
}

export function getHandle(folderId: string): FileSystemDirectoryHandle | undefined {
  return handles.get(folderId)
}

/** Non-interactive permission check. */
export async function hasReadPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    const h = handle as unknown as PermissionCapableHandle
    if (typeof h.queryPermission !== 'function') return true // API variant without permission layer
    return (await h.queryPermission({ mode: 'read' })) === 'granted'
  } catch {
    return false
  }
}

/** Interactive grant; must be called from a user gesture. */
export async function requestReadPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    const h = handle as unknown as PermissionCapableHandle
    if (typeof h.requestPermission !== 'function') return true
    return (await h.requestPermission({ mode: 'read' })) === 'granted'
  } catch {
    return false
  }
}

/** Ask for permission synchronously enough to keep the user gesture alive. */
export async function ensureReadPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  if (await hasReadPermission(handle)) return true
  return requestReadPermission(handle)
}

async function resolveFsaFile(track: Track): Promise<File | null> {
  const root = handles.get(track.folderId)
  if (!root) return null
  try {
    let dir: DirHandleLike = root as unknown as DirHandleLike
    const segments = track.path.split('/')
    for (let i = 0; i < segments.length - 1; i++) {
      dir = await dir.getDirectoryHandle(segments[i])
    }
    const fileHandle = await dir.getFileHandle(segments[segments.length - 1])
    return await fileHandle.getFile()
  } catch {
    return null
  }
}

// ---- object-URL caches (LRU-bounded, session lifetime) ----

// Unbounded object URLs kept entire audio Blobs alive in memory for the whole
// session (audit finding #5: hundreds of MB on large libraries). Track URLs
// are full audio files — small LRU. Covers are small; a larger LRU with the
// gradient fallback as a graceful degradation.
const MAX_TRACK_URLS = 16
const MAX_COVER_URLS = 500

const trackUrlCache = new Map<string, string>()
const coverUrlCache = new Map<string, string>()

function cacheTrackUrl(id: string, blob: Blob): string {
  const existing = trackUrlCache.get(id)
  if (existing) {
    // refresh LRU order — the currently loading track is always MRU
    trackUrlCache.delete(id)
    trackUrlCache.set(id, existing)
    return existing
  }
  const url = URL.createObjectURL(blob)
  trackUrlCache.set(id, url)
  while (trackUrlCache.size > MAX_TRACK_URLS) {
    const oldest = trackUrlCache.keys().next().value as string | undefined
    if (oldest === undefined || oldest === id) break
    const oldUrl = trackUrlCache.get(oldest)
    if (oldUrl) URL.revokeObjectURL(oldUrl)
    trackUrlCache.delete(oldest)
  }
  return url
}

/** Resolve a playable object URL for a track. Interactive for fsa tracks. */
export async function resolveTrackSrc(track: Track): Promise<ResolveResult> {
  if (track.folderId === 'sampler' && /^session-[0-9]$/.test(track.id)) {
    const id = track.id.slice(-1)
    const packed = (globalThis as { lumaTrack?: (id: string) => string }).lumaTrack
    const base = typeof document === 'undefined' ? '/' : document.documentElement.dataset.lumaBase || '/'
    return { ok: true, src: packed ? packed(id) : base + 'sessions/' + id + '.mp3' }
  }
  if (track.storage.kind === 'blob') {
    try {
      const cached = trackUrlCache.get(track.id)
      if (cached) return { ok: true, src: cached }
      const blob = await idbGet<Blob>(STORE_FILES, track.storage.fileKey)
      if (!blob) return { ok: false, reason: 'missing' }
      return { ok: true, src: cacheTrackUrl(track.id, blob) }
    } catch {
      return { ok: false, reason: 'error' }
    }
  }
  // fsa
  const root = handles.get(track.folderId)
  if (!root) return { ok: false, reason: 'missing' }
  if (!(await hasReadPermission(root))) {
    // attempt an interactive grant; callers invoke this from click gestures
    const granted = await requestReadPermission(root)
    if (!granted) return { ok: false, reason: 'permission' }
  }
  try {
    const cached = trackUrlCache.get(track.id)
    if (cached) return { ok: true, src: cached }
    const file = await resolveFsaFile(track)
    if (!file) return { ok: false, reason: 'missing' }
    return { ok: true, src: cacheTrackUrl(track.id, file) }
  } catch {
    return { ok: false, reason: 'error' }
  }
}

export function revokeTrackUrl(trackId: string) {
  const url = trackUrlCache.get(trackId)
  if (url) {
    URL.revokeObjectURL(url)
    trackUrlCache.delete(trackId)
  }
}

export function revokeAllUrls() {
  for (const url of trackUrlCache.values()) URL.revokeObjectURL(url)
  trackUrlCache.clear()
  for (const url of coverUrlCache.values()) URL.revokeObjectURL(url)
  coverUrlCache.clear()
}

/** Cover art object URL for an album (negative-cached as ''). */
export async function getCoverUrl(albumKey: string | undefined): Promise<string | null> {
  if (!albumKey) return null
  const cached = coverUrlCache.get(albumKey)
  if (cached !== undefined) return cached || null
  try {
    const blob = await idbGet<Blob>(STORE_ART, albumKey)
    if (!blob) {
      coverUrlCache.set(albumKey, '')
      return null
    }
    const url = URL.createObjectURL(blob)
    coverUrlCache.set(albumKey, url)
    evictCovers()
    return url
  } catch {
    coverUrlCache.set(albumKey, '')
    return null
  }
}

function evictCovers() {
  while (coverUrlCache.size > MAX_COVER_URLS) {
    const oldest = coverUrlCache.entries().next()
    if (oldest.done) break
    const [key, url] = oldest.value
    if (url) URL.revokeObjectURL(url)
    coverUrlCache.delete(key)
  }
}

export function invalidateCover(albumKey: string) {
  const url = coverUrlCache.get(albumKey)
  if (url) URL.revokeObjectURL(url)
  coverUrlCache.delete(albumKey)
}

// ---- lyrics ----

export interface LyricsPayload {
  synced: boolean
  lines: LrcLine[] // synced lines, or plain lines with time = -1
}

/** Load lyrics for a track: .lrc sidecar wins, then embedded USLT text. */
export async function getLyrics(track: Track | undefined): Promise<LyricsPayload | null> {
  if (!track) return null
  try {
    if (track.lrcKey) {
      const text = await idbGet<string>(STORE_MISC, track.lrcKey)
      if (text) {
        const lines = parseLrc(text)
        if (lines.length) return { synced: true, lines }
      }
    }
    if (track.lyricsText) {
      if (looksLikeLrc(track.lyricsText)) {
        const lines = parseLrc(track.lyricsText)
        if (lines.length) return { synced: true, lines }
      }
      const lines = plainLyricsLines(track.lyricsText)
      if (lines.length) {
        return { synced: false, lines: lines.map((text) => ({ time: -1, text })) }
      }
    }
  } catch {
    /* ignore */
  }
  return null
}

export { activeLrcIndex }
