import http from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import {
  existsSync,
  readFileSync,
  createReadStream,
  statSync,
  writeFileSync,
  renameSync,
} from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('.', import.meta.url))
const state = join(root, 'release.json')
const secret = process.env.LUMA_ADMIN_KEY
const digest = (value) => createHash('sha256').update(value).digest()
const platforms = {
  Windows: 'Luma.exe',
  Linux: 'Luma-Linux-amd64.deb',
  Android: 'Luma-Android.apk',
}
const releases = Object.entries(platforms)
  .map(([id, name]) => {
    const file = join(root, 'downloads', name)
    if (!existsSync(file)) return null
    const data = readFileSync(file)
    return { id, name, size: data.length, sha256: digest(data).toString('hex') }
  })
  .filter(Boolean)
let config = existsSync(state)
  ? JSON.parse(readFileSync(state, 'utf8'))
  : { version: '2.2.1', notice: '', enabled: Object.keys(platforms) }
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.mp3': 'audio/mpeg',
  '.exe': 'application/octet-stream',
  '.deb': 'application/vnd.debian.binary-package',
  '.apk': 'application/vnd.android.package-archive',
  '.zip': 'application/zip',
}
function send(req, res, file, download = false) {
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end()
    return
  }
  const size = statSync(file).size
  res.setHeader(
    'Content-Type',
    mime[extname(file)] || 'application/octet-stream',
  )
  if (download) res.setHeader('Content-Disposition', 'attachment')
  const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
  const start = range ? +range[1] : 0,
    end = range?.[2] ? Math.min(+range[2], size - 1) : size - 1
  if (start > end) {
    res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
    return
  }
  if (range)
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  res.writeHead(range ? 206 : 200, {
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
  })
  if (req.method === 'HEAD') return res.end()
  const stream = createReadStream(file, { start, end })
  stream.on('error', () => res.destroy())
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}
async function route(req, res) {
  const pathname = new URL(req.url, 'http://localhost').pathname
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob:; media-src 'self' blob:; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors " +
      (pathname === '/' ||
      pathname === '/index.html' ||
      (pathname.startsWith('/site/') && !pathname.includes('admin'))
        ? "'self' https://chatgpt.com https://*.chatgpt.com https://*.chatgpt.site"
        : "'none'"),
  )
  res.setHeader('Cache-Control', 'no-cache')
  const json = (status, obj) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(obj))
  }
  if (pathname === '/api/admin') {
    if (!secret || secret.length < 20) return json(503, { error: 'disabled' })
    if (
      !timingSafeEqual(
        digest(req.headers.authorization || ''),
        digest('Bearer ' + secret),
      )
    )
      return json(401, { error: 'unauthorized' })
    if (req.method === 'PUT') {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) return json(413, {})
      }
      let obj
      try {
        obj = JSON.parse(body)
      } catch {
        return json(400, {})
      }
      if (
        !obj ||
        typeof obj.version !== 'string' ||
        !/^\d+\.\d+\.\d+$/.test(obj.version) ||
        typeof obj.notice !== 'string' ||
        obj.notice.length > 400 ||
        !Array.isArray(obj.enabled) ||
        !obj.enabled.every((id) => Object.hasOwn(platforms, id))
      )
        return json(422, {})
      const updated = {
        version: obj.version,
        notice: obj.notice,
        enabled: [...new Set(obj.enabled)],
      }
      writeFileSync(state + '.tmp', JSON.stringify(updated))
      renameSync(state + '.tmp', state)
      config = updated
    } else if (req.method !== 'GET') return json(405, {})
    return json(200, { ...config, releases })
  }
  if (!['GET', 'HEAD'].includes(req.method)) return json(405, {})
  if (pathname === '/api/releases')
    return json(200, {
      version: config.version,
      notice: config.notice,
      releases: releases.filter((x) => config.enabled.includes(x.id)),
    })
  if (pathname === '/site')
    return res.writeHead(302, { Location: '/site/' }).end()
  if (pathname === '/admin' || pathname === '/admin/')
    return send(req, res, join(root, 'site/admin.html'))
  if (pathname.startsWith('/downloads/')) {
    const release = releases.find(
      (x) =>
        pathname === '/downloads/' + x.name && config.enabled.includes(x.id),
    )
    if (!release) return json(404, {})
    return send(req, res, join(root, 'downloads', release.name), true)
  }
  if (
    !/^\/[a-zA-Z0-9._/-]*$/.test(pathname) ||
    pathname.includes('..') ||
    pathname.includes('//')
  )
    return json(404, {})
  if (pathname.startsWith('/site/'))
    return send(
      req,
      res,
      join(root, pathname === '/site/' ? 'site/index.html' : pathname),
    )
  return send(
    req,
    res,
    join(root, '../dist', pathname === '/' ? 'index.html' : pathname),
  )
}
const server = http.createServer((req, res) =>
  route(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500)
    res.end()
  }),
)
server.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || '127.0.0.1',
  () => console.log('Luma / • /site/ • /admin/'),
)
