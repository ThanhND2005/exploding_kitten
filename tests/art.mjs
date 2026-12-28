import assert from 'node:assert/strict'
import sharp from 'sharp'
import { frame, cardURL } from '../web/cards.js'

const packs = [
  ['Basic', 56],
  ['Imploding Kittens', 20],
  ['Streaking Kittens', 15],
  ['Barking Kittens', 20],
]
for (const [set, [file, count]] of packs.entries()) {
  const { data, info } = await sharp(file + '.png')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  for (let art = 0; art < count; art++) {
    const [x, y, width, height] = frame({ set, art })
    const { data: face, info: dimensions } = await sharp(
      'public' + cardURL({ set, art }),
    )
      .raw()
      .toBuffer({ resolveWithObject: true })
    assert.equal(dimensions.width, width)
    assert.equal(dimensions.height, height)
    const stride = width * info.channels
    for (let row = 0; row < height; row++) {
      const pos = ((row + y) * info.width + x) * info.channels
      assert(
        data
          .subarray(pos, pos + stride)
          .equals(face.subarray(row * stride, (row + 1) * stride)),
        file + ' #' + art + ' differs from source',
      )
    }
  }
  console.log(file, count, 'lossless frames verified')
}
