const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'luma-site-'))
fs.copyFileSync('website/server.mjs', root + '/server.mjs')
fs.cpSync('website/site', root + '/site', { recursive: true })
fs.cpSync('website/downloads', root + '/downloads', { recursive: true })
const key = crypto.randomBytes(24).toString('hex')
const server = spawn(process.execPath, [root + '/server.mjs'], {
  env: { ...process.env, LUMA_ADMIN_KEY: key, PORT: '5251', HOST: '127.0.0.1' },
})
const url = 'http://127.0.0.1:5251'
;(async () => {
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
      args: ['--no-sandbox'],
    })
    const p = await browser.newPage({ viewport: { width: 375, height: 740 } })
    p.setDefaultTimeout(18000)
    await p.goto(url + '/site/#download')
    await p.waitForSelector('a[download]')
    assert.equal(await p.locator('a[download]').count(), 3)
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      375,
    )
    const releases = (await (await fetch(url + '/api/releases')).json())
      .releases
    for (const x of releases) {
      const r = await fetch(url + '/downloads/' + x.name)
      assert.equal(r.status, 200)
      assert.equal(
        crypto
          .createHash('sha256')
          .update(Buffer.from(await r.arrayBuffer()))
          .digest('hex'),
        x.sha256,
      )
    }
    await p.goto(url + '/admin/')
    await p.fill('#key', key)
    await p.click('#login button')
    await p.fill('#notice', 'آزمایش انتشار')
    await p.locator('input[type=checkbox]').first().uncheck()
    await p.click('#editor button:first-of-type')
    await p.waitForFunction(() =>
      document.querySelector('#status').textContent.includes('ذخیره'),
    )
    assert.equal(
      (await fetch(url + '/downloads/' + releases[0].name)).status,
      404,
    )
    await p.goto(url + '/site/')
    await p.waitForSelector('a[download]')
    assert.equal(await p.locator('a[download]').count(), 2)
    assert.equal(await p.innerText('#notice'), 'آزمایش انتشار')
    console.log('Download files, hashes, mobile layout, release editor OK')
  } finally {
    await browser?.close()
    server.kill()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
