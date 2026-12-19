import { inlinePlayer } from './inline-player.mjs'
import { createHash } from 'node:crypto'
import {
  cpSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
  chmodSync,
} from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const hosted = process.argv.includes('--hosted')
const root = resolve(hosted ? 'build/hosted' : 'build/cpanel')
if (existsSync(root))
  throw Error('Move the previous output before building again: ' + root)
const get = (f) => readFileSync(f, 'utf8')
const write = (name, body) => writeFileSync(join(root, name), body)
const data = (name) => get(join(root, name))
const copy = (from, to) => copyFileSync(from, join(root, to))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const config = existsSync('website/release.json')
  ? JSON.parse(get('website/release.json'))
  : { version: JSON.parse(get('package.json')).version, notice: '' }
mkdirSync(root, { recursive: true })
cpSync('dist', root, {
  recursive: true,
  filter: (path) =>
    hosted || !/^dist[\\/](assets|sessions)([\\/]|$)/.test(path),
})
for (const name of ['site', 'downloads']) mkdirSync(join(root, name))
for (const name of [
  'style.css',
  'preview.js',
  'desktop.webp',
  'mobile.webp',
  'fa.woff2',
  'en.woff2',
])
  copy('website/site/' + name, 'site/' + name)
const releases = []
const records = []
for (const [id, name] of Object.entries({
  Windows: 'Luma.exe',
  Linux: 'Luma-Linux-amd64.deb',
  Android: 'Luma-Android.apk',
})) {
  if (config.enabled && !config.enabled.includes(id)) continue
  const path = 'website/downloads/' + name
  if (!existsSync(path)) continue
  const bytes = readFileSync(path)
  const sha256 = sha(bytes)
  releases.push({ id, name, size: bytes.length, sha256 })
  records.push(sha256 + '  ' + name)
  copy(path, 'downloads/' + name)
}
if (hosted) {
  for (const [id, name] of [
    ['Windows', 'Luma-Windows-x64.zip'],
    ['Linux', 'Luma-Linux-x64.zip'],
  ]) {
    if (
      releases.some((r) => r.id === id) &&
      existsSync('website/downloads/' + name)
    ) {
      copy('website/downloads/' + name, 'downloads/' + name)
      records.push(sha(readFileSync('website/downloads/' + name)) + '  ' + name)
    }
  }
}
let page = get('website/site/index.html')
if (existsSync('Luma-Offline.html')) {
  const out = join(root, 'downloads/Luma-Offline.zip')
  if (existsSync('website/downloads/Luma-Offline.zip'))
    copy('website/downloads/Luma-Offline.zip', 'downloads/Luma-Offline.zip')
  else execFileSync('zip', ['-1qj', out, 'Luma-Offline.html'])
  records.push(sha(readFileSync(out)) + '  Luma-Offline.zip')
  page = page.replace(
    '<div id="files">',
    '<article class="release"><div><h3>نسخهٔ آفلاین دسکتاپ</h3><p>فایل HTML را از ZIP بیرون بیاور و در مرورگر به‌روز باز کن.</p></div><a class="button" download href="/downloads/Luma-Offline.zip">دانلود آفلاین</a></article><div id="files">',
  )
}
write('downloads/SHA256SUMS.txt', records.join('\n') + '\n')
write(
  'site/releases.json',
  JSON.stringify({ version: config.version, notice: config.notice, releases }),
)
write(
  'site/releases.js',
  get('website/site/releases.js').replace(
    "fetch('/api/releases')",
    "fetch('/site/releases.json')",
  ),
)
const inline = (file, mime) =>
  'data:' + mime + ';base64,' + readFileSync(file, 'base64')
const css = get('website/site/style.css').replace(
  /url\((fa|en)\.woff2\)/g,
  (_, name) =>
    'url(' + inline('website/site/' + name + '.woff2', 'font/woff2') + ')',
)
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const labels = {
  Windows: [
    'ویندوز',
    'فایل اجرایی ۶۴ بیتی را باز کن. این نسخه امضای ناشر ندارد.',
  ],
  Linux: [
    'لینوکس',
    'فایل DEB را در دبیان یا اوبونتوی ۶۴ بیتی نصب کن و از منوی برنامه‌ها Luma را باز کن.',
  ],
  Android: [
    'اندروید',
    'اندروید ۸ به بالا. این نسخهٔ آزمایشی کنار نسخهٔ ۲.۲.۱ نصب می‌شود و کتابخانهٔ جداگانه دارد.',
  ],
}
const cards = releases
  .map(
    ({ id, name, size, sha256 }) =>
      `<article class="release"><div><h3>${labels[id][0]}</h3><p>${labels[id][1]}</p><details><summary>SHA-256</summary><code>${sha256}</code></details></div><a class="button" dir="ltr" href="/downloads/${name}" download="${name}">${name.split('.').pop().toUpperCase()} · ${(size / 1048576).toFixed(1)} MB</a></article>`,
  )
  .join('')
page = page
  .replace(
    '<link rel="stylesheet" href="style.css" />',
    () => '<style>' + css + '</style>',
  )
  .replace(
    'src="/favicon.svg"',
    'src="' + inline('public/favicon.svg', 'image/svg+xml') + '"',
  )
  .replace(
    'src="/sessions/0.webp"',
    'src="' + inline('public/sessions/0.webp', 'image/webp') + '"',
  )
  .replace(
    '<script src="preview.js"></script>',
    () => '<script>' + get('website/site/preview.js') + '</script>',
  )
  .replace(
    'src="desktop.webp"',
    'src="' + inline('website/site/desktop.webp', 'image/webp') + '"',
  )
  .replace(
    'src="mobile.webp"',
    'src="' + inline('website/site/mobile.webp', 'image/webp') + '"',
  )
  .replace(
    'src="/apple-touch-icon.png"',
    'src="' + inline('public/apple-touch-icon.png', 'image/png') + '"',
  )
  .replace(
    '<span id="version"></span>',
    () => '<span id="version">v' + escape(config.version) + '</span>',
  )
  .replace(
    '<p id="notice"></p>',
    () => '<p id="notice">' + escape(config.notice) + '</p>',
  )
  .replace(
    /<div id="files">[\s\S]*?<\/div>/,
    () => '<div id="files">' + cards + '</div>',
  )
  .replace('<script src="releases.js"></script>', '')
if (page.includes('در حال بررسی') || page.includes('src="desktop.webp"'))
  throw Error('Check static template')
if (!hosted) {
  mkdirSync(join(root, 'app'))
  const manifest = JSON.parse(data('manifest.json'))
  manifest.start_url = './app/index.html'
  manifest.scope = './'
  manifest.id = './app/'
  for (const icon of manifest.icons) icon.src = '.' + icon.src
  write('manifest.json', JSON.stringify(manifest, null, 2))
  mkdirSync(join(root, 'sessions'))
  for (let i = 0; i < 10; i++)
    copy('dist/sessions/' + i + '.mp3', 'sessions/' + i + '.mp3')
  write('app/index.html', inlinePlayer())
  write(
    '.htaccess',
    `<IfModule mod_headers.c>
 <FilesMatch "^(sw\\.js|manifest\\.json|index\\.html)$">
  Header set Cache-Control "no-cache"
 </FilesMatch>
</IfModule>
`,
  )
  page = page
    .replaceAll('href="/"', 'href="/app/index.html"')
    .replace('href="./"', 'href="/index.html"')
  // Some Home Screen bookmarks reopen the saved URL instead of start_url.
  const home = page
    .replace('src="/sessions/0.mp3"', 'src="./sessions/0.mp3"')
    .replaceAll('href="/', 'href="./')
    .replace(
      '<head>',
      `<head><script>
    if (!location.search && !location.hash &&
        (navigator.standalone || matchMedia('(display-mode: standalone)').matches)) {
      location.replace('./app/index.html')
    }
    </script>`,
    )
  write('index.html', home)
  write(
    'downloads/.htaccess',
    `<IfModule mod_mime.c>
 AddType application/vnd.android.package-archive .apk
 AddType application/octet-stream .exe .deb
 AddType application/zip .zip
</IfModule>
<IfModule mod_headers.c>
 <FilesMatch "\\.(apk|deb|exe|zip)$">
 Header set Content-Disposition "attachment"
 </FilesMatch>
</IfModule>
`,
  )
}
write(
  'site/index.html',
  hosted
    ? page
    : page
        .replace('src="/sessions/0.mp3"', 'src="../sessions/0.mp3"')
        .replaceAll('href="/', 'href="../'),
)
const files = []
for (const n of readdirSync(root, { recursive: true, withFileTypes: true })) {
  const path = join(n.parentPath, n.name)
  chmodSync(path, n.isDirectory() ? 0o755 : 0o644)
  const url = path.slice(root.length).split(sep).join('/')
  if (
    n.isFile() &&
    !url.includes('/.') &&
    !url.startsWith('/downloads/') &&
    url != '/sw.js'
  )
    files.push(url)
}
chmodSync(root, 0o755)
files.sort()
let body = get('tools/sw.js').replace(
  "url.pathname === '/' ? '/index.html' : url.pathname",
  "url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname",
)
if (!hosted) {
  body = body
    .replace(
      'new Request(url,',
      'new Request(new URL(url.slice(1), self.registration.scope),',
    )
    .replace(
      "  const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname",
      `  const prefix = new URL(self.registration.scope).pathname
 if (!url.pathname.startsWith(prefix))return
 const rel='/'+url.pathname.slice(prefix.length)
 const path=rel.endsWith('/')?rel+'index.html':rel`,
    )
    .replace(
      '.match(path)',
      '.match(new URL(path.slice(1), self.registration.scope))',
    )
    .replace(
      "key.startsWith('luma-')",
      "key.startsWith('luma-shell-'+encodeURIComponent(self.registration.scope)+'-') || (key !== version && /^luma-shell-[a-f0-9]{14}$/.test(key) && new URL(self.registration.scope).pathname === '/')",
    )
}
const hash = createHash('sha256').update(body)
for (const name of files)
  hash.update(name).update(readFileSync(join(root, name)))
write(
  'sw.js',
  (hosted
    ? 'const version="luma-shell-'
    : 'const version="luma-shell-"+encodeURIComponent(self.registration.scope)+"-') +
    hash.digest('hex').slice(0, 14) +
    '", files=' +
    JSON.stringify(files) +
    ';\n' +
    body,
)
console.log(
  root,
  files.length + ' offline files',
  releases.length + ' platform downloads',
)
