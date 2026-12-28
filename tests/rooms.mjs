import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const port = 18321
const removals = []
const livekit = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  removals.push({
    path: req.url,
    method: req.method,
    jwt: req.headers.authorization.slice(7),
    body: JSON.parse(body),
  })
  // Exercise retries without contacting a real LiveKit project.
  res.writeHead(removals.length === 1 ? 503 : 200).end('{}')
})
livekit.listen(0, '127.0.0.1')
await once(livekit, 'listening')
const proc = spawn(
  './target/debug/meo-no' + (process.platform === 'win32' ? '.exe' : ''),
  [],
  {
    env: {
      ...process.env,
      PORT: String(port),
      LIVEKIT_API_SECRET: 'offline-dummy-secret',
      LIVEKIT_API_KEY: 'example',
      LIVEKIT_URL: 'ws://127.0.0.1:' + livekit.address().port,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)
const clients = []
function verifyToken(token) {
  const [header, payload, mac] = token.split('.')
  assert.equal(
    createHmac('sha256', 'offline-dummy-secret')
      .update(header + '.' + payload)
      .digest('base64url'),
    mac,
  )
  return JSON.parse(Buffer.from(payload, 'base64url'))
}
async function waitFor(fn, limit = 4000) {
  const end = Date.now() + limit
  while (!fn()) {
    if (Date.now() > end) throw Error('Timed out ' + fn)
    await sleep(20)
  }
}
async function client(i) {
  const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws')
  clients.push(ws)
  ws.command = (op, data = {}) => ws.send(JSON.stringify({ op, ...data }))
  ws.onmessage = (e) => {
    const v = JSON.parse(e.data)
    Object.assign(ws, v)
  }
  await once(ws, 'open')
  ws.command('hello', { name: 'Mèo ' + i })
  await waitFor(() => ws.home)
  return ws
}
try {
  await once(proc.stdout, 'data')
  const host = await client(0)
  host.command('create')
  await waitFor(() => host.room)
  const code = host.room.code
  host.command('voice')
  await waitFor(() => host.voiceError)
  assert(!host.voice)
  delete host.voiceError
  host.command('config', { cap: 11, sets: [true, true, true] })
  await waitFor(() => host.error)
  assert.equal(host.room.cap, 10)
  for (let j = 1; j <= 10; j++) {
    const ws = await client(j)
    ws.command('join', { code })
    if (j === 10) {
      await waitFor(() => ws.error)
      assert(!ws.room)
      console.log('11th rejected')
      break
    }
    await waitFor(() => ws.room)
    ws.command('ready', { on: true })
  }
  await waitFor(
    () =>
      host.room.players.length === 10 &&
      host.room.players.slice(1).every((p) => p.ready),
  )
  host.command('voice')
  await waitFor(() => host.voice)
  const jwt = verifyToken(host.voice.token)
  assert.deepEqual(jwt.video.canPublishSources, ['microphone'])
  assert(jwt.video.roomJoin && jwt.video.canSubscribe)
  assert(!jwt.video.roomAdmin)
  assert.equal(jwt.sub, host.voice.id)
  host.command('voice')
  await waitFor(() => host.voiceError)
  host.command('mic', { on: true })
  await waitFor(() => clients[1].room.players[0].mic)
  host.command('voiceStop')
  await waitFor(() => !clients[1].room.players[0].mic)
  await waitFor(() => removals.length === 2)
  for (const call of removals) {
    assert.equal(call.method, 'POST')
    assert.equal(call.path, '/twirp/livekit.RoomService/RemoveParticipant')
    assert.deepEqual(call.body, { room: jwt.video.room, identity: jwt.sub })
    assert.deepEqual(verifyToken(call.jwt).video, {
      room: jwt.video.room,
      roomAdmin: true,
    })
  }
  host.command('voice', { request: 2 })
  await waitFor(() => host.voice.request === 2)
  assert.notEqual(jwt.sub, host.voice.id)
  if (process.env.WAIT_VOICE) {
    host.command('mic', { on: true })
    const listener = clients[2]
    listener.command('voice')
    await waitFor(() => listener.voice)
    const keepListening = setInterval(
      () => listener.command('voicePing'),
      20000,
    )
    try {
      const start = Date.now()
      await waitFor(() => host.voiceEnded === host.voice.id, 68000)
      assert(Date.now() - start > 63000)
      assert(!listener.voiceEnded)
    } finally {
      clearInterval(keepListening)
    }
    listener.command('voiceStop')
    await waitFor(() => removals.some((c) => c.body.identity === host.voice.id))
    assert.equal(clients[1].room.players[0].mic, false)
    host.command('voice', { request: 3 })
    await waitFor(() => host.voice.request === 3)
    console.log('Frozen tab removed while game WebSocket stayed open')
  }
  console.log('Voice grants, duplicate prevention, removal and retry passed')
  host.command('start')
  await waitFor(() => clients.slice(0, 10).every((c) => c.room.game))
  for (const c of clients.slice(0, 10)) {
    assert.equal(c.room.game.hand.length, 8)
    assert.equal(c.room.game.seats.length, 10)
    assert(c.room.game.seats.every((p) => !p.hand))
    assert.equal(c.room.game.pile, undefined)
  }
  const actor = clients[host.room.game.turn]
  if (process.env.WAIT_TIMER) {
    const start = Date.now()
    await waitFor(() => actor.room.game.rev > 1, 33000)
    assert(Math.abs(Date.now() - start - 30000) < 900)
    console.log('Timeout fired after', Date.now() - start, 'ms')
  } else {
    actor.command('draw', { rev: 1 })
    await waitFor(() => actor.room.game.rev > 1)
  }
  await waitFor(() =>
    clients.slice(0, 10).every((c) => c.room.game.rev === actor.room.game.rev),
  )
  console.log('Room and private views passed')
  host.command('leave')
  await waitFor(() => removals.some((c) => c.body.identity === host.voice.id))
  clients[1].command('voice')
  await waitFor(() => clients[1].voice)
  clients[1].close()
  await waitFor(() =>
    removals.some((c) => c.body.identity === clients[1].voice.id),
  )
  console.log('LiveKit cleanup on leave and socket close passed')
} finally {
  for (const c of clients) c.close()
  proc.kill()
  livekit.close()
  livekit.closeAllConnections()
}
