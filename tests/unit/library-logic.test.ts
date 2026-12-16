import { describe, expect, test } from 'bun:test'
import { trackById } from '../../src/lib/music/player-store'
import { guessTitleFromFilename } from '../../src/lib/music/id3'
import type { Track } from '../../src/lib/music/types'

const mk = (id: string): Track => ({
  id,
  title: id,
  artist: 'a',
  album: 'al',
  duration: 1,
  mime: 'audio/mpeg',
  size: 1,
  addedAt: 0,
  playCount: 0,
  lastPlayed: 0,
  storage: { kind: 'blob', fileKey: 'f:' + id },
  folderId: 'f1',
  path: id + '.mp3',
  fileName: id + '.mp3',
})

describe('trackById', () => {
  const tracks = [mk('t1'), mk('t2')]
  test('finds existing', () => expect(trackById(tracks, 't2')?.id).toBe('t2'))
  test('returns undefined for missing / nullish ids', () => {
    expect(trackById(tracks, 'nope')).toBeUndefined()
    expect(trackById(tracks, null)).toBeUndefined()
    expect(trackById(tracks, undefined)).toBeUndefined()
    expect(trackById(tracks, '')).toBeUndefined()
  })
})

describe('guessTitleFromFilename', () => {
  test('parses artist - title patterns', () => {
    expect(guessTitleFromFilename('01 - Artist - Title.mp3')).toEqual({ title: 'Title', artist: 'Artist' })
  })
  test('handles unicode / persian names', () => {
    const g = guessTitleFromFilename('شب‌های تهران.mp3')
    expect(g.title).toContain('شب')
  })
  test('strips track numbers with separators (title kept when unseparated)', () => {
    expect(guessTitleFromFilename('07. Song.mp3').title).toBe('Song')
    expect(guessTitleFromFilename('07 - Song.mp3').title).toBe('Song')
    // no separator → could be a real title ("99 Luftballons") — kept as-is
    expect(guessTitleFromFilename('99 Luftballons.mp3').title).toBe('99 Luftballons')
  })
})
