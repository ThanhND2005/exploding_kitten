import * as Phaser from 'phaser'
import { cardURL, title } from './cards'
import { sound } from './media'
let scene, game, input
const speed = () =>
  localStorage.reduced === '1' ||
  matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 0
    : 1
function drawBack(scene) {
  const canvas = scene.textures.createCanvas('back', 440, 624),
    c = canvas.context
  c.scale(2, 2)
  c.lineJoin = 'round'
  for (const [m, color] of [
    [1, '#351615'],
    [6, '#ffedc9'],
    [13, '#872130'],
    [19, '#dd6d39'],
    [22, '#a9212c'],
  ]) {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(m, m, 220 - m * 2, 312 - m * 2, Math.max(9, 22 - m))
    c.fill()
  }
  c.textAlign = 'center'
  c.shadowColor = '#59141c'
  c.shadowOffsetY = 5
  c.font = '900 38px Kit, sans-serif'
  c.fillStyle = '#ffc741'
  c.fillText('EXPLODING', 110, 155, 167)
  c.font = '900 46px Kit, sans-serif'
  c.fillStyle = 'white'
  c.fillText('KITTENS', 110, 201, 166)
  c.fillStyle = '#ffa42a'
  c.beginPath()
  c.ellipse(110, 98, 35, 22, 0, 0, 7)
  c.fill()
  c.beginPath()
  c.moveTo(110, 97)
  c.lineTo(115, 63)
  c.lineTo(126, 78)
  c.lineTo(149, 64)
  c.lineTo(144, 102)
  c.fill()
  canvas.refresh()
}

// The CSS stage uses design coordinates. Give the backing store the actual
// number of display pixels, including browser zoom and high-density screens.
function pixelSize() {
  const { width, height } = document
    .getElementById('table')
    .getBoundingClientRect()
  const ratio = Math.min(
    window.devicePixelRatio || 1,
    Math.sqrt(10_000_000 / (width * height)),
    8192 / Math.max(width, height),
  )
  return [
    Math.max(1, Math.round(width * ratio)),
    Math.max(1, Math.round(height * ratio)),
  ]
}

// Compose each visible sprite once. Rotation, movement and stacking all use
// the same transparent, antialiased corners, including during the deal.
function faceTexture(scene, card) {
  const key = cardURL(card)
  if (scene.textures.exists(key)) return key
  const canvas = document.createElement('canvas')
  const width = (canvas.width = 400)
  const height = (canvas.height = 584)
  const ctx = canvas.getContext('2d')
  const dark = card.k === 'bomb' || card.k === 'implode'
  const paper = dark ? '#090909' : '#fff'
  function paint(image) {
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(2, 2, width - 4, height - 4, 38)
    ctx.clip()
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, width, height)
    if (image) {
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, width, height)
    }
    // Set the real card name in type so even tiny lettering on the sheet
    // remains legible in the fan. Keep the original icon and illustration.
    const name = title(card.k).toUpperCase()
    const headerBottom = dark
      ? card.k === 'implode'
        ? 108
        : 83
      : [105, 110, 96, 116][card.set]
    const left = [86, 91, 88, 91][card.set]
    const top = card.set === 3 ? 21 : 18
    ctx.fillStyle = paper
    ctx.fillRect(left, top, 383 - left, headerBottom - top)
    ctx.fillStyle = dark
      ? card.k === 'implode'
        ? '#73d6ff'
        : '#ffa735'
      : '#181314'
    ctx.textBaseline = 'middle'
    const center = (top + headerBottom) / 2
    const gap = Array.from(name.matchAll(/ /g), (match) => match.index).sort(
      (a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2),
    )[0]
    if (name.length > 13 && gap && !dark) {
      ctx.font = '900 36px Kit, sans-serif'
      ctx.fillText(name.slice(0, gap), left + 3, center - 17, 282)
      ctx.fillText(name.slice(gap + 1), left + 3, center + 18, 282)
    } else {
      ctx.font = '900 49px Kit, sans-serif'
      ctx.fillText(name, left + 3, center + 1, 282)
    }
    ctx.restore()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#40251d'
    ctx.stroke()
  }
  paint()
  scene.textures.addImage(key, canvas)
  const img = new Image()
  img.onload = () => paint(img)
  img.src = key
  return key
}
class Board extends Phaser.Scene {
  create() {
    drawBack(this)
    this.hand = []
    this.stacks = []
    scene = this
    this.show(true)
  }
  trimCache() {
    // Release old card surfaces in long games, but keep any that are still
    // participating in a deal, discard or other animation.
    const keys = this.textures
      .getTextureKeys()
      .filter((k) => k.startsWith('/art/cards/'))
    if (keys.length < 32) return
    const visible = new Set(this.children.list.map((o) => o.texture?.key))
    for (const key of keys) if (!visible.has(key)) this.textures.remove(key)
  }
  card(c, x, y, w, h) {
    return this.add
      .image(x, y, c ? faceTexture(this, c) : 'back')
      .setDisplaySize(w, h)
  }
  animate(o, props, time = 270, delay = 0, onComplete) {
    this.tweens.add({
      targets: o,
      ...props,
      ease: 'Cubic.easeOut',
      duration: Math.max(1, time * speed()),
      delay: delay * speed(),
      onComplete,
    })
  }
  show(first = false) {
    if (!input) return
    const { r, m, w, h, positions, pick, draw, history } = input,
      g = r.game,
      prev = this.prev
    if (!g) return
    const deal =
      first || this.code !== r.code || (g.rev === 1 && prev?.rev !== 1)
    this.code = r.code
    const fresh = prev?.rev !== g.rev || deal
    if (fresh) this.trimCache()
    const extraX = m ? 0 : w - 1344
    const extraY = m ? 0 : h - 756
    const resized = this.w !== w || this.h !== h
    const [px, py] = pixelSize()
    if (this.scale.width !== px || this.scale.height !== py)
      this.scale.resize(px, py)
    else this.scale.refresh()
    this.cameras.main
      .setOrigin(0, 0)
      .setSize(px, py)
      .setZoom(px / w, py / h)
    this.game.renderer.gameContext.imageSmoothingQuality = 'high'
    const x = m ? 148 : 390 + extraX / 2,
      y = m ? h * 0.445 : 444 + extraY * 0.56,
      dx = m ? 264 : 577 + extraX / 2
    const pw = m ? 65 : 105,
      ph = m ? 88 : 129
    if (fresh || resized) {
      this.w = w
      this.h = h
      this.stacks.forEach((o) => o.destroy())
      this.stacks = []
      for (let i = 3; i >= 0; i--) {
        if (g.left) {
          const top =
            g.imploding === 0 ? { set: 1, art: 0, k: 'implode' } : null
          const o = this.card(top, x, y + i * (m ? 2 : 4), pw, ph)
            .setAngle(9)
            .setDepth(2)
          if (!i)
            o.setInteractive({ useHandCursor: true }).on('pointerdown', draw)
          else o.setTint(0xc39b81)
          this.stacks.push(o)
        }
        if (g.discard.length > i) {
          const o = this.card(g.discard.at(-1 - i), dx, y, pw, ph)
            .setAngle([6, -10, 16, -18][i])
            .setDepth(2)
          if (!i)
            o.setInteractive({ useHandCursor: true }).on('pointerdown', history)
          this.stacks.push(o)
        }
      }
    }
    const count = g.hand.length,
      cw = m ? 84 : 126,
      ch = cw * 1.46,
      spread = Math.min(
        cw * 0.77,
        (m ? 315 : 405 + extraX) / Math.max(1, count - 1),
      )
    const old = deal ? [] : this.hand.slice()
    if (deal) this.hand.forEach((o) => o.destroy())
    this.hand = g.hand.map((c, i) => {
      const key = c ? c.set + '-' + c.art : 'blind',
        ix = old.findIndex((o) => o.uid === key)
      const offset = i - (count - 1) / 2,
        t = offset / Math.max(2, count / 2),
        cx = (m ? 210 : 483 + extraX / 2) + offset * spread,
        cy =
          (m ? h - 82 : h - 51 - Math.min(56, extraY * 0.27)) +
          t * t * (m ? 13 : 22)
      const o = ix < 0 ? this.card(c, x, y, cw, ch) : old.splice(ix, 1)[0]
      if (ix < 0) {
        o.uid = key
        o.setInteractive({ useHandCursor: true }).on('pointerdown', () =>
          pick(o.slot),
        )
        o.on('pointerover', () => {
          if (!input?.m) {
            o.setDepth(90)
            this.move(o, -28)
          }
        }).on('pointerout', () => {
          o.setDepth(10 + o.slot)
          this.move(o, 0)
        })
      }
      o.slot = i
      o.setDisplaySize(cw, ch)
      o.setDepth(10 + i)
      o.pos = { x: cx, y: cy, angle: t * 15 }
      if (c?.marked) o.setTint(0xffcd8a)
      else o.clearTint()
      if (deal) {
        o.setAlpha(0)
        this.time.delayedCall(i * 80 * speed(), () => {
          if (o.active) sound('deal')
        })
      }
      if (resized && !deal) {
        this.tweens.killTweensOf(o)
        o.setPosition(cx, cy - (input.selected.includes(i) ? (m ? 24 : 46) : 0))
        o.setAngle(o.pos.angle).setAlpha(1)
      } else this.move(o, 0, deal ? i * 80 : 0)
      return o
    })
    old.forEach((o) => {
      this.tweens.killTweensOf(o)
      o.disableInteractive()
      this.animate(
        o,
        {
          x: dx,
          y,
          angle: -15,
          alpha: 0,
          scaleX: o.scaleX * 0.6,
          scaleY: o.scaleY * 0.6,
        },
        330,
        0,
        () => o.destroy(),
      )
    })
    if (deal) {
      positions.forEach(([a, b], i) => {
        if (i !== r.me)
          for (let j = 0; j < Math.min(8, g.seats[i].count); j++) {
            const o = this.card(null, x, y, pw * 0.65, ph * 0.65)
              .setDepth(6)
              .setAlpha(0)
            this.animate(
              o,
              { x: a, y: b, angle: 180, alpha: 1 },
              290,
              j * 80 + i * 14,
              () => o.destroy(),
            )
          }
      })
    } else if (fresh) {
      for (const [i, k] of g.events) {
        const [a, b] = positions[i]
        if (k === 'dead') {
          this.boom(a, b, m)
          sound('boom')
        } else if (k === 'draw' || k === 'bottomDraw' || k === 'steal') {
          sound('deal')
          if (i !== r.me) {
            const o = this.card(null, x, y, pw, ph).setDepth(5)
            this.animate(o, { x: a, y: b, angle: 46, alpha: 0.1 }, 350, 0, () =>
              o.destroy(),
            )
          }
        } else if (k === 'shuffle' || k === 'catomic' || k === 'garbage') {
          for (let j = 0; j < (speed() ? 6 : 0); j++) {
            const o = this.card(null, x, y, pw, ph).setDepth(4)
            this.tweens.add({
              targets: o,
              x: x + (j % 2 ? -1 : 1) * pw * 0.6,
              angle: 30 * (j % 2 ? -1 : 1),
              duration: 135,
              delay: j * 45,
              yoyo: true,
              onStart: () => sound('deal'),
              onComplete: () => o.destroy(),
            })
          }
        } else if (!['targeted', 'intercept', 'bombs'].includes(k)) {
          sound(['nope', 'yup', 'danger', 'bark'].includes(k) ? 'cat' : 'play')
          if (i !== r.me && g.discard.length) {
            const o = this.card(g.discard.at(-1), a, b, pw, ph).setDepth(5)
            this.animate(o, { x: dx, y, angle: 365 }, 380, 0, () => o.destroy())
          }
        }
      }
    }
    this.prev = g
  }
  move(o, hover, delay = 0) {
    this.tweens.killTweensOf(o)
    const up = input?.selected.includes(o.slot)
    this.animate(
      o,
      { ...o.pos, alpha: 1, y: o.pos.y + (up ? (input.m ? -24 : -46) : hover) },
      delay ? 400 : 210,
      delay,
    )
  }
  boom(x, y, m) {
    if (!speed()) return
    this.cameras.main.shake(280, 0.006)
    for (let j = 0; j < 38; j++) {
      const a = Math.random() * Math.PI * 2,
        d = (m ? 60 : 125) * (0.45 + Math.random()),
        rad = (m ? 13 : 27) * (0.35 + Math.random())
      const o = this.add
        .circle(x, y, rad, [0xb42a12, 0xf86b13, 0xffac1e, 0xffeea3][j % 4])
        .setDepth(150)
      this.animate(
        o,
        {
          x: x + Math.cos(a) * d,
          y: y + Math.sin(a) * d - 24,
          scale: 0,
          alpha: 0,
        },
        450 + Math.random() * 420,
        j * 4,
        () => o.destroy(),
      )
    }
  }
}
export function showBoard(data) {
  input = data
  if (!data) {
    scene = null
    game?.destroy(true)
    game = null
    return
  }
  if (!game) {
    const [width, height] = pixelSize()
    game = new Phaser.Game({
      parent: 'table',
      type: Phaser.CANVAS,
      width,
      height,
      transparent: true,
      scene: Board,
      // DOM controls overlap the hand, so only the canvas should pick cards.
      input: { windowEvents: false },
      audio: { noAudio: true },
      banner: false,
      render: { antialias: true },
      fps: { target: 60 },
    })
  } else scene?.show()
}
export function selectCards(ids) {
  if (input) input.selected = ids
  scene?.hand.forEach((o) => scene.move(o, 0))
}
export function resizeBoard() {
  scene?.scale.refresh()
}
