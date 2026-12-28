let ctx,
  session,
  send,
  toast,
  canTalk = false,
  listening = false,
  blocked = false,
  request = 0,
  lastInput = Date.now(),
  hiddenTimer,
  muted = localStorage.mute === '1'
const buffers = {},
  tracks = new Set()
export const silent = () => muted
export function speaker() {
  muted = !muted
  localStorage.mute = +muted
  for (const a of tracks) a.muted = muted
  if (!muted) session?.room?.startAudio().catch(() => {})
  blocked = false
  syncVoice()
}
export function unlock() {
  if (!ctx) {
    ctx = new AudioContext()
    for (const key of ['shuffle', 'boom', 'cat'])
      fetch('/' + key + '.wav')
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .then((b) => (buffers[key] = b))
        .catch(() => {})
  }
  if (ctx.state === 'suspended') ctx.resume()
  const room = session?.room
  if (room && !muted && !room.canPlaybackAudio)
    room.startAudio().catch(() => {})
}
export function sound(k) {
  if (muted || !ctx) return
  const b = buffers[k === 'turn' ? 'cat' : k] || buffers.shuffle
  if (!b) return
  const src = ctx.createBufferSource(),
    g = ctx.createGain()
  src.buffer = b
  src.connect(g).connect(ctx.destination)
  const [offset, duration, rate, volume] = {
    click: [0.045, 0.16, 1.9, 0.35],
    deal: [0.045, 0.23, 1.3, 0.36],
    play: [0.045, 0.3, 0.94, 0.7],
    tick: [0.47, 0.17, 1.4, 0.7],
    cat: [0, 1.5, 1, 0.65],
    turn: [0.1, 1.3, 1.22, 0.7],
    boom: [0, 1.75, 1, 0.65],
  }[k] || [0.04, 0.55, 1, 0.7]
  src.playbackRate.value = rate
  g.gain.value = volume * +(localStorage.volume ?? 0.8)
  src.start(0, offset, duration)
}
const idleMs = 5 * 60_000
function stopVoice(notify = true) {
  const old = session
  if (!old) return
  session = null
  clearTimeout(old.timeout)
  clearInterval(old.heartbeat)
  if (notify) send('voiceStop')
  old.room?.disconnect().catch(() => {})
  for (const a of tracks) a.remove()
  tracks.clear()
  document
    .querySelectorAll('.talking')
    .forEach((el) => el.classList.remove('talking'))
}
export function disconnect() {
  canTalk = listening = blocked = false
  stopVoice(false)
}
export function voiceStart(state, transmit, showToast) {
  send = transmit
  toast = showToast
  const others = state.players.filter(
    (p, i) => i !== state.me && !p.bot && !p.offline,
  )
  canTalk = others.length > 0
  listening = others.some((p) => p.mic)
  if (!listening && !session) blocked = false
  syncVoice()
}
function syncVoice() {
  if (!canTalk || (!session?.mic && (muted || !listening))) {
    stopVoice()
    return
  }
  if (
    !session &&
    !blocked &&
    !document.hidden &&
    Date.now() - lastInput < idleMs
  )
    startVoice(false)
}
function startVoice(mic) {
  const current = (session = { request: ++request, mic, active: false })
  current.timeout = setTimeout(() => {
    if (session === current) voiceError('Kết nối thoại quá lâu. Hãy thử lại.')
  }, 30_000)
  send('voice', { request })
}
export function voiceError(message, ended) {
  if (!session || (ended && session.id !== ended)) return
  const report = session.mic
  blocked = true
  stopVoice(!ended)
  if (report) toast(message)
}
function activity(event) {
  if (!event.isTrusted || event.repeat) return
  lastInput = Date.now()
  if (session) session.active = true
  else if (listening) {
    blocked = false
    syncVoice()
  }
}
document.addEventListener('pointerdown', activity, { passive: true })
document.addEventListener('keydown', activity)
document.addEventListener('visibilitychange', () => {
  clearTimeout(hiddenTimer)
  if (document.hidden) hiddenTimer = setTimeout(() => stopVoice(), 60_000)
  else syncVoice()
})
window.addEventListener('pagehide', () => stopVoice())

export async function connectVoice({ url, token, id, request }) {
  const current = session
  if (!current || current.request !== request || current.id) return
  current.id = id
  try {
    const { Room, RoomEvent, Track } = await import('livekit-client')
    if (current !== session) return
    const live = (current.room = new Room())
    live
      .on(RoomEvent.TrackSubscribed, (t) => {
        if (session !== current || t.kind !== Track.Kind.Audio) return
        const audio = t.attach()
        audio.muted = muted
        tracks.add(audio)
        document.body.append(audio)
      })
      .on(RoomEvent.TrackUnsubscribed, (t) =>
        t.detach().forEach((a) => {
          tracks.delete(a)
          a.remove()
        }),
      )
      .on(RoomEvent.ActiveSpeakersChanged, (list) => {
        if (session !== current) return
        document.querySelectorAll('[data-seat]').forEach((el) => {
          const prefix = 'seat-' + el.dataset.seat + '-'
          el.classList.toggle(
            'talking',
            list.some((p) => p.identity.startsWith(prefix)),
          )
        })
      })
      .on(RoomEvent.Disconnected, () => {
        if (session === current) voiceError('Đã ngắt kết nối thoại.')
      })
    await live.connect(url, token)
    if (session !== current) {
      await live.disconnect()
      return
    }
    current.connected = true
    live.startAudio().catch(() => {})
    current.heartbeat = setInterval(() => {
      if (session !== current) return
      if (Date.now() - lastInput >= idleMs) {
        voiceError('Đã ngắt thoại do không có thao tác. Nhấn mic để bật lại.')
      } else if (!document.hidden) {
        send('voicePing', { active: current.active })
        current.active = false
      }
    }, 20_000)
    if (current.mic) await updateMic(current)
    clearTimeout(current.timeout)
  } catch {
    if (session === current)
      voiceError('Không kết nối được phòng thoại. Kiểm tra cấu hình LiveKit.')
  }
}
async function updateMic(current) {
  const participant = current.room.localParticipant
  current.busy = true
  try {
    await participant.setMicrophoneEnabled(current.mic, {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    })
    if (current !== session) {
      await current.room.disconnect()
      return
    }
    current.mic = participant.isMicrophoneEnabled
    send('mic', { on: current.mic })
    syncVoice()
  } catch {
    if (session === current) {
      stopVoice()
      toast(
        'Chưa đổi được trạng thái mic. Kiểm tra quyền mic và kết nối HTTPS.',
      )
    }
  } finally {
    current.busy = false
  }
}
export function mic() {
  if (!canTalk) {
    toast('Cần ít nhất hai người trực tuyến để trò chuyện.')
    return
  }
  blocked = false
  if (!session) return startVoice(true)
  if (session.busy) return
  session.mic = !session.mic
  if (session.connected) return updateMic(session)
  syncVoice()
}
