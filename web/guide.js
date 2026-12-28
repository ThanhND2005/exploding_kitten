import { cards, cardURL, title } from './cards'

// Each pack uses the same card order and copy counts as SETS in src/game.rs.
const packs = [
  {
    bomb: 4,
    defuse: 6,
    attack: 4,
    skip: 4,
    favor: 4,
    shuffle: 4,
    see: 5,
    nope: 5,
    taco: 4,
    potato: 4,
    melon: 4,
    beard: 4,
    rainbow: 4,
  },
  { implode: 1, target: 3, feral: 4, alter: 4, reverse: 4, bottom: 4 },
  {
    streak: 1,
    bomb: 1,
    catomic: 1,
    see5: 1,
    alter5: 1,
    super: 1,
    garbage: 1,
    curse: 2,
    mark: 3,
    swap: 3,
  },
  {
    bark: 2,
    tower: 1,
    super: 1,
    now: 2,
    share: 2,
    bury: 2,
    potluck: 2,
    personal: 4,
    take: 4,
  },
]
const examples = {
  pair: ['taco', 'taco'],
  trio: ['melon', 'melon', 'melon'],
  five: ['taco', 'potato', 'melon', 'beard', 'rainbow'],
}
const decks = packs.map((pack, set) => {
  let art = 0
  return Object.entries(pack).map(([k, count]) => ({
    k,
    images: Array.from({ length: count }, () => cardURL({ set, art: art++ })),
  }))
})

function row(k, preview, viewer = '') {
  const tag = viewer ? 'details' : 'section'
  const heading = viewer ? 'summary' : 'div'
  return `<${tag} class="guideRow">
    <${heading} class="guideInfo">
      <span class="guideArt">${preview}</span>
      <span><strong>${title(k)}</strong>${cards[k][1]}</span>
    </${heading}>${viewer}</${tag}>`
}

function cardRow({ k, images }, index, set) {
  const controls =
    images.length > 1
      ? `<div class="guideControls">
        <button type="button" data-op="guideImage" data-i="-1" aria-label="Ảnh trước">‹</button>
        <span aria-live="polite">1 / ${images.length}</span>
        <button type="button" data-op="guideImage" data-i="1" aria-label="Ảnh sau">›</button>
      </div>`
      : ''
  return row(
    k,
    `<img loading="lazy" class="face" src="${images[0]}" alt="">`,
    `<div class="guideViewer" data-set="${set}" data-card="${index}" data-index="0">
      <img loading="lazy" class="face" src="${images[0]}" alt="${title(k)}">${controls}
    </div>`,
  )
}

export function changeGuideImage(button, step) {
  const viewer = button.closest('.guideViewer')
  const { set, card, index } = viewer.dataset
  const { images } = decks[set][card]
  const next = (+index + step + images.length) % images.length
  viewer.dataset.index = next
  viewer.querySelector('img').src = images[next]
  viewer.querySelector('span').textContent = `${next + 1} / ${images.length}`
}

export function guideCards(sets) {
  const groups = decks.map((deck, set) =>
    deck.map((card, index) => cardRow(card, index, set)).join(''),
  )
  groups.push(
    Object.entries(examples)
      .map(([k, names]) => {
        const preview = names
          .map((name, i) => {
            const { images } = decks[0].find((card) => card.k === name)
            const offset = i - (names.length - 1) / 2
            return `<img loading="lazy" class="face" style="--offset:${offset}" src="${images[names.length === 5 ? 0 : i]}" alt="${title(name)}">`
          })
          .join('')
        return row(k, preview)
      })
      .join(''),
  )
  const names = [...sets, 'Ghép bộ']
  return `<nav aria-label="Tra cứu bài">${[
    'Cơ bản',
    'Imploding',
    'Streaking',
    'Barking',
    'Ghép bộ',
  ]
    .map(
      (name, i) =>
        `<button data-op="guideGroup" data-i="${i}">${name}</button>`,
    )
    .join('')}</nav>
    <p class="guideHint">Chạm vào lá bài để xem ảnh lớn.</p>
    ${groups.map((body, i) => `<h3 id="guideGroup${i}">${names[i]}</h3>${body}`).join('')}`
}
