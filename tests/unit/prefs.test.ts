// Unit tests for the settings system — preferences schema/migration/persistence
// rules and the offline settings search. Run: bun test tests/unit
import { describe, expect, test } from 'bun:test'
import {
  DEFAULT_PREFS,
  mergePrefs,
  normalizePrefs,
  prefsFromLegacy,
  effectiveThemeOf,
  effectiveMotionOf,
} from '../../src/lib/music/prefs'
import { searchSettings } from '../../src/components/music/settings/search'
import { localizeNum } from '../../src/lib/music/format'

describe('prefs schema', () => {
  test('defaults are complete and sane', () => {
    expect(DEFAULT_PREFS.general.restoreLastView).toBe(true)
    expect(DEFAULT_PREFS.playback.autoAdvance).toBe(true)
    expect(DEFAULT_PREFS.library.scanOnStartup).toBe(true)
    expect(DEFAULT_PREFS.notifications.mediaSession).toBe(true)
    expect(DEFAULT_PREFS.appearance.theme).toBe('system')
    expect(DEFAULT_PREFS.language.lang).toBe('en')
  })

  test('mergePrefs deep-merges only the patched section', () => {
    const merged = mergePrefs(DEFAULT_PREFS, {
      appearance: { theme: 'light' },
      playback: { fadeMs: 800 },
    })
    expect(merged.appearance.theme).toBe('light')
    expect(merged.appearance.accent).toBe(DEFAULT_PREFS.appearance.accent) // untouched
    expect(merged.playback.fadeMs).toBe(800)
    expect(merged.playback.autoAdvance).toBe(true) // untouched
    expect(merged.general.density).toBe('comfortable') // untouched
  })

  test('mergePrefs strips unknown keys inside sections (strict schema)', () => {
    const merged = mergePrefs(DEFAULT_PREFS, {
      general: { density: 'compact', evil: true } as unknown as Record<string, never>,
    })
    expect(merged.general.density).toBe('compact')
    expect((merged.general as unknown as Record<string, unknown>).evil).toBeUndefined()
  })

  test('normalizePrefs strips unknown junk and restores missing sections', () => {
    const raw = {
      general: { density: 'compact' },
      junk: { a: 1 },
      appearance: { theme: 'dark', notAKey: 'x' },
    }
    const p = normalizePrefs(raw)
    expect(p.general.density).toBe('compact')
    expect(p.general.restoreLastView).toBe(true) // filled from defaults
    expect(p.appearance.theme).toBe('dark')
    expect((p.appearance as unknown as Record<string, unknown>).notAKey).toBeUndefined()
    expect(p.playback.fadeMs).toBe(DEFAULT_PREFS.playback.fadeMs)
  })

  test('normalizePrefs survives non-object input', () => {
    expect(normalizePrefs(null).general.confirmDestructive).toBe(true)
    expect(normalizePrefs('junk' as unknown).playback.autoAdvance).toBe(true)
  })

  test('v2 legacy appearance migrates into language prefs', () => {
    const p = prefsFromLegacy({ font: 'nastaliq', lang: 'fa' })
    expect(p.language.font).toBe('nastaliq')
    expect(p.language.lang).toBe('fa')
    // everything else defaults
    expect(p.appearance.theme).toBe('system')
  })

  test('legacy migration survives invalid values', () => {
    const p = prefsFromLegacy({ font: 'comic-sans', lang: 'de' })
    expect(p.language.font).toBe('liquid')
    expect(p.language.lang).toBe('en')
  })
})

describe('theme/motion resolution', () => {
  test('explicit values bypass the system', () => {
    expect(effectiveThemeOf('light')).toBe('light')
    expect(effectiveThemeOf('dark')).toBe('dark')
    expect(effectiveMotionOf('reduced')).toBe('reduced')
    expect(effectiveMotionOf('full')).toBe('full')
  })
})

describe('settings search (offline, bilingual)', () => {
  test('finds crossfade in English', () => {
    const r = searchSettings('crossfade')
    expect(r.length).toBeGreaterThan(0)
    expect(r[0].rowId).toBe('fade')
  })

  test('finds theme with Persian query «تم»', () => {
    const r = searchSettings('تم')
    expect(r.length).toBeGreaterThan(0)
    expect(r[0].cat).toBe('appearance')
  })

  test('finds music-related library settings via «موسیقی»', () => {
    const r = searchSettings('موسیقی')
    expect(r.some((x) => x.cat === 'library')).toBe(true)
  })

  test('finds output device in English and Persian', () => {
    expect(searchSettings('output device')[0].rowId).toBe('output')
    expect(searchSettings('خروجی')[0].rowId).toBe('output')
  })

  test('empty and junk queries return empty results', () => {
    expect(searchSettings('')).toEqual([])
    expect(searchSettings('  ')).toEqual([])
    expect(searchSettings('zzzznothing')).toEqual([])
  })

  test('results are capped at 8', () => {
    const r = searchSettings('scan')
    expect(r.length).toBeLessThanOrEqual(8)
  })
})

describe('localizeNum (Language & Region → Persian numerals)', () => {
  test('latin digits when disabled', () => {
    expect(localizeNum(1234, false)).toBe('1234')
  })
  test('persian digits when enabled', () => {
    expect(localizeNum(7, true)).toBe('۷')
  })
})
