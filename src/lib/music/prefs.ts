// Luma preferences — schema, defaults, migration and DOM application.
// Every setting here is wired to REAL behavior:
//   · appearance  → data-theme / data-density / data-motion / ... attributes
//   · language    → dir/lang/font (applyAppearance)
//   · accents     → --luma-accent-* CSS variables
// The store (player-store) persists prefs and drives engine/library changes.

import type { Lang } from './i18n'
import { isRtlLang } from './i18n'
import { applyAccentCss, DEFAULT_ACCENT, type AccentId } from '../brand/tokens'

export type ThemeId = 'system' | 'light' | 'dark'
export type MotionPref = 'system' | 'reduced' | 'full'

export interface LumaPrefs {
  general: {
    /** reopen the last screen on launch (otherwise Home) */
    restoreLastView: boolean
    /** keep queue + current track across restarts */
    rememberPlayback: boolean
    /** resume at the same position in the current track after a restart */
    rememberPosition: boolean
    /** ask before destructive actions (clear library, remove folder/playlist) */
    confirmDestructive: boolean
    density: 'comfortable' | 'compact'
  }
  playback: {
    /** continue to the next track when one ends */
    autoAdvance: boolean
    /** smooth fade between tracks and on pause/resume */
    fadeInOut: boolean
    /** fade length in ms (150–1500) */
    fadeMs: number
    /** volume normalization (compressor) */
    normalize: boolean
    normalizeStrength: 'light' | 'medium' | 'strong'
  }
  audio: {
    /** preferred output device id (Chromium only; null = system default) */
    outputDeviceId: string | null
  }
  library: {
    /** silent reconciliation right after boot */
    scanOnStartup: boolean
    /** re-check linked folders when the app window regains focus */
    scanOnFocus: boolean
    /** gentle periodic sweep while the app is open */
    scanPeriodic: boolean
    /** flag tracks whose files disappeared from a linked folder */
    detectRemoved: boolean
    /** rewrite existing records when tags change on disk */
    updateMetadata: boolean
  }
  appearance: {
    theme: ThemeId
    accent: AccentId
    /** base font scale for the whole UI */
    textScale: 1 | 1.1 | 1.2
    motion: MotionPref
    /** increase text contrast */
    contrast: boolean
    artworkShape: 'squircle' | 'circle'
  }
  language: {
    lang: Lang
    font: 'liquid' | 'vazir' | 'nastaliq'
    /** show numbers with Persian digits */
    persianDigits: boolean
  }
  notifications: {
    /** OS media notifications (lock screen / media keys) */
    mediaSession: boolean
    /** in-app toast notifications */
    toasts: boolean
  }
  advanced: {
    /** keyboard shortcuts enabled */
    shortcutsEnabled: boolean
    /** verbose diagnostic logging in the console */
    debugLog: boolean
  }
}

export const DEFAULT_PREFS: LumaPrefs = {
  general: {
    restoreLastView: true,
    rememberPlayback: true,
    rememberPosition: false,
    confirmDestructive: true,
    density: 'comfortable',
  },
  playback: {
    autoAdvance: true,
    fadeInOut: false,
    fadeMs: 400,
    normalize: false,
    normalizeStrength: 'medium',
  },
  audio: {
    outputDeviceId: null,
  },
  library: {
    scanOnStartup: true,
    scanOnFocus: true,
    scanPeriodic: true,
    detectRemoved: true,
    updateMetadata: true,
  },
  appearance: {
    theme: 'system',
    accent: DEFAULT_ACCENT,
    textScale: 1,
    motion: 'system',
    contrast: false,
    artworkShape: 'squircle',
  },
  language: {
    lang: 'en',
    font: 'liquid',
    persianDigits: false,
  },
  notifications: {
    mediaSession: true,
    toasts: true,
  },
  advanced: {
    shortcutsEnabled: true,
    debugLog: false,
  },
}


/** Copy only known keys from a (possibly hostile/persisted) section object. */
function sanitizeSection<T extends object>(section: object, defaults: T): Partial<T> {
  const out: Record<string, unknown> = {}
  const known = defaults as Record<string, unknown>
  const src = section as Record<string, unknown>
  for (const k of Object.keys(known)) {
    if (k in src) out[k] = src[k]
  }
  return out as Partial<T>
}

export type PrefSection = keyof LumaPrefs
export type DeepPrefsPatch = { [K in PrefSection]?: Partial<LumaPrefs[PrefSection]> }

/** Deep-merge a patch onto prefs (sections are flat objects). */
export function mergePrefs(prefs: LumaPrefs, patch: DeepPrefsPatch): LumaPrefs {
  const out = { ...prefs } as LumaPrefs
  for (const key of Object.keys(patch) as PrefSection[]) {
    const section = patch[key]
    if (section && typeof section === 'object') {
      // keep only known keys — guards against unknown/persisted junk
      ;(out as Record<PrefSection, unknown>)[key] = {
        ...DEFAULT_PREFS[key],
        ...sanitizeSection(out[key] as object, DEFAULT_PREFS[key]),
        ...sanitizeSection(section as object, DEFAULT_PREFS[key]),
      }
    }
  }
  return out
}

/** v2 stored appearance {font, lang} — fold into the new language section. */
export function prefsFromLegacy(appearance?: { font?: string; lang?: string }): LumaPrefs {
  const prefs: LumaPrefs = structuredClone(DEFAULT_PREFS)
  if (appearance) {
    if (appearance.font === 'vazir' || appearance.font === 'nastaliq' || appearance.font === 'liquid') {
      prefs.language.font = appearance.font
    }
    if (appearance.lang === 'fa' || appearance.lang === 'en') {
      prefs.language.lang = appearance.lang
    }
  }
  return prefs
}

/** Validate a hydrated prefs object (unknown versions / partial data safe). */
export function normalizePrefs(raw: unknown): LumaPrefs {
  const prefs: LumaPrefs = structuredClone(DEFAULT_PREFS)
  if (!raw || typeof raw !== 'object') return prefs
  const rawObj = raw as Record<string, unknown>
  for (const key of Object.keys(DEFAULT_PREFS) as PrefSection[]) {
    const section = rawObj[key]
    if (section && typeof section === 'object') {
      ;(prefs as Record<PrefSection, unknown>)[key] = {
        ...prefs[key],
        ...sanitizeSection(section as object, DEFAULT_PREFS[key]),
      }
    }
  }
  return prefs
}

// ------------------------------------------------------------------
// DOM application — every value below maps to a real, testable effect
// ------------------------------------------------------------------

let systemDarkMql: MediaQueryList | null = null
let systemReducedMql: MediaQueryList | null = null
let onSystemChange: (() => void) | null = null

export function applyPrefs(prefs: LumaPrefs) {
  if (typeof document === 'undefined') return
  const el = document.documentElement

  // language & font (existing behavior — RTL etc.)
  el.setAttribute('data-app-font', prefs.language.font)
  el.setAttribute('lang', prefs.language.lang)
  el.setAttribute('dir', isRtlLang(prefs.language.lang) ? 'rtl' : 'ltr')

  // accent
  applyAccentCss(prefs.appearance.accent)
  window.dispatchEvent(new CustomEvent('luma-accent-change'))

  // theme: system follows the OS via matchMedia
  const effectiveTheme = effectiveThemeOf(prefs.appearance.theme)
  el.setAttribute('data-theme', effectiveTheme)
  if (!systemDarkMql && typeof matchMedia === 'function') {
    systemDarkMql = matchMedia('(prefers-color-scheme: dark)')
    systemDarkMql.addEventListener?.('change', () => onSystemChange?.())
  }
  // motion: system follows prefers-reduced-motion
  if (!systemReducedMql && typeof matchMedia === 'function') {
    systemReducedMql = matchMedia('(prefers-reduced-motion: reduce)')
    systemReducedMql.addEventListener?.('change', () => onSystemChange?.())
  }
  onSystemChange = () => {
    if (prefs.appearance.theme === 'system') el.setAttribute('data-theme', effectiveThemeOf('system'))
    if (prefs.appearance.motion === 'system') {
      el.setAttribute('data-motion', systemReducedMql?.matches ? 'reduced' : 'full')
    }
  }
  el.setAttribute('data-motion', effectiveMotionOf(prefs.appearance.motion))

  // the rest are direct attribute mappings
  el.setAttribute('data-density', prefs.general.density)
  el.setAttribute('data-textscale', String(prefs.appearance.textScale))
  if (prefs.appearance.contrast) el.setAttribute('data-contrast', 'boost')
  else el.removeAttribute('data-contrast')
  el.setAttribute('data-artwork', prefs.appearance.artworkShape)

  // page chrome follows the theme too
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', effectiveTheme === 'light' ? '#f3f0fa' : '#0a0518')
}

export function effectiveThemeOf(theme: ThemeId): 'light' | 'dark' {
  if (theme === 'system') {
    if (typeof matchMedia === 'function') return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
    return 'dark'
  }
  return theme
}

export function effectiveMotionOf(motion: MotionPref): 'reduced' | 'full' {
  if (motion === 'reduced') return 'reduced'
  if (motion === 'full') return 'full'
  if (typeof matchMedia === 'function') return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full'
  return 'full'
}
