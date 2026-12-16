const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const p = await b.newPage()
  for (const [size, name] of [
    [512, 'icon-512'],
    [512, 'icon-maskable-512'],
    [180, 'apple-touch-icon'],
    [192, 'icon-192'],
    [1024, 'app'],
  ]) {
    await p.setViewportSize({ width: size, height: size })
    await p.setContent(
      '<body style="margin:0;display:grid;place-items:center;background:radial-gradient(ellipse at 30% 0%,#64458d,#221937 60%,#110f1b)"><div style="width:63%">' +
        require('fs').readFileSync('public/favicon.svg') +
        '</div></body>',
    )
    await p.screenshot({ path: 'public/icons/' + name + '.png' })
  }
  await b.close()
})()
