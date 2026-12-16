import { describe, expect, test } from 'bun:test'
import { parseLrc, activeLrcIndex } from '../../src/lib/music/lrc'

describe('parseLrc', () => {
  test('parses timed lines and sorts them', () => {
    const lines = parseLrc('[00:03.50]first\n[00:01]second\n[00:02.25]third')
    expect(lines.map((l) => l.text)).toEqual(['second', 'third', 'first'])
    expect(lines[0].time).toBeCloseTo(1, 2)
    expect(lines[1].time).toBeCloseTo(2.25, 2)
  })
  test('supports multiple timestamps per line', () => {
    const lines = parseLrc('[00:01][00:05]repeat')
    expect(lines).toHaveLength(2)
    expect(lines[0].text).toBe('repeat')
  })
  test('ignores metadata tags and untagged lines', () => {
    expect(parseLrc('[ti:Song]\n[ar:Artist]\nno tags here')).toEqual([])
  })
  test('handles empty and malformed input safely', () => {
    expect(parseLrc('')).toEqual([])
    expect(parseLrc('[99:99]weird')).toHaveLength(1)
    expect(parseLrc('[ab:cd]garbage')).toEqual([])
  })
})

describe('activeLrcIndex', () => {
  const lines = parseLrc('[00:01]a\n[00:05]b\n[00:10]c')
  test('returns -1 before first line', () => {
    expect(activeLrcIndex(lines, 0.5)).toBe(-1)
  })
  test('finds active line', () => {
    expect(activeLrcIndex(lines, 1.2)).toBe(0)
    expect(activeLrcIndex(lines, 6)).toBe(1)
    expect(activeLrcIndex(lines, 30)).toBe(2)
  })
})
