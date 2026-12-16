self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      await cache.addAll(
        files.map((url) => new Request(url, { cache: 'reload' })),
      )
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key !== version && key.startsWith('luma-')) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const req = e.request,
    url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (!files.includes(path)) return
  e.respondWith(
    (async () => {
      const response = await (await caches.open(version)).match(path)
      if (!response) return fetch(req)
      const range = req.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/)
      if (!range) return response
      const blob = await response.blob(),
        start = Number(range[1]),
        end = range[2] ? Math.min(+range[2], blob.size - 1) : blob.size - 1
      if (start > end)
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': 'bytes */' + blob.size },
        })
      return new Response(blob.slice(start, end + 1), {
        status: 206,
        headers: {
          'Content-Type': blob.type,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(end - start + 1),
          'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
        },
      })
    })(),
  )
})
