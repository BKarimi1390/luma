import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'
const base = 'dist'
const asset = (ext) =>
  base +
  '/assets/' +
  readdirSync(base + '/assets').find(
    (s) => s.endsWith(ext) && s.startsWith('index-'),
  )
const embed = (path) => {
  const mime = {
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
  }[extname(path)]
  return 'data:' + mime + ';base64,' + readFileSync(base + path, 'base64')
}
const css = readFileSync(asset('.css'), 'utf8').replace(
  /url\((\/[^)]+)\)/g,
  (_, p) => 'url(' + embed(p) + ')',
)
const logo = embed('/favicon.svg')
const scripts = readFileSync(asset('.js'), 'utf8')
  .replaceAll('"/favicon.svg"', JSON.stringify(logo))
  .replace('location.hostname==="appassets.androidplatform.net"', 'true')
  .replace(
    /"\/sessions\/"\+([\w$]+)\.id\.slice\(-1\)\+"\.mp3"/g,
    'window.lumaTrack($1.id.slice(-1))',
  )
if (!scripts.includes('window.lumaTrack(') || scripts.includes('"/sessions/"'))
  throw Error('Check audio URL mapping')
const audio = Array.from({ length: 10 }, (_, i) =>
  readFileSync(base + '/sessions/' + i + '.mp3', 'base64'),
)
const boot =
  '(()=>{const packed=' +
  JSON.stringify(audio) +
  ',urls=[];window.lumaTrack=i=>urls[i]??=URL.createObjectURL(new Blob([Uint8Array.from(atob(packed[i]),c=>c.charCodeAt(0))],{type:"audio/mpeg"}))})();'
const page =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Luma • Offline</title><link rel="icon" href="' +
  logo +
  '"><style>' +
  css +
  '</style><body style="margin:0;background:#100e18"><div id="root"><p style="text-align:center;padding:15vh 8vw" dir="rtl">لوما را در مرورگر به‌روز باز کنید.</p></div><script type="module">' +
  boot +
  scripts.replaceAll('</script', '<\\/script') +
  '</script></body></html>'
writeFileSync('Luma-Offline.html', page)
