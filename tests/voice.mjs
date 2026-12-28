import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Use the built app with a fake SDK and game socket. No Cloud credentials needed.
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
})
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
  p.setDefaultTimeout(5000)
  const sent = [],
    errors = []
  const player = { name: 'An', avatar: 0 }
  const other = { name: 'Bình', avatar: 1, bot: true }
  const room = {
    me: 0,
    host: 0,
    players: [player, other],
    chat: [],
    code: '1234',
    sets: [true, true, true],
    cap: 2,
  }
  let send
  p.on('pageerror', (e) => errors.push(e.message))
  await p.routeWebSocket('**/ws', (ws) => {
    send = (data) => ws.send(JSON.stringify(data))
    ws.onMessage((raw) => {
      const msg = JSON.parse(raw)
      sent.push(msg)
      if (msg.op === 'hello') send({ room })
      if (msg.op === 'voice') {
        send({ voice: { id: 'seat-0-' + msg.request, request: msg.request } })
      }
    })
  })
  await p.route('**/livekit-client*.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
      window.joins = window.stops = 0
      export const RoomEvent = {}, Track = {}
      export class Room {
        on() { return this }
        async connect() { window.joins++ }
        async startAudio() {}
        async disconnect() { window.stops++ }
        localParticipant = {
          async setMicrophoneEnabled(on) { this.isMicrophoneEnabled = on }
        }
      }
    `,
    }),
  )
  await p.clock.install()
  await p.goto(process.env.TEST_URL || 'http://127.0.0.1:8080')
  const click = (op) =>
    p
      .locator('[data-op="' + op + '"]')
      .first()
      .click()
  const calls = (op) => sent.filter((s) => s.op === op)
  await click('mic')
  await p.getByText(/Cần ít nhất hai/).waitFor()
  other.bot = false
  send({ room })
  await p.waitForSelector('.rm', { state: 'detached' })
  assert.equal(calls('voice').length, 0)
  await click('mic')
  await p.waitForFunction(() => window.joins === 1)
  await p.clock.fastForward(21000)
  await p.waitForTimeout(50)
  assert.equal(calls('mic')[0].on, true)
  assert.equal(calls('voicePing')[0].active, false)
  await p.clock.fastForward(300000)
  await p.waitForFunction(() => window.stops === 1)
  other.mic = true
  send({ room })
  await p.getByText(/Mic Bật/).waitFor()
  assert.equal(calls('voice').length, 1)
  await p.mouse.click(4, 4)
  await p.waitForFunction(() => window.joins === 2)
  await click('speaker')
  await p.waitForFunction(() => window.stops === 2)
  await click('speaker')
  await p.waitForFunction(() => window.joins === 3)
  other.mic = false
  send({ room })
  await p.waitForFunction(() => window.stops === 3)
  await click('mic')
  await p.waitForFunction(() => window.joins === 4)
  send({ voiceEnded: 'seat-0-1' })
  send({ room })
  await p.waitForTimeout(100)
  assert.equal(await p.evaluate(() => window.stops), 3)
  send({ voiceEnded: 'seat-0-4' })
  await p.waitForFunction(() => window.stops === 4)
  assert.equal(calls('voiceStop').length, 3)
  assert.deepEqual(errors, [])
  console.log('Voice demand, idle, mute, last speaker and stale cleanup passed')
} finally {
  await browser.close()
}
