import { cards, title, face } from './cards'
import { guideCards, changeGuideImage } from './guide'
import {
  unlock,
  sound,
  mic,
  disconnect,
  speaker,
  silent,
  connectVoice,
  voiceStart,
  voiceError,
} from './media'

const $ = (id) => document.getElementById(id)
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (x) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        x
      ],
  )
const pos = (x, y, w, h) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px;`
const img = (name, x, y, z = 1) =>
  `background-image:url(/art/${name}.webp);background-size:${1344 * z}px ${756 * z}px;background-position:${-x * z}px ${-y * z}px;`
const crop = (name, x, y, w, h, tx = x, ty = y) =>
  `<div class="abs" style="${pos(tx, ty, w, h) + img(name, x, y)}"></div>`
const button = (id, label, cl = '', attrs = '') =>
  `<button data-op="${id}" class="${cl}" ${attrs}>${label}</button>`
const patch = (id, label, name, x, y, w, h, tx = x, ty = y) =>
  button(
    id,
    '',
    'abs patch',
    `aria-label="${label}" title="${label}" style="${pos(tx, ty, w, h) + img(name, x, y)}"`,
  )
let m,
  w,
  h,
  extraX = 0,
  extraY = 0,
  r = null,
  g = null,
  world = [],
  selected = [],
  order = [],
  board,
  ws,
  deadline,
  displayRev = -1,
  modal = '',
  toastTimer,
  chatOpen = false
let name =
  localStorage.name || 'Mèo_Nổ_' + (10 + Math.floor(Math.random() * 90))
const sets = [
  'Bộ Cơ Bản',
  'Imploding Kittens',
  'Streaking Kittens',
  'Barking Kittens',
]
const av = [
  ['lobby', 440, 178, 105],
  ['lobby', 620, 178, 104],
  ['lobby', 795, 173, 113],
  ['lobby', 530, 432, 104],
  ['match', 787, 381, 128],
  ['home', 912, 246, 59],
  ['home', 913, 331, 58],
  ['home', 912, 582, 59],
  ['mobile', 931, 248, 77],
  ['mobile', 1231, 434, 57],
]
function avatar(i, w = 60) {
  const [file, x, y, d] = av[i],
    ratio = w / d
  return `<i class="avatar" style="width:${w}px;height:${w}px;${img(file, x, y, ratio)}"></i>`
}
function toast(s) {
  $('toast').textContent = s
  $('toast').classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3200)
}
const defaultTitle = document.title
let announcedDue = null,
  turnTimer
function hideTurnNotice() {
  clearTimeout(turnTimer)
  $('turnNotice').textContent = ''
}
function resetTurnNotice() {
  announcedDue = null
  if (document.title !== defaultTitle) document.title = defaultTitle
  hideTurnNotice()
}
function syncTurnNotice() {
  if (!g || g.turn !== r.me || g.seats[r.me].dead || g.phase.type === 'done') {
    resetTurnNotice()
    return
  }
  // A Nope window or a card choice can interrupt the same turn.
  if (g.phase.type !== 'play') {
    hideTurnNotice()
    return
  }
  if (announcedDue === g.due) return
  const message =
    announcedDue !== null
      ? 'Bạn còn ' + g.due + ' lượt!'
      : 'Đến lượt bạn!' + (g.due > 1 ? ' · ' + g.due + ' lượt' : '')
  announcedDue = g.due
  document.title = message + ' · ' + defaultTitle
  const notice = $('turnNotice')
  notice.classList.toggle('pop', localStorage.reduced !== '1')
  notice.textContent = message
  for (const animation of notice.getAnimations()) animation.currentTime = 0
  sound('turn')
  clearTimeout(turnTimer)
  turnTimer = setTimeout(hideTurnNotice, 2400)
}
// A protected or fatal draw has no Defuse prompt. Show the card only to its recipient.
function revealBomb() {
  $('bombReveal')?.remove()
  if (!g || !['bomb', 'implode'].includes(g.last?.k)) return
  const recipient =
    g.events.find(([, k]) => k === 'intercept') ||
    g.events.find(([, k]) => k === 'draw' || k === 'bottomDraw')
  if (recipient?.[0] !== r.me || ['insert', 'defuse'].includes(g.phase.type))
    return
  const reveal = document.createElement('div')
  reveal.id = 'bombReveal'
  reveal.innerHTML =
    face(g.last, m ? 125 : 158, true) +
    '<strong>' +
    (g.seats[r.me].dead ? 'Bạn đã nổ!' : 'Streaking Kitten giữ bom an toàn') +
    '</strong>'
  $('stage').append(reveal)
  setTimeout(() => reveal.remove(), 1800)
}
function send(op, data = {}) {
  if (ws?.readyState !== 1) {
    toast('Đang kết nối lại máy chủ…')
    return
  }
  ws.send(JSON.stringify({ op, ...data }))
}
function act(op, data = {}) {
  send(op, { rev: g.rev, ...data })
}
function connect() {
  const base = (import.meta.env.VITE_SERVER_URL || location.origin)
    .replace(/^http/, 'ws')
    .replace(/\/$/, '')
  ws = new WebSocket(base.endsWith('/ws') ? base : base + '/ws')
  ws.onopen = () => {
    send('hello', {
      name,
      code: sessionStorage.code,
      secret: sessionStorage.secret,
    })
  }
  ws.onclose = () => {
    resetTurnNotice()
    $('bombReveal')?.remove()
    disconnect()
    toast('Mất kết nối · Đang kết nối lại…')
    setTimeout(connect, 1800)
  }
  ws.onmessage = (e) => {
    const v = JSON.parse(e.data)
    if (v.error) {
      toast(v.error)
      return
    }
    if (v.voiceError || v.voiceEnded) {
      voiceError(
        v.voiceError || 'Đã ngắt thoại. Nhấn mic để bật lại.',
        v.voiceEnded,
      )
      return
    }
    if (v.voice) {
      connectVoice(v.voice)
      return
    }
    const old = r
    if (v.home) {
      world = v.chat
      r = null
      g = null
      resetTurnNotice()
      $('bombReveal')?.remove()
      sessionStorage.removeItem('code')
      sessionStorage.removeItem('secret')
      if (old) {
        disconnect()
        closeDialog()
        chatOpen = false
      }
      if (!old && $('messages')) {
        messages()
        return
      }
    } else if (v.room) {
      r = v.room
      g = r.game
      sessionStorage.code = r.code
      sessionStorage.secret = r.secret
      if (!old) {
        closeDialog()
        chatOpen = false
      }
      voiceStart(r, send, toast)
      if (!old?.game && g) {
        closeDialog()
        if (g.turn !== r.me) sound('cat')
      }
      syncTurnNotice()
      if (g) deadline = performance.now() + g.ms
      if (g?.rev !== old?.game?.rev) {
        revealBomb()
        if (
          g?.last &&
          g.events.some(
            ([j, k]) => j === r.me && ['draw', 'bottomDraw'].includes(k),
          ) &&
          g.events.some(([, k]) => k === 'intercept')
        ) {
          toast('Bạn vừa chuyển lá ' + title(g.last.k) + ' cho người chặn bài.')
        }
        selected = []
        order = []
        displayRev = -1
        if (modal === 'leave') {
          if (!g || g.phase.type === 'done') closeDialog()
        } else if (g && modal !== 'settings') closeDialog()
      }
      if (
        old &&
        JSON.stringify(old.players) === JSON.stringify(r.players) &&
        old.game?.rev === g?.rev &&
        old.cap === r.cap &&
        String(old.sets) === String(r.sets) &&
        old.host === r.host
      ) {
        messages()
        return
      }
    }
    render()
  }
}
function messages() {
  const box = $('messages')
  if (!box) return
  const log = r ? r.chat : world
  box.innerHTML =
    log
      .map(
        (l) =>
          `<div class="line">${avatar(l.avatar, m ? 29 : 58)}<div><b>${esc(l.name)}</b><div>${esc(l.text)}</div></div></div>`,
      )
      .join('') ||
    `<div class="empty">${r ? 'Gửi lời chào tới cả phòng!' : 'Chưa có tin nhắn. Hãy mở lời!'}</div>`
  box.scrollTop = box.scrollHeight
}
function chat() {
  const caption = !r ? 'CHAT THẾ GIỚI' : g ? 'CHAT PHÒNG ĐẤU' : 'CHAT PHÒNG CHỜ'
  const left = r ? 960 : 883
  return `<div id="chat" class="${chatOpen ? 'opened' : ''}" style="${m ? '' : pos(left + extraX, 157, 1318 - left, 581 + extraY)}">
 ${m ? button('chatToggle', caption, 'chatTitle') : ''}
 <div id="messages"></div><form id="speak"><input id="message" autocomplete="off" maxlength="200" placeholder="Nhập tin nhắn…" aria-label="Nhắn tin"><button aria-label="Gửi">➜</button></form></div>`
}
function nickname() {
  return `<input id="name" maxlength="20" aria-label="Tên người chơi" value="${esc(name)}" autocomplete="off" spellcheck="false">`
}
// Keep the illustrated ends at their original proportions. Only the empty
// strip between them grows, and the chat frame grows through its paper area.
function desktopArt() {
  const art = g ? 'match' : r ? 'lobby' : 'home'
  const edge = r ? 952 : 882
  const band = (x, y, width, height, tx, ty, sx, sy) =>
    `<div style="position:absolute;${pos(tx, ty, width, height) + img(art, x, y)}transform-origin:0 0;transform:scale(${sx},${sy})"></div>`
  const strip = (x, y, width, height, tx = x, ty = y) =>
    crop(art, x, y, width, height, tx, ty)
  const middle = extraX
    ? band(651, 0, 25, 134, 650, 0, (extraX + 27) / 25, 1)
    : ''
  const header =
    strip(0, 0, 676, r ? 134 : 180) +
    middle +
    strip(675, 0, 669, 134, 675 + extraX)
  const sidebar =
    strip(edge, 134, 1344 - edge, 92, edge + extraX) +
    band(edge, 226, 1344 - edge, 435, edge + extraX, 226, 1, 1 + extraY / 435) +
    strip(edge, 661, 1344 - edge, 95, edge + extraX, 661 + extraY)
  let body = ''
  if (!r) {
    body =
      strip(0, 180, 237, 510, 0, 180 + extraY) +
      strip(0, 690, 220, 66, 0, 690 + extraY) +
      strip(662, 140, 220, 616, 662 + extraX, 140 + extraY) +
      strip(220, 688, 442, 64, 220 + extraX / 2, 688 + extraY)
  } else if (!g && extraY < 1) {
    body = strip(0, 134, 397, 622)
  } else if (!g) {
    const pad = extraY / 2
    body =
      band(0, 134, 397, 20, 0, 134, 1, 1 + (pad + 1) / 20) +
      strip(0, 154, 397, 394, 0, 154 + pad) +
      band(49, 547, 348, 13, 49, 547 + pad, 1, 1 + (pad + 1) / 13) +
      strip(0, 560, 397, 196, 0, 560 + extraY) +
      band(0, 154, 49, 80, 0, 154 + pad, 1, 1 + (pad + 1) / 80) +
      strip(0, 234, 49, 522, 0, 234 + extraY)
  }
  return `<div class="desktopArt" aria-hidden="true">${body}${sidebar}${header}</div>`
}
function fullScreenButton() {
  if (!document.fullscreenEnabled) return ''
  const active = Boolean(document.fullscreenElement)
  const label = active ? 'Thoát toàn màn hình' : 'Toàn màn hình'
  const path = active
    ? 'M3 9h6V3 M15 3v6h6 M3 15h6v6 M15 21v-6h6'
    : 'M3 9V3h6 M15 3h6v6 M3 15v6h6 M15 21h6v-6'
  return button(
    'fullscreen',
    `<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`,
    'fullscreen',
    `title="${label}" aria-label="${label}" aria-pressed="${active}"`,
  )
}
function header() {
  const on = r?.players[r.me].mic
  // A ready guest's lobby button switches from leaving to cancelling readiness.
  const showLeave = g || (m && r && r.me !== r.host && r.players[r.me].ready)
  const leave = showLeave
    ? button('leave', 'RỜI PHÒNG', 'leaveRoom red', 'aria-label="Rời phòng"')
    : ''
  if (m)
    return `<div class="mobile-tools">${button('mic', on ? 'TẮT MIC' : 'BẬT MIC', on ? 'green' : '')}${button('speaker', silent() ? 'BẬT LOA' : 'LOA')}${button('settings', showLeave ? '⚙' : '⚙ CÀI ĐẶT', '', 'aria-label="Cài đặt" title="Cài đặt"')}${leave}</div>`
  return (
    desktopArt() +
    '<div class="account">' +
    leave +
    fullScreenButton() +
    nickname() +
    patch('mic', 'Bật/tắt mic', on ? 'match' : 'home', 979, 49, 141, 45) +
    patch('speaker', 'Loa', 'home', 1126, 49, 81, 45) +
    patch('settings', 'Cài đặt', 'home', 1214, 49, 108, 45) +
    (silent() ? '<i class="slash"></i>' : '') +
    '</div>'
  )
}
function home() {
  const bs = [
    ['quick', 'Chơi ngay', 201, 120, 325, 76],
    ['create', 'Tạo phòng', 332, 104, 407, 71],
    ['join', 'Vào phòng', 446, 104, 483, 71],
    ['guide', 'Hướng dẫn', 560, 103, 559, 51],
  ]
  if (m)
    return `<div class="mobileHome" style="transform:scale(1.007,${h / 614})">${crop('mobile', 19, 113, 417, 614, 0, 0)}<div class="mobileMenu">${bs.map(([op, label, , , y, hh]) => patch(op, label, 'mobile', 129, y, 189, hh, 110, y - 113)).join('')}</div>${nickname()}<div class="mobileFoot">${patch('mic', 'Bật mic', 'mobile', 32, 656, 105, 36, 13, 0)}${patch('speaker', 'Bật loa', 'mobile', 140, 656, 105, 36, 121, 0)}${crop('mobile', 32, 693, 241, 31, 13, 37)}</div></div>${chat()}`
  return (
    header() +
    bs
      .map(([op, label, y, hh], i) =>
        patch(
          op,
          label,
          'home',
          256,
          y,
          371,
          hh,
          256 + extraX / 2,
          y + (extraY * (i + 1)) / 5,
        ),
      )
      .join('') +
    chat()
  )
}
function options() {
  const host = r.me === r.host
  const checks = sets
    .map((s, i) =>
      button(
        'set',
        m ? s.split(' ')[0] + (i ? '' : ' Cơ Bản') : '',
        'set ' + (!i || r.sets[i - 1] ? 'checked' : ''),
        `data-i="${i}" title="${s}" aria-label="${s}" aria-pressed="${!i || r.sets[i - 1]}" ${!i || !host ? 'disabled' : ''}`,
      ),
    )
    .join('')
  const cap = `<select id="cap" aria-label="Số người chơi" ${host ? '' : 'disabled'}>${Array.from({ length: 9 }, (_, i) => `<option ${i + 2 === r.cap ? 'selected' : ''} ${i + 2 < r.players.length ? 'disabled' : ''}>${i + 2}</option>`).join('')}</select>`
  return `<div id="options">${m ? '<b>CÀI ĐẶT PHÒNG</b>' : ''}${checks}<label>${m ? 'Số chỗ' : 'Số người chơi'} ${cap}</label>${host && r.players.length < r.cap ? button('bot', '＋ Thêm máy', 'addbot') : ''}</div>`
}
function lobby() {
  const host = r.me === r.host,
    ready = r.players[r.me].ready,
    n = Math.min(r.cap, Math.max(5, r.players.length + 1)),
    cols = n > 6 ? 4 : 3
  const slots = Array.from({ length: n }, (_, i) => {
    const p = r.players[i]
    if (!p)
      return `<div class="slot vacant"><i>?</i><b>Đang chờ<br>người chơi…</b><small>Trống</small></div>`
    return `<div class="slot" data-seat="${p.avatar}"><div class="portrait">${avatar(p.avatar, 106)}</div><b>${esc(p.name)}${i === r.me ? ' (Bạn)' : ''}</b><strong class="${p.ready || i === r.host ? 'ok' : ''}">${p.offline ? 'MẤT KẾT NỐI' : i === r.host ? 'CHỦ PHÒNG' : p.ready ? 'SẴN SÀNG' : 'CHƯA SẴN SÀNG'}</strong>
 <small>${p.bot ? 'Máy' : p.mic ? '🎙 Mic Bật ıllı' : '♩ Mic Tắt'}</small>${p.bot && host ? button('remove', '×', 'rm', `data-i="${i}"`) : ''}</div>`
  }).join('')
  const canStart =
    r.players.length > 1 &&
    r.players.every((p, i) => i === r.host || (p.ready && !p.offline))
  return `${header()}${m ? '' : patch('leave', 'Rời phòng', 'lobby', 23, 39, 175, 63)}
 <div class="roomTitle">${button('copy', 'PHÒNG CHỜ #' + r.code, 'roomCode', 'title="Sao chép mã phòng"')}<div>ĐANG CHỜ NGƯỜI CHƠI (${r.players.length}/${r.cap})</div></div>
 <div class="lobbyArea ${n > 6 ? 'dense' : ''}">${options()}<div class="seats" style="--cols:${cols}">${slots}</div></div>
 <div class="readybar">${host ? button('start', 'BẮT ĐẦU', 'big green', canStart ? '' : 'disabled') : button('ready', ready ? 'ĐÃ SẴN SÀNG' : 'SẴN SÀNG', 'big green')}
 ${button(ready && !host ? 'cancel' : 'leave', ready && !host ? 'HỦY' : 'RỜI', 'big gray')}${m ? '' : button('mic', r.players[r.me].mic ? 'TẮT MIC' : 'BẬT/TẮT MIC', 'big')}</div>${chat()}`
}
function points() {
  const n = r.players.length,
    points = []
  for (let j = 0; j < n; j++) {
    let p
    if (m) {
      if (!j) p = [210, n > 5 ? 81 : 108]
      else if (n <= 5)
        p = [
          [56, 161],
          [364, 161],
          [55, h * 0.59],
          [365, h * 0.59],
        ][[0, 1, 2, 3][j - 1]]
      else {
        const locations = [
          [48, 0.245],
          [210, 0.243],
          [372, 0.245],
          [375, 0.405],
          [369, 0.586],
          [210, 0.622],
          [50, 0.586],
          [45, 0.405],
          [318, 0.132],
        ]
        const [a, b] = locations[j - 1]
        p = [a, h * b]
      }
    } else if (!j) p = [124, 621]
    else if (n <= 5)
      p = [
        [235, 246],
        [479, 218],
        [722, 246],
        [852, 443],
      ][n === 2 ? 1 : n === 3 ? (j - 1) * 2 : j - 1]
    else {
      const t = ((j - 1) / (n - 2)) * Math.PI * 1.45 - Math.PI * 0.225
      p = [490 - 395 * Math.cos(t), 385 - 185 * Math.sin(t)]
    }
    if (!m) {
      // Grow the seating arc with the table while keeping our seat by the hand.
      if (!j) p[1] += extraY
      else {
        p[0] += (extraX * (p[0] - 64)) / 884
        p[1] += (extraY * (p[1] - 125)) / 500
      }
    }
    points[(r.me + j) % n] = p
  }
  return points
}
function players(points) {
  const n = r.players.length
  return r.players
    .map((p, i) => {
      const q = g.seats[i],
        size = m ? (n > 5 ? 52 : 80) : i === r.me ? 140 : n > 5 ? 90 : 136,
        [x, y] = points[i]
      return `<button data-op="info" data-i="${i}" data-seat="${p.avatar}" style="--size:${size}px;left:${x}px;top:${y}px" class="player ${q.dead ? 'dead' : ''} ${g.events.some(([j, k]) => j === i && k === 'dead') && displayRev !== g.rev && localStorage.reduced !== '1' ? 'justDied' : ''} ${i === g.turn ? 'turn' : ''} ${n > 5 ? 'many' : ''}">${avatar(p.avatar, size - 8)}${i !== r.me && !q.dead ? `<span class="fan">${'<i></i>'.repeat(Math.min(5, q.count))}<b>${q.count}</b></span>` : ''}
 <b class="tag">${esc(p.name)}${i === r.me ? ' (Bạn)' : ''}</b><small>${q.dead ? 'ĐÃ NỔ' : p.offline ? 'Ngoại tuyến' : q.blind ? 'Mù bài' : q.marked.length ? '◉ ' + q.marked.map((c) => title(c.k)).join(', ') : q.tower ? '♛ ' + q.tower : q.bark ? 'Barking' : q.take != null ? 'Bị chặn' : p.mic ? '🎙 Mic Bật' : p.bot ? 'Máy' : 'Mic Tắt'}</small></button>`
    })
    .join('')
}
function match() {
  const mine = g.turn === r.me,
    top = mine ? 'LƯỢT CỦA BẠN!' : 'LƯỢT ' + esc(r.players[g.turn].name)
  return `<div class="wood"></div><div class="basebar"></div>${header()}<div class="turnLabel ${mine ? 'yourTurn' : ''}">${top}</div><span id="timer"></span>
 ${players(points())}
 <div class="piles"><div>CỌC BÀI RÚT<br><span>(${g.left} lá)</span></div><div>CỌC BÀI BỎ<br><span>(${g.discard.length} lá)</span></div></div>
 <div class="status" id="status"></div>
 ${chat()}`
}
function render() {
  const focused = document.activeElement?.id,
    txt = $('message')?.value || '',
    draft = $('name')?.value
  const screen = $('screen')
  screen.className = g ? 'match' : r ? 'lobby' : 'home'
  screen.innerHTML = g ? match() : r ? lobby() : home()
  messages()
  $('message').value = txt
  if (focused === 'name' && $('name')) $('name').value = draft
  if (focused) $(focused)?.focus()
  if (g) {
    const apply = () =>
      board.showBoard({
        r,
        m,
        w,
        h,
        positions: points(),
        selected,
        pick,
        draw,
        history: () => showDiscard(),
      })
    if (board) apply()
    else
      import('./board').then((b) => {
        board = b
        if (g) apply()
      })
    actions()
    clock()
  } else {
    board?.showBoard(null)
    $('actions').innerHTML = ''
  }
}
function resize() {
  if (m && document.activeElement?.matches('input') && innerWidth < 600) return
  if (!innerWidth || !innerHeight) return
  m = innerWidth / innerHeight < 1.08 && innerWidth < 760
  const baseHeight = m
    ? Math.min(910, Math.max(620, Math.round((420 * innerHeight) / innerWidth)))
    : 756
  const scale = Math.min(
    innerWidth / (m ? 420 : 1344),
    innerHeight / baseHeight,
  )
  w = m ? 420 : Math.max(1344, innerWidth / scale)
  h = m ? baseHeight : Math.max(756, innerHeight / scale)
  extraX = m ? 0 : w - 1344
  extraY = m ? 0 : h - 756
  $('stage').className = m ? 'mobile' : ''
  $('stage').style.cssText =
    `width:${w}px;height:${h}px;transform:translate(-50%,-50%) scale(${scale});--h:${h}px;--sy:${h / 614};--dx:${extraX}px;--dy:${extraY}px`
  render()
  board?.resizeBoard()
}

const hints = {
  target: 'chọn mục tiêu',
  ask: 'gọi tên một lá',
  recover: 'chọn bài bỏ',
  give: 'đưa bài',
  view: 'xem bài',
  insert: 'đặt lại bài',
  defuse: 'gỡ bom',
  collect: 'góp bài',
  counter: 'phản hồi Nope',
}
function clock() {
  if (!g || !$('timer')) return
  if (g.phase.type === 'done') {
    $('timer').textContent = '✓'
    $('timer').classList.remove('warn')
    return
  }
  const t = Math.max(0, Math.ceil((deadline - performance.now()) / 1000))
  if ($('timer').textContent !== t + 's' && t <= 5 && t > 0) sound('tick')
  $('timer').textContent = t + 's'
  $('timer').classList.toggle('warn', t <= 5)
}
setInterval(clock, 180)
function draw() {
  if (g?.phase.type === 'play' && r.me === g.turn) act('draw')
  else toast('Chưa đến lúc rút bài.')
}
function pick(i) {
  if (!g || g.phase.type !== 'play') return
  if (selected.includes(i)) selected = selected.filter((x) => x !== i)
  else {
    if (!g.hand[i] || selected.length === 5) selected = []
    selected.push(i)
  }
  sound('click')
  board?.selectCards(selected)
  actions()
}
function showDiscard() {
  dialog(
    'Chồng bài bỏ',
    g.discard.length ? gallery(g.discard.slice().reverse()) : 'Chưa có bài bỏ.',
  )
}
function gallery(list, choose = false) {
  return (
    '<div class="gallery">' +
    list
      .map((c, i) =>
        button(
          choose ? 'value' : 'preview',
          face(c, 72) + '<small>' + title(c?.k || 'Úp') + '</small>',
          'tile',
          `data-i="${i}" data-k="${c?.k}" data-set="${c?.set}" data-art="${c?.art}"`,
        ),
      )
      .join('') +
    '</div>'
  )
}
function selectionKind() {
  const kinds = selected.map((i) => g.hand[i]?.k)
  if (kinds.length === 1) return kinds[0]
  if (kinds.some((k) => k === 'bomb' || k === 'streak')) return
  if (kinds.length === 5 && new Set(kinds).size === 5) return 'five'
  if (![2, 3].includes(kinds.length)) return
  const base = kinds.find((k) => k !== 'feral') || 'feral'
  const cat = ['taco', 'potato', 'melon', 'beard', 'rainbow'].includes(base)
  if (kinds.every((k) => k === base || (cat && k === 'feral')))
    return kinds.length === 2 ? 'pair' : 'trio'
}
function actions() {
  const p = g.phase,
    i = r.me,
    me = g.seats[i],
    mine = g.who === i,
    turn = g.turn === i,
    pl = r.players
  const [eid, ev, count] = g.events.at(-1) || []
  let event = ev
    ? esc(pl[eid].name) +
      ' · ' +
      (title(ev) === ev
        ? {
            draw: 'Rút bài',
            bottomDraw: 'Rút đáy',
            dead: 'Đã nổ!',
            danger: 'Gặp bom!',
            intercept: 'Nhận bài',
            targeted: 'Bị nhắm tới',
            miss: 'Không trúng',
            steal: 'Lấy bài',
            yup: 'Yup!',
            bombs: count + ' bom trên cùng',
          }[ev] || ev
        : title(ev))
    : ''
  if (
    g.events.some(([j, k]) => j === i && k === 'draw') &&
    g.events.some(([, k]) => k === 'intercept')
  )
    event = 'Đã chuyển ' + title(g.last?.k)
  const status =
    p.type === 'play'
      ? event || 'BÀI CỦA BẠN'
      : p.type === 'done'
        ? 'KẾT THÚC'
        : p.type === 'counter'
          ? 'Chờ phản hồi Nope'
          : esc(pl[g.who].name) + ' đang ' + hints[p.type]
  $('status').innerHTML =
    (g.reverse ? '↶ ' : '↷ ') +
    status +
    (g.due > 1 ? ' · ' + g.due + ' lượt' : '') +
    (g.imploding != null ? ' · Imploding #' + (g.imploding + 1) : '')
  let box = '',
    bar = ''
  if (p.type === 'play') {
    bar =
      button('draw', 'RÚT BÀI', 'big yellow draw', turn ? '' : 'disabled') +
      button(
        'hand',
        m ? 'Bài (' + g.hand.length + ')' : 'Xem bài (' + g.hand.length + ')',
        'allHand',
      )
    if (selected.length) {
      const c = g.hand[selected[0]],
        k = selectionKind()
      const [heading, body] = cards[k] || [
        me.blind ? 'Bài úp' : 'Đã chọn ' + selected.length + ' lá',
        me.blind
          ? 'Đánh một lá ngẫu nhiên.'
          : 'Chọn 2 hoặc 3 lá cùng tên, hoặc 5 lá khác tên. Không ghép Exploding Kitten và Streaking Kitten.',
      ]
      const can =
        (turn || k === 'now') &&
        (me.blind ||
          (k &&
            ![
              'defuse',
              'streak',
              'bomb',
              'nope',
              'taco',
              'potato',
              'melon',
              'beard',
              'rainbow',
              'feral',
            ].includes(k)))
      const thumbnail = c
        ? button(
            'enlarge',
            face(c, m ? 78 : 116),
            'enlarge',
            'aria-label="Phóng to lá bài" title="Phóng to lá bài"',
          )
        : ''
      bar += `<div class="preview">${thumbnail}<div><h3>${heading}</h3>${body}<div class="btns">${button('play', selected.length > 1 ? 'Đánh ' + selected.length + ' lá' : 'Đánh bài', 'green', can ? '' : 'disabled')}${button('clear', 'Bỏ chọn')}</div></div></div>`
    }
  } else if (p.type === 'done') {
    const winner = pl[g.seats.findIndex((s) => !s.dead)]
    box =
      '<h2>' +
      esc(winner?.name || 'Mèo') +
      ' thắng!</h2>' +
      (r.host === i
        ? button('reset', 'Về phòng chờ', 'green')
        : 'Chờ chủ phòng mở ván mới.') +
      button('leave', 'Rời phòng')
  } else if (p.type === 'counter') {
    bar = `<div class="preview"><div><h3>${esc(pl[p.by].name)} · ${title(p.k)}</h3>${p.no ? 'Đang bị chặn. Đánh Nope để khôi phục.' : cards[p.k]?.[1] || ''}
 ${p.can ? '<div class="btns">' + button('nope', 'NOPE!', 'red') + button('pass', 'Bỏ qua') + '</div>' : '<b> · Đang chờ phản hồi</b>'}</div></div>`
  } else if (mine) {
    switch (p.type) {
      case 'target':
        box =
          '<h2>' +
          title(p.k) +
          ' · Chọn đối thủ</h2><div class="btns">' +
          p.ids
            .map((j) =>
              button(
                'value',
                avatar(pl[j].avatar, 48) + esc(pl[j].name),
                'target',
                `data-i="${j}"`,
              ),
            )
            .join('') +
          '</div>'
        break
      case 'ask':
        box =
          '<h2>Gọi tên lá muốn lấy của ' +
          esc(pl[p.to].name) +
          '</h2><div class="btns">' +
          p.kinds
            .map((k) => button('ask', title(k), '', `data-k="${k}"`))
            .join('') +
          '</div>'
        break
      case 'recover':
        box = '<h2>Lấy lại một lá</h2>' + gallery(p.cards, true)
        break
      case 'give':
      case 'collect':
        box =
          '<h2>' +
          (p.type === 'give'
            ? 'Đưa một lá cho ' + esc(pl[p.to].name)
            : title(p.k) + ' · Góp một lá') +
          '</h2>' +
          gallery(g.hand, true)
        break
      case 'defuse': {
        const label = me.blind ? 'Lật ngẫu nhiên tìm Defuse' : 'Dùng Defuse'
        const warning = me.blind
          ? 'Bạn đang mù bài. Hãy lật từng lá để tìm Defuse.'
          : 'Bạn có muốn dùng Defuse để gỡ bom?'
        box =
          '<div class="danger"><h2>' +
          (p.bark ? 'Barking Kitten!' : 'Bom sắp nổ!') +
          '</h2>' +
          (p.card ? face(p.card, m ? 146 : 176, true) : '') +
          '<p>' +
          warning +
          '</p><div class="btns">' +
          button('confirm', label, 'green') +
          ('card' in p
            ? button('decline', 'Không dùng · Bị loại', 'red')
            : '') +
          '</div></div>'
        break
      }
      case 'insert':
        box =
          '<h2>Đặt lại ' +
          title(p.card.k) +
          '</h2>' +
          face(p.card, 85) +
          (g.events.some(([, k]) => k === 'defuse')
            ? '<p>Defuse đã vào chồng bài bỏ. Hãy chọn vị trí giấu bom trong chồng rút.</p>'
            : '<p>Chỉ bạn biết vị trí đã chọn.</p>') +
          `<label>Trên cùng <input type="range" id="position" min="0" max="${g.left}" value="0"> Dưới đáy</label><p id="where">Vị trí số 1 từ trên xuống</p>` +
          button('insert', 'Đặt bài', 'green')
        break
      case 'view': {
        const edit = !['see', 'see5', 'shared'].includes(p.k)
        if (!order.length) order = p.cards.map((_, j) => j)
        box =
          '<h2>' +
          (p.k === 'shared' ? 'Bài được chia sẻ' : title(p.k)) +
          '</h2><p>Từ trên xuống' +
          (edit ? ' · Dùng mũi tên để đổi thứ tự' : '') +
          '</p><div class="gallery">' +
          order
            .map(
              (j, l) =>
                `<div class="tile">${face(p.cards[j], m ? 59 : 102)}<small>${l + 1}. ${title(p.cards[j].k)}</small>${edit ? button('left', '‹', '', `data-i="${l}"`) + button('right', '›', '', `data-i="${l}"`) : ''}</div>`,
            )
            .join('') +
          '</div>' +
          button(
            'confirm',
            p.k === 'share' ? 'Chia sẻ thứ tự mới' : 'Xong',
            'green',
          )
        break
      }
    }
  }
  if (displayRev === g.rev && p.type === 'insert' && $('position')) return
  displayRev = g.rev
  $('actions').innerHTML =
    bar +
    (box
      ? `<div class="veil ${p.type === 'done' ? 'finished' : ''}"><article class="box">${box}</article></div>`
      : '')
}
function inspectCard(c) {
  if (!c || !cards[c.k]) return
  dialog(
    title(c.k),
    `<div class="detail">${face(c, m ? 196 : 248, true)}<p>${cards[c.k][1]}</p></div>`,
    'detail',
  )
}
function dialog(heading, body, id = 'dialog') {
  modal = id
  $('overlay').innerHTML =
    `<div class="veil"><article class="box">${button('close', '×', 'close')}<h2>${heading}</h2>${body}</article></div>`
}
function closeDialog() {
  modal = ''
  $('overlay').innerHTML = ''
}
function settings() {
  dialog(
    'Cài đặt',
    `<div class="settings"><label>Tên người chơi <input id="newName" maxlength="20" value="${esc(name)}"></label>
 <label>Âm lượng hiệu ứng <input id="volume" type="range" min="0" max="1" step=".05" value="${localStorage.volume ?? 0.8}"></label><label>Giảm chuyển động <input id="reduced" type="checkbox" ${localStorage.reduced === '1' ? 'checked' : ''}></label>
 <div class="btns">${button('guide', 'Luật chơi')}${button('save', 'Lưu', 'green')}${r ? button('leave', 'Rời phòng', 'red') : ''}</div></div>`,
    'settings',
  )
}
function changeName(s) {
  name = s.trim().slice(0, 20) || name
  localStorage.name = name
  send('name', { name })
  if ($('name')) $('name').value = name
}
function guide() {
  dialog(
    'Hướng dẫn chơi',
    `<div class="guide"><p>Mỗi người nhận 7 lá và 1 Defuse. Đến lượt, bạn có thể đánh nhiều hành động liên tiếp. Rút một lá để kết thúc lượt. Người sống sót cuối cùng thắng.</p><p>Chạm một lá để đọc tác dụng, chạm thêm để ghép bộ. Khi có Nope, chọn chặn hoặc bỏ qua. Bạn có 30 giây cho mỗi bước. Hết giờ, máy tự rút hoặc chọn thay bạn.</p><p>Chơi ngay ghép bạn vào phòng công khai. Tạo phòng để mời bạn bằng mã hoặc thêm người máy. Chủ phòng chọn bộ bài và bắt đầu khi khách đã sẵn sàng.</p>${guideCards(sets)}</div>`,
    'guide',
  )
  document.querySelector('.guide').addEventListener(
    'toggle',
    (event) => {
      if (event.target.open) event.target.scrollIntoView({ block: 'nearest' })
    },
    true,
  )
}
document.addEventListener('pointerdown', unlock, { passive: true })
document.addEventListener('pointerdown', hideTurnNotice, { passive: true })
document.addEventListener('input', (e) => {
  if (e.target.id === 'position')
    $('where').textContent =
      'Vị trí số ' + (+e.target.value + 1) + ' từ trên xuống'
})
document.addEventListener('change', (e) => {
  if (e.target.id === 'name') changeName(e.target.value)
  if (e.target.id === 'cap')
    send('config', { sets: r.sets, cap: +e.target.value })
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  if (e.target.id === 'speak') {
    if ($('message').value.trim()) send('chat', { text: $('message').value })
    $('message').value = ''
  }
  if (e.target.id === 'enter') send('join', { code: $('code').value })
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (modal === 'detail' || modal === 'leave') {
      closeDialog()
      return
    }
    closeDialog()
    if (g) {
      selected = []
      board?.selectCards([])
      actions()
    }
  }
  if (e.key === 'Enter' && e.target.id === 'name') e.target.blur()
})
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-op]')
  if (!b) return
  const { op, k } = b.dataset,
    i = +b.dataset.i
  sound('click')
  switch (op) {
    case 'join':
      dialog(
        'Vào phòng',
        '<form id="enter"><input id="code" required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" placeholder="Mã 4 chữ số"><button class="green">Vào phòng</button></form>',
      )
      $('code').focus()
      break
    case 'copy':
      try {
        await navigator.clipboard.writeText(r.code)
        toast('Đã sao chép mã ' + r.code)
      } catch {
        toast('Mã phòng ' + r.code)
      }
      break
    case 'guide':
      guide()
      break
    case 'guideGroup':
      $('guideGroup' + i).scrollIntoView({ block: 'start' })
      break
    case 'guideImage':
      changeGuideImage(b, i)
      break
    case 'close':
      closeDialog()
      break
    case 'mic':
      if (r) await mic()
      else toast('Vào phòng để trò chuyện bằng mic.')
      break
    case 'speaker':
      speaker()
      toast(silent() ? 'Đã tắt loa' : 'Đã bật loa')
      render()
      break
    case 'settings':
      settings()
      break
    case 'leave':
      if (!g || g.phase.type === 'done') {
        send('leave')
        break
      }
      dialog(
        'Rời phòng?',
        '<p>Bạn sẽ về trang chủ và không thể quay lại ván này.</p>' +
          '<div class="btns">' +
          button('close', 'Ở lại') +
          button('confirmLeave', 'Rời phòng', 'red') +
          '</div>',
        'leave',
      )
      $('overlay').querySelector('.btns button').focus()
      break
    case 'confirmLeave':
      send('leave')
      break
    case 'fullscreen':
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      } catch {
        toast('Trình duyệt chưa cho phép toàn màn hình. Bạn có thể nhấn F11.')
      }
      break
    case 'save':
      changeName($('newName').value)
      localStorage.volume = $('volume').value
      localStorage.reduced = +$('reduced').checked
      closeDialog()
      break
    case 'chatToggle':
      chatOpen = !chatOpen
      $('chat').classList.toggle('opened', chatOpen)
      break
    case 'set': {
      const s = r.sets.slice()
      s[i - 1] = !s[i - 1]
      send('config', { sets: s, cap: r.cap })
      break
    }
    case 'ready':
    case 'cancel':
      send('ready', { on: op === 'ready' })
      break
    case 'remove':
      send('remove', { value: i })
      break
    case 'draw':
      draw()
      break
    case 'play':
      act('play', { cards: selected })
      break
    case 'clear':
      selected = []
      board?.selectCards([])
      actions()
      break
    case 'nope':
    case 'pass':
      act(op)
      break
    case 'left':
    case 'right': {
      const j = i + (op === 'left' ? -1 : 1)
      if (j >= 0 && j < order.length) {
        ;[order[i], order[j]] = [order[j], order[i]]
        actions()
      }
      break
    }
    case 'confirm':
      act('choose', { cards: order })
      break
    case 'decline':
      act('choose', { value: 'decline' })
      break
    case 'insert':
      act('choose', { value: +$('position').value })
      break
    case 'ask':
    case 'value':
      act('choose', { value: op === 'ask' ? k : i })
      break
    case 'hand':
      dialog(
        'Bài của bạn',
        gallery(g.hand).replaceAll('data-op="preview"', 'data-op="pick"'),
      )
      break
    case 'pick':
      closeDialog()
      pick(i)
      break
    case 'preview':
      inspectCard({ k, set: +b.dataset.set, art: +b.dataset.art })
      break
    case 'enlarge':
      inspectCard(g.hand[selected[0]])
      break
    case 'info': {
      const p = g.seats[i]
      dialog(
        esc(r.players[i].name),
        '<p>' +
          p.count +
          ' lá' +
          (p.dead ? ' · Đã nổ' : '') +
          (p.blind ? ' · Mù bài' : '') +
          (p.tower ? ' · Kho còn ' + p.tower + ' lá' : '') +
          (p.bark ? ' · Barking Kitten' : '') +
          (p.take != null
            ? ' · Phải đưa bài cho ' + esc(r.players[p.take].name)
            : '') +
          '</p>' +
          gallery(p.marked),
      )
      break
    }
    default:
      send(op)
  }
})
let resizeFrame
function scheduleResize() {
  cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(resize)
}
window.addEventListener('resize', scheduleResize)
document.addEventListener('fullscreenchange', scheduleResize)
// Dragging a window to another monitor can change DPR without a resize.
function watchDensity() {
  const query = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
  query.addEventListener(
    'change',
    () => {
      scheduleResize()
      watchDensity()
    },
    { once: true },
  )
}
watchDensity()
resize()
connect()
