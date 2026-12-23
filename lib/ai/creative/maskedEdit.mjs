import sharp from "sharp"
import { checkMask, ensure, png } from "./transport.mjs"

const dimensions = (buffer) => [
  buffer.readUInt32BE(16),
  buffer.readUInt32BE(20),
]

export async function createRectMask(width, height, rectangle) {
  ensure(
    Number.isInteger(width) &&
      Number.isInteger(height) &&
      width > 0 &&
      height > 0 &&
      width <= 2400 &&
      height <= 2400 &&
      width * height <= 6000000,
    "마스크 크기 오류",
  )
  ensure(
    rectangle &&
      Number.isInteger(rectangle.x) &&
      Number.isInteger(rectangle.y) &&
      Number.isInteger(rectangle.width) &&
      Number.isInteger(rectangle.height) &&
      rectangle.x >= 0 &&
      rectangle.y >= 0 &&
      rectangle.width > 0 &&
      rectangle.height > 0 &&
      rectangle.x + rectangle.width <= width &&
      rectangle.y + rectangle.height <= height,
    "마스크 편집 영역이 이미지 경계를 벗어났습니다.",
  )

  const black = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
  const white = await sharp({
    create: {
      width: rectangle.width,
      height: rectangle.height,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
  return sharp(black)
    .composite([
      { input: white, left: rectangle.x, top: rectangle.y },
    ])
    .png()
    .toBuffer()
}

export async function createMaskPreview(originalData, maskData) {
  const original = png(originalData)
  const mask = png(maskData)
  const [width, height] = dimensions(original)
  ensure(
    dimensions(mask)[0] === width && dimensions(mask)[1] === height,
    "마스크 크기가 원본과 다릅니다.",
  )
  await checkMask(originalData, maskData)

  const maskPixels = await sharp(mask)
    .ensureAlpha()
    .raw()
    .toBuffer()
  for (let offset = 0; offset < maskPixels.length; offset += 4) {
    const editable = maskPixels[offset] === 255
    maskPixels[offset] = 255
    maskPixels[offset + 1] = 0
    maskPixels[offset + 2] = 0
    maskPixels[offset + 3] = editable ? 96 : 0
  }
  const overlay = await sharp(maskPixels, {
    raw: { width, height, channels: 4 },
  })
    .png()
    .toBuffer()
  return sharp(original).composite([{ input: overlay }]).png().toBuffer()
}

export async function mergeMaskedEdit(originalData, generatedData, maskData) {
  const original = png(originalData)
  const generated = png(generatedData)
  const mask = png(maskData)
  const [width, height] = dimensions(original)

  ensure(
    dimensions(generated)[0] === width &&
      dimensions(generated)[1] === height,
    "수정 결과 크기가 원본과 다릅니다.",
  )
  ensure(
    dimensions(mask)[0] === width && dimensions(mask)[1] === height,
    "마스크 크기가 원본과 다릅니다.",
  )
  await checkMask(originalData, maskData)

  const [basePixels, generatedPixels, maskPixels] = await Promise.all(
    [original, generated, mask].map((buffer) =>
      sharp(buffer, { limitInputPixels: 6000000 })
        .ensureAlpha()
        .raw()
        .toBuffer(),
    ),
  )
  const editedPixels = Buffer.from(basePixels)
  const differencePixels = Buffer.alloc(basePixels.length, 255)
  let editablePixelCount = 0
  let changedInsideMaskPixelCount = 0
  let changedOutsideMaskPixelCount = 0

  for (let offset = 0; offset < basePixels.length; offset += 4) {
    const editable = maskPixels[offset] === 255
    let changed = false
    for (let channel = 0; channel < 4; channel++) {
      const before = basePixels[offset + channel]
      const after = generatedPixels[offset + channel]
      const next = editable ? after : before
      if (before !== next) changed = true
      editedPixels[offset + channel] = next
      differencePixels[offset + channel] =
        channel === 3 ? 255 : Math.abs(before - next)
    }

    if (editable) {
      editablePixelCount++
      if (changed) changedInsideMaskPixelCount++
    } else if (changed) {
      changedOutsideMaskPixelCount++
    }
  }

  ensure(
    editablePixelCount > 0 && editablePixelCount < width * height,
    "편집 마스크 영역을 확인하세요.",
  )
  ensure(
    changedOutsideMaskPixelCount === 0,
    "마스크 외부 픽셀 보존 검증 실패",
  )

  const edited = await sharp(editedPixels, {
    raw: { width, height, channels: 4 },
  })
    .png()
    .toBuffer()
  const difference = await sharp(differencePixels, {
    raw: { width, height, channels: 4 },
  })
    .png()
    .toBuffer()

  return {
    edited,
    difference,
    validation: {
      width,
      height,
      editablePixelCount,
      changedInsideMaskPixelCount,
      changedOutsideMaskPixelCount,
      outsidePixelsPreserved: changedOutsideMaskPixelCount === 0,
      method: "decoded RGBA pixel copy from original outside binary edit mask",
    },
  }
}
