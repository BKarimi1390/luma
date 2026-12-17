const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  try {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
    p.setDefaultTimeout(7500)
    p.on('pageerror', (e) => console.log(e.message))
    const root = process.env.DIR || 'build/cpanel'
    const memory = process.env.MEMORY_TEST
    if (memory) {
      await p.context().setOffline(true)
      await p.route('**/*', (route) => {
        const file = new URL(route.request().url()).pathname.slice(1)
        if (/^sessions\/[0-9]\.mp3$/.test(file))
          return route.fulfill({ path: root + '/' + file })
        if (!['index.html', 'site/index.html', 'app/index.html'].includes(file))
          return route.abort()
        return route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: fs.readFileSync(root + '/' + file),
        })
      })
    }
    for (const name of ['index.html', 'site/index.html']) {
      const dest = pathToFileURL(
        (process.env.DIR || 'build/cpanel') + '/' + name,
      )
      await p.goto(memory ? 'http://127.0.0.1:48937/' + name : dest.href)
      await p.evaluate(() => document.fonts.ready)
      assert(
        await p.evaluate(
          () =>
            getComputedStyle(document.body).backgroundImage !== 'none' &&
            [...document.images].every((i) => i.naturalWidth > 0),
        ),
      )
      const links = await p
        .locator('a[download]')
        .evaluateAll((ls) => ls.map((x) => x.href))
      assert.equal(links.length, 4)
      for (const x of links)
        assert(
          fs.existsSync(memory ? root + new URL(x).pathname : new URL(x)),
          x,
        )
      if (process.env.PICS)
        await p.screenshot({ path: process.env.PICS + '/local-fixed.png' })
      await p.getByText('اجرای لوما').click()
      await p.waitForSelector('nav.dock')
      await p.getByRole('button', { name: 'Play', exact: true }).first().click()
      await p.waitForFunction(() => window.__lumaEngine.currentTime > 0.25)
      console.log('Local', name, 'styles + images + 4 downloads + playback OK')
    }
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
