const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const url = process.env.URL || 'http://127.0.0.1:3000/'

;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  const errors = []
  const c = await b.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  const p = await c.newPage()
  const pic = async (n) => {
    if (process.env.PICS)
      await p.screenshot({ path: process.env.PICS + '/' + n + '.png' })
  }
  try {
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log('Error', e.message)
    })
    p.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text())
    })
    p.setDefaultTimeout(18000)
    const btn = async (name) =>
      ((await p.locator('dialog[open]').count())
        ? p.locator('dialog[open]').last()
        : p
      )
        .getByRole('button', { name, exact: true })
        .first()
        .click()
    const wait = (fn) => p.waitForFunction(fn)
    await p.goto(url)
    await p.waitForSelector('nav')
    await p.waitForTimeout(600)
    await pic('home21')
    const dock = async () => {
      const r = await p.locator('nav').boundingBox()
      assert(r.y > p.viewportSize().height - 104, 'Dock not at bottom')
    }
    await dock()
    await btn('Play')
    await wait(() => window.__lumaEngine.currentTime > 0.25)
    await btn('Full screen')
    await p.waitForTimeout(600)
    await pic('full21')
    await btn('Waves')
    for (const mode of ['Flow', 'Scope', 'Mirror', 'Stars', 'Spectrum']) {
      await btn(mode)
      const draw = () =>
        p.locator('dialog canvas').evaluate((el) => el.toDataURL())
      await p.waitForTimeout(270)
      const a = await draw()
      await p.waitForTimeout(290)
      assert.notEqual((await draw()) === a, true, 'inactive canvas ' + mode)
    }
    await btn('Flow')
    await p.setViewportSize({ width: 1400, height: 840 })
    await p.waitForTimeout(500)
    await pic('large21')
    await p.setViewportSize({ width: 390, height: 844 })
    await btn('Lyrics')
    await btn('Edit')
    await p.locator('.words').fill('Current line')
    await btn('Stamp line')
    assert.match(
      await p.locator('.words').inputValue(),
      /^\[\d+:\d+\.\d+\]Current line$/,
    )
    await p
      .locator('.words')
      .fill('[00:00.00]First line\n[00:30.00]Second line')
    await btn('Save lyrics')
    await btn('Second line')
    await wait(() => window.__lumaEngine.currentTime > 29)
    await p.waitForTimeout(400)
    await pic('words21')
    await btn('Close')
    await btn('Settings')
    await p.getByText('Themes', { exact: true }).click()
    assert.equal(await p.locator('.palettes button').count(), 24)
    await btn('Seoul')
    await p.waitForTimeout(450)
    await pic('themes21')
    assert(
      await p
        .locator('.skinTabs [aria-pressed=true]')
        .evaluate(
          (el) =>
            getComputedStyle(el).color !== getComputedStyle(el).backgroundColor,
        ),
    )
    await btn('Customize')
    await p.locator('.customize input[type=color]').first().fill('#6321bb')
    await p.locator('.customize input[type=range]').first().fill('24')
    await wait(() =>
      document.documentElement.style
        .getPropertyValue('--blur')
        .includes('24px'),
    )
    await pic('custom21')
    await btn('Waves')
    await btn('Mirror')
    await btn('Close')
    console.log('24 themes, live visualizations, lyrics, seeking ok')
    await p.setViewportSize({ width: 915, height: 412 })
    await dock()
    await p.reload()
    await p.waitForSelector('nav')
    assert.equal(await p.locator('nav button').count(), 4)
    assert.equal(await p.locator('html').getAttribute('data-skin'), 'Seoul')
    await btn('Lyrics')
    await p.getByText('Second line').waitFor()
    assert.deepEqual(errors, [])
    console.log('Mobile landscape dock and lyric persistence OK')
  } catch (e) {
    await pic('failed21')
    throw e
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
