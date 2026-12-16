import {sampler, included} from '../../sampler'
// Luma player store — single source of truth for the local library + playback.
// Every track comes from the user's own files, added with explicit permission.

import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { getEngine } from './audio-engine'
import { t as i18t, tf as i18tf, type StringKey } from './i18n'
import {
  ensureReadPermission,
  getHandle,
  hasReadPermission,
  registerHandle,
  requestReadPermission,
  resolveTrackSrc,
  revokeAllUrls,
  revokeTrackUrl,
  unregisterHandle,
  invalidateCover,
} from './library'
import { idbDelete, idbGetAll, idbGetAllKeys, idbPut, idbPutRecord, idbAdd, idbClear, STORE_FOLDERS, STORE_HANDLES, STORE_TRACKS, STORE_FILES, STORE_ART, STORE_MISC, STORE_HISTORY } from './idb'
import {
  entriesFromFileList,
  ingestEntries,
  walkDroppedItems,
  walkFsaDirectory,
  type FileEntry,
  type CancelToken,
  type IngestResult,
  type ScanProgress,
} from './scanner'
import type { EqState, FolderRec, LibraryTab, Playlist, RepeatMode, Track, View } from './types'
import { AUDIO_EXT_RE, EQ_PRESETS } from './types'
import { safeStateStorage, persistentStorageAvailable } from './safe-storage'
import { isRtlLang, type Lang } from './i18n'
import { DEFAULT_PREFS, mergePrefs, normalizePrefs, prefsFromLegacy, applyPrefs, type LumaPrefs, type PrefSection, type DeepPrefsPatch } from './prefs'

const isBrowser = typeof window !== 'undefined'

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const trackById = (tracks: Track[], id: string | undefined | null): Track | undefined =>
  id ? tracks.find((t) => t.id === id) : undefined

/** Apply language/font part of prefs to the document (used by tests + shell). */
export function applyAppearance(a: { font: string; lang: Lang }) {
  if (typeof document === 'undefined') return
  const el = document.documentElement
  el.setAttribute('data-app-font', a.font)
  el.setAttribute('lang', a.lang)
  el.setAttribute('dir', isRtlLang(a.lang) ? 'rtl' : 'ltr')
}

export interface Toastish {
  title: string
  description?: string
}

interface PlayerState {
  hydrated: boolean
  tracks: Track[]
  folders: FolderRec[]
  /** true once the user actually started playback this session (mini player gate) */
  hasPlaybackSession: boolean
  needsReconnect: boolean
  scan: ScanProgress | null

  view: View
  search: string
  libraryTab: LibraryTab
  openAlbumKey: string | null
  openArtistName: string | null
  openPlaylistId: string | null
  playlistPickerTrackId: string | null
  infoTrackId: string | null

  /** user-chosen display name (= username) — null until first-run onboarding */
  profile: { name: string; setAt: number } | null
  profileDialogOpen: boolean
  /** desktop chrome: collapse side panels to icon rails */
  navCollapsed: boolean
  queueCollapsed: boolean
  /** user preferences — schema in ./prefs.ts, persisted, migrated */
  prefs: LumaPrefs
  /** last playback position (kept when prefs.general.rememberPosition) */
  resumePos: { trackId: string; seconds: number } | null

  queue: string[]
  currentIndex: number
  isPlaying: boolean
  isLoading: boolean
  volume: number
  muted: boolean
  shuffle: boolean
  repeat: RepeatMode
  rate: number

  favorites: string[]
  playlists: Playlist[]
  recents: string[]
  stats: { secondsListened: number; tracksPlayed: number }
  eq: EqState
  sleepUntil: number | null
  sleepAtTrackEnd: boolean

  fullscreen: boolean
  eqOpen: boolean
  addMusicOpen: boolean
  queueOpen: boolean

  // ---- lifecycle
  init: () => Promise<void>
  wireEngine: () => void
  setHydrated: (v: boolean) => void

  // ---- ui
  setView: (v: View) => void
  setSearch: (s: string) => void
  setLibraryTab: (t: LibraryTab) => void
  openAlbum: (key: string | null) => void
  openArtist: (name: string | null) => void
  openPlaylist: (id: string | null) => void
  setPlaylistPicker: (trackId: string | null) => void
  setInfoTrack: (trackId: string | null) => void
  setFullscreen: (v: boolean) => void
  setEqOpen: (v: boolean) => void
  setAddMusicOpen: (v: boolean) => void
  setQueueOpen: (v: boolean) => void
  setProfile: (name: string) => void
  setProfileDialogOpen: (v: boolean) => void
  setNavCollapsed: (v: boolean) => void
  setQueueCollapsed: (v: boolean) => void
  /** merge a preferences patch and apply every real side effect */
  setPrefs: (patch: DeepPrefsPatch) => void
  /** restore a preference section to its defaults (does not touch user data) */
  resetPrefsSection: (section: PrefSection) => void
  /** restore ALL preferences to defaults (does not touch user data) */
  resetAllPrefs: () => void
  /** delete cached cover art (derived data — re-derived from files on demand) */
  clearArtworkCache: () => Promise<void>
  /** re-read the library database and rebuild derived state (recovery) */
  repairLibrary: () => Promise<void>
  /** clear playback state: queue, recents, history, stats (library/kept data untouched) */
  resetPlayerState: () => Promise<void>

  // ---- library / permission
  addFsaFolder: () => Promise<void>
  importEntries: (entries:FileEntry[]) => Promise<void>
  addFiles: (files: FileList | File[]) => Promise<void>
  addDrop: (dt: DataTransfer) => Promise<void>
  rescanFolder: (folderId: string, silent?: boolean) => Promise<IngestResult | null>
  rescanAll: (silent?: boolean) => Promise<void>
  /** background automatic library maintenance: launch rescan + focus/visibility/interval reconciliation */
  startLibraryWatch: () => void
  removeFolder: (folderId: string) => Promise<void>
  removeTrack: (trackId: string) => Promise<void>
  clearLibrary: () => Promise<void>
  reconnectPermissions: () => Promise<void>
  cancelScan: () => void

  // ---- playback
  playTrack: (id: string, contextIds?: string[]) => Promise<void>
  playFirst: () => Promise<void>
  playContext: (ids: string[], startIndex?: number, shuffled?: boolean) => Promise<void>
  playPlaylist: (playlistId: string) => Promise<void>
  toggle: () => Promise<void>
  next: (auto?: boolean) => Promise<void>
  prev: () => Promise<void>
  seek: (t: number) => void
  seekRatio: (r: number) => void

  setVolume: (v: number) => void
  toggleMute: () => void
  toggleShuffle: () => void
  cycleRepeat: () => void
  setRate: (r: number) => void

  enqueue: (ids: string[], playNow?: boolean) => Promise<void>
  enqueueNext: (id: string) => void
  removeFromQueue: (index: number) => void
  reorderQueue: (from: number, to: number) => void
  jumpTo: (index: number) => Promise<void>
  clearQueue: () => void

  // ---- user data
  toggleFavorite: (id: string) => void
  createPlaylist: (name: string, trackIds?: string[]) => string
  renamePlaylist: (playlistId: string, name: string) => void
  addToPlaylist: (playlistId: string, trackId: string) => void
  removeFromPlaylist: (playlistId: string, trackId: string) => void
  deletePlaylist: (playlistId: string) => void

  // ---- eq / sleep / stats
  setEqGains: (gains: number[]) => void
  setEqPreset: (preset: string) => void
  toggleEq: () => void
  setSleepTimer: (minutes: number | null) => void
  setSleepAtTrackEnd: (v: boolean) => void
  tickSleep: () => void
  tickStats: () => void

  pushRecent: (id: string) => void
}

export type PlayerStore = PlayerState

let wired = false
let playToken = 0
let consecutiveErrors = 0
let scanToken: CancelToken | null = null
let watchStarted = false
let lastAutoScan = 0

/** Local structured diagnostics (never leaves the device) — shown in Settings. */
export const lumaDiagnostics: {
  bootedAt: number
  lastScanAt: number | null
  lastScanError: string | null
  lastNewTracks: number
  storagePersistent: boolean | null
  hydrationRepaired: boolean
  bootMs: number | null
} = {
  bootedAt: Date.now(),
  lastScanAt: null,
  lastScanError: null,
  lastNewTracks: 0,
  storagePersistent: isBrowser ? persistentStorageAvailable() : null,
  hydrationRepaired: false,
  bootMs: null,
}


// ---- localized UI strings for toasts (lang comes from live prefs) ----
const uiLang = () => usePlayer.getState().prefs.language.lang
const T = (k: StringKey) => i18t(uiLang(), k)
const TF = (k: StringKey, vars: Record<string, string | number>) => i18tf(uiLang(), k, vars)

// ---- toasts from outside React (set by MusicApp once mounted) ----
let toastFn: ((t: Toastish) => void) | null = null
export function setStoreToast(fn: (t: Toastish) => void) {
  toastFn = fn
}
function toast(t: Toastish) {
  // Notifications preference is a REAL gate — when off, no in-app toasts.
  if (isBrowser && !usePlayer.getState().prefs.notifications.toasts) return
  toastFn?.(t)
}

// ---- engine helpers ----

/** Push playback-related prefs into the audio engine (fades, normalization, output). */
function applyEnginePrefs(prefs: LumaPrefs) {
  if (!isBrowser) return
  const engine = getEngine()
  engine.setFadePrefs(prefs.playback.fadeInOut, prefs.playback.fadeMs)
  engine.setNormalization(prefs.playback.normalize, prefs.playback.normalizeStrength)
  if (prefs.audio.outputDeviceId) void engine.setSink(prefs.audio.outputDeviceId)
}

function loadIfChanged(url: string) {
  const engine = getEngine()
  let expected = url
  try {
    expected = new URL(url, window.location.href).href
  } catch {
    /* blob urls parse fine, keep url */
  }
  if (!engine.el.src || engine.el.src !== expected) {
    engine.load(url)
  }
}

/** Load the library database and rebuild derived state (used by init + repair). */
async function loadLibraryFromDb(
  set: (partial: Partial<PlayerState> | ((s: PlayerState) => Partial<PlayerState>)) => void,
  get: () => PlayerState
) {
  const [folderRecs, trackRecs, handleKeys, handleValues] = await Promise.all([
    idbGetAll<FolderRec>(STORE_FOLDERS),
    idbGetAll<Track>(STORE_TRACKS),
    idbGetAllKeys(STORE_HANDLES),
    idbGetAll<FileSystemDirectoryHandle>(STORE_HANDLES),
  ])
  handleKeys.forEach((k, i) => {
    const h = handleValues[i]
    if (h) registerHandle(String(k), h)
  })

  // permission state for fsa folders
  let needsReconnect = false
  for (const f of folderRecs) {
    if (f.kind !== 'fsa') continue
    const h = getHandle(f.id)
    if (!h || !(await hasReadPermission(h))) needsReconnect = true
  }

  // keep only tracks whose folder still exists
  const folderIds = new Set(folderRecs.map((f) => f.id))
  const tracks = trackRecs.filter((t) => folderIds.has(t.folderId)).concat(sampler)
  // re-sync denormalized folder counts against actual records
  const folders = folderRecs.map((f) => ({
    ...f,
    trackCount: tracks.filter((t) => t.folderId === f.id).length,
  }))
  // prune dangling queue entries
  const trackIdSet = new Set(tracks.map((t) => t.id))
  const queue = get().queue.filter((id) => trackIdSet.has(id))
  const currentIndex = Math.min(get().currentIndex, queue.length - 1)

  set({ folders, tracks, needsReconnect, queue, currentIndex })
}

/** Load a track and start playback. Async because sources resolve lazily. */
async function startPlayback(id: string) {
  const token = ++playToken
  const state = usePlayer.getState()
  const t = trackById(state.tracks, id)
  if (!t) {
    usePlayer.setState({ isPlaying: false, isLoading: false })
    return
  }
  usePlayer.setState({ isLoading: true, isPlaying: false, hasPlaybackSession: true })
  const res = await resolveTrackSrc(t)
  if (token !== playToken) return // superseded by a newer request
  if (!res.ok) {
    usePlayer.setState({ isLoading: false })
    if (res.reason === 'permission') {
      usePlayer.setState({ needsReconnect: true })
      toast({ title: T('toastAccessNeededT'), description: TF('toastAccessFolderD', { name: t.fileName }) })
    } else {
      toast({ title: T('toastFileUnavailableT'), description: TF('toastFileUnavailableD', { name: t.fileName }) })
    }
    return
  }
  const engine = getEngine()
  const alreadyLoaded=engine.el.src===new URL(res.src,window.location.href).href
  loadIfChanged(res.src)
  if(alreadyLoaded)engine.seek(0)
  engine.setRate(state.rate)
  try {
    if (state.hasPlaybackSession && state.resumePos?.trackId !== id && engine.el.ended) engine.seek(0)
    if (!(await engine.play())) throw new Error('Playback unavailable')
    if (token !== playToken) return
    // resume the remembered position when the pref is on and it matches
    const st = usePlayer.getState()
    if (!state.hasPlaybackSession && st.prefs.general.rememberPosition && st.resumePos && st.resumePos.trackId === id) {
      engine.seek(st.resumePos.seconds)
    } else {
      engine.cancelFade()
    }
    if (st.prefs.playback.fadeInOut) void engine.fadeIn()
    usePlayer.setState({ isPlaying: !engine.el.paused, isLoading: false })
    // record play stats + write-through metadata + history log
    const cur = usePlayer.getState()
    const rec = cur.tracks.find((x) => x.id === id)
    if (rec) {
      const updated: Track = { ...rec, playCount: rec.playCount + 1, lastPlayed: Date.now() }
      usePlayer.setState({ tracks: cur.tracks.map((x) => (x.id === id ? updated : x)) })
      if (!included(updated)) idbPutRecord(STORE_TRACKS, updated).catch(() => {})
      idbAdd(STORE_HISTORY, { trackId: id, at: Date.now() }).catch(() => {})
    }
    usePlayer.getState().pushRecent(id)
    const { stats } = usePlayer.getState()
    usePlayer.setState({ stats: { ...stats, tracksPlayed: stats.tracksPlayed + 1 } })
  } catch {
    if (token !== playToken) return
    usePlayer.setState({ isPlaying: false, isLoading: false })
    toast({ title: T('toastPlaybackFailedT'), description: TF('toastPlaybackFailedD', { title: t.title }) })
  }
}

/** Resume an already-selected track (e.g. after pause or page reload). */
async function resumeCurrent(id: string) {
  const token = ++playToken
  const state = usePlayer.getState()
  const t = trackById(state.tracks, id)
  if (!t) return
  if (!state.hasPlaybackSession) usePlayer.setState({ hasPlaybackSession: true })
  const res = await resolveTrackSrc(t)
  if (token !== playToken) return
  if (!res.ok) {
    usePlayer.setState({ isPlaying: false })
    if (res.reason === 'permission') {
      usePlayer.setState({ needsReconnect: true })
      toast({ title: T('toastAccessNeededT'), description: TF('toastAccessFolderD', { name: t.fileName }) })
    } else {
      toast({ title: T('toastFileUnavailableT'), description: TF('toastFileUnavailableD', { name: t.fileName }) })
    }
    return
  }
  const engine = getEngine()
  loadIfChanged(res.src)
  engine.setRate(state.rate)
  try {
    if (state.hasPlaybackSession && state.resumePos?.trackId !== id && engine.el.ended) engine.seek(0)
    if (!(await engine.play())) throw new Error('Playback unavailable')
    if (token !== playToken) return
    const st = usePlayer.getState()
    if (!state.hasPlaybackSession && st.prefs.general.rememberPosition && st.resumePos && st.resumePos.trackId === id) {
      engine.seek(st.resumePos.seconds)
    }
    if (st.prefs.playback.fadeInOut) void engine.fadeIn()
    usePlayer.setState({ isPlaying: !engine.el.paused })
  } catch {
    if (token !== playToken) return
    usePlayer.setState({ isPlaying: false })
  }
}

export const usePlayer = create<PlayerState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      tracks: sampler,
      folders: [],
      hasPlaybackSession: false,
      needsReconnect: false,
      scan: null,

      view: 'home',
      search: '',
      libraryTab: 'songs',
      openAlbumKey: null,
      openArtistName: null,
      openPlaylistId: null,
      playlistPickerTrackId: null,
      infoTrackId: null,

      profile: null,
      profileDialogOpen: false,
      navCollapsed: false,
      queueCollapsed: false,
      prefs: structuredClone(DEFAULT_PREFS),
      resumePos: null,

      queue: [],
      currentIndex: -1,
      isPlaying: false,
      isLoading: false,
      volume: 0.85,
      muted: false,
      shuffle: false,
      repeat: 'all',
      rate: 1,

      favorites: [],
      playlists: [],
      recents: [],
      stats: { secondsListened: 0, tracksPlayed: 0 },
      eq: { enabled: false, preset: 'Flat', gains: [...EQ_PRESETS.Flat] },
      sleepUntil: null,
      sleepAtTrackEnd: false,

      fullscreen: false,
      eqOpen: false,
      addMusicOpen: false,
      queueOpen: false,

      setHydrated: (v) => set({ hydrated: v }),

      init: async () => {
        if (!isBrowser) return
        // ask for persistent storage early — big libraries (>10 GB) survive
        // eviction pressure only when the origin is persisted
        try {
          if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
            void navigator.storage.persist().catch(() => {})
          }
        } catch {
          /* not supported */
        }
        try {
          await loadLibraryFromDb(set, get)
        } catch {
          set({ folders: [], tracks: sampler })
        }

        get().wireEngine()
        const engine = getEngine()
        engine.setVolume(get().muted ? 0 : get().volume)
        engine.setRate(get().rate)
        if (get().eq.enabled) engine.setEqGains(get().eq.gains)
        // apply every preference to the real world (DOM, engine, library watch)
        const prefs = get().prefs
        applyPrefs(prefs)
        applyEnginePrefs(prefs)
        // General → "open where you left off": honor the startup preference
        if (!prefs.general.restoreLastView) set({ view: 'home' })
        // background automatic library maintenance (grant-once model)
        get().startLibraryWatch()
      },

      wireEngine: () => {
        if (wired || !isBrowser) return
        wired = true
        const engine = getEngine()
        engine.setEvents({
          onEnded: () => {
            const st = get()
            if (st.sleepAtTrackEnd) {
              engine.pause()
              set({ isPlaying: false, sleepAtTrackEnd: false, sleepUntil: null })
              toast({ title: T('toastSleepT'), description: T('toastSleepEndD') })
              return
            }
            // Playback → "continue to the next track": when OFF, the queue stops
            // at the end of a song (manual next/skip still works).
            if (!st.prefs.playback.autoAdvance) {
              engine.pause()
              set({ isPlaying: false })
              return
            }
            get().next(true)
          },
          onLoadedMetadata: (dur) => {
            const { queue, currentIndex, tracks } = get()
            const id = queue[currentIndex]
            const t = tracks.find((x) => x.id === id)
            if (t && dur > 0 && Math.abs(t.duration - dur) > 1.5) {
              const updated = { ...t, duration: dur }
              set({ tracks: tracks.map((x) => (x.id === id ? updated : x)) })
              if (!included(updated)) idbPutRecord(STORE_TRACKS, updated).catch(() => {})
            }
          },
          onPlaying: () => {
            consecutiveErrors = 0
            set({ isPlaying: true, isLoading: false })
          },
          onError: () => {
            const { queue, currentIndex } = get()
            set({ isPlaying: false, isLoading: false })
            // capture the token NOW — comparing inside the timeout against the
            // live global was always true, so the auto-skip fired even when the
            // user had already started something else (audit finding #7)
            const tokenAtError = playToken
            if (queue.length > 0 && currentIndex >= 0) {
              consecutiveErrors++
              if (consecutiveErrors >= queue.length) {
                toast({ title: T('toastStoppedT'), description: T('toastStoppedD') })
                consecutiveErrors = 0
                return
              }
              setTimeout(() => {
                if (playToken === tokenAtError) get().next(true)
              }, 1200)
            }
          },
        })
        // outro fade + position memory (single global listeners on the element)
        let lastPosSave = 0
        engine.el.addEventListener('timeupdate', () => {
          const st = usePlayer.getState()
          const d = engine.duration
          if (d > 0 && st.isPlaying) {
            const remaining = (d - engine.currentTime) * 1000
            // fade out right before the track ends when transitions are on
            if (st.prefs.playback.autoAdvance && st.prefs.playback.fadeInOut && remaining <= st.prefs.playback.fadeMs + 200) {
              engine.armOutroFade(remaining)
            }
            // remember position (throttled) for "resume where you left off"
            if (st.prefs.general.rememberPosition && Date.now() - lastPosSave > 1000) {
              lastPosSave = Date.now()
              const id = st.queue[st.currentIndex]
              if (id) usePlayer.setState({ resumePos: { trackId: id, seconds: engine.currentTime } })
            }
          }
        })
        window.addEventListener('beforeunload', () => {
          const st = usePlayer.getState()
          const id = st.queue[st.currentIndex]
          if (st.prefs.general.rememberPosition && id && st.isPlaying) {
            usePlayer.setState({ resumePos: { trackId: id, seconds: getEngine().currentTime } })
          }
        })
      },

      // ---- ui ----
      setView: (v) => {
        set({ view: v, openAlbumKey: null, openArtistName: null, openPlaylistId: v === 'playlists' ? get().openPlaylistId : null })
      },
      setSearch: (s) => set({ search: s }),
      setLibraryTab: (t) => set({ libraryTab: t, openAlbumKey: null, openArtistName: null }),
      openAlbum: (key) => set({ openAlbumKey: key }),
      openArtist: (name) => set({ openArtistName: name }),
      openPlaylist: (id) => set({ openPlaylistId: id }),
      setPlaylistPicker: (trackId) => set({ playlistPickerTrackId: trackId }),
      setInfoTrack: (trackId) => set({ infoTrackId: trackId }),
      setFullscreen: (v) => set({ fullscreen: v }),
      setEqOpen: (v) => set({ eqOpen: v }),
      setAddMusicOpen: (v) => set({ addMusicOpen: v }),
      setQueueOpen: (v) => set({ queueOpen: v }),
      setProfile: (name) =>
        set({ profile: { name: name.trim().slice(0, 32), setAt: Date.now() }, profileDialogOpen: false }),
      setProfileDialogOpen: (v) => set({ profileDialogOpen: v }),
      setNavCollapsed: (v) => set({ navCollapsed: v }),
      setQueueCollapsed: (v) => set({ queueCollapsed: v }),
      setPrefs: (patch) => {
        const prefs = mergePrefs(get().prefs, patch)
        set({ prefs })
        applyPrefs(prefs)
        applyEnginePrefs(prefs)
        if (prefs.advanced.debugLog) console.info('[luma] prefs updated', patch)
      },
      resetPrefsSection: (section) => {
        const prefs = { ...get().prefs, [section]: structuredClone(DEFAULT_PREFS[section]) } as LumaPrefs
        set({ prefs })
        applyPrefs(prefs)
        applyEnginePrefs(prefs)
        toast({ title: T('toastSettingsResetT'), description: TF('toastSettingsSectionD', { section }) })
      },
      resetAllPrefs: () => {
        const prefs = structuredClone(DEFAULT_PREFS)
        set({ prefs })
        applyPrefs(prefs)
        applyEnginePrefs(prefs)
        toast({ title: T('toastSettingsResetT'), description: T('toastSettingsAllD') })
      },
      clearArtworkCache: async () => {
        try {
          const keys = await idbGetAllKeys(STORE_ART)
          await idbClear(STORE_ART)
          for (const k of keys) invalidateCover(String(k))
          toast({ title: T('toastArtworkClearedT'), description: T('toastArtworkClearedD') })
        } catch {
          toast({ title: T('toastArtworkBusyT'), description: T('toastArtworkBusyD') })
        }
      },
      repairLibrary: async () => {
        try {
          await loadLibraryFromDb(set, get)
          updateFolderCounts(set, get)
          toast({ title: T('toastRebuiltT'), description: TF('toastRebuiltD', { n: get().tracks.length }) })
        } catch {
          toast({ title: T('toastRepairFailedT'), description: T('toastRepairFailedD') })
        }
      },
      resetPlayerState: async () => {
        getEngine().pause()
        playToken++
        try {
          await idbClear(STORE_HISTORY)
        } catch {
          /* ignore */
        }
        set({
          queue: [],
          currentIndex: -1,
          isPlaying: false,
          hasPlaybackSession: false,
          recents: [],
          stats: { secondsListened: 0, tracksPlayed: 0 },
          resumePos: null,
        })
        toast({ title: T('toastPlaybackClearedT'), description: T('toastPlaybackClearedD') })
      },

      // ---- library & permissions ----
      addFsaFolder: async () => {
        if (!isBrowser || !('showDirectoryPicker' in window)) {
          toast({ title: T('toastNotSupportedT'), description: T('toastNotSupportedD') })
          return
        }
        try {
          const handle = await (window as unknown as { showDirectoryPicker(opts?: { mode?: 'read' }): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'read' })
          const folder: FolderRec = {
            id: `f${Date.now()}${Math.floor(Math.random() * 1000)}`,
            name: handle.name,
            kind: 'fsa',
            addedAt: Date.now(),
            trackCount: 0,
          }
          await idbPut(STORE_HANDLES, folder.id, handle)
          registerHandle(folder.id, handle)
          set({ folders: [...get().folders, folder] })
          await get().rescanFolder(folder.id, true)
        } catch (e) {
          const err = e as DOMException
          if (err?.name === 'AbortError') return // user cancelled the picker
          toast({ title: T('toastOpenFolderT'), description: err?.message ?? T('toastUnknownErrorD') })
        }
      },

      addFiles: async (files) => {
        if (!files.length) return
        await get().importEntries(entriesFromFileList(files))
      },
      importEntries: async (entries) => {
        const fa = get().prefs.language.lang==='fa'
        if(get().scan){toast({title:fa?'تا پایان ورود آهنگ‌ها صبر کن.':'Import already in progress.'});return}
        if(!entries.some(e=>AUDIO_EXT_RE.test(e.path))){
          toast({title:fa?'در این انتخاب فایل موسیقی پیدا نشد.':'No supported music found in this selection.'})
          return
        }
        // derive a friendly folder name
        let name = 'Imported files'
        for (const e of entries) {
          const root = e.path.split('/')[0]
          if (e.path.includes('/') && root) {
            name = root
            break
          }
        }
        const folder: FolderRec = {
          id: `f${Date.now()}${Math.floor(Math.random() * 1000)}`,
          name,
          kind: 'blob',
          addedAt: Date.now(),
          trackCount: 0,
        }
        set({ folders: [...get().folders, folder] })
        const result=await runIngest(folder, entries, 'blob', set, get)
        if (!get().folders.find(f=>f.id===folder.id)?.trackCount) {
          set({folders:get().folders.filter(f=>f.id!==folder.id)})
          await idbDelete(STORE_FOLDERS,folder.id).catch(()=>{})
          if(result?.skipped)toast({title:fa?'ورود آهنگ‌ها انجام نشد. دسترسی و فضای خالی را بررسی کن.':'No tracks imported. Check access and available storage.'})
        }
      },

      addDrop: async (dt) => {
        const entries = await walkDroppedItems(dt.items)
        const audioEntries = entries
        if (!audioEntries.length) {
          toast({ title: T('toastNothingToAddT'), description: T('toastNothingToAddD') })
          return
        }
        let name = 'Dropped files'
        const withDir = audioEntries.find((e) => e.path.includes('/'))
        if (withDir) name = withDir.path.split('/')[0]
        const folder: FolderRec = {
          id: `f${Date.now()}${Math.floor(Math.random() * 1000)}`,
          name,
          kind: 'blob',
          addedAt: Date.now(),
          trackCount: 0,
        }
        set({ folders: [...get().folders, folder] })
        await runIngest(folder, audioEntries, 'blob', set, get)
      },

      rescanFolder: async (folderId, silent = false) => {
        const folder = get().folders.find((f) => f.id === folderId)
        if (!folder) return null
        if (folder.kind === 'blob') {
          if (!silent) toast({ title: T('toastReselectT'), description: T('toastReselectD') })
          return null
        }
        const handle = getHandle(folderId)
        if (!handle) {
          set({ needsReconnect: true })
          if (!silent) toast({ title: T('toastReconnectT'), description: T('toastReconnectD') })
          return null
        }
        if (!(await ensureReadPermission(handle))) {
          set({ needsReconnect: true })
          if (!silent) toast({ title: T('toastPermDeniedT'), description: T('toastPermDeniedD') })
          return null
        }
        const existingIds = new Set(get().tracks.filter((t) => t.folderId === folderId).map((t) => t.id))
        const token: CancelToken = { cancelled: false }
        scanToken = token
        try {
          const entries = await walkFsaDirectory(handle, (count) => {
            set({ scan: { phase: 'walking', folderName: folder.name, found: count, processed: 0, total: 0, added: 0, updated: 0, skipped: 0, current: '' } })
          }, token)
          if (token.cancelled) return null
          // reconciliation (§27): files that vanished from the linked folder
          // are flagged missing (kept + dimmed) — restored automatically when
          // a later scan sees them again. Nothing is destructively deleted.
          // Library → "detect removed files" turns this off for rescan runs.
          if (get().prefs.library.detectRemoved) {
            const seenIds = new Set(entries.map((e) => `t${folder.id}::${e.path}`))
            const before = get().tracks.filter((t) => t.folderId === folder.id)
            const changed: Track[] = []
            for (const t of before) {
              const seen = seenIds.has(t.id)
              if (seen && t.missing) changed.push({ ...t, missing: false })
              else if (!seen && !t.missing) changed.push({ ...t, missing: true })
            }
            if (changed.length) {
              const byId = new Map(changed.map((t) => [t.id, t]))
              usePlayer.setState({
                tracks: get().tracks.map((t) => byId.get(t.id) ?? t),
              })
              for (const t of changed) idbPutRecord(STORE_TRACKS, t).catch(() => {})
            }
          }
          const result = await ingestEntries({
            folder,
            entries,
            storage: 'fsa',
            existingIds,
            token,
            updateExisting: get().prefs.library.updateMetadata,
            onBatch: (batch) => mergeTrackBatch(set, get, batch, folder),
            onProgress: (p) => set({ scan: p }),
          })
          lumaDiagnostics.lastScanAt = Date.now()
          lumaDiagnostics.lastNewTracks = result.added
          if (!token.cancelled && !silent) {
            toast({
              title: TF('toastFolderUpdatedT', { name: folder.name }),
              description: TF('toastScanStatsD', { added: result.added, updated: result.updated, skipped: result.skipped }),
            })
          }
          return result
        } catch (e) {
          lumaDiagnostics.lastScanError = e instanceof Error ? e.message : String(e)
          return null
        } finally {
          scanToken = null
          if (get().scan) set({ scan: null })
          updateFolderCounts(set, get)
        }
      },

      rescanAll: async (silent = false) => {
        const fsa = get().folders.filter((f) => f.kind === 'fsa')
        let added = 0
        for (const f of fsa) {
          if (scanToken) return
          const r = await get().rescanFolder(f.id, true)
          if (r) added += r.added
        }
        if (!silent) {
          toast({ title: T('toastRefreshedT'), description: fsa.length ? TF('toastRefreshedD', { added }) : T('toastNoFoldersD') })
        }
      },

      /**
       * Automatic library maintenance (the "grant once, updated forever" model):
       *  - one silent reconciliation right after boot;
       *  - re-check whenever the tab becomes visible / focused (debounced);
       *  - a gentle periodic sweep while the tab is visible (battery-friendly).
       * When new music shows up, a quiet toast reports it — never a modal.
       */
      startLibraryWatch: () => {
        if (watchStarted || !isBrowser) return
        watchStarted = true
        const sweep = async (why: 'boot' | 'focus' | 'interval') => {
          // Library preferences gate each sweep mode — turning a toggle OFF
          // really stops that discovery channel (also after restart).
          const p = get().prefs.library
          if (why === 'boot' && !p.scanOnStartup) return
          if (why === 'focus' && !p.scanOnFocus) return
          if (why === 'interval' && !p.scanPeriodic) return
          if (document.hidden || scanToken) return
          const gap = why === 'boot' ? 0 : why === 'focus' ? 20_000 : 150_000
          if (Date.now() - lastAutoScan < gap) return
          lastAutoScan = Date.now()
          const fsa = get().folders.filter((f) => f.kind === 'fsa')
          if (!fsa.length) return
          const granted = await Promise.all(fsa.map(async (f) => {
            const h = getHandle(f.id)
            return h ? hasReadPermission(h) : false
          }))
          if (!granted.some(Boolean)) return
          const before = get().tracks.length
          let added = 0
          for (const f of fsa) {
            if (scanToken) return
            const r = await get().rescanFolder(f.id, true)
            if (r) added += r.added
          }
          if (added > 0) {
            toast({ title: TF('toastNewSongsT', { n: added, nPlural: added === 1 ? '' : 's' }), description: T('toastFoundD') })
          } else if (get().tracks.length !== before) {
            updateFolderCounts(usePlayer.setState, get)
          }
        }
        void sweep('boot')
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) void sweep('focus')
        })
        window.addEventListener('focus', () => void sweep('focus'))
        setInterval(() => void sweep('interval'), 180_000)
      },

      removeFolder: async (folderId) => {
        const folder = get().folders.find((f) => f.id === folderId)
        if (!folder) return
        const affected = get().tracks.filter((t) => t.folderId === folderId)
        // stop playback if the current track is inside
        const { queue, currentIndex } = get()
        if (currentIndex >= 0 && queue[currentIndex] && affected.some((t) => t.id === queue[currentIndex])) {
          getEngine().pause()
          playToken++
          set({ isPlaying: false })
        }
        for (const t of affected) {
          revokeTrackUrl(t.id)
          if (t.storage.kind === 'blob') {
            try {
              await idbDelete(STORE_FILES, t.storage.fileKey)
            } catch {
              /* ignore */
            }
          }
          try {
            await idbDelete(STORE_TRACKS, t.id)
          } catch {
            /* ignore */
          }
        }
        await cleanupOrphanCovers(get().tracks.filter((t) => t.folderId !== folderId))
        try {
          await idbDelete(STORE_FOLDERS, folderId)
        } catch {
          /* ignore */
        }
        if (folder.kind === 'fsa') {
          try {
            await idbDelete(STORE_HANDLES, folderId)
          } catch {
            /* ignore */
          }
          unregisterHandle(folderId)
        }
        const currentId = queue[currentIndex]
        const remainingIds = new Set(get().tracks.filter((t) => t.folderId !== folderId).map((t) => t.id))
        const prunedQueue = pruneQueue(queue, remainingIds)
        set((s) => ({
          folders: s.folders.filter((f) => f.id !== folderId),
          tracks: s.tracks.filter((t) => t.folderId !== folderId),
          favorites: s.favorites.filter((f) => remainingIds.has(f)),
          recents: s.recents.filter((r) => remainingIds.has(r)),
          playlists: s.playlists.map((p) => ({ ...p, trackIds: p.trackIds.filter((id) => remainingIds.has(id)) })),
          queue: prunedQueue,
          currentIndex: currentId ? prunedQueue.indexOf(currentId) : -1,
          hasPlaybackSession: get().hasPlaybackSession && !!currentId && prunedQueue.includes(currentId),
        }))
        toast({ title: TF('toastFolderRemovedT', { name: folder.name }), description: TF('toastFolderRemovedTracksD', { name: folder.name, n: affected.length }) })
      },

      removeTrack: async (trackId) => {
        const t = get().tracks.find((x) => x.id === trackId)
        if (!t) return
        const { queue, currentIndex } = get()
        if (queue[currentIndex] === trackId) {
          getEngine().pause()
          playToken++
          set({ isPlaying: false })
        }
        revokeTrackUrl(trackId)
        if (t.storage.kind === 'blob') {
          try {
            await idbDelete(STORE_FILES, t.storage.fileKey)
          } catch {
            /* ignore */
          }
        }
        try {
          await idbDelete(STORE_TRACKS, trackId)
        } catch {
          /* ignore */
        }
        const remaining = get().tracks.filter((x) => x.id !== trackId)
        await cleanupOrphanCovers(remaining)
        const remainingIds = new Set(remaining.map((x) => x.id))
        const currentId = queue[currentIndex]
        const prunedQueue = pruneQueue(queue, remainingIds)
        set((s) => ({
          tracks: remaining,
          folders: s.folders.map((f) => (f.id === t.folderId ? { ...f, trackCount: Math.max(0, f.trackCount - 1) } : f)),
          favorites: s.favorites.filter((f) => f !== trackId),
          recents: s.recents.filter((r) => r !== trackId),
          playlists: s.playlists.map((p) => ({ ...p, trackIds: p.trackIds.filter((id) => id !== trackId) })),
          queue: prunedQueue,
          currentIndex: currentId ? prunedQueue.indexOf(currentId) : -1,
          hasPlaybackSession: get().hasPlaybackSession && !!currentId && prunedQueue.includes(currentId),
        }))
      },

      clearLibrary: async () => {
        getEngine().pause()
        playToken++
        revokeAllUrls()
        try {
          await Promise.all([
            idbClear(STORE_FILES),
            idbClear(STORE_ART),
            idbClear(STORE_TRACKS),
            idbClear(STORE_FOLDERS),
            idbClear(STORE_HANDLES),
            idbClear(STORE_MISC),
            idbClear(STORE_HISTORY),
          ])
        } catch {
          /* ignore */
        }
        for (const f of get().folders) {
          if (f.kind === 'fsa') {
            unregisterHandle(f.id)
          }
        }
        set({
          tracks: sampler,
          folders: [],
          needsReconnect: false,
          favorites: [],
          recents: [],
          playlists: [],
          queue: [],
          currentIndex: -1,
          isPlaying: false,
          hasPlaybackSession: false,
          openAlbumKey: null,
          openArtistName: null,
          openPlaylistId: null,
        })
        toast({ title: T('toastLibraryClearedT'), description: T('toastLibraryClearedD') })
      },

      reconnectPermissions: async () => {
        const fsaFolders = get().folders.filter((f) => f.kind === 'fsa')
        let allOk = true
        for (const f of fsaFolders) {
          const h = getHandle(f.id)
          if (!h) {
            allOk = false
            continue
          }
          const ok = await requestReadPermission(h)
          if (!ok) allOk = false
        }
        set({ needsReconnect: !allOk })
        if (allOk) toast({ title: T('toastAccessGrantedT'), description: T('toastAccessGrantedD') })
      },

      cancelScan: () => {
        if (scanToken) scanToken.cancelled = true
        set({ scan: null })
      },

      // ---- playback ----
      playTrack: async (id, contextIds) => {
        const { tracks, queue } = get()
        if (!tracks.find((t) => t.id === id)) return
        if (queue[get().currentIndex] === id && get().hasPlaybackSession) {
          resumeCurrent(id)
          return
        }
        let nextQueue = contextIds && contextIds.includes(id) ? [...contextIds] : [id]
        if (!nextQueue.includes(id)) nextQueue = [id, ...nextQueue]
        const idx = nextQueue.indexOf(id)
        set({ queue: nextQueue, currentIndex: idx })
        startPlayback(id)
      },

      playFirst: async () => {
        const { tracks } = get()
        if (tracks.length) get().playTrack(tracks[0].id, tracks.map((t) => t.id))
      },

      playContext: async (ids, startIndex = 0, shuffled = false) => {
        if (!ids.length) return
        const list = shuffled ? shuffleArray(ids) : ids
        const startId = list[Math.min(startIndex, list.length - 1)]
        const queue = shuffled ? [startId, ...shuffleArray(list.filter((x) => x !== startId))] : list
        const idx = queue.indexOf(startId)
        set({ queue, currentIndex: idx })
        startPlayback(startId)
      },

      playPlaylist: async (playlistId) => {
        const pl = get().playlists.find((p) => p.id === playlistId)
        if (!pl || !pl.trackIds.length) return
        const ids = pl.trackIds.filter((id) => get().tracks.some((t) => t.id === id))
        if (!ids.length) return
        const list = get().shuffle ? shuffleArray(ids) : ids
        set({ queue: list, currentIndex: 0 })
        startPlayback(list[0])
      },

      toggle: async () => {
        const { isPlaying, queue, currentIndex, tracks, prefs } = get()
        const engine = getEngine()
        if (isPlaying) {
          // fade out audibly when smooth transitions are enabled
          if (prefs.playback.fadeInOut) {
            set({ isPlaying: false })
            await engine.fadeOutPause()
          } else {
            engine.pause()
            set({ isPlaying: false })
          }
          // keep the position for "resume where you left off"
          const id = queue[currentIndex]
          if (prefs.general.rememberPosition && id) {
            set({ resumePos: { trackId: id, seconds: engine.currentTime } })
          }
          return
        }
        if (currentIndex >= 0 && queue[currentIndex] && tracks.find((t) => t.id === queue[currentIndex])) {
          if (get().hasPlaybackSession) await resumeCurrent(queue[currentIndex])
          else await startPlayback(queue[currentIndex])
        } else {
          get().playFirst()
        }
      },

      next: async (auto = false) => {
        const { queue, currentIndex, repeat, shuffle, sleepAtTrackEnd } = get()
        if (!queue.length) return
        let idx: number
        if (auto && repeat === 'one') {
          idx = currentIndex
        } else if (shuffle) {
          if (queue.length === 1) idx = currentIndex
          else {
            do {
              idx = Math.floor(Math.random() * queue.length)
            } while (idx === currentIndex)
          }
        } else {
          idx = currentIndex + 1
          if (idx >= queue.length) {
            if (repeat === 'all' || !auto) idx = 0
            else {
              getEngine().pause()
              set({ isPlaying: false })
              return
            }
          }
        }
        if (auto && sleepAtTrackEnd) {
          getEngine().pause()
          set({ isPlaying: false, sleepAtTrackEnd: false, sleepUntil: null })
          return
        }
        set({ currentIndex: idx })
        startPlayback(queue[idx])
      },

      prev: async () => {
        const { queue, currentIndex } = get()
        const engine = getEngine()
        if (engine.currentTime > 3) {
          engine.seek(0)
          return
        }
        if (!queue.length) return
        let idx = currentIndex - 1
        if (idx < 0) idx = get().shuffle ? Math.floor(Math.random() * queue.length) : queue.length - 1
        set({ currentIndex: idx })
        startPlayback(queue[idx])
      },

      seek: (t) => getEngine().seek(t),
      seekRatio: (r) => {
        const d = getEngine().duration
        if (d > 0) getEngine().seek(Math.min(Math.max(0, r), 1) * d)
      },

      setVolume: (v) => {
        const vv = Math.min(1, Math.max(0, v))
        set({ volume: vv, muted: vv === 0 ? get().muted : false })
        getEngine().setVolume(get().muted ? 0 : vv)
      },

      toggleMute: () => {
        const m = !get().muted
        set({ muted: m })
        getEngine().setVolume(m ? 0 : get().volume)
      },

      toggleShuffle: () => {
        const { shuffle, queue, currentIndex, tracks } = get()
        if (!queue.length) {
          set({ shuffle: !shuffle })
          return
        }
        const cur = queue[currentIndex]
        let newQueue: string[]
        if (!shuffle) {
          const rest = queue.filter((_, i) => i !== currentIndex)
          newQueue = [cur, ...shuffleArray(rest)]
        } else {
          const order = tracks.map((t) => t.id).filter((id) => queue.includes(id))
          newQueue = order.length ? order : queue
        }
        const idx = Math.max(0, newQueue.indexOf(cur))
        set({ shuffle: !shuffle, queue: newQueue, currentIndex: idx })
      },

      cycleRepeat: () => {
        const order: RepeatMode[] = ['off', 'all', 'one']
        const cur = order.indexOf(get().repeat)
        set({ repeat: order[(cur + 1) % order.length] })
      },

      setRate: (r) => {
        set({ rate: r })
        getEngine().setRate(r)
      },

      enqueue: async (ids, playNow = false) => {
        const { queue, currentIndex, tracks } = get()
        const valid = ids.filter((id) => tracks.find((t) => t.id === id))
        if (!valid.length) return
        const q = [...queue]
        if (playNow) {
          const start = currentIndex + 1
          q.splice(start, 0, ...valid)
          set({ queue: q, currentIndex: currentIndex + 1 })
          startPlayback(valid[0])
        } else {
          q.push(...valid)
          set({ queue: q })
          toast({ title: T('toastQueueT'), description: TF('toastQueueND', { n: valid.length, nPlural: valid.length > 1 ? 's' : '' }) })
        }
      },

      enqueueNext: (id) => {
        const { queue, currentIndex, tracks } = get()
        if (!tracks.find((t) => t.id === id)) return
        if (!queue.length) {
          set({ queue: [id], currentIndex: 0 })
          toast({ title: T('toastQueueT'), description: T('toastQueuePlayD') })
          return
        }
        const q = [...queue]
        q.splice(currentIndex + 1, 0, id)
        set({ queue: q })
        toast({ title: T('toastNextT'), description: T('toastNextD') })
      },

      removeFromQueue: (index) => {
        const { queue, currentIndex } = get()
        if (index < 0 || index >= queue.length) return
        const q = queue.filter((_, i) => i !== index)
        let ci = currentIndex
        if (index < currentIndex) ci--
        else if (index === currentIndex) ci = Math.min(ci, q.length - 1)
        set({ queue: q, currentIndex: ci })
      },

      reorderQueue: (from, to) => {
        const { queue, currentIndex } = get()
        if (from === to || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return
        const q = [...queue]
        const [moved] = q.splice(from, 1)
        q.splice(to, 0, moved)
        let ci = currentIndex
        if (currentIndex === from) ci = to
        else if (from < currentIndex && to >= currentIndex) ci = currentIndex - 1
        else if (from > currentIndex && to <= currentIndex) ci = currentIndex + 1
        set({ queue: q, currentIndex: ci })
      },

      jumpTo: async (index) => {
        const { queue } = get()
        if (index < 0 || index >= queue.length) return
        set({ currentIndex: index })
        startPlayback(queue[index])
      },

      clearQueue: () => {
        getEngine().pause()
        playToken++
        set({ queue: [], currentIndex: -1, isPlaying: false, hasPlaybackSession: false })
      },

      // ---- user data ----
      toggleFavorite: (id) => {
        const { favorites } = get()
        set({ favorites: favorites.includes(id) ? favorites.filter((f) => f !== id) : [...favorites, id] })
      },

      createPlaylist: (name, trackIds = []) => {
        const id = `pl:${Date.now()}:${Math.floor(Math.random() * 1e6)}`
        const pl: Playlist = { id, name: name.trim() || 'New Playlist', trackIds, createdAt: Date.now() }
        set({ playlists: [...get().playlists, pl] })
        return id
      },

      renamePlaylist: (playlistId, name) => {
        set({
          playlists: get().playlists.map((p) => (p.id === playlistId ? { ...p, name: name.trim() || p.name } : p)),
        })
      },

      addToPlaylist: (playlistId, trackId) => {
        const pl = get().playlists.find((p) => p.id === playlistId)
        set({
          playlists: get().playlists.map((p) =>
            p.id === playlistId && !p.trackIds.includes(trackId) ? { ...p, trackIds: [...p.trackIds, trackId] } : p
          ),
        })
        if (pl) toast({ title: T('toastPlaylistT'), description: TF('toastPlaylistD', { name: pl.name }) })
      },

      removeFromPlaylist: (playlistId, trackId) => {
        set({
          playlists: get().playlists.map((p) =>
            p.id === playlistId ? { ...p, trackIds: p.trackIds.filter((t) => t !== trackId) } : p
          ),
        })
      },

      deletePlaylist: (playlistId) => {
        set({ playlists: get().playlists.filter((p) => p.id !== playlistId), openPlaylistId: null })
      },

      // ---- eq / sleep / stats ----
      setEqGains: (gains) => {
        const eq = { ...get().eq, gains, preset: 'Custom' }
        set({ eq })
        if (eq.enabled) getEngine().setEqGains(gains)
      },

      setEqPreset: (preset) => {
        const gains = EQ_PRESETS[preset] || EQ_PRESETS.Flat
        const eq = { ...get().eq, preset, gains: [...gains] }
        set({ eq })
        if (eq.enabled) getEngine().setEqGains(gains)
      },

      toggleEq: () => {
        const eq = { ...get().eq, enabled: !get().eq.enabled }
        set({ eq })
        getEngine().setEqGains(eq.enabled ? eq.gains : EQ_PRESETS.Flat.map(() => 0))
      },

      setSleepTimer: (minutes) => {
        set({ sleepUntil: minutes ? Date.now() + minutes * 60_000 : null, sleepAtTrackEnd: false })
      },

      setSleepAtTrackEnd: (v) => {
        set({ sleepAtTrackEnd: v, sleepUntil: null })
      },

      tickSleep: () => {
        const { sleepUntil } = get()
        if (sleepUntil && Date.now() >= sleepUntil) {
          getEngine().pause()
          set({ sleepUntil: null, isPlaying: false })
          toast({ title: T('toastSleepT'), description: T('toastSleepPauseD') })
        }
      },

      tickStats: () => {
        const { isPlaying } = get()
        if (!isPlaying) return
        set({ stats: { ...get().stats, secondsListened: get().stats.secondsListened + 1 } })
      },

      pushRecent: (id) => {
        const rec = [id, ...get().recents.filter((r) => r !== id)].slice(0, 24)
        set({ recents: rec })
      },
    }),
    {
      name: 'luma-player-v2',
      version: 3,
      storage: createJSONStorage(() => safeStateStorage),
      skipHydration: true,
      // v0→v2: legacy shapes carry the same field names.
      // v2→v3: the old `appearance` object folds into `prefs.language` and
      // every other pref gets its schema default — nothing user-visible is lost.
      migrate: (persisted, version) => {
        try {
          const state = { ...(persisted as Partial<PlayerState>) } as Partial<PlayerState> & {
            prefs?: unknown
            appearance?: { font?: string; lang?: string }
          }
          if (version < 3 || !state.prefs) {
            state.prefs = prefsFromLegacy(state.appearance)
          } else {
            state.prefs = normalizePrefs(state.prefs)
          }
          delete (state as Record<string, unknown>).appearance
          return state as PlayerState
        } catch {
          return { prefs: structuredClone(DEFAULT_PREFS) } as unknown as PlayerState
        }
      },
      partialize: (s) => ({
        // "open where you left off" — when off, the view itself is not restored
        view: s.prefs.general.restoreLastView ? s.view : ('home' as View),
        volume: s.volume,
        muted: s.muted,
        shuffle: s.shuffle,
        repeat: s.repeat,
        rate: s.rate,
        favorites: s.favorites,
        playlists: s.playlists,
        recents: s.recents,
        stats: s.stats,
        eq: s.eq,
        sleepUntil: s.sleepUntil,
        sleepAtTrackEnd: s.sleepAtTrackEnd,
        // Playback → "remember playback": when off, the queue never survives
        queue: s.prefs.general.rememberPlayback ? s.queue : [],
        currentIndex: s.prefs.general.rememberPlayback ? s.currentIndex : -1,
        // General → "resume where you left off" position memory
        resumePos: s.prefs.general.rememberPosition ? s.resumePos : null,
        libraryTab: s.libraryTab,
        profile: s.profile,
        navCollapsed: s.navCollapsed,
        queueCollapsed: s.queueCollapsed,
        prefs: s.prefs,
      }),
      onRehydrateStorage: () => () => {
        // ALWAYS reach the app — even when the persisted payload is unusable.
        usePlayer.getState().setHydrated(true)
      },
    }
  )
)

// ---------------------------------------------------------------------------
// module helpers
// ---------------------------------------------------------------------------

function mergeTrackBatch(
  set: (partial: Partial<PlayerState> | ((s: PlayerState) => Partial<PlayerState>)) => void,
  get: () => PlayerState,
  batch: Track[],
  folder: FolderRec
) {
  const existing = new Map(get().tracks.map((t) => [t.id, t]))
  for (const t of batch) existing.set(t.id, t)
  const tracks = Array.from(existing.values())
  const count = tracks.filter((t) => t.folderId === folder.id).length
  set((s) => ({
    tracks,
    folders: s.folders.map((f) => (f.id === folder.id ? { ...f, trackCount: count } : f)),
  }))
}

function updateFolderCounts(
  set: (partial: Partial<PlayerState> | ((s: PlayerState) => Partial<PlayerState>)) => void,
  get: () => PlayerState
) {
  set((s) => ({
    folders: s.folders.map((f) => ({
      ...f,
      trackCount: s.tracks.filter((t) => t.folderId === f.id).length,
    })),
  }))
  void get
}

function pruneQueue(queue: string[], validIds: Set<string>): string[] {
  return queue.filter((id) => validIds.has(id))
}

/** Delete cover blobs no longer referenced by any track. */
async function cleanupOrphanCovers(remainingTracks: Track[]) {
  try {
    const used = new Set(remainingTracks.map((t) => t.albumKey).filter(Boolean) as string[])
    const keys = await idbGetAllKeys(STORE_ART)
    for (const k of keys) {
      const key = String(k)
      if (!used.has(key)) {
        await idbDelete(STORE_ART, key).catch(() => {})
        invalidateCover(key)
      }
    }
  } catch {
    /* ignore */
  }
}

async function runIngest(
  folder: FolderRec,
  entries: { path: string; getFile(): Promise<File> }[],
  storage: 'blob' | 'fsa',
  set: (partial: Partial<PlayerState> | ((s: PlayerState) => Partial<PlayerState>)) => void,
  get: () => PlayerState
) {
  const existingIds = new Set(get().tracks.filter((t) => t.folderId === folder.id).map((t) => t.id))
  const token: CancelToken = { cancelled: false }
  scanToken = token
  set({
    scan: {
      phase: 'reading',
      folderName: folder.name,
      found: entries.length,
      processed: 0,
      total: entries.length,
      added: 0,
      updated: 0,
      skipped: 0,
      current: '',
    },
  })
  try {
    const result = await ingestEntries({
      folder,
      entries,
      storage,
      existingIds,
      token,
      onBatch: (batch) => mergeTrackBatch(set, get, batch, folder),
      onProgress: (p) => set({ scan: p }),
    })
    if (!token.cancelled) {
      toast({
        title: TF('toastFolderAddedT', { name: folder.name }),
        description: TF('toastScanStatsD', { added: result.added, updated: result.updated, skipped: result.skipped }),
      })
    }
    return result
  } catch {
    toast({ title: T('toastImportFailedT'), description: T('toastImportFailedD') })
  } finally {
    scanToken = null
    if (get().scan) set({ scan: null })
    updateFolderCounts(set, get)
    // persist the folder record (with fresh track count) after a pass completes
    const fresh = get().folders.find((f) => f.id === folder.id)
    if (fresh) idbPutRecord(STORE_FOLDERS, fresh).catch(() => {})
  }
}

// ---- testing handle ----
if (isBrowser) {
  ;(window as unknown as { __lumaStore?: typeof usePlayer }).__lumaStore = usePlayer
}

/** Test-only ingestion hook used by the #devtools panel in automated tests. */
export async function testIngest(
  folder: FolderRec,
  entries: { path: string; getFile(): Promise<File> }[]
): Promise<string> {
  const result = await runIngest(
    folder,
    entries,
    'blob',
    (partial) => usePlayer.setState(partial),
    () => usePlayer.getState()
  )
  return JSON.stringify(result ?? 'null-result')
}

// ---- optional verbose diagnostics (Advanced → diagnostic logging) ----
if (isBrowser) {
  let lastLog: Record<string, unknown> | null = null
  usePlayer.subscribe((state) => {
    if (!state.prefs.advanced.debugLog) return
    const snapshot = {
      view: state.view,
      isPlaying: state.isPlaying,
      queue: state.queue.length,
      tracks: state.tracks.length,
      scan: state.scan?.phase ?? null,
    }
    if (JSON.stringify(snapshot) !== JSON.stringify(lastLog)) {
      lastLog = snapshot
      console.debug('[luma:state]', snapshot)
    }
  })
}
