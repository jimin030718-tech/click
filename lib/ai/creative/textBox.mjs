// 글자가 길어질 때의 상자 넓히기. 모든 계산은 무료이고 사용자가 동의한 상자만 실제로 씁니다.
import sharp from "sharp"
import { uri } from "./campaign.mjs"
import { placePart } from "./textProof.mjs"

// 이보다 많이 줄여야 하면 자동으로 줄이지 않고 사용자에게 고르게 합니다.
export const shrinkLimit = 1.08

// 글꼴을 모르므로 일반적인 고딕 글자 폭의 비율로 필요한 너비를 추정합니다.
const advance = (char) =>
  /[\p{Script=Hangul}]/u.test(char)
    ? 1
    : /\d/.test(char)
      ? 0.62
      : /[A-Z&]/.test(char)
        ? 0.7
        : /[a-z]/.test(char)
          ? 0.55
          : 0.3
export const widthRatio = (next, previous) => {
  const measure = (text) => [...text].reduce((sum, char) => sum + advance(char), 0)
  return measure(next) / measure(previous)
}
// 포스터에서 놓인 자리로 정렬을 정해 가운데 제목은 가운데, 오른쪽 가격은 오른쪽 끝을 지킵니다.
export function alignmentOf(part) {
  const center = part.x + part.w / 2
  return Math.abs(center - 0.5) < 0.06 ? "center" : center < 0.5 ? "left" : "right"
}

// 회전·확대한 객체도 고정한 쪽 끝이 화면에서 움직이지 않도록 중심을 옮깁니다.
export function widenBox(part, original, extra, align, W, H) {
  const w0 = Math.round(original.w * W)
  const width = w0 + extra
  const shift = align === "center" ? 0 : ((align === "left" ? 1 : -1) * extra) / 2
  const angle = (part.angle * Math.PI) / 180
  const reach = (shift * part.size) / 100
  const cx = Math.round(original.x * W) + w0 / 2 + reach * Math.cos(angle)
  const cy =
    Math.round(original.y * H) +
    Math.round(original.h * H) / 2 +
    reach * Math.sin(angle)
  return {
    x: (cx - width / 2) / W,
    y: (cy - Math.round(original.h * H) / 2) / H,
    w: width / W,
    h: original.h,
  }
}
const corners = (part, W, H) => {
  const cx = (part.x + part.w / 2 + part.dx / 100) * W
  const cy = (part.y + part.h / 2 + part.dy / 100) * H
  const angle = (part.angle * Math.PI) / 180
  const halfW = (part.w * W * part.size) / 200
  const halfH = (part.h * H * part.size) / 200
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [
    cx + a * halfW * Math.cos(angle) - b * halfH * Math.sin(angle),
    cy + a * halfW * Math.sin(angle) + b * halfH * Math.cos(angle),
  ])
}
async function footprint(part, W, H) {
  const src = uri(
    await sharp({
      create: {
        width: Math.max(1, Math.round(part.w * W)),
        height: Math.max(1, Math.round(part.h * H)),
        channels: 4,
        background: "#ffffff",
      },
    })
      .png()
      .toBuffer(),
  )
  return placePart({ ...part, src, opacity: 1 }, W, H)
}
const alphaAt = (placed, x, y) => {
  const { box, data } = placed
  const px = x - box.x,
    py = y - box.y
  return px < 0 || py < 0 || px >= box.width || py >= box.height
    ? 0
    : data[(py * box.width + px) * 4 + 3]
}

export async function previewWiden({ scene, original, ratio, W, H }) {
  const part = scene.parts.find((item) => item.id === original.id)
  const extra = Math.ceil((Math.round(original.w * W) * (ratio - 1)) / 2) * 2
  const base = { ...part, ...pick(original) }
  const old = await footprint(base, W, H)
  const others = []
  for (const item of scene.parts)
    if (item.id !== original.id && item.id !== "background") {
      const placed = await placePart(item, W, H)
      if (placed) others.push({ name: item.name, placed })
    }
  const first = alignmentOf(original)
  const options = []
  for (const align of [first, ...["center", "left", "right"].filter((a) => a !== first)]) {
    const box = widenBox(base, original, extra, align, W, H)
    const wide = { ...base, ...box }
    const points = corners(wide, W, H)
    const outside = points.some(
      ([x, y]) => x < -0.5 || y < -0.5 || x > W + 0.5 || y > H + 0.5,
    )
    const placed = await footprint(wide, W, H)
    const red = []
    const hits = others.map(() => 0)
    let added = 0
    if (placed)
      for (let y = placed.box.y; y < placed.box.y + placed.box.height; y++)
        for (let x = placed.box.x; x < placed.box.x + placed.box.width; x++) {
          if (alphaAt(placed, x, y) < 128 || (old && alphaAt(old, x, y) >= 128)) continue
          added++
          let hit = false
          others.forEach((other, i) => {
            if (alphaAt(other.placed, x, y) >= 32) {
              hits[i]++
              hit = true
            }
          })
          if (hit) red.push(x, y)
        }
    const overlaps = others
      .map(({ name }, i) => ({ name, percent: added ? (hits[i] / added) * 100 : 0 }))
      .filter(({ percent }) => percent > 0.5)
      .map(({ name, percent }) => ({ name, percent: Math.max(1, Math.round(percent)) }))
    options.push({ align, box, wide, outside, overlaps, placed, red, points })
    if (!outside && !overlaps.length) break
  }
  // 겹침이 없는 방향, 없으면 포스터 안에 들어오는 방향, 그래도 없으면 원래 정렬 순서입니다.
  const choice =
    options.find((o) => !o.outside && !o.overlaps.length) ??
    options.find((o) => !o.outside) ??
    options[0]
  const polygon = (points, color, dash) =>
    `<polygon points="${points.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${color}" stroke-width="7" stroke-dasharray="${dash}"/>`
  const layers = []
  if (choice.red.length) {
    const { box } = choice.placed
    const mask = Buffer.alloc(box.width * box.height * 4)
    for (let i = 0; i < choice.red.length; i += 2)
      mask.set(
        [230, 30, 30, 170],
        ((choice.red[i + 1] - box.y) * box.width + choice.red[i] - box.x) * 4,
      )
    layers.push({
      input: mask,
      raw: { width: box.width, height: box.height, channels: 4 },
      left: box.x,
      top: box.y,
    })
  }
  layers.push({
    input: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${polygon(corners(base, W, H), "#ffffff", "")}${polygon(corners(base, W, H), "#222222", "14 14")}${polygon(choice.points, "#00a58c", "")}</svg>`,
    ),
  })
  const marked = await sharp(scene.before.image).composite(layers).png().toBuffer()
  const image = await sharp(marked).resize({ width: 640 }).webp({ quality: 85 }).toBuffer()
  return {
    box: choice.box,
    align: choice.align,
    outside: choice.outside,
    overlaps: choice.overlaps,
    preview: "data:image/webp;base64," + image.toString("base64"),
    // 동의한 미리보기와 실제 요청이 같은지 서버가 다시 비교하는 값
    key: JSON.stringify([
      extra,
      choice.align,
      ...["x", "y"].map((k) => Math.round(choice.box[k] * 1e5)),
      ...["dx", "dy", "size", "angle"].map((k) => base[k]),
    ]),
  }
}
export const pick = ({ x, y, w, h }) => ({ x, y, w, h })
