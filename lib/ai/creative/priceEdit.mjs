// Phase 10A: 분리된 가격 객체 하나만 같은 스타일의 새 가격으로 다시 만듭니다(경로 A).
// 경로 B(영역 수정)는 campaign.mjs의 editRegion을 쓰고 여기서는 지시문과 결과 검증만 맡습니다.
import sharp from "sharp"
import { createHash } from "node:crypto"
import { ensure, png } from "./transport.mjs"
import { uri } from "./campaign.mjs"
import {
  checkGhost,
  compareOutside,
  judgeText,
  readText,
  renderScene,
  sideBySide,
  size,
} from "./priceProof.mjs"

const amount = "[1-9]\\d{0,2}(?:,\\d{3}){1,2}|[1-9]\\d{0,6}"
// fal 편집 API가 받는 비율 중 가로로 긴 글자에 맞는 것
const ratios = ["1:1", "5:4", "4:3", "3:2", "16:9", "21:9", "4:1", "8:1"]

export function parsePrice(value) {
  const match = new RegExp("^(?:₩\\s*)?(" + amount + ")\\s*원?$").exec(
    String(value ?? "").trim(),
  )
  ensure(match, "새 가격을 숫자로 적어 주세요. 예: 8,500원")
  return Number(match[1].replaceAll(",", "")).toLocaleString("ko-KR") + "원"
}
// 직접 확인할 수 없는 복원 작업의 문구는 null입니다. 가격이 둘 이상이면 어느 것인지 추측하지 않습니다.
export function currentPrice(copy) {
  const prices = [
    ...String(copy || "").matchAll(
      new RegExp("(?<![\\d,])(" + amount + ")\\s*원", "g"),
    ),
  ]
  ensure(prices.length <= 1, "가격이 여러 개인 포스터는 아직 지원하지 않습니다.")
  return prices.length ? parsePrice(prices[0][1]) : null
}
export const priceIdentity = (base, price) =>
  JSON.stringify([
    base.parts?.find((part) => part.id === "price")?.src ?? "",
    price,
  ])

function target(base, value) {
  const part = base.parts?.find((item) => item.id === "price")
  ensure(part, "분리된 가격 객체가 없습니다.")
  const price = parsePrice(value)
  const previous = currentPrice(base.copy)
  ensure(price !== previous, "지금 가격과 같습니다.")
  return { part, price, previous }
}
// 브라우저에서는 위치와 상태만 받고 이미지는 서버에 있는 분리 원본을 씁니다.
export async function readScene(base, text) {
  let scene
  try {
    scene = JSON.parse(text)
  } catch {
    ensure(false, "캔버스 상태를 읽을 수 없습니다.")
  }
  ensure(
    Number.isSafeInteger(scene?.version) &&
      scene.version >= 0 &&
      Array.isArray(scene.parts) &&
      scene.parts.length <= 8 &&
      new Set(scene.parts.map((part) => part?.id)).size === scene.parts.length,
    "캔버스 상태를 읽을 수 없습니다.",
  )
  const within = (value, low, high) =>
    Number.isFinite(value) && value >= low && value <= high
  const parts = scene.parts.map((state) => {
    const part = base.parts.find((item) => item.id === state.id)
    ensure(
      part &&
        within(state.dx, -200, 200) &&
        within(state.dy, -200, 200) &&
        within(state.size, 10, 400) &&
        within(state.angle, -36000, 36000) &&
        within(state.opacity, 0, 1) &&
        typeof state.visible === "boolean",
      "캔버스 상태를 읽을 수 없습니다.",
    )
    const { dx, dy, size: percent, angle, opacity, visible } = state
    return { ...part, dx, dy, size: percent, angle, opacity, visible }
  })
  ensure(
    parts.some((part) => part.id === "price" && part.visible && part.opacity > 0),
    "가격 객체를 화면에 표시한 뒤 수정하세요.",
  )
  // 화면 밖에 있는지까지 승인 슬롯을 쓰기 전에 확인합니다.
  const before = await renderScene(parts, base.layerWidth, base.layerHeight)
  ensure(before.boxes.price, "가격 객체가 포스터 밖에 있습니다.")
  return { version: scene.version, parts, before }
}

const boxOf = (part, base) => {
  const [width, height] = size(png(part.src))
  return {
    x: Math.round(part.x * base.layerWidth),
    y: Math.round(part.y * base.layerHeight),
    width,
    height,
  }
}
const crop = (image, box) =>
  sharp(image)
    .extract({ left: box.x, top: box.y, width: box.width, height: box.height })
    .png()
    .toBuffer()

// 유료 호출 전에 무료로 실행합니다.
export async function inspectPrice(base, value) {
  const { part, price, previous } = target(base, value)
  const box = boxOf(part, base)
  const { width: w, height: h } = box
  ensure(w >= 24 && h >= 16, "가격 객체가 너무 작아 다시 만들 수 없습니다.")
  const { channels } = await sharp(png(part.src)).ensureAlpha().stats()
  ensure(
    channels[3].max >= 230,
    "가격 객체가 너무 흐려 다시 만들 수 없습니다.",
  )
  const hidden = (
    await renderScene(
      base.parts.filter((item) => item !== part),
      base.layerWidth,
      base.layerHeight,
    )
  ).image
  const original = await sharp(base.data)
    .resize(base.layerWidth, base.layerHeight, { fit: "fill" })
    .png()
    .toBuffer()
  const hiddenCrop = await crop(hidden, box)
  const ghost = await checkGhost(
    await crop(original, box),
    hiddenCrop,
    png(part.src),
  )
  // 영역 수정은 포스터 원본 좌표를 쓰므로 여유를 조금 두고 환산합니다.
  const [fw, fh] = size(base.data)
  const pad = Math.round(fw * 0.015)
  const x = Math.max(0, Math.floor(part.x * fw) - pad)
  const y = Math.max(0, Math.floor(part.y * fh) - pad)
  const region = {
    x,
    y,
    width: Math.min(fw, Math.ceil((part.x + part.w) * fw) + pad) - x,
    height: Math.min(fh, Math.ceil((part.y + part.h) * fh) + pad) - y,
  }
  return { price, previous, box, region, ghost, hidden, hiddenCrop }
}

// 투명 입력은 모델 쪽 처리 방식이 문서에 없어 글자와 대비되는 단색 위에 올려 보냅니다.
export async function priceInput(part) {
  const source = png(part.src)
  const [w, h] = size(source)
  const backing = await contrastFor(source)
  const width = Math.round(w + Math.max(w, h) * 0.2)
  const height = Math.round(h + Math.max(w, h) * 0.2)
  const value = (name) => name.split(":").reduce((a, b) => a / b)
  const ratio = ratios.reduce((best, name) =>
    Math.abs(Math.log(value(name) / (width / height))) <
    Math.abs(Math.log(value(best) / (width / height)))
      ? name
      : best,
  )
  const cw = Math.max(width, Math.round(height * value(ratio)))
  const ch = Math.max(height, Math.round(width / value(ratio)))
  const image = await sharp({
    create: { width: cw, height: ch, channels: 3, background: backing },
  })
    .composite([
      {
        input: source,
        left: Math.round((cw - w) / 2),
        top: Math.round((ch - h) / 2),
      },
    ])
    .png()
    .toBuffer()
  return { image, ratio }
}
async function meanColor(source) {
  const data = await sharp(source).toColourspace("srgb").ensureAlpha().raw().toBuffer()
  const sum = [0, 0, 0]
  let weight = 0
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]
    if (alpha < 200) continue
    for (let c = 0; c < 3; c++) sum[c] += data[i + c] * alpha
    weight += alpha
  }
  return weight ? sum.map((v) => v / weight) : [0, 0, 0]
}
async function contrastFor(source) {
  const [r, g, b] = await meanColor(source)
  return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? "#202020" : "#ffffff"
}

export const pricePrompt = (price, previous) =>
  [
    "Image 1 is one isolated Korean price lettering object cut from a finished poster, shown on a flat backing color.",
    "Redraw this same object so that it reads exactly " +
      JSON.stringify(price) +
      (previous ? " instead of " + JSON.stringify(previous) : "") +
      ". Digits in order: " +
      price.replace(/\D/g, "").split("").join(", ") +
      ". Keep the currency notation style.",
    "Match the original letterforms, stroke weight, colors, texture, outline, shadow, slant, baseline, spacing, overall proportions and any attached graphic. Keep the whole object visible with clear margins on every side.",
    "Output only this object on a fully transparent background. Do not draw the backing color, a checkerboard, a box, other words, extra digits, food or any other element.",
  ].join("\n")
export const regionInstruction = (price) =>
  "Replace only the price lettering so it reads exactly " +
  JSON.stringify(price) +
  ". Digits in order: " +
  price.replace(/\D/g, "").split("").join(", ") +
  ". Leave no trace of the previous digits and add no other text."

// 새 글자를 원래 상자 안에 맞춥니다. 상자가 같으므로 좌표·크기·회전 값은 바뀌지 않습니다.
export async function fitPrice(raw, part) {
  const source = png(part.src)
  const [boxWidth, boxHeight] = size(source)
  const { data, info } = await sharp(raw)
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const edgeX = Math.max(1, Math.round(width * 0.01))
  const edgeY = Math.max(1, Math.round(height * 0.01))
  let left = width,
    top = height,
    right = -1,
    bottom = -1,
    clear = 0,
    edge = 0,
    edgeFilled = 0
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % width,
      y = Math.floor(i / 4 / width)
    const onEdge =
      x < edgeX || y < edgeY || x >= width - edgeX || y >= height - edgeY
    if (onEdge) edge++
    if (data[i + 3] < 8) {
      data.fill(0, i, i + 4)
      clear++
      continue
    }
    if (onEdge) edgeFilled++
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  ensure(right >= 0, "새 가격 객체가 비어 있습니다.")
  ensure(clear / (width * height) >= 0.1, "새 가격 객체의 배경이 투명하지 않습니다.")
  ensure(edgeFilled / edge <= 0.02, "새 가격이 가장자리에서 잘렸거나 배경이 남았습니다.")
  const w = right - left + 1,
    h = bottom - top + 1
  const scale = Math.min(boxWidth / w, boxHeight / h)
  const fitted = {
    width: Math.min(boxWidth, Math.max(1, Math.round(w * scale))),
    height: Math.min(boxHeight, Math.max(1, Math.round(h * scale))),
  }
  ensure(
    fitted.height >= boxHeight * 0.5 && fitted.width >= boxWidth * 0.5,
    "새 가격의 비율이 원래 자리와 너무 다릅니다.",
  )
  const offset = {
    x: Math.round((boxWidth - fitted.width) / 2),
    y: Math.round((boxHeight - fitted.height) / 2),
  }
  const object = await sharp(data, { raw: info })
    .extract({ left, top, width: w, height: h })
    .resize(fitted.width, fitted.height, { fit: "fill" })
    .png()
    .toBuffer()
  const image = await sharp({
    create: { width: boxWidth, height: boxHeight, channels: 4, background: "#00000000" },
  })
    .composite([{ input: object, left: offset.x, top: offset.y }])
    .png()
    .toBuffer()
  const alpha = (await sharp(image).stats()).channels[3]
  ensure(alpha.max >= 200, "새 가격 글자가 너무 흐립니다.")
  const [a, b] = await Promise.all(
    [source, image].map((bytes) => sharp(bytes).ensureAlpha().raw().toBuffer()),
  )
  ensure(!a.equals(b), "가격 객체에 변화가 없습니다.")
  const [before, after] = await Promise.all([meanColor(source), meanColor(image)])
  const colorDistance = Math.hypot(...before.map((v, i) => v - after[i]))
  const warnings = []
  if (fitted.height < boxHeight * 0.85 || fitted.width < boxWidth * 0.85)
    warnings.push("자리에 맞추면서 글자 크기가 달라졌습니다.")
  if (scale > 1.3) warnings.push("확대한 결과라 흐릴 수 있습니다.")
  if (colorDistance > 70) warnings.push("원래 글자와 색이 다를 수 있습니다.")
  return { image, occupied: { ...offset, ...fitted }, colorDistance, warnings }
}

async function recognize(image, price, previous, save, ocr) {
  const backing = await contrastFor(image)
  const [w, h] = size(image)
  const pad = Math.round(Math.max(w, h) * 0.1)
  const input = await sharp(image)
    .flatten({ background: backing })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: backing })
    .png()
    .toBuffer()
  const path = save("ocr-input.png", input)
  return judgeText(await ocr(path), price, previous)
}

export async function regeneratePrice({
  io,
  base,
  scene,
  value,
  usage,
  save,
  cached,
  ocr = readText,
}) {
  const { part, price, previous } = target(base, value)
  const inspected = await inspectPrice(base, value)
  const { image, ratio } = await priceInput(part)
  const prompt = pricePrompt(price, previous)
  save("request.json", {
    route: "A",
    id: part.id,
    sceneVersion: scene.version,
    previous,
    price,
    ratio,
    prompt,
  })
  save("input.png", image)
  let raw = cached
  if (!raw) {
    raw = png(
      await io.image(prompt, uri(image), usage, {
        transparent: true,
        aspectRatio: ratio,
        thinkingLevel: "medium",
        timeoutMs: 240000,
      }),
    )
    save("model.png", raw)
  }
  const result = await fitPrice(raw, part)
  save("candidate.png", result.image)

  // 사용자가 보고 있는 배치 그대로 전후를 합성해 가격 자리 밖의 변화를 셉니다.
  const { layerWidth: width, layerHeight: height } = base
  const { before } = scene
  const after = await renderScene(
    scene.parts.map((item) =>
      item.id === part.id ? { ...item, src: uri(result.image) } : item,
    ),
    width,
    height,
  )
  const area = before.boxes[part.id]
  const difference = await compareOutside(before.image, after.image, area)
  const text = await recognize(result.image, price, previous, save, ocr)
  save("before.png", before.image)
  save("after.png", after.image)
  save("hidden.png", inspected.hidden)
  save("difference.png", difference.difference)
  save("comparison.png", await sideBySide([before.image, after.image, inspected.hidden]))
  save(
    "comparison-price.png",
    await sideBySide([await crop(before.image, area), await crop(after.image, area)], 300),
  )
  const report = {
    route: "A",
    label: "가격 객체 재생성",
    previous,
    price,
    area,
    originalBox: inspected.box,
    occupied: result.occupied,
    changedInside: difference.changedInside,
    changedOutside: difference.changedOutside,
    ghost: inspected.ghost,
    text,
    warnings: result.warnings,
    reused: !!cached,
  }
  save("report.json", report)
  save("scene.json", {
    version: scene.version,
    width,
    height,
    parts: scene.parts.map(({ src, ...state }) => ({
      ...state,
      sha256: createHash("sha256").update(src).digest("hex"),
    })),
    candidateSha256: createHash("sha256").update(uri(result.image)).digest("hex"),
  })
  ensure(difference.changedOutside === 0, "가격 자리 밖의 픽셀이 바뀌었습니다.")
  ensure(difference.changedInside > 0, "가격 객체에 변화가 없습니다.")
  return { candidate: uri(result.image), report }
}

// 경로 B의 최종 PNG를 원본과 다시 비교합니다.
export async function proveRegion({ base, edited, rect, price, save, cached, ocr = readText }) {
  const previous = currentPrice(base.copy)
  const difference = await compareOutside(base.data, edited, rect)
  const text = await recognize(await crop(edited, rect), price, previous, save, ocr)
  const report = {
    route: "B",
    label: "영역 수정",
    previous,
    price,
    area: rect,
    changedInside: difference.changedInside,
    changedOutside: difference.changedOutside,
    text,
    warnings: ["독립 객체가 아니라 포스터 이미지의 일부를 바꾼 결과입니다."],
    reused: !!cached,
  }
  save("before.png", base.data)
  save("after.png", edited)
  save("difference.png", difference.difference)
  save("comparison.png", await sideBySide([base.data, edited]))
  save("report.json", report)
  ensure(difference.changedOutside === 0, "선택 영역 밖의 픽셀이 바뀌었습니다.")
  return report
}
