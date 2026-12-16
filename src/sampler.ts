import type { Track } from './lib/music/types'
import recordings from './sessions.json'
export const sampler: Track[] = recordings.map(
  ({ title, album, duration, size }, i) => ({
    id: 'session-' + i,
    title,
    album,
    duration,
    size,
    artist: 'Luma Sessions',
    addedAt: 0,
    lastPlayed: 0,
    playCount: 0,
    folderId: 'sampler',
    mime: 'audio/mpeg',
    fileName: title + '.mp3',
    path: 'sessions/' + i + '.mp3',
    storage: { kind: 'blob', fileKey: '' },
  }),
)
export const included = (t: Track) => t.folderId === 'sampler'
