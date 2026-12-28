import sharp from 'sharp'
import { mkdir, copyFile, stat } from 'node:fs/promises'
import { frame, cardURL } from './web/cards.js'
await mkdir('public/art/cards', { recursive: true })
for (const [name, file] of Object.entries({
  home: 'trang chủ_pc',
  lobby: 'phòng chờ_pc',
  match: 'phòng đấu_pc',
})) {
  const input = file + '.png',
    out = 'public/art/' + name + '.webp'
  if (
    (await stat(out).catch(() => null))?.mtimeMs > (await stat(input)).mtimeMs
  )
    continue
  await sharp(input).webp({ quality: 90, effort: 4 }).toFile(out)
}
await copyFile('giao diện.webp', 'public/art/mobile.webp')

// Pack native-resolution sprites separately so a hand only downloads its own
// illustrations. Never resize or re-compress the source with a lossy codec.
const packs = [
  ['Basic', 56],
  ['Imploding Kittens', 20],
  ['Streaking Kittens', 15],
  ['Barking Kittens', 20],
]
const buildTime = Math.max(
  ...(await Promise.all(
    ['art.mjs', 'web/cards.js'].map(async (f) => (await stat(f)).mtimeMs),
  )),
)
for (const [set, [file, count]] of packs.entries()) {
  const input = file + '.png'
  const stamp = Math.max(buildTime, (await stat(input)).mtimeMs)
  let sheet
  for (let art = 0; art < count; art++) {
    const output = 'public' + cardURL({ set, art })
    if ((await stat(output).catch(() => null))?.mtimeMs >= stamp) continue
    sheet ??= await sharp(input)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const [left, top, width, height] = frame({ set, art })
    await sharp(sheet.data, { raw: sheet.info })
      .extract({ left, top, width, height })
      .webp({ lossless: true, effort: 4 })
      .toFile(output)
  }
}
