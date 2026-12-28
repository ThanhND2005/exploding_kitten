import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
})
try {
  const page = await browser.newPage({ viewport: { width: 1344, height: 756 } })
  page.setDefaultTimeout(5000)
  const errors = [],
    sent = []
  page.on('pageerror', (err) => errors.push(err.message))
  let send
  await page.routeWebSocket('**/ws', (ws) => {
    send = (data) => ws.send(JSON.stringify(data))
    ws.onMessage((raw) => sent.push(JSON.parse(raw)))
  })
  await page.goto(process.env.TEST_URL || 'http://127.0.0.1:8080')
  const initialTitle = await page.title()
  await page.evaluate(() => {
    window.turnSounds = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (Math.abs(this.playbackRate.value - 1.22) < 0.001) window.turnSounds++
      return start.apply(this, args)
    }
  })
  await page.mouse.click(5, 5)
  const game = {
    rev: 1,
    phase: { type: 'play' },
    turn: 1,
    who: 1,
    due: 1,
    ms: 30000,
    seats: [
      { count: 4, marked: [] },
      { count: 8, marked: [] },
    ],
    hand: [{ k: 'defuse', set: 0, art: 4 }],
    discard: [],
    events: [],
    left: 55,
  }
  const room = {
    players: [
      { name: 'An', avatar: 0 },
      { name: 'Bình', avatar: 1 },
    ],
    game,
    me: 0,
    host: 0,
    cap: 10,
    code: 'test',
    sets: [true, true, true],
    chat: [],
  }
  const update = (changes) => {
    Object.assign(game, changes)
    game.rev++
    send({ room })
  }
  const notice = page.locator('#turnNotice')
  const sounds = () => page.evaluate(() => window.turnSounds)
  const snap = async (name) => {
    if (process.env.SNAPSHOTS) {
      await page.waitForTimeout(350)
      await page.screenshot({ path: '.check/' + name + '.png' })
    }
  }
  send({ room })
  await page.waitForSelector('canvas')
  assert.equal(await notice.textContent(), '')
  update({ turn: 0, who: 0, due: 2 })
  await notice.waitFor({ state: 'visible' })
  assert.match(await notice.textContent(), /Đến lượt bạn! · 2 lượt/)
  assert.match(await page.title(), /^Đến lượt bạn!/)
  await snap('turn-pc')
  await notice.waitFor({ state: 'hidden' })
  room.chat.push({ name: 'An', avatar: 0, text: 'Xin chào' })
  send({ room })
  await page.getByText('Xin chào').waitFor()
  update({ phase: { type: 'counter', by: 0, k: 'shuffle' } })
  await page.waitForSelector('.preview')
  update({ phase: { type: 'play' } })
  await page.waitForSelector('[data-op=draw]')
  assert.equal(await notice.textContent(), '')
  assert.equal(await sounds(), 1)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForSelector('#stage.mobile')
  update({ due: 1 })
  await notice.waitFor({ state: 'visible' })
  assert.equal(await notice.textContent(), 'Bạn còn 1 lượt!')
  assert.equal(await sounds(), 2)
  await snap('turn-mobile')
  await page.locator('[data-op=speaker]').first().click()
  update({ turn: 1, who: 1 })
  await page.waitForFunction((title) => document.title === title, initialTitle)
  update({ turn: 0, who: 0 })
  await notice.waitFor({ state: 'visible' })
  assert.equal(await sounds(), 2)
  const card = { k: 'bomb', set: 2, art: 1 }
  update({
    phase: { type: 'defuse', bark: false, card },
    events: [
      [0, 'draw'],
      [0, 'danger'],
    ],
    last: card,
  })
  const bomb = page.locator('.danger img')
  await bomb.waitFor()
  assert.equal(await notice.textContent(), '')
  assert.equal(await bomb.getAttribute('src'), '/art/cards/streaking-1.webp')
  await bomb.evaluate((img) => img.decode())
  for (const mobile of [true, false]) {
    if (!mobile) {
      await page.setViewportSize({ width: 1344, height: 756 })
      await page.waitForSelector('#stage:not(.mobile)')
    }
    await snap(mobile ? 'bomb-mobile' : 'bomb-pc')
    const box = await bomb.boundingBox()
    for (const op of ['confirm', 'decline']) {
      const btn = await page.locator('[data-op=' + op + ']').boundingBox()
      assert(
        btn.y > box.y + box.height &&
          btn.y + btn.height < page.viewportSize().height,
      )
    }
    await page
      .locator(mobile ? '[data-op=confirm]' : '[data-op=decline]')
      .click()
  }
  update({
    phase: { type: 'insert', card },
    events: [[0, 'defuse']],
    discard: game.hand,
    hand: [],
  })
  await page.getByText('Defuse đã vào chồng bài bỏ', { exact: false }).waitFor()
  assert.equal(
    await page.locator('.box img').getAttribute('src'),
    '/art/cards/streaking-1.webp',
  )
  assert.match(await page.locator('.piles > div').last().textContent(), /1 lá/)
  update({ phase: { type: 'done' }, events: [[0, 'dead']], turn: 1, who: 1 })
  await page.waitForSelector('.finished')
  assert.equal(await page.title(), initialTitle)
  assert.deepEqual(
    sent.filter((v) => v.op === 'choose').map((v) => v.value),
    [undefined, 'decline'],
  )
  game.seats[0].dead = true
  update({
    events: [
      [0, 'draw'],
      [0, 'dead'],
    ],
  })
  await page.waitForSelector('#bombReveal img')
  assert.equal(await page.locator('[data-op=decline]').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Turn alerts, mute, consecutive turns, bomb reveal and both Defuse choices passed',
  )
} finally {
  await browser.close()
}
