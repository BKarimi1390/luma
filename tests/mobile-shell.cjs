const assert = require('node:assert/strict')
const { chromium, webkit, devices } = require('playwright')
const url = process.env.URL || 'http://127.0.0.1:5321/'
const apple = process.env.ENGINE === 'webkit'

async function run() {
  const b = apple
    ? await webkit.launch()
    : await chromium.launch({
        executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
        args: ['--no-sandbox'],
      })
  try {
    const c = await b.newContext({
      ...devices['iPhone 13'],
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    })
    const p = await c.newPage()
    p.setDefaultTimeout(12000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(() =>
      Object.defineProperty(navigator, 'standalone', { value: true }),
    )
    await p.goto(url, { waitUntil: 'commit' })
    await p.waitForURL(new URL('app/index.html', url).href)
    await p.waitForSelector('nav.dock')
    assert(!(await p.content()).includes('لوما را در مرورگر به‌روز باز کنید'))
    await p.evaluate(() => document.fonts.ready)
    await p.evaluate(async () => {
      for (const selector of ['.sun', '.sleeve']) {
        const image = new Image()
        const url = getComputedStyle(
          document.querySelector(selector),
        ).backgroundImage
        if (!url.startsWith('url(')) throw Error('Missing cover ' + selector)
        image.src = url.slice(5, -2)
        await image.decode()
      }
    })
    const frame = () =>
      p.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r(0))),
          ),
      )
    const nav = p.locator('nav.dock')
    const tab = async (i) => {
      await nav.locator('button').nth(i).tap()
      await frame()
      assert.equal(
        await nav.locator('button').nth(i).getAttribute('aria-current'),
        'page',
      )
    }
    const circle = async (selector) => {
      const play = await p.locator(selector + ' .transport .play').boundingBox()
      assert(
        Math.abs(play.width - play.height) < 0.5 && play.width >= 42,
        JSON.stringify(play),
      )
    }
    for (const [width, height, top, bottom, lang] of [
      [375, 667, 0, 0, 'fa'],
      [320, 568, 0, 0, 'en'],
      [390, 844, 47, 34, 'fa'],
      [430, 932, 59, 34, 'en'],
      [844, 390, 0, 21, 'fa'],
      [820, 1180, 24, 20, 'en'],
      [360, 800, 0, 0, 'fa'],
    ]) {
      await p.setViewportSize({ width, height })
      await p.evaluate(
        ({ top, bottom, lang }) => {
          const el = document.documentElement
          el.style.setProperty('--safe-top', top + 'px')
          el.style.setProperty('--safe-bottom', bottom + 'px')
          window.__lumaStore.getState().setPrefs({ language: { lang } })
        },
        { top, bottom, lang },
      )
      await frame()
      const initial = await nav.boundingBox()
      assert(Math.abs(initial.x + initial.width / 2 - width / 2) < 1)
      const gap = height - initial.y - initial.height
      assert(
        gap >= 3 && gap <= Math.max(4, bottom - 7),
        JSON.stringify({ height, gap }),
      )
      await circle('.player')
      if (height > width || height >= 390) {
        const controls = await p.locator('.utilities').boundingBox()
        assert(
          controls.y + controls.height <= initial.y + 0.5,
          JSON.stringify({ width, controls, initial }),
        )
      }
      await p.evaluate(() => (document.querySelector('#root').scrollTop = 450))
      await frame()
      assert.deepEqual(await nav.boundingBox(), initial)
      for (const i of [1, 2, 3, 0]) {
        await tab(i)
        assert.deepEqual(await nav.boundingBox(), initial)
        const overflow = await p.evaluate(() =>
          [
            '#root',
            'nav',
            '.mini',
            '.tabs',
            '.utilities',
            '.collection',
          ].filter((sel) => {
            const el = document.querySelector(sel)
            return el && el.scrollWidth > el.clientWidth + 1
          }),
        )
        assert.deepEqual(
          overflow,
          [],
          width + 'px ' + lang + ' overflow ' + overflow,
        )
        if (i) {
          await circle('.mini')
          const mini = await p.locator('.mini').boundingBox()
          assert(Math.abs(initial.y - mini.y - mini.height - 8) < 0.5)
        }
        if (process.env.PICS && (i === 1 || i === 0))
          await p.screenshot({
            path: process.env.PICS + '/' + width + '-' + i + '.png',
          })
      }
      await p.locator('.record').tap()
      await circle('.console')
      if (process.env.PICS)
        await p.screenshot({
          path: process.env.PICS + '/' + width + '-full.png',
        })
      await p.locator('.topStage .icon').tap()
      await frame()
      assert.deepEqual(await nav.boundingBox(), initial)
      console.log(
        width,
        height,
        lang,
        'gap',
        gap,
        'round transport, fixed dock, standalone OK',
      )
    }
    if (!apple) {
      await tab(1)
      await p.locator('.mini .play').tap()
      await p.waitForFunction(() => window.__lumaEngine.currentTime > 0.2)
      await circle('.mini')
      await p.locator('.mini .play').tap()
      await circle('.mini')
    }
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
