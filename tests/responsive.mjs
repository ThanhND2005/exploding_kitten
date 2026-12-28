import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
})
const page = await browser.newPage()
page.setDefaultTimeout(5000)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
const op = (name) => page.locator('[data-op="' + name + '"]').first()
const sizes = [
  [800, 800],
  [1024, 768],
  [1280, 800],
  [1366, 657],
  [1920, 1080],
  [2560, 1080],
  [1536, 864],
  [1600, 720],
]
async function verify(view) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(
      ([w, h]) => {
        const stage = document.getElementById('stage').getBoundingClientRect()
        return (
          Math.abs(stage.width - w) < 0.5 && Math.abs(stage.height - h) < 0.5
        )
      },
      [width, height],
    )
    const outside = await page.evaluate(() => {
      const bad = []
      const selectors =
        '#name, .fullscreen, .home .patch, #chat, #cap, .slot, .readybar, .player, .draw, .allHand, #timer, .piles'
      for (const el of document.querySelectorAll(selectors)) {
        const { left, top, right, bottom } = el.getBoundingClientRect()
        if (
          left < -1 ||
          top < -1 ||
          right > innerWidth + 1 ||
          bottom > innerHeight + 1
        )
          bad.push(el.className || el.id)
      }
      const fs = document.querySelector('.fullscreen')
      if (fs) {
        const box = fs.getBoundingClientRect()
        if (
          !fs.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          )
        )
          bad.push('fullscreen obscured')
      }
      const canvas = document.querySelector('canvas')
      if (canvas) {
        const box = canvas.getBoundingClientRect()
        if (
          Math.abs(box.width - innerWidth) > 1.5 ||
          Math.abs(box.height - innerHeight) > 1.5
        )
          bad.push('canvas')
      }
      return bad
    })
    assert.deepEqual(
      outside,
      [],
      view + ' ' + width + 'x' + height + ' ' + outside.join(', '),
    )
  }
  console.log(view + ' fills all ' + sizes.length + ' desktop viewports')
}
try {
  await page.goto(process.env.TEST_URL || 'http://127.0.0.1:8080')
  await verify('home')
  await op('fullscreen').click()
  await page.waitForFunction(() => document.fullscreenElement !== null)
  await page.waitForSelector('.fullscreen[aria-pressed=true]')
  await op('fullscreen').click()
  await page.waitForFunction(() => !document.fullscreenElement)
  await op('create').click()
  for (let i = 0; i < 9; i++) await op('bot').click()
  await page.waitForSelector('.slot:nth-child(10):not(.vacant)')
  await verify('lobby')
  await op('start').click()
  await page.waitForSelector('canvas')
  await verify('match')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
