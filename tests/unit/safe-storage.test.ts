import { describe, expect, test } from 'bun:test'
import { safeStateStorage, safeJsonRead, persistentStorageAvailable } from '../../src/lib/music/safe-storage'

// bun test runs without a real localStorage — exactly the blocked-storage
// scenario the safe wrapper must survive (sandboxed iframe / private mode).

describe('safeStateStorage (no window/localStorage available)', () => {
  test('never throws on read/write/remove', () => {
    expect(() => safeStateStorage.setItem('k', 'v')).not.toThrow()
    expect(safeStateStorage.getItem('k')).toBe('v')
    expect(() => safeStateStorage.removeItem('k')).not.toThrow()
    expect(safeStateStorage.getItem('k')).toBe(null)
  })
  test('reports persistence availability as boolean', () => {
    expect(typeof persistentStorageAvailable()).toBe('boolean')
  })
})

describe('safeJsonRead', () => {
  test('parses valid json', () => {
    expect(safeJsonRead('t1', null)).toBe(null)
    safeStateStorage.setItem('t2', JSON.stringify({ a: 1 }))
    expect(safeJsonRead<{ a: number }>('t2', { a: 0 })).toEqual({ a: 1 })
  })
  test('returns fallback on corrupted json (startup bug regression)', () => {
    safeStateStorage.setItem('t3', '{Corrupted!!')
    expect(safeJsonRead('t3', { fresh: true })).toEqual({ fresh: true })
  })
  test('returns fallback for missing keys', () => {
    expect(safeJsonRead('missing-key-xyz', 42)).toBe(42)
  })
})
