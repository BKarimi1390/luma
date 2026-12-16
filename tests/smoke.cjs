const { chromium } = require('playwright'),
  assert = require('node:assert/strict')
const base = process.env.URL || 'http://127.0.0.1:3000/'
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  try {
    const errors = []
    const c = await b.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    })
    const p = await c.newPage()
    p.setDefaultTimeout(18000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text())
    })
    const btn = (name) =>
      p.getByRole('button', { name, exact: true }).first().click()
    const wait = (fn) => p.waitForFunction(fn)
    const playing = () =>
      wait(
        () =>
          window.__lumaEngine.currentTime > 0.2 &&
          !window.__lumaEngine.el.paused,
      )
    await p.goto(base)
    await wait(() => document.querySelector('h1')?.textContent === 'Afterglow')
    await btn('Play')
    await playing()
    await btn('Pause')
    console.log('playback ok')
    const drag = async (reverse = false) => {
      const box = await p.locator('nav').boundingBox()
      const touch = await c.newCDPSession(p)
      for (let i = 0; i < 11; i++)
        await touch.send('Input.dispatchTouchEvent', {
          type: i === 0 ? 'touchStart' : i === 10 ? 'touchEnd' : 'touchMove',
          touchPoints:
            i === 10
              ? []
              : [
                  {
                    x:
                      box.x +
                      (reverse ? 0.89 - 0.08 * i : 0.11 + 0.08 * i) * box.width,
                    y: box.y + 30,
                  },
                ],
        })
      await touch.detach()
    }
    await btn('Favorite')
    await drag()
    await wait(
      () =>
        document.querySelector('[aria-current]')?.textContent === 'Favorites',
    )
    await btn('Home')
    await btn('Track options')
    await btn('Add to playlist')
    await p.locator('dialog input').fill('Evening')
    await btn('Save')
    await btn('Playlists')
    await p.getByText('Evening').first().click()
    await wait(
      () =>
        document.querySelector('.collection .track b')?.textContent ===
        'Afterglow',
    )
    await btn('Home')
    console.log('touch, favorites, playlist ok')
    await btn('Add music')
    const music = process.env.MUSIC || 'public/sessions/2.mp3'
    await p
      .locator('dialog input[type=file]')
      .first()
      .setInputFiles([
        {
          name: require('path').basename(music),
          mimeType: 'audio/mpeg',
          buffer: require('fs').readFileSync(music),
        },
        {
          name: require('path').basename(music, '.mp3') + '.lrc',
          mimeType: 'text/plain',
          buffer: Buffer.from('[00:00.00]Test line'),
        },
      ])
    await wait(() => window.__lumaStore.getState().tracks.length === 11)
    await btn('Library')
    await p.locator('.track .trackmain').first().click()
    await wait(() => window.__lumaStore.getState().isPlaying)
    await btn('Home')
    const imported = await p.locator('h1').innerText()
    await playing()
    await btn('Lyrics')
    await p.getByText('Test line').waitFor()
    await btn('Close')
    await btn('Equalizer')
    await p.locator('dialog select').selectOption('Bass Boost')
    await btn('Close')
    await btn('Settings')
    await p.getByText('Themes').click()
    await btn('Lagoon')
    await btn('Close')
    await btn('Settings')
    await p.locator('dialog select').first().selectOption('fa')
    await p.locator('dialog .dialogtitle button').click()
    await drag(true)
    await wait(
      () =>
        document.querySelector('[aria-current]')?.textContent === 'محبوب‌ها',
    )
    await btn('خانه')
    console.log('import, EQ, theme and RTL ok', imported)
    if (!base.includes('48937')) {
      await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
      await wait(() => !!navigator.serviceWorker.controller)
      await c.setOffline(true)
    }
    await p.reload({ waitUntil: 'domcontentloaded' })
    await wait(() => document.querySelector('h1'))
    assert.equal(await p.locator('h1').innerText(), imported)
    assert.equal(await p.locator('html').getAttribute('data-skin'), 'Lagoon')
    await btn('پخش')
    await playing()
    if (!base.includes('48937')) {
      await btn('محبوب‌ها')
      await p.locator('.trackmain').first().click()
      await wait(
        () =>
          window.__lumaEngine.el.src.endsWith('0.mp3') &&
          window.__lumaEngine.currentTime > 0.2,
      )
    }
    console.log('reload and offline audio ok', base)
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
