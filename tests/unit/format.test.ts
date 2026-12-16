import { describe, expect, test } from 'bun:test'
import { formatTime, formatRemaining, formatBytes, clamp } from '../../src/lib/music/format'

describe('formatTime', () => {
  test('formats seconds as m:ss', () => {
    expect(formatTime(0)).toBe('0:00')
    expect(formatTime(61)).toBe('1:01')
    expect(formatTime(600)).toBe('10:00')
    expect(formatTime(3599)).toBe('59:59')
  })
  test('handles bad input', () => {
    expect(formatTime(-5)).toBe('0:00')
    expect(formatTime(NaN)).toBe('0:00')
    expect(formatTime(Infinity)).toBe('0:00')
  })
})

describe('formatRemaining', () => {
  test('negative sign + ceiling', () => {
    expect(formatRemaining(60)).toBe('−1:00')
    expect(formatRemaining(59.2)).toBe('−1:00') // ceiled, never shows less than actual
    expect(formatRemaining(0)).toBe('−0:00')
  })
})

describe('formatBytes', () => {
  test('scales units', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1023)).toBe('1023 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1024 * 1024 * 5.5)).toBe('5.5 MB')
    expect(formatBytes(1024 ** 3 * 100)).toBe('100 GB')
  })
})

describe('clamp', () => {
  test('clamps', () => {
    expect(clamp(5, 0, 1)).toBe(1)
    expect(clamp(-1, 0, 1)).toBe(0)
    expect(clamp(0.5, 0, 1)).toBe(0.5)
  })
})
