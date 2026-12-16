// Luma brand tokens — the single source of truth for the visual identity.
// Every accent / brand color used by the app flows through CSS variables
// defined here and set on :root by applyPrefs(). No scattered hex values.

export type AccentId = 'mint' | 'violet' | 'cyan' | 'rose' | 'amber'

export interface AccentDef {
  id: AccentId
  /** main accent (highlights, active states, progress) */
  base: string
  /** deeper companion for gradients */
  deep: string
  /** soft tint for glows */
  soft: string
  /** rgb triplet (space separated) for alpha composition */
  rgb: string
  /** readable foreground on top of `base` (buttons) */
  on: string
  label: { en: string; fa: string }
}

export const ACCENTS: Record<AccentId, AccentDef> = {
  mint: {
    id: 'mint',
    base: '#7ce3a5',
    deep: '#34d399',
    soft: '#a7f3d0',
    rgb: '124 227 165',
    on: '#0c2417',
    label: { en: 'Mint', fa: 'نعنایی' },
  },
  violet: {
    id: 'violet',
    base: '#a78bfa',
    deep: '#8b5cf6',
    soft: '#ddd6fe',
    rgb: '167 139 250',
    on: '#231043',
    label: { en: 'Violet', fa: 'بنفش' },
  },
  cyan: {
    id: 'cyan',
    base: '#22d3ee',
    deep: '#0ea5e9',
    soft: '#a5f3fc',
    rgb: '34 211 238',
    on: '#082830',
    label: { en: 'Cyan', fa: 'فیروزه‌ای' },
  },
  rose: {
    id: 'rose',
    base: '#fb7185',
    deep: '#f43f5e',
    soft: '#fecdd3',
    rgb: '251 113 133',
    on: '#3d0a15',
    label: { en: 'Rose', fa: 'گلگون' },
  },
  amber: {
    id: 'amber',
    base: '#fbbf24',
    deep: '#f59e0b',
    soft: '#fde68a',
    rgb: '251 191 36',
    on: '#2c1d03',
    label: { en: 'Amber', fa: 'کهربایی' },
  },
}

export const DEFAULT_ACCENT: AccentId = 'mint'

/** Apply an accent to :root as CSS variables. Pure DOM, safe to call anytime. */
export function applyAccentCss(id: AccentId) {
  if (typeof document === 'undefined') return
  const a = ACCENTS[id] ?? ACCENTS[DEFAULT_ACCENT]
  const root = document.documentElement.style
  root.setProperty('--luma-accent', a.base)
  root.setProperty('--luma-accent-2', a.deep)
  root.setProperty('--luma-accent-3', a.soft)
  root.setProperty('--luma-accent-rgb', a.rgb)
  root.setProperty('--luma-on-accent', a.on)
}

// ---- logo usage rules (codified so tooling and humans share one spec) ----
export const BRAND_RULES = {
  /** smallest size the full lockup may be used at (px) */
  minLockupWidth: 88,
  /** smallest size the bare symbol may be used at (px) */
  minSymbolSize: 16,
  /** clear space around the symbol, in multiples of the drop width */
  clearSpace: 0.25,
  /** the wordmark is always set in the app font, weight 800, tracking -0.02em */
  wordmark: { weight: 800, tracking: '-0.02em' },
} as const
