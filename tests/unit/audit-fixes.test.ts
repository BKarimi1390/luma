// Regression tests for the 2026-09-30 repo-audit fixes (briefing §1/§80).
// Source-shape guards follow the same style as startup.test.ts where a
// behavior test is impossible under bun (IndexedDB / ServiceWorker APIs).

import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DICTS, t, tf, isRtlLang, type StringKey } from '../../src/lib/music/i18n'

const ROOT = join(import.meta.dir, '..', '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')

describe('audit fix: IndexedDB open-failure poisoning', () => {
  const src = read('src/lib/music/idb.ts')
  test('a failed open resets the cached promise before rejecting', () => {
    const onerror = src.slice(src.indexOf('req.onerror = () => {'), src.indexOf('async function withStore'))
    expect(onerror).toContain('dbPromise = null')
    expect(onerror.indexOf('dbPromise = null')).toBeLessThan(onerror.indexOf('reject(req.error)'))
  })
  test('idbGetAllByIndex retries once on a stale connection', () => {
    const fn = src.slice(src.indexOf('export async function idbGetAllByIndex'), src.indexOf('// ------- convenience'))
    expect(fn).toContain('retry = true')
    expect(fn).toContain('idbGetAllByIndex<T>(store, indexName, key, false)')
  })
})

describe('audit fix: object-URL retention', () => {
  const src = read('src/lib/music/library.ts')
  test('track URLs are LRU-bounded (no unbounded blob memory)', () => {
    expect(src).toContain('MAX_TRACK_URLS = 16')
    expect(src).toContain('URL.revokeObjectURL(oldUrl)')
  })
  test('cover URLs are LRU-bounded too', () => {
    expect(src).toContain('MAX_COVER_URLS = 500')
    expect(src).toContain('function evictCovers')
  })
})

describe('audit fix: scanner sidecar budget', () => {
  test('lyrics sidecars no longer eat into the audio cap', () => {
    const src = read('src/lib/music/scanner.ts')
    expect(src).toContain('sidecarCount')
    expect(src).toContain('sidecarCount >= 2000')
    expect(src).toContain('audioCount >= MAX_TRACKS_PER_SCAN')
  })
})

describe('audit fix: onError auto-skip guard', () => {
  test('token is captured at error time, not re-read live', () => {
    const src = read('src/lib/music/player-store.ts')
    expect(src).toContain('const tokenAtError = playToken')
    expect(src).not.toContain('function tokenAtError')
    expect(src).toContain('if (playToken === tokenAtError) get().next(true)')
  })
})

describe('i18n dictionaries', () => {
  const en = Object.keys(DICTS.en).sort()
  const fa = Object.keys(DICTS.fa).sort()

  test('en and fa have exactly the same key set', () => {
    expect(fa).toEqual(en)
  })

  test('every en value is a non-empty string', () => {
    for (const k of en) {
      const v = (DICTS.en as Record<string, string>)[k]
      expect(typeof v === 'string' && v.length > 0).toBe(true)
    }
  })

  test('every fa value is a non-empty string', () => {
    for (const k of fa) {
      const v = (DICTS.fa as Record<string, string>)[k]
      expect(typeof v === 'string' && v.length > 0).toBe(true)
    }
  })

  test('t() resolves and falls back to english', () => {
    expect(t('en', 'navHome')).toBe('Home')
    expect(t('fa', 'navHome')).toBe('خانه')
    expect(t('fa', 'albums')).toBe('آلبوم‌ها')
  })

  test('tf() fills templates and leaves unknown placeholders', () => {
    expect(tf('en', 'tracksN', { n: 12 })).toBe('12 tracks')
    expect(tf('fa', 'tracksN', { n: 12 })).toBe('12 آهنگ')
    expect(tf('en', 'toastScanStatsD', { added: 3, updated: 1, skipped: 2 })).toBe('3 added · 1 updated · 2 skipped')
    expect(tf('en', 'tracksN', {})).toContain('{n}')
  })

  test('fa is RTL, en is not', () => {
    expect(isRtlLang('fa')).toBe(true)
    expect(isRtlLang('en')).toBe(false)
  })

  test('store consumes the shared dictionary (no local duplicates)', () => {
    const src = read('src/lib/music/player-store.ts')
    expect(src).toContain("from './i18n'")
    expect(src).toContain('const uiLang = () => usePlayer.getState().prefs.language.lang')
  })
})

describe('store toast localization', () => {
  test('player-store toasts go through t()/tf()', () => {
    const src = read('src/lib/music/player-store.ts')
    expect(src).not.toContain("title: 'Playback stopped'")
    expect(src).not.toContain("title: 'Library refreshed'")
    expect(src).toContain("T('toastStoppedT')")
  })
})
