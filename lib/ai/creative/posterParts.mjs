import sharp from "sharp"
import { ensure, png } from "./transport.mjs"
import { uri } from "./campaign.mjs"
import { layerDescriptions, inspectLayers } from "./layeredArt.mjs"

export function posterParts(copy, logo) {
  const rows = [
    ...layerDescriptions,
    {
      id: "title",
      name: "상품명",
      description:
        "Original Korean headline lettering and related copy, exact contours, transparent elsewhere. Exclude price.",
    },
  ]
  if (/\d\s*원|₩/.test(copy))
    rows.push({
      id: "price",
      name: "가격",
      description:
        "Exact price lettering with currency and associated graphics, transparent elsewhere.",
    })
  if (logo)
    rows.push({
      id: "logo",
      name: "로고",
      description: "Original uploaded brand mark only on transparency.",
    })
  return rows.map((row, i) => ({
    ...row,
    description:
      "Layer " + i + ": " + row.description.replace(/^Layer \d: /, ""),
  }))
}

// Accept a cyclic shift only when the final image is the sole opaque layer.
// Validate raw registration first and again after suppressing stray alpha noise.
export async function registerPoster(original, buffers, diagnostics) {
  const first = {}
  try {
    await inspectLayers(original, buffers, first)
  } catch (error) {
    const opaque = first.alpha?.filter((a) => a.solid === a.pixels)
    if (
      !first.possibleOrderMismatch ||
      opaque?.length !== 1 ||
      opaque[0].index !== buffers.length - 1
    )
      throw error
    buffers.unshift(buffers.pop())
    diagnostics.backgroundFrom = opaque[0].index
    await inspectLayers(original, buffers, {})
  }
  for (let i = 1; i < buffers.length; i++) {
    const { data, info } = await sharp(buffers[i])
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    for (let k = 3; k < data.length; k += 4)
      if (data[k] < 8) data.fill(0, k - 3, k + 1)
    buffers[i] = await sharp(data, { raw: info }).png().toBuffer()
  }
  return inspectLayers(original, buffers, diagnostics)
}

export async function separatePoster(io, base, usage, save, cached) {
  const original = uri(base.data)
  const parts = posterParts(base.copy, base.logo)
  let layers, metrics
  if (cached) {
    usage.layerDiagnostics = {}
    metrics = await registerPoster(base.data, cached, usage.layerDiagnostics)
    layers = parts.map((p, i) => ({ ...p, image: uri(cached[i]) }))
  } else {
    const result = await io.separate(
      original,
      base.source || original,
      usage,
      parts,
      (bytes, i) => save(parts[i].id + ".png", bytes),
      registerPoster,
    )
    ;({ layers, metrics } = result)
  }
  base.layerWidth = metrics.width
  base.layerHeight = metrics.height
  const visible = []
  const inputs = []
  for (const [i, layer] of layers.entries()) {
    const bounds = usage.layerDiagnostics.alpha[i].visibleBounds
    if (!bounds) continue
    const bytes = png(layer.image)
    save("registered-" + layer.id + ".png", bytes)
    ensure(
      !inputs.some(({ input }) => input.equals(bytes)),
      "중복 객체가 있어 원본을 유지합니다.",
    )
    inputs.push({ input: bytes })
    const [left, top, right, bottom] = bounds
    const width = right - left + 1,
      height = bottom - top + 1
    const crop = await sharp(bytes)
      .extract({ left, top, width, height })
      .png()
      .toBuffer()
    visible.push({
      id: layer.id,
      name: layer.name,
      src: uri(crop),
      x: left / metrics.width,
      y: top / metrics.height,
      w: width / metrics.width,
      h: height / metrics.height,
      opacity: 1,
      visible: true,
      angle: 0,
      size: 100,
      dx: 0,
      dy: 0,
    })
  }
  const composite = await sharp(inputs[0].input)
    .composite(inputs.slice(1))
    .png()
    .toBuffer()
  save("composite.png", composite)
  save("metrics.json", metrics)
  return visible
}

export async function regenerate(io, base, part, instruction, usage, save) {
  ensure(
    part && part.id !== "logo" && part.id !== "product",
    "상품과 로고는 원본을 보호합니다.",
  )
  const prompt =
    "Recreate ONLY the " +
    part.name +
    " from image 1 in its exact full-canvas registration. Image 2 is style context only. Keep scale, location and other literal content. No new product facts. " +
    (part.id === "background"
      ? "Return only opaque clean restored background."
      : "Transparent outside this isolated object.") +
    " Requested change: " +
    instruction
  save("request.json", { id: part.id, prompt })
  const source = png(part.src)
  const input = await sharp(source)
    .extend({
      left: Math.round(part.x * base.layerWidth),
      top: Math.round(part.y * base.layerHeight),
      right:
        base.layerWidth -
        Math.round(part.x * base.layerWidth) -
        source.readUInt32BE(16),
      bottom:
        base.layerHeight -
        Math.round(part.y * base.layerHeight) -
        source.readUInt32BE(20),
      background: "#00000000",
    })
    .png()
    .toBuffer()
  const raw = png(
    await io.image(prompt, uri(input), usage, {
      fullCanvas: true,
      transparent: part.id !== "background",
      referencePhotos: [uri(base.data)],
    }),
  )
  save("model.png", raw)
  const aligned = await sharp(raw)
    .resize(base.layerWidth, base.layerHeight, { fit: "fill" })
    .ensureAlpha()
    .png()
    .toBuffer()
  const bounds = {
    left: Math.round(part.x * base.layerWidth),
    top: Math.round(part.y * base.layerHeight),
    width: source.readUInt32BE(16),
    height: source.readUInt32BE(20),
  }
  const cropped = await sharp(aligned).extract(bounds).png().toBuffer()
  const alpha = (await sharp(cropped).ensureAlpha().stats()).channels[3]
  ensure(
    alpha.max > 0 &&
      (part.id === "background" ? alpha.min === 255 : alpha.min === 0),
    "투명도 검증 실패",
  )
  const before = await sharp(source).ensureAlpha().raw().toBuffer()
  const after = await sharp(cropped).ensureAlpha().raw().toBuffer()
  ensure(!before.equals(after), "변경 없음")
  save("candidate.png", cropped)
  return uri(cropped)
}
