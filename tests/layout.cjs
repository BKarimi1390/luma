const { chromium } = require('playwright')
const assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--no-sandbox'],
  })
  try {
    const p = await b.newPage()
    await p.goto(process.env.URL || 'http://127.0.0.1:3000/')
    await p.waitForSelector('h1')
    for (const [width, height] of [
      [320, 568],
      [360, 800],
      [430, 932],
      [768, 1024],
      [820, 1180],
      [1024, 768],
      [1101, 768],
      [1271, 768],
      [1366, 768],
      [1920, 1080],
    ]) {
      await p.setViewportSize({ width, height })
      for (const lang of ['en', 'fa']) {
        await p.evaluate(
          (lang) =>
            window.__lumaStore.getState().setPrefs({ language: { lang } }),
          lang,
        )
        await p.evaluate(async () => {
          await document.fonts.ready
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          )
          await Promise.allSettled(
            document
              .querySelector('.cover')
              .getAnimations()
              .map((anim) => anim.finished),
          )
        })
        const layout = await p.evaluate(() => {
          const box = (s) => document.querySelector(s).getBoundingClientRect()
          const nav = box('nav'),
            actions = box('.actions'),
            brand = box('.logo')
          const overlap = (a, b) =>
            a.left < b.right &&
            b.left < a.right &&
            a.top < b.bottom &&
            b.top < a.bottom
          return [
            document.documentElement.scrollWidth,
            overlap(nav, actions) || overlap(nav, brand),
            box('.record').height,
            box('.cover').height,
          ]
        })
        console.log(width, lang, layout)
        assert.equal(layout[0], width)
        assert.equal(layout[1], false)
        assert(Math.abs(layout[2] - layout[3]) < 2)
      }
    }
  } finally {
    await b.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
