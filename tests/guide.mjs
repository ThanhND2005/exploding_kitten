import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { cardURL, title } from '../web/cards.js'

// Check every illustration against the order used by the Rust dealer.
const source = readFileSync(new URL('../src/game.rs', import.meta.url), 'utf8')
const packs = source
  .split('const SETS:')[1]
  .split('\n];')[0]
  .split('&[')
  .slice(-4)
const expected = packs.flatMap((pack, set) => {
  let art = 0
  return Array.from(pack.matchAll(/\("([^"]+)", (\d+)\)/g), ([, k, n]) => ({
    name: title(k),
    images: Array.from({ length: +n }, () => cardURL({ set, art: art++ })),
  }))
})
assert.equal(expected.flatMap((row) => row.images).length, 111)

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
})
try {
  for (const [width, height] of [
    [1344, 756],
    [390, 844],
    [360, 600],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 600,
    })
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(process.env.TEST_URL || 'http://127.0.0.1:8080')
    await page.locator('[data-op="guide"]').click()
    const guide = page.locator('.guide')
    assert(await guide.evaluate((el) => el.scrollWidth === el.clientWidth))
    const rows = guide.locator('details')
    assert.equal(await rows.count(), expected.length)
    const first = rows.first()
    if (width < 600) await first.locator('summary img').tap()
    else await first.locator('summary img').click()
    await first.getByLabel('Ảnh trước').click()
    assert.equal(
      await first.locator('.guideViewer img').getAttribute('src'),
      expected[0].images.at(-1),
    )
    await first.getByLabel('Ảnh sau').click()
    const actual = await rows.evaluateAll(async (elements) => {
      const result = []
      for (const row of elements) {
        const img = row.querySelector('.guideViewer img')
        const next = row.querySelector('[data-i="1"]')
        img.loading = 'eager'
        const images = []
        do {
          await img.decode()
          images.push(img.getAttribute('src'))
          next?.click()
        } while (next && !images.includes(img.getAttribute('src')))
        result.push({ name: row.querySelector('strong').textContent, images })
      }
      return result
    })
    assert.deepEqual(actual, expected)
    for (let i = 0; i < 5; i++) {
      await guide.locator('nav button').nth(i).click()
      await page.waitForFunction((id) => {
        const heading = document.getElementById(id).getBoundingClientRect()
        return (
          heading.top >=
            document.querySelector('.guide nav').getBoundingClientRect()
              .bottom -
              1 &&
          heading.bottom <=
            document.querySelector('.guide').getBoundingClientRect().bottom
        )
      }, 'guideGroup' + i)
    }
    assert.deepEqual(
      await guide
        .locator('section.guideRow')
        .evaluateAll((els) =>
          els.map((el) => el.querySelectorAll('img').length),
        ),
      [2, 3, 5],
    )
    await page.locator('#overlay .close').click()
    assert.deepEqual(errors, [])
    await page.close()
    console.log(width, height, 'guide verified')
  }
} finally {
  await browser.close()
}
