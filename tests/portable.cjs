const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  try {
    const c = await b.newContext({ offline: true })
    const p = await c.newPage()
    p.setDefaultTimeout(18000)
    const errs = []
    p.on('pageerror', (err) => errs.push(err.message))
    const origin = 'http://127.0.0.1:39705/portable'
    if (process.env.MEMORY_TEST)
      await c.route(origin, (route) =>
        route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: require('node:fs').readFileSync('Luma-Offline.html'),
        }),
      )
    p.on('request', (req) => {
      if (/^https?:/.test(req.url()) && req.url() !== origin)
        errs.push(req.url())
    })
    await p.goto(
      process.env.MEMORY_TEST
        ? origin
        : pathToFileURL('Luma-Offline.html').href,
    )
    const btn = (name) =>
      p.getByRole('button', { name, exact: true }).first().click()
    const playing = () =>
      p.waitForFunction(
        () =>
          window.__lumaEngine.currentTime > 0.15 &&
          !window.__lumaEngine.el.paused,
      )
    await btn('Play')
    await playing()
    await btn('Next')
    await p.getByRole('heading', { name: 'Tidal Echo' }).waitFor()
    await playing()
    await btn('Pause')
    await btn('Add music')
    await p
      .locator('dialog input[type=file]')
      .first()
      .setInputFiles('public/sessions/2.mp3')
    await p.waitForFunction(
      () => window.__lumaStore.getState().tracks.length === 11,
    )
    await btn('Library')
    await p.locator('.track .trackmain').first().click()
    await playing()
    await btn('Home')
    await p.reload()
    await p.getByRole('heading', { name: 'Red Shift' }).waitFor()
    await btn('Play')
    await playing()
    assert.deepEqual(errs, [])
    console.log(
      'Offline file open, play, next, file picker, DB reload and replay OK. No HTTP requests.',
    )
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
