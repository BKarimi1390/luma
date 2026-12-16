// Luma Music — core types. Local-first: every track comes from the user's own
// files, never bundled with the app.

export type View = 'home' | 'library' | 'playlists' | 'favorites' | 'settings'
export type RepeatMode = 'off' | 'all' | 'one'
export type LibraryTab = 'songs' | 'albums' | 'artists'

/** Where the audio bytes live for a track. */
export type TrackStorage =
  | { kind: 'blob'; fileKey: string } // copied into IndexedDB (survives reloads)
  | { kind: 'fsa'; folderId: string; path: string } // streamed via FileSystemDirectoryHandle

export interface Track {
  id: string
  title: string
  artist: string
  album: string
  albumArtist?: string
  genre?: string
  year?: number
  trackNo?: number
  /** seconds, 0 until probed */
  duration: number
  mime: string
  size: number
  addedAt: number
  playCount: number
  lastPlayed: number
  /** album art blob key present in the `art` store */
  albumKey?: string
  /** plain-text or LRC lyrics embedded in tags */
  lyricsText?: string
  /** .lrc sidecar stored under this key in `misc` */
  lrcKey?: string
  storage: TrackStorage
  folderId: string
  /** path relative to the imported folder (for display + fsa resolution) */
  path: string
  /** original file name */
  fileName: string
  /** linked-folder file no longer found on disk (restored automatically when it reappears) */
  missing?: boolean
}

export interface FolderRec {
  id: string
  name: string
  kind: 'fsa' | 'blob'
  addedAt: number
  /** number of tracks belonging to this folder (denormalized for the UI) */
  trackCount: number
}

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
}

export interface EqState {
  enabled: boolean
  preset: string
  gains: number[] // 10 bands, dB
}

export interface Stats {
  secondsListened: number
  tracksPlayed: number
}

export type Repeat = RepeatMode

export const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [7, 6, 4.5, 2.5, 0, 0, 0, 0, 1, 2],
  Vocal: [-2, -1.5, 0, 2.5, 4, 4, 2.5, 1, 0, -1],
  Electronic: [5, 4, 1.5, 0, -1.5, 1, 2, 4, 5, 5],
  Acoustic: [3.5, 3, 2, 1, 1.5, 1.5, 2.5, 3, 2.5, 1.5],
  'Treble Boost': [-1, -1, -1, -1, 0, 1, 3, 5.5, 7, 8],
  Cinema: [4.5, 3.5, 1, 0, 1.5, 2.5, 3.5, 4, 3, 2],
}

/** File extensions treated as playable audio during folder scans. */
export const AUDIO_EXT_RE = /\.(mp3|m4a|m4b|mp4|m4r|aac|wav|wave|flac|ogg|oga|opus|webm|weba|aif|aiff|caf)$/i

/** Upper sanity bound for a single audio file during scans (2 GB).
 *  Kept only to guard against pathological files — libraries of any total
 *  size are welcome (10 GB, 100 GB… folder links stream straight from disk). */
export const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024

/** Generous cap so a monstrous drive doesn't freeze the tab. */
export const MAX_TRACKS_PER_SCAN = 50000

export function formatAlbumKey(artist: string, album: string): string {
  return `${(artist || '?').toLowerCase()}::${(album || '?').toLowerCase()}`
}

export function fileFormatLabel(fileName: string, mime?: string): string {
  const ext = fileName.match(/\.([a-z0-9]+)$/i)?.[1]
  if (ext) return ext.toUpperCase()
  if (mime) return mime.replace('audio/', '').toUpperCase()
  return 'AUDIO'
}
