// Minimal ID3 tag parser (v2.3/v2.4 + v1 fallback) for imported local audio.
// Extracts title, artist, album, album-artist, genre, year, track number,
// unsynced lyrics (USLT) and the front-cover image when available.

export interface Id3Tags {
  title?: string
  artist?: string
  album?: string
  albumArtist?: string
  genre?: string
  year?: number
  trackNo?: number
  lyrics?: string
  coverBlobUrl?: string
}

function decodeText(bytes: Uint8Array): string {
  if (bytes.length === 0) return ''
  const enc = bytes[0]
  const body = bytes.subarray(1)
  try {
    if (enc === 0x00) return new TextDecoder('iso-8859-1').decode(body).replace(/\0+$/, '').trim()
    if (enc === 0x01) {
      // UTF-16 with BOM
      let le = true
      if (body[0] === 0xfe && body[1] === 0xff) le = false
      return new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(body).replace(/\0+$/g, '').trim()
    }
    if (enc === 0x02) return new TextDecoder('utf-16be').decode(body).replace(/\0+$/g, '').trim()
    return new TextDecoder('utf-8').decode(body).replace(/\0+$/g, '').trim()
  } catch {
    return ''
  }
}

function syncsafe(b: Uint8Array, off: number): number {
  return ((b[off] & 0x7f) << 21) | ((b[off + 1] & 0x7f) << 14) | ((b[off + 2] & 0x7f) << 7) | (b[off + 3] & 0x7f)
}

function u32(b: Uint8Array, off: number): number {
  return (b[off] << 24) | (b[off + 1] << 16) | (b[off + 2] << 8) | b[off + 3]
}

/** Parse "3/12" or "3" track numbers. */
function parseTrackNo(s: string): number | undefined {
  const n = parseInt(s.split('/')[0]?.trim() ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

export async function parseId3(file: File): Promise<Id3Tags> {
  const tags: Id3Tags = {}
  try {
    const head = new Uint8Array(await file.slice(0, 64).arrayBuffer())
    if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) {
      return await id3v1Fallback(file, tags)
    }
    const ver = head[3] // 3 or 4
    const size = syncsafe(head, 6)
    const buf = new Uint8Array(await file.slice(10, 10 + Math.min(size, 4 * 1024 * 1024)).arrayBuffer())
    let off = 0
    // skip extended header
    if (buf.length >= 4 && (buf[5] & 0x40) !== 0) {
      const ext = ver === 4 ? syncsafe(buf, 0) : u32(buf, 0)
      off += ext
    }
    while (off + 10 <= buf.length) {
      if (buf[off] === 0) break
      const id = String.fromCharCode(buf[off], buf[off + 1], buf[off + 2], buf[off + 3])
      let fsize: number
      if (ver === 4) fsize = syncsafe(buf, off + 4)
      else fsize = u32(buf, off + 4)
      if (fsize <= 0 || off + 10 + fsize > buf.length) break
      const data = buf.subarray(off + 10, off + 10 + fsize)
      if (id === 'TIT2') tags.title = decodeText(data)
      else if (id === 'TPE1') tags.artist = decodeText(data)
      else if (id === 'TALB') tags.album = decodeText(data)
      else if (id === 'TPE2') tags.albumArtist = decodeText(data)
      else if (id === 'TCON') tags.genre = decodeText(data).replace(/^\((\d+)\)/, '').trim() || undefined
      else if (id === 'TYER' && !tags.year) {
        const y = parseInt(decodeText(data).slice(0, 4), 10)
        if (Number.isFinite(y) && y > 0) tags.year = y
      } else if (id === 'TDRC' && !tags.year) {
        const y = parseInt(decodeText(data).slice(0, 4), 10)
        if (Number.isFinite(y) && y > 0) tags.year = y
      } else if (id === 'TRCK') tags.trackNo = parseTrackNo(decodeText(data))
      else if (id === 'USLT' && !tags.lyrics) {
        // encoding(1) + language(3) + descriptor(terminated) + text
        try {
          const encByte = data[0]
          const isU16 = encByte === 0x01 || encByte === 0x02
          const term = isU16 ? 0x00_00 : 0x00
          let i = 4
          // find descriptor terminator
          if (isU16) {
            while (i + 1 < data.length && !(data[i] === 0 && data[i + 1] === 0)) i += 2
            i += 2
          } else {
            while (i < data.length && data[i] !== term) i++
            i += 1
          }
          const body = data.subarray(i)
          const text = isU16
            ? new TextDecoder(encByte === 0x01 && body[0] === 0xfe && body[1] === 0xff ? 'utf-16be' : 'utf-16le').decode(body)
            : new TextDecoder(encByte === 0x00 ? 'iso-8859-1' : 'utf-8').decode(body)
          const clean = text.replace(/\0+$/g, '').trim()
          if (clean) tags.lyrics = clean
        } catch {
          /* malformed lyrics - ignore */
        }
      } else if (id === 'APIC' && !tags.coverBlobUrl) {
        const mimeEnd = data.indexOf(0, 1)
        if (mimeEnd > 0) {
          const mime = new TextDecoder('iso-8859-1').decode(data.subarray(1, mimeEnd)) || 'image/jpeg'
          const pictType = data[mimeEnd + 1]
          const descEnd = data.indexOf(0, mimeEnd + 2)
          let imgStart = mimeEnd + 2
          if (descEnd > 0) {
            // description can be utf16 (double-terminated)
            const isU16 = data[0] === 0x01 || data[0] === 0x02
            imgStart = isU16 ? descEnd + 2 : descEnd + 1
          }
          if (pictType === 3 || pictType === 0) {
            try {
              const blob = new Blob([data.subarray(imgStart)], { type: mime })
              if (blob.size > 128) tags.coverBlobUrl = URL.createObjectURL(blob)
            } catch {
              /* ignore bad art */
            }
          }
        }
      }
      off += 10 + fsize
    }
  } catch {
    // malformed tags - fall through to filename
  }
  return await id3v1Fallback(file, tags)
}

async function id3v1Fallback(file: File, tags: Id3Tags): Promise<Id3Tags> {
  try {
    if (tags.title && tags.artist) return tags
    if (file.size < 128) return tags
    const tail = new Uint8Array(await file.slice(file.size - 128).arrayBuffer())
    if (String.fromCharCode(tail[0], tail[1], tail[2]) !== 'TAG') return tags
    const dec = new TextDecoder('iso-8859-1')
    const clean = (a: Uint8Array) => dec.decode(a).replace(/\0+$/g, '').trim()
    if (!tags.title) tags.title = clean(tail.subarray(3, 33))
    if (!tags.artist) tags.artist = clean(tail.subarray(33, 63))
    if (!tags.album) tags.album = clean(tail.subarray(63, 93))
    if (!tags.year) {
      const y = parseInt(clean(tail.subarray(93, 97)), 10)
      if (Number.isFinite(y) && y > 0) tags.year = y
    }
  } catch {
    /* ignore */
  }
  return tags
}

export function guessTitleFromFilename(name: string): { title: string; artist: string } {
  const base = name
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/_/g, ' ')
    // strip a leading track number ("01 - ", "07. ", "12_") — it is never
    // the artist name and pollutes titles when tags are missing
    .replace(/^\s*\d{1,3}\s*[.\-_–]\s*/, '')
    .trim()
  const dash = base.split(/\s[-–]\s/)
  if (dash.length >= 2) {
    return { artist: dash[0].trim(), title: dash.slice(1).join(' - ').trim() }
  }
  return { title: base || 'Unknown Title', artist: 'Unknown Artist' }
}
