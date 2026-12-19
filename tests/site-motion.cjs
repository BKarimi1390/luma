const assert = require('node:assert/strict')
const { chromium, webkit } = require('playwright')
const url = process.env.URL || 'http://127.0.0.1:5321/'
async function test(engine, autoplay) {
  const b = await engine.launch(
    engine === chromium
      ? {
          executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
          args: [
            '--no-sandbox',
            ...(autoplay ? ['--autoplay-policy=no-user-gesture-required'] : []),
          ],
        }
      : {},
  )
  try {
    const errors = []
    const page = await b.newPage({ viewport: { width: 1366, height: 850 } })
    page.setDefaultTimeout(7500)
    page.on('pageerror', (err) => errors.push(err.message))
    await page.goto(url)
    await page.waitForSelector('.audition.playing')
    if (
      !autoplay &&
      (await page.locator('#sample').evaluate((a) => a.muted || a.paused))
    )
      await page.locator('#sound').click()
    await page.waitForFunction(() => !sample.muted && sample.currentTime > 0.15)
    const x = () =>
      page
        .locator('.vinyl')
        .evaluate(
          (el) =>
            el.getBoundingClientRect().x + el.getBoundingClientRect().width / 2,
        )
    await page.waitForTimeout(1250)
    const before = await x()
    await page.locator('.stage').hover()
    await page.waitForFunction(() => sample.paused)
    const at = await page.locator('#sample').evaluate((a) => a.currentTime)
    await page.waitForTimeout(900)
    assert((await x()) > before + 45)
    assert.equal(
      await page.locator('#sample').evaluate((a) => a.currentTime),
      at,
    )
    await page.mouse.move(8, 8)
    await page.waitForFunction((t) => sample.currentTime > t + 0.1, at)
    await page.locator('#samplePlay').click()
    await page.locator('.stage').hover()
    await page.mouse.move(8, 8)
    assert(await page.locator('#sample').evaluate((a) => a.paused))
    await page.locator('#faq details summary').first().click()
    assert.equal(await page.locator('#faq details[open]').count(), 1)
    await page.close()
    const touch = await b.newPage({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    })
    touch.setDefaultTimeout(7500)
    touch.on('pageerror', (err) => errors.push(err.message))
    await touch.goto(url)
    await touch.locator('.pressing').tap()
    await touch.waitForSelector('.ejected')
    await touch.locator('.pressing').tap()
    await touch.waitForFunction(() => !sample.paused)
    await touch.emulateMedia({ reducedMotion: 'reduce' })
    await touch.reload()
    await touch.waitForTimeout(350)
    assert(
      await touch.evaluate(
        () => sample.paused && document.getAnimations().length === 0,
      ),
    )
    assert.deepEqual(errors, [])
    console.log(
      engine.name(),
      { autoplay },
      'hover, audio, pause, touch, reduced motion OK',
    )
  } finally {
    await b.close()
  }
}
;(async () => {
  await test(chromium, true)
  await test(chromium, false)
  if (process.env.WEBKIT) await test(webkit, false)
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
