// 글자 객체 수정의 검증 도구. 모델 응답을 믿지 않고 실제 합성 PNG를 다시 읽어 계산합니다.
import sharp from "sharp"
import { spawn } from "node:child_process"
import { join } from "node:path"
import { ensure, png } from "./transport.mjs"

export const size = (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
const pixels = (bytes) =>
  sharp(bytes, { limitInputPixels: 20_000_000 })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer()

// 캔버스와 같은 규칙(중심 기준 이동·크기·회전)으로 객체 하나를 놓고 화면 안 픽셀만 돌려줍니다.
export async function placePart(part, width, height) {
  if (!part.visible) return null
  const source = png(part.src)
  const [sw, sh] = size(source)
  const scale = part.size / 100
  let image = sharp(source).toColourspace("srgb").ensureAlpha()
  if (scale !== 1)
    image = sharp(
      await image
        .resize(
          Math.max(1, Math.round(sw * scale)),
          Math.max(1, Math.round(sh * scale)),
          { fit: "fill" },
        )
        .png()
        .toBuffer(),
    )
  if (part.angle % 360) image = image.rotate(part.angle, { background: "#00000000" })
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true })
  if (part.tint) {
    const color = Buffer.from(part.tint.slice(1), "hex")
    for (let i = 0; i < data.length; i += 4) {
      data[i] = color[0]
      data[i + 1] = color[1]
      data[i + 2] = color[2]
    }
  }
  if (part.opacity < 1)
    for (let i = 3; i < data.length; i += 4)
      data[i] = Math.round(data[i] * part.opacity)
  const x = Math.round((part.x + part.w / 2 + part.dx / 100) * width - info.width / 2)
  const y = Math.round((part.y + part.h / 2 + part.dy / 100) * height - info.height / 2)
  const left = Math.max(0, x)
  const top = Math.max(0, y)
  const w = Math.min(width, x + info.width) - left
  const h = Math.min(height, y + info.height) - top
  if (w <= 0 || h <= 0) return null
  return {
    box: { x: left, y: top, width: w, height: h },
    data: await sharp(data, { raw: info })
      .extract({ left: left - x, top: top - y, width: w, height: h })
      .raw()
      .toBuffer(),
  }
}
export async function renderScene(parts, width, height) {
  const boxes = {}
  const layers = []
  for (const part of parts) {
    const placed = await placePart(part, width, height)
    if (!placed) continue
    const { box, data } = placed
    boxes[part.id] = box
    layers.push({
      input: data,
      raw: { width: box.width, height: box.height, channels: 4 },
      left: box.x,
      top: box.y,
    })
  }
  const image = await sharp({
    create: { width, height, channels: 4, background: "#00000000" },
  })
    .composite(layers)
    .png()
    .toBuffer()
  return { image, boxes }
}

export async function compareOutside(before, after, rect) {
  const [width, height] = size(before)
  ensure(
    size(after)[0] === width && size(after)[1] === height,
    "수정 전후 크기가 다릅니다.",
  )
  const [a, b] = await Promise.all([pixels(before), pixels(after)])
  const difference = Buffer.alloc(a.length, 255)
  let inside = 0,
    outside = 0
  for (let i = 0; i < a.length; i += 4) {
    let changed = false
    for (let c = 0; c < 4; c++) {
      const delta = Math.abs(a[i + c] - b[i + c])
      if (delta) changed = true
      if (c < 3) difference[i + c] = delta
    }
    if (!changed) continue
    const x = (i / 4) % width,
      y = Math.floor(i / 4 / width)
    if (
      x >= rect.x &&
      x < rect.x + rect.width &&
      y >= rect.y &&
      y < rect.y + rect.height
    )
      inside++
    else outside++
  }
  return {
    changedInside: inside,
    changedOutside: outside,
    difference: await sharp(difference, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer(),
  }
}

// 가격 객체를 뺀 화면에 원래 글자의 색이나 윤곽이 남았는지 세로 띠별로 검사합니다.
// 자동 판정은 보조 수단이라서 의심될 때는 사람이 숨김 화면을 확인합니다.
export async function checkGhost(original, hidden, layer, bands = 8) {
  const [width, height] = size(layer)
  const [o, h, l] = await Promise.all([
    pixels(original),
    pixels(hidden),
    pixels(layer),
  ])
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  let checked = 0,
    suspected = false,
    worstSame = 0,
    worstContrast = 0
  for (let band = 0; band < bands; band++) {
    const from = Math.floor((band * width) / bands),
      to = Math.floor(((band + 1) * width) / bands)
    const sums = { oi: [0, 0, 0], oo: [0, 0, 0], hi: [0, 0, 0], ho: [0, 0, 0] }
    let core = 0,
      around = 0,
      same = 0
    for (let y = 0; y < height; y++)
      for (let x = from; x < to; x++) {
        const i = (y * width + x) * 4
        const isCore = l[i + 3] >= 230
        if (!isCore && l[i + 3] !== 0) continue
        if (isCore) core++
        else around++
        let delta = 0
        for (let c = 0; c < 3; c++) {
          sums[isCore ? "oi" : "oo"][c] += o[i + c]
          sums[isCore ? "hi" : "ho"][c] += h[i + c]
          delta = Math.max(delta, Math.abs(o[i + c] - h[i + c]))
        }
        if (isCore && delta < 24) same++
      }
    if (core < 40) continue
    checked++
    const sameFraction = same / core
    worstSame = Math.max(worstSame, sameFraction)
    if (sameFraction > 0.35) suspected = true
    if (around < 40) continue
    const mean = (sum, count) => sum.map((v) => v / count)
    const before = distance(mean(sums.oi, core), mean(sums.oo, around))
    if (before <= 40) continue
    const contrast =
      distance(mean(sums.hi, core), mean(sums.ho, around)) / before
    worstContrast = Math.max(worstContrast, contrast)
    if (contrast > 0.35) suspected = true
  }
  return {
    verdict: !checked ? "unknown" : suspected ? "suspected" : "clear",
    sameColorFraction: worstSame,
    remainingContrast: worstContrast,
  }
}

// 객체를 옮기거나 숨겼을 때 드러날 자리를 검사합니다. 원래 윤곽을 따라 안쪽과 바깥쪽 색을 비교하므로
// 배경 자체의 색 경계에는 덜 반응하고, 덜 지워진 윤곽이나 단색으로 때운 구멍을 찾습니다.
export async function checkReveal(hidden, layer, steps = [6, 14]) {
  const [width, height] = size(layer)
  const [h, l] = await Promise.all([pixels(hidden), pixels(layer)])
  let holes = 0
  for (let i = 3; i < l.length; i += 4) if (l[i] && h[i] < 250) holes++
  const delta = (a, b) =>
    Math.max(
      Math.abs(h[a] - h[b]),
      Math.abs(h[a + 1] - h[b + 1]),
      Math.abs(h[a + 2] - h[b + 2]),
    )
  const bands = 8
  const long = Math.max(width, height)
  let worst = 0,
    samples = 0
  for (const step of steps) {
    const total = Array(bands).fill(0)
    const seams = Array(bands).fill(0)
    const visit = (x, y, dx, dy) => {
      const i = (y * width + x) * 4
      const j = ((y + dy) * width + x + dx) * 4
      if (l[i + 3] >= 128 === l[j + 3] >= 128) return
      // 안쪽에서 바깥쪽으로 향하도록 방향을 맞춥니다.
      const sign = l[i + 3] >= 128 ? 1 : -1
      const at = (n) => {
        const px = x + dx * sign * n,
          py = y + dy * sign * n
        return px < 0 || py < 0 || px >= width || py >= height
          ? -1
          : (py * width + px) * 4
      }
      const inside = at(-step),
        outside = at(step),
        further = at(step * 3)
      if (inside < 0 || outside < 0 || further < 0) return
      if (l[inside + 3] < 200 || l[outside + 3] > 7 || l[further + 3] > 7) return
      const band = Math.min(
        bands - 1,
        Math.floor(((width >= height ? x : y) * bands) / long),
      )
      total[band]++
      const jump = delta(inside, outside)
      if (jump > 28 && jump > delta(outside, further) + 20) seams[band]++
    }
    for (let y = 0; y < height - 1; y++)
      for (let x = 0; x < width - 1; x++) {
        visit(x, y, 1, 0)
        visit(x, y, 0, 1)
      }
    for (let band = 0; band < bands; band++) {
      samples += total[band]
      if (total[band] >= 40) worst = Math.max(worst, seams[band] / total[band])
    }
  }
  return {
    verdict: holes || worst > 0.3 ? "suspected" : samples < 40 ? "unknown" : "clear",
    transparentPixels: holes,
    seamFraction: worst,
  }
}

// Windows 내장 OCR입니다. 이미지를 외부로 보내지 않습니다.
export const readText = (path) => recognize(path)
// 낱말마다 위치를 함께 읽습니다. OCR을 쓸 수 없으면 null입니다.
// 위치는 그림을 중심 기준으로 -angle만큼 돌려 글자를 바로 세운 좌표입니다(Windows OCR 규칙).
export async function readBoxes(path) {
  const text = await recognize(path, ["-Boxes"])
  if (text === null) return null
  const lines = [[]]
  const angle = Number(/^angle\|(-?[\d.]+)/.exec(text)?.[1]) || 0
  for (const row of text.split(/\r?\n/)) {
    if (row === "--") lines.push([])
    const m = /^(-?\d+),(-?\d+),(\d+),(\d+)\|(.+)$/.exec(row)
    if (m) lines.at(-1).push({ x: +m[1], y: +m[2], width: +m[3], height: +m[4], text: m[5] })
  }
  return { angle, lines: lines.filter((line) => line.length) }
}
function recognize(path, options = []) {
  if (process.platform !== "win32") return Promise.resolve(null)
  return new Promise((resolve) => {
    const child = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        join(process.cwd(), "lib", "ai", "creative", "ocrProof.ps1"),
        "-ImagePath",
        path,
        ...options,
      ],
      { windowsHide: true, timeout: 15000 },
    )
    const chunks = []
    child.stdout.on("data", (chunk) => chunks.push(chunk))
    child.once("error", () => resolve(null))
    child.once("close", (code) =>
      resolve(
        code === 0
          ? new TextDecoder("euc-kr").decode(Buffer.concat(chunks)).trim()
          : null,
      ),
    )
  })
}
// 가격은 숫자, 상품명은 띄어쓰기를 뺀 전체 글자가 같을 때만 일치입니다.
// 나머지는 통과로 꾸미지 않고 사람에게 넘깁니다.
export function judgeText(text, expected, previous, kind = "price") {
  const key = (value) =>
    kind === "price"
      ? (value || "").replace(/\D/g, "")
      : (value || "").normalize("NFC").replace(/\s/g, "")
  const read = key(text)
  if (read && read === key(expected))
    return {
      status: "match",
      text,
      message: kind === "price" ? "숫자 일치" : "글자 일치",
    }
  const old = previous && read && read === key(previous)
  return {
    status: "human",
    text: text || "",
    message: old
      ? "사람 확인 필요 · 이전 " + (kind === "price" ? "가격" : "상품명") + "으로 읽혔습니다."
      : text
        ? "사람 확인 필요 · 다르게 읽혔습니다."
        : "사람 확인 필요 · 글자를 읽지 못했습니다.",
  }
}
export async function sideBySide(images, height = 1000) {
  const tiles = await Promise.all(
    images.map((image) =>
      sharp(image).resize({ height }).flatten({ background: "#ffffff" }).png().toBuffer(),
    ),
  )
  const gap = 24
  let left = gap
  const layers = tiles.map((input) => {
    const layer = { input, left, top: gap }
    left += size(input)[0] + gap
    return layer
  })
  return sharp({
    create: { width: left, height: height + gap * 2, channels: 3, background: "#808080" },
  })
    .composite(layers)
    .png()
    .toBuffer()
}
