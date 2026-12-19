const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const url = process.env.URL || 'http://127.0.0.1:5321/'
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  try {
    const c = await b.newContext({
      ...devices['iPhone 13'],
      deviceScaleFactor: 1,
    })
    const p = await c.newPage()
    const errs = []
    p.on('pageerror', (e) => errs.push(e.message))
    p.setDefaultTimeout(12000)
    await p.goto(url)
    await p.evaluate(() => document.fonts.ready)
    for (const width of [1440, 820, 320, 390]) {
      await p.setViewportSize({ width, height: width > 500 ? 940 : 844 })
      const wide = await p.evaluate(() => document.documentElement.scrollWidth)
      assert.equal(wide, width, 'site width ' + width)
      if (process.env.PICS)
        await p.screenshot({
          path: process.env.PICS + '/site' + width + '.png',
        })
    }
    await p.locator('#samplePlay').tap()
    await p.waitForFunction(
      () => document.querySelector('#sample').currentTime > 0.18,
    )
    await p.locator('#samplePlay').tap()
    assert(await p.locator('#sample').evaluate((a) => a.paused))
    await p.getByText('اجرای لوما').click()
    await p.waitForSelector('nav.dock')
    await p.waitForFunction(() => !!navigator.serviceWorker.controller)
    await c.setOffline(true)
    await p.reload({ waitUntil: 'domcontentloaded' })
    const session = await c.newCDPSession(p)
    const event = (type, x, y) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }],
      })
    const swipe = async (sel, d) => {
      const box = await p.locator(sel).boundingBox()
      const x = box.x + box.width * 0.5,
        y = box.y + box.height * 0.4
      await event('touchStart', x, y)
      await event('touchMove', x + d * 32, y)
      await event('touchMove', x + d * 85, y + 4)
      await event('touchEnd', 0, 0)
    }
    await p.waitForSelector('.record')
    await swipe('.record', -1)
    await p.waitForFunction(
      () =>
        document.querySelector('h1')?.innerText === 'Tidal Echo' &&
        window.__lumaEngine.currentTime > 0.14,
    )
    assert.equal(await p.locator('dialog').count(), 0)
    await p.locator('.record').tap()
    await p.waitForSelector('.portrait')
    await swipe('.portrait', -1)
    await p.waitForFunction(
      () =>
        document.querySelector('dialog h1')?.innerText === 'Red Shift' &&
        window.__lumaEngine.currentTime > 0.12,
    )
    await p.locator('dialog .play').tap()
    const seek = p.locator('dialog .wave input')
    const box = await seek.boundingBox()
    const drag = async () => {
      await event('touchStart', box.x + box.width * 0.18, box.y + 18)
      await event('touchMove', box.x + box.width * 0.65, box.y + 18)
      await p.waitForSelector('dialog .timeBubble')
    }
    const before = await p.evaluate(() => window.__lumaEngine.currentTime)
    await drag()
    await event('touchCancel', 0, 0)
    await p.locator('.timeBubble').waitFor({ state: 'detached' })
    assert(
      Math.abs(
        (await p.evaluate(() => window.__lumaEngine.currentTime)) - before,
      ) < 0.25,
    )
    await drag()
    await event('touchEnd', 0, 0)
    await p.waitForFunction(() => window.__lumaEngine.currentTime > 30)
    await swipe('.portrait', 1)
    await p.waitForFunction(
      () => document.querySelector('dialog h1')?.innerText === 'Tidal Echo',
    )
    assert.deepEqual(errs, [])
    console.log(
      'Site audio, offline swipe, tap, full screen, canceled and committed seek passed',
    )
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
