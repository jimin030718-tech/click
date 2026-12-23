import test from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import {
  createMaskPreview,
  createRectMask,
  mergeMaskedEdit,
} from "./maskedEdit.mjs"

const dataUri = (buffer) => "data:image/png;base64," + buffer.toString("base64")

async function solid(color, width = 3, height = 2) {
  return sharp({
    create: { width, height, channels: 4, background: color },
  })
    .png()
    .toBuffer()
}

test("masked composition preserves decoded pixels outside the edit mask", async () => {
  const original = await solid({ r: 220, g: 10, b: 10, alpha: 1 })
  const generated = await solid({ r: 10, g: 10, b: 220, alpha: 1 })
  const maskPixels = Buffer.from([
    255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255,
    0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255,
  ])
  const mask = await sharp(maskPixels, {
    raw: { width: 3, height: 2, channels: 4 },
  })
    .png()
    .toBuffer()

  const result = await mergeMaskedEdit(
    dataUri(original),
    dataUri(generated),
    dataUri(mask),
  )
  const [before, after] = await Promise.all(
    [original, result.edited].map((buffer) =>
      sharp(buffer).ensureAlpha().raw().toBuffer(),
    ),
  )

  assert.equal(result.validation.editablePixelCount, 1)
  assert.equal(result.validation.changedOutsideMaskPixelCount, 0)
  assert.equal(result.validation.outsidePixelsPreserved, true)
  assert.deepEqual(after.subarray(0, 4), Buffer.from([10, 10, 220, 255]))
  assert.deepEqual(after.subarray(4, 8), before.subarray(4, 8))
})

test("masked composition rejects different image dimensions", async () => {
  const original = await solid({ r: 1, g: 2, b: 3, alpha: 1 })
  const generated = await solid({ r: 4, g: 5, b: 6, alpha: 1 }, 2, 2)
  const mask = await solid({ r: 255, g: 255, b: 255, alpha: 1 })

  await assert.rejects(
    mergeMaskedEdit(dataUri(original), dataUri(generated), dataUri(mask)),
    /크기가 원본과 다릅니다/,
  )
})

test("masked composition supports approved 2K poster dimensions", async () => {
  const width = 1752
  const height = 2336
  const original = await solid(
    { r: 220, g: 10, b: 10, alpha: 1 },
    width,
    height,
  )
  const generated = await solid(
    { r: 10, g: 10, b: 220, alpha: 1 },
    width,
    height,
  )
  const mask = await createRectMask(width, height, {
    x: 10,
    y: 10,
    width: 20,
    height: 20,
  })

  const result = await mergeMaskedEdit(
    dataUri(original),
    dataUri(generated),
    dataUri(mask),
  )

  assert.equal(result.validation.width, width)
  assert.equal(result.validation.height, height)
  assert.equal(result.validation.changedOutsideMaskPixelCount, 0)
  assert.equal(result.validation.outsidePixelsPreserved, true)
})

test("rectangular masks are opaque black and white and cannot exceed bounds", async () => {
  const original = await solid({ r: 220, g: 10, b: 10, alpha: 1 })
  const mask = await createRectMask(3, 2, {
    x: 1,
    y: 0,
    width: 1,
    height: 1,
  })
  const preview = await createMaskPreview(dataUri(original), dataUri(mask))
  const pixels = await sharp(mask).ensureAlpha().raw().toBuffer()
  const previewPixels = await sharp(preview).ensureAlpha().raw().toBuffer()

  assert.deepEqual(pixels.subarray(0, 4), Buffer.from([0, 0, 0, 255]))
  assert.deepEqual(pixels.subarray(4, 8), Buffer.from([255, 255, 255, 255]))
  assert.notDeepEqual(previewPixels.subarray(4, 8), Buffer.from([220, 10, 10, 255]))
  await assert.rejects(
    createRectMask(3, 2, { x: 2, y: 1, width: 2, height: 1 }),
    /이미지 경계를 벗어났습니다/,
  )
})
