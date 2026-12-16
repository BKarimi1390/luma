// Folder scanner & ingestion engine: walks directories (File System Access
// handles, <input webkitdirectory>, or drag & dropped entries), parses tags,
// probes durations, stores audio blobs / cover art / lyrics, and emits
// progress so the UI can show a live scan indicator.

import { parseId3, guessTitleFromFilename } from './id3'
import { idbPut, idbPutRecord, STORE_ART, STORE_FILES, STORE_MISC, STORE_TRACKS } from './idb'
import {
  AUDIO_EXT_RE,
  MAX_FILE_BYTES,
  MAX_TRACKS_PER_SCAN,
  formatAlbumKey,
  type FolderRec,
  type Track,
} from './types'

export interface FileEntry {
  /** path relative to the imported folder, '/'-separated, includes file name */
  path: string
  getFile(): Promise<File>
}

export interface ScanProgress {
  phase: 'walking' | 'reading' | 'done'
  folderName: string
  found: number
  processed: number
  total: number
  added: number
  updated: number
  skipped: number
  current: string
}

export interface IngestResult {
  added: number
  updated: number
  skipped: number
}

export interface CancelToken {
  cancelled: boolean
}

// ---------------------------------------------------------------------------
// Directory walkers
// ---------------------------------------------------------------------------

interface DirHandleLike {
  kind: 'file' | 'directory'
  name: string
}

interface DirHandleWithEntries extends DirHandleLike {
  values(): AsyncIterableIterator<DirHandleLike & { getFile?: () => Promise<File> }>
  getFileHandle(name: string): Promise<unknown>
  getDirectoryHandle(name: string): Promise<unknown>
}

/** Recursively collect audio (and .lrc) files from a directory handle. */
export async function walkFsaDirectory(
  root: FileSystemDirectoryHandle,
  onFound: (count: number) => void,
  token: CancelToken
): Promise<FileEntry[]> {
  const out: FileEntry[] = []
  let audioCount = 0
  let sidecarCount = 0
  const walk = async (dir: FileSystemDirectoryHandle, prefix: string, depth: number): Promise<void> => {
    if (token.cancelled || depth > 12) return
    const d = dir as unknown as DirHandleWithEntries
    try {
      for await (const entry of d.values()) {
        if (token.cancelled) return
        if (entry.name.startsWith('.')) continue
        const path = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.kind === 'directory') {
          await walk(entry as FileSystemDirectoryHandle, path, depth + 1)
        } else if (AUDIO_EXT_RE.test(entry.name) || /\.lrc$/i.test(entry.name)) {
          // lyrics sidecars must not eat into the audio budget — separate caps
          const isAudio = AUDIO_EXT_RE.test(entry.name)
          if (isAudio) {
            if (audioCount >= MAX_TRACKS_PER_SCAN) continue
          } else if (sidecarCount >= 2000) {
            continue
          }
          if (out.length >= MAX_TRACKS_PER_SCAN + 2000) return
          const fileHandle = entry as unknown as { getFile?: () => Promise<File> }
          if (typeof fileHandle.getFile === 'function') {
            out.push({ path, getFile: () => (entry as unknown as { getFile(): Promise<File> }).getFile() })
            if (isAudio) audioCount++
            else sidecarCount++
            if (out.length % 25 === 0) onFound(out.length)
          }
        }
      }
    } catch {
      // unreadable subdirectory - skip
    }
  }
  await walk(root, '', 0)
  onFound(out.length)
  return out
}

// ---------------------------------------------------------------------------
// Drag & drop entry walking (legacy webkitGetAsEntry API)
// ---------------------------------------------------------------------------

interface LegacyFsEntry {
  isFile: boolean
  isDirectory: boolean
  name: string
  fullPath: string
  file?: (cb: (f: File) => void, err?: (e: Error) => void) => void
  createReader?: () => {
    readEntries(cb: (entries: LegacyFsEntry[]) => void, err?: (e: Error) => void): void
  }
}

export async function walkDroppedItems(items: DataTransferItemList): Promise<FileEntry[]> {
  const out: FileEntry[] = []
  const roots: LegacyFsEntry[] = []
  const plainFiles: File[] = []

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (item.kind !== 'file') continue
    // prefer real handles when available (Chromium)
    const anyItem = item as DataTransferItem & {
      getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>
      webkitGetAsEntry?: () => LegacyFsEntry | null
    }
    if (typeof anyItem.getAsFileSystemHandle === 'function') {
      try {
        const h = await anyItem.getAsFileSystemHandle()
        if (h && h.kind === 'file') {
          const f = await (h as FileSystemFileHandle).getFile()
          plainFiles.push(f)
          continue
        }
        if (h && h.kind === 'directory') {
          const entries = await walkFsaDirectory(h as FileSystemDirectoryHandle, () => {}, { cancelled: false })
          out.push(...entries)
          continue
        }
      } catch {
        /* fall through */
      }
    }
    const entry = typeof anyItem.webkitGetAsEntry === 'function' ? anyItem.webkitGetAsEntry() : null
    if (entry) roots.push(entry)
    else {
      const f = item.getAsFile()
      if (f) plainFiles.push(f)
    }
  }

  const walkLegacy = (entry: LegacyFsEntry, prefix: string): Promise<void> =>
    new Promise((resolve) => {
      if (entry.isFile && entry.file) {
        entry.file((f) => {
          out.push({ path: prefix ? `${prefix}/${entry.name}` : entry.name, getFile: () => Promise.resolve(f) })
          resolve()
        }, () => resolve())
      } else if (entry.isDirectory && entry.createReader) {
        const reader = entry.createReader()
        const children: LegacyFsEntry[] = []
        const readBatch = () => {
          reader.readEntries((batch) => {
            if (!batch.length) {
              Promise.all(children.map((c) => walkLegacy(c, prefix ? `${prefix}/${entry.name}` : entry.name))).then(
                () => resolve(),
                () => resolve()
              )
              return
            }
            children.push(...batch.filter((b) => !b.name.startsWith('.')))
            readBatch()
          }, () => resolve())
        }
        readBatch()
      } else {
        resolve()
      }
    })

  for (const r of roots) {
    await walkLegacy(r, '')
  }
  for (const f of plainFiles) {
    out.push({ path: f.name, getFile: () => Promise.resolve(f) })
  }
  return out
}

/** Build entries from an <input> FileList (handles webkitRelativePath). */
export function entriesFromFileList(files: FileList | File[]): FileEntry[] {
  return Array.from(files).map((f) => {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath
    return { path: rel && rel.length > 0 ? rel : f.name, getFile: () => Promise.resolve(f) }
  })
}

// ---------------------------------------------------------------------------
// Duration probing
// ---------------------------------------------------------------------------

export function probeDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const a = new Audio()
    const done = (d: number) => {
      a.removeAttribute('src')
      a.load()
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(d) ? d : 0)
    }
    const timer = setTimeout(() => done(0), 10000)
    a.addEventListener('loadedmetadata', () => {
      clearTimeout(timer)
      done(a.duration)
    })
    a.addEventListener('error', () => {
      clearTimeout(timer)
      done(0)
    })
    a.preload = 'metadata'
    a.src = url
  })
}

// ---------------------------------------------------------------------------
// Ingestion
// ---------------------------------------------------------------------------

export interface IngestOptions {
  folder: FolderRec
  entries: FileEntry[]
  storage: 'blob' | 'fsa'
  /** ids already present for this folder (rescan upsert) */
  existingIds: Set<string>
  /** when false, existing tracks are left untouched (Library setting "update metadata automatically") */
  updateExisting?: boolean
  onProgress: (p: ScanProgress) => void
  /** called with processed records in batches so the UI can stream them in */
  onBatch: (tracks: Track[]) => void
  token: CancelToken
}

async function runLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let idx = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++
      await fn(items[i])
    }
  })
  await Promise.all(workers)
}

/**
 * Process discovered files into Track records. Audio is copied into IndexedDB
 * when storage === 'blob' (input pickers / drops) or streamed from disk when
 * storage === 'fsa' (directory handles).
 *
 * Artwork priority (§13): embedded tags → local sidecar images (cover.jpg /
 * folder.jpg / front.png …, nearest to the file wins) → none.
 */
export async function ingestEntries(opts: IngestOptions): Promise<IngestResult> {
  const { folder, entries, storage, existingIds, onBatch, token } = opts
  let lastReport = -Infinity
  const onProgress = (p: ScanProgress) => {
    const now=performance.now()
    if (p.phase==='done' || now-lastReport >= 120) {
      lastReport=now
      opts.onProgress(p)
    }
  }

  const audio: FileEntry[] = []
  const lrcs: FileEntry[] = []
  const sidecarArt: FileEntry[] = []
  for (const e of entries) {
    if (/\.lrc$/i.test(e.path)) lrcs.push(e)
    else if (SIDECAR_ART_RE.test(e.path)) sidecarArt.push(e)
    else if (AUDIO_EXT_RE.test(e.path)) audio.push(e)
  }

  const result: IngestResult = { added: 0, updated: 0, skipped: 0 }

  // Keep identical song names in separate subfolders independent.
  const lyricPaths = new Set<string>()
  for (const lrc of lrcs) {
    if (token.cancelled) break
    try {
      const f = await lrc.getFile()
      if (f.size > 512 * 1024) continue
      const text = await f.text()
      const base = lrc.path.replace(/\.lrc$/i, '').toLowerCase()
      await idbPut(STORE_MISC, `lrc:${folder.id}:${base}`, text)
      lyricPaths.add(base)
    } catch {
      /* unreadable lrc - skip */
    }
  }

  onProgress({
    phase: 'reading',
    folderName: folder.name,
    found: entries.length,
    processed: 0,
    total: audio.length,
    added: 0,
    updated: 0,
    skipped: 0,
    current: '',
  })

  const writtenCovers = new Set<string>()
  const temporaryArt=new Set<string>()
  const pendingCovers: { albumKey: string; url: string }[] = []
  // sidecar artwork urls — first canonical image per directory wins
  const sidecarUrls = new Map<string, string>()
  const sortedArt = [...sidecarArt].sort((a, b) => canonicalRank(a.path) - canonicalRank(b.path))
  for (const s of sortedArt.slice(0, 400)) {
    if (token.cancelled) break
    try {
      const f = await s.getFile()
      if (f.size > 12 * 1024 * 1024) continue
      const dir = s.path.includes('/') ? s.path.slice(0, s.path.lastIndexOf('/')) : ''
      if (!sidecarUrls.has(dir)) sidecarUrls.set(dir, URL.createObjectURL(f))
    } catch {
      /* unreadable sidecar - skip */
    }
  }
  let processed = 0
  let lastFlush = performance.now()
  let batch: Track[] = []

  const flush = (force = false) => {
    const now = performance.now()
    if (force || (batch.length > 0 && now - lastFlush > 350)) {
      if (batch.length) onBatch(batch)
      batch = []
      lastFlush = now
    }
  }

  const mobile=typeof window!=='undefined' && (navigator.maxTouchPoints>0 || !!window.LumaFolders)
  await runLimited(audio, mobile ? 2 : 4, async (entry) => {
    if (token.cancelled) return
    const fileName = entry.path.split('/').pop() ?? entry.path
    const id = `t${folder.id}::${entry.path}`
    try {
      const file = await entry.getFile()
      if (file.size === 0 || file.size > MAX_FILE_BYTES) {
        processed++
        result.skipped++
        return
      }
      onProgress({
        phase: 'reading',
        folderName: folder.name,
        found: entries.length,
        processed,
        total: audio.length,
        added: result.added,
        updated: result.updated,
        skipped: result.skipped,
        current: fileName,
      })

      // parse tags with a hard timeout so odd files can't stall the scan
      const tags = await withTimeout(parseId3(file), 12000, {})
      if (tags.coverBlobUrl) temporaryArt.add(tags.coverBlobUrl)
      const guess = guessTitleFromFilename(fileName)
      const isUpdate = existingIds.has(id)

      // Library preference: keep user-edited/known metadata untouched.
      // The file is still verified (size probe) but the record is not rewritten.
      if (isUpdate && opts.updateExisting === false) {
        result.skipped++
        processed++
        onProgress({
          phase: 'reading',
          folderName: folder.name,
          found: entries.length,
          processed,
          total: audio.length,
          added: result.added,
          updated: result.updated,
          skipped: result.skipped,
          current: fileName,
        })
        return
      }

      if (storage === 'blob') {
        await idbPut(STORE_FILES, `file:${id}`, file)
      }

      const artist = tags.artist || guess.artist
      const album = tags.album || 'Unknown Album'
      const albumArtist = tags.albumArtist || artist
      const albumKey = formatAlbumKey(albumArtist, album)

      let lrcKey: string | undefined
      const base = entry.path.replace(/\.[a-z0-9]+$/i, '').toLowerCase()
      if (lyricPaths.has(base)) {
        lrcKey = `lrc:${folder.id}:${base}`
      }

      const duration = await probeDuration(file)

      const track: Track = {
        id,
        title: tags.title || guess.title,
        artist,
        album,
        albumArtist,
        genre: tags.genre,
        year: tags.year,
        trackNo: tags.trackNo,
        duration,
        mime: file.type || mimeFromName(fileName),
        size: file.size,
        addedAt: Date.now(),
        playCount: 0,
        lastPlayed: 0,
        albumKey,
        lyricsText: tags.lyrics,
        lrcKey,
        storage: storage === 'blob' ? { kind: 'blob', fileKey: `file:${id}` } : { kind: 'fsa', folderId: folder.id, path: entry.path },
        folderId: folder.id,
        path: entry.path,
        fileName,
      }

      // store cover art BEFORE the track record so the first UI render can
      // already resolve it (prevents a negative-cache "no art" flicker)
      if (!writtenCovers.has(albumKey) && (tags.coverBlobUrl || sidecarUrlFor(sidecarUrls, entry.path))) {
        try {
          const url = tags.coverBlobUrl || sidecarUrlFor(sidecarUrls, entry.path)!
          const artBlob = await (await fetch(url)).blob()
          await idbPut(STORE_ART, albumKey, artBlob)
          writtenCovers.add(albumKey)
        } catch {
          const url = tags.coverBlobUrl || sidecarUrlFor(sidecarUrls, entry.path)
          if (url) pendingCovers.push({ albumKey, url })
        }
      }

      await idbPutRecord(STORE_TRACKS, track)

      if (isUpdate) result.updated++
      else result.added++
      processed++
      batch.push(track)
      flush()
      onProgress({
        phase: 'reading',
        folderName: folder.name,
        found: entries.length,
        processed,
        total: audio.length,
        added: result.added,
        updated: result.updated,
        skipped: result.skipped,
        current: fileName,
      })
    } catch (err) {
      console.error('[luma-scan] failed to ingest', entry.path, err)
      result.skipped++
      processed++
    }
  })

  flush(true)

  // -- retry any cover writes that failed inline (rare) --
  for (const p of pendingCovers) {
    if (writtenCovers.has(p.albumKey)) continue
    try {
      const blob = await (await fetch(p.url)).blob()
      await idbPut(STORE_ART, p.albumKey, blob)
      writtenCovers.add(p.albumKey)
    } catch {
      /* ignore */
    }
  }

  for (const url of sidecarUrls.values()) URL.revokeObjectURL(url)
  for (const url of temporaryArt) URL.revokeObjectURL(url)
  onProgress({
    phase: 'done',
    folderName: folder.name,
    found: entries.length,
    processed,
    total: audio.length,
    added: result.added,
    updated: result.updated,
    skipped: result.skipped,
    current: '',
  })

  return result
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms)
    p.then(
      (v) => {
        clearTimeout(t)
        resolve(v)
      },
      () => {
        clearTimeout(t)
        resolve(fallback)
      }
    )
  })
}

// ---- sidecar artwork helpers ----

/** cover.jpg / folder.jpg / front.png / album.jpeg … (case-insensitive) */
const SIDECAR_ART_RE = /(^|\/)(cover|folder|front|album|artwork|poster)\.(jpe?g|png|webp|gif|avif)$/i

function canonicalRank(path: string): number {
  const base = path.split('/').pop()!.toLowerCase()
  const order = ['cover', 'folder', 'front', 'album', 'artwork', 'poster']
  const idx = order.findIndex((n) => base.startsWith(n))
  const extIdx = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif'].findIndex((e) => base.endsWith(e))
  return (idx < 0 ? 99 : idx) * 10 + (extIdx < 0 ? 99 : extIdx)
}

/** Find a sidecar art url for a track path: same directory first, then parents. */
function sidecarUrlFor(sidecarUrls: Map<string, string>, trackPath: string): string | undefined {
  const parts = trackPath.split('/')
  parts.pop()
  while (true) {
    const dir = parts.join('/')
    const url = sidecarUrls.get(dir)
    if (url) return url
    if (parts.length === 0) return undefined
    parts.pop()
  }
}

function mimeFromName(name: string): string {
  const ext = name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase()
  switch (ext) {
    case 'mp3':
      return 'audio/mpeg'
    case 'm4a':
    case 'm4b':
    case 'mp4':
      return 'audio/mp4'
    case 'aac':
      return 'audio/aac'
    case 'wav':
    case 'wave':
      return 'audio/wav'
    case 'flac':
      return 'audio/flac'
    case 'ogg':
    case 'oga':
      return 'audio/ogg'
    case 'opus':
      return 'audio/opus'
    case 'webm':
    case 'weba':
      return 'audio/webm'
    case 'aif':
    case 'aiff':
      return 'audio/aiff'
    default:
      return 'audio/mpeg'
  }
}
