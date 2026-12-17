import { readFileSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'

const read = (file, encoding = 'utf8') => readFileSync('dist/' + file, encoding)
const asset = (ext) =>
  read(
    'assets/' +
      readdirSync('dist/assets').find(
        (s) => s.endsWith(ext) && s.startsWith('index-'),
      ),
  )
const embed = (path) => {
  const mime = {
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
  }[extname(path)]
  return 'data:' + mime + ';base64,' + read(path.slice(1), 'base64')
}

// Keep a single player template. Only the standalone offline file embeds MP3 data.
export function inlinePlayer(portable = false) {
  const css = asset('.css').replace(
    /url\((\/[^)]+)\)/g,
    (_, p) => 'url(' + embed(p) + ')',
  )
  const logo = embed('/favicon.svg')
  const scripts = asset('.js').replaceAll(
    '"/favicon.svg"',
    JSON.stringify(logo),
  )
  const boot = portable
    ? '(()=>{const packed=' +
      JSON.stringify(
        Array.from({ length: 10 }, (_, i) =>
          read('sessions/' + i + '.mp3', 'base64'),
        ),
      ) +
      ',urls=[];window.lumaTrack=i=>urls[i]??=URL.createObjectURL(new Blob([Uint8Array.from(atob(packed[i]),c=>c.charCodeAt(0))],{type:"audio/mpeg"}))})();'
    : ''
  let page = read('index.html')
    .replace(/<script type="module"[^>]*><\/script>/, '')
    .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
    .replaceAll('src="/favicon.svg"', 'src="' + logo + '"')
    .replace(
      '</body>',
      () =>
        '<script type="module">' +
        boot +
        scripts.replaceAll('</script', '<\\/script') +
        '</script></body>',
    )
  if (portable) {
    page = page
      .replace(/<link\b[^>]*>/g, '')
      .replace('<html ', '<html data-portable ')
      .replace('</head>', '<link rel="icon" href="' + logo + '"></head>')
  } else {
    page = page
      .replace('<html ', '<html data-luma-base="../" ')
      .replaceAll('href="/', 'href="../')
  }
  if (
    page.includes('src="/assets/') ||
    !page.includes('<style>') ||
    !page.includes('data:font/woff2')
  )
    throw Error('Missing inline player resources')
  return page
}
