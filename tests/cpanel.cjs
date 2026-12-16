const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const url = process.env.URL || 'http://127.0.0.1:5321/'
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  try {
    for (const device of ['iPhone 13', 'iPad Pro 11']) {
      const ctx = await b.newContext({ ...devices[device] })
      const p = await ctx.newPage()
      const errs = []
      p.on('pageerror', (e) => errs.push(e.message))
      await p.goto(url)
      await p.waitForSelector('#files a[download]')
      await p.evaluate(() => document.fonts.ready)
      assert(
        await p.evaluate(
          () =>
            getComputedStyle(document.body).backgroundImage !== 'none' &&
            [...document.images].every((i) => i.naturalWidth > 0),
        ),
      )
      assert.equal(await p.locator('#files a[download]').count(), 3)
      assert.equal(
        await p.locator('a[href="https://github.com/BKarimi1390"]').count(),
        1,
      )
      assert.equal(
        await p.locator('a[href*="Source"],a[href*="Complete"]').count(),
        0,
      )
      for (const path of [
        'downloads/Luma-Source.zip',
        'Luma-Complete.zip',
        'src/main.tsx',
      ])
        assert.equal((await ctx.request.get(url + path)).status(), 404)
      for (const a of await p.locator('a[download]').all())
        assert.equal(
          (
            await ctx.request.head(
              new URL(await a.getAttribute('href'), url).href,
            )
          ).status(),
          200,
        )
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        p.viewportSize().width,
      )
      const icons = async () => {
        assert.deepEqual(
          await p
            .locator('link[rel=apple-touch-icon]')
            .evaluateAll(async (links) =>
              Promise.all(
                links.map(async (el) => {
                  const img = new Image()
                  img.src = el.href
                  await img.decode()
                  return [el.sizes.value, img.naturalWidth, img.naturalHeight]
                }),
              ),
            ),
          [120, 152, 167, 180].map((n) => [n + 'x' + n, n, n]),
        )
        assert.equal(
          await p
            .locator('meta[name=apple-mobile-web-app-title]')
            .getAttribute('content'),
          'Luma',
        )
      }
      await icons()
      await p.getByText('نصب از Safari').click()
      await p.waitForSelector('nav.dock')
      await icons()
      assert.equal(p.url(), new URL('app/index.html', url).href)
      const manifest = await (
        await ctx.request.get(url + 'manifest.json')
      ).json()
      assert.equal(new URL(manifest.start_url, url).href, p.url())
      await p.waitForFunction(() => navigator.serviceWorker.controller !== null)
      await ctx.setOffline(true)
      await p.reload({ waitUntil: 'domcontentloaded' })
      await p.getByRole('button', { name: 'Play', exact: true }).first().click()
      await p.waitForFunction(() => window.__lumaEngine.currentTime > 0.25)
      assert.deepEqual(errs, [])
      await ctx.close()
      console.log(
        device,
        'icons, layout, offline launch and playback passed in Chromium',
      )
    }
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
