import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
})
const url = process.env.TEST_URL || 'http://127.0.0.1:8080',
  errors = []
const click = (p, op) =>
  p
    .locator('[data-op="' + op + '"]')
    .first()
    .click()
try {
  const clients = []
  for (let i = 0; i < 2; i++) {
    const p = await browser.newPage({
      viewport: i ? { width: 390, height: 844 } : { width: 1366, height: 768 },
      deviceScaleFactor: i ? 3 : 2,
      hasTouch: !!i,
    })
    clients.push(p)
    p.setDefaultTimeout(5000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('response', (r) => {
      if (r.status() >= 400) console.log(r.status(), r.url())
    })
    p.on('websocket', (ws) =>
      ws.on('framereceived', (f) => {
        const v = JSON.parse(f.payload)
        if (v.room) p.room = v.room
      }),
    )
    await p.goto(url)
    await p.waitForTimeout(320)
    await p.fill('#name', 'Bạn ' + i)
    await p.locator('#name').blur()
    if (!i) {
      await click(p, 'create')
      await p.waitForSelector('#cap')
    } else {
      await click(p, 'join')
      await p.fill('#code', clients[0].room.code)
      await p.locator('#enter button').click()
      await click(p, 'ready')
      await p.waitForSelector('[data-op="cancel"]')
      await p.getByRole('button', { name: 'Rời phòng' }).tap({ trial: true })
    }
  }
  await click(clients[0], 'start')
  for (const p of clients) await p.waitForSelector('canvas')
  await clients[0].waitForTimeout(1500)
  for (const p of clients) {
    const i = p.room.me
    const box = await p.locator('canvas').boundingBox()
    const pixels = await p
      .locator('canvas')
      .evaluate((el) => [el.width, el.height])
    const density = i ? 3 : 2
    assert(Math.abs(pixels[0] - box.width * density) < 1)
    assert(Math.abs(pixels[1] - box.height * density) < 1)
    const x = box.x + box.width * (i ? 0.49 : 0.37),
      y = box.y + box.height * (i ? 0.89 : 0.9)
    if (i) await p.touchscreen.tap(x, y)
    else await p.mouse.click(x, y)
    await p.waitForSelector('.preview')
    console.log(i, await p.locator('.preview').innerText())
    await click(p, 'enlarge')
    const large = p.locator('.detail img')
    await large.evaluate((img) => img.decode())
    assert(
      await large.evaluate(
        (img) =>
          img.naturalWidth >= 190 &&
          parseFloat(getComputedStyle(img).borderTopLeftRadius) > 0,
      ),
    )
    await click(p, 'close')
    await p.waitForSelector('.preview')
    await click(p, 'clear')
  }
  const a = clients[clients[0].room.game.turn],
    b = clients[1 - a.room.me]
  for (const player of [a, b]) {
    const press = async (op) => {
      const before = player.room.game.rev
      const button = player.locator('[data-op="' + op + '"]').first()
      if (player.room.me === 1) await button.tap()
      else await button.click()
      for (
        let n = 0;
        n < 100 && clients.some((c) => c.room.game.rev <= before);
        n++
      )
        await player.waitForTimeout(30)
      assert.ok(
        clients.every((c) => c.room.game.rev > before),
        op + ' should update both screens',
      )
    }
    assert.equal(player.room.game.turn, player.room.me)
    await press('draw')
    if (player.room.game.phase.type === 'defuse') await press('confirm')
    if (player.room.game.phase.type === 'insert') await press('insert')
  }
  await b.reload()
  await b.waitForSelector('canvas')
  assert.equal(a.room.code, b.room.code)
  await b.fill('#message', 'Chào cả phòng')
  await b.locator('#message').press('Enter')
  await a.getByText('Chào cả phòng').waitFor()
  const [desktop, mobile] = clients
  await click(desktop, 'leave')
  await desktop.getByRole('button', { name: 'Ở lại' }).click()
  await desktop.waitForSelector('#overlay .veil', { state: 'detached' })
  assert.equal(await desktop.evaluate(() => sessionStorage.code), a.room.code)
  await click(desktop, 'leave')
  await click(desktop, 'confirmLeave')
  await desktop.waitForSelector('.home')
  await mobile.locator('.player[data-i="0"] .tag').getByText(/Máy/).waitFor()
  assert.equal(mobile.room.host, 1)
  await mobile.locator('.mobile-tools [data-op="leave"]').tap()
  await mobile.locator('[data-op="confirmLeave"]').tap()
  await mobile.waitForSelector('.home')
  for (const p of clients) {
    assert.equal(await p.evaluate(() => sessionStorage.getItem('code')), null)
    assert.equal(await p.evaluate(() => sessionStorage.getItem('secret')), null)
  }
  assert.deepEqual(errors, [])
  console.log('Desktop and touch clients passed')
} finally {
  await browser.close()
}
