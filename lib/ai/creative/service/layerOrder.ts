// 나눈 조각의 앞뒤 순서를 원본 포스터와 비교해 고릅니다. 픽셀 계산만 하며 무료입니다. ⚠️ 서버 코드에서만 import 하세요.
//
// 분리를 부탁할 때 조각 이름을 "배경 → 장식 → 상품 → 상품명 → 가격" 순서로 적고, 결과도 그 순서로 겹칩니다.
// 원본에서 딸기(장식)가 컵(상품) 앞에 있거나 상품명 끝이 컵 뒤에 있으면 앞뒤가 뒤집혀 보입니다.
// 겹친 자리의 색을 원본과 비교해 더 비슷한 순서를 찾습니다. 확실히 나을 때만 바꿉니다.
import sharp, { type Sharp } from "sharp"
import type { SeparatedPart } from "../posterParts.mjs"

/** 서로 순서를 바꿔 볼 조각. 가격과 로고는 가려지면 안 되므로 항상 맨 앞에 둡니다. */
const MOVABLE = ["decoration", "product", "companion", "title"]
/** 상품명이 이보다 많이 가려지는 순서는 원본과 비슷해도 고르지 않습니다. */
const MAX_HIDDEN = 0.1
/** 글자 획 하나가 절반 넘게 가려지면 다른 글자로 읽힐 수 있습니다. */
const MAX_HIDDEN_STROKE = 0.5
/** 순서를 바꾼 자리의 색 차이가 이만큼은 줄어야 바꿉니다. */
const MIN_GAIN = 0.2

type Layer = { id: string; data: Buffer; x: number; y: number; w: number; h: number }
const SEEN = 128

function permutations<T>(items: T[]): T[][] {
  if (items.length < 2) return [items]
  return items.flatMap((item, i) => permutations(items.filter((_, k) => k !== i)).map((rest) => [item, ...rest]))
}
const inversions = (order: number[]) =>
  order.reduce((sum, a, i) => sum + order.slice(i + 1).filter((b) => b < a).length, 0)

/** 앞에 놓인 조각이 상품명을 읽기 어렵게 가리는지 */
function hidesText(title: Layer, above: Layer[]) {
  const { w, h, data } = title
  const ink = new Uint8Array(w * h) // 1: 보이는 획, 2: 가려진 획, 0: 획이 아니거나 이미 셈
  let total = 0
  let hidden = 0
  for (let i = 0; i < ink.length; i++) {
    if (data[i * 4 + 3] < SEEN) continue
    const x = title.x + (i % w)
    const y = title.y + Math.floor(i / w)
    const covered = above.some((layer) => {
      const lx = x - layer.x
      const ly = y - layer.y
      return lx >= 0 && ly >= 0 && lx < layer.w && ly < layer.h && layer.data[(ly * layer.w + lx) * 4 + 3] >= SEEN
    })
    ink[i] = covered ? 2 : 1
    total++
    if (covered) hidden++
  }
  if (!hidden) return false
  if (hidden > total * MAX_HIDDEN) return true

  // 이어진 획마다 가려진 비율. 먼지 같은 점은 빼고 봅니다.
  const stack: number[] = []
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start]) continue
    let size = 0
    let lost = 0
    const visit = (i: number) => {
      if (!ink[i]) return
      size++
      if (ink[i] === 2) lost++
      ink[i] = 0
      stack.push(i)
    }
    visit(start)
    while (stack.length) {
      const i = stack.pop()!
      const x = i % w
      if (x > 0) visit(i - 1)
      if (x < w - 1) visit(i + 1)
      if (i >= w) visit(i - w)
      if (i < ink.length - w) visit(i + w)
    }
    if (size > total * 0.001 && lost > size * MAX_HIDDEN_STROKE) return true
  }
  return false
}

/** 원본과 가장 비슷한 순서로 다시 늘어놓은 조각. 바꿀 이유가 없으면 받은 순서 그대로입니다. */
export async function arrangeLikePoster<T extends { id: string }>(
  poster: Buffer,
  parts: (T & Pick<SeparatedPart, "src" | "x" | "y">)[],
  width: number,
  height: number,
) {
  const slots = parts.flatMap((part, i) => (MOVABLE.includes(part.id) ? [i] : []))
  if (slots.length < 2) return parts
  const raw = (image: Sharp) =>
    image.toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const layers: Layer[] = await Promise.all(
    parts.map(async (part) => {
      const { data, info } = await raw(sharp(Buffer.from(part.src.slice(part.src.indexOf(",") + 1), "base64")))
      return { id: part.id, data, x: Math.round(part.x * width), y: Math.round(part.y * height), w: info.width, h: info.height }
    }),
  )
  const original = (await raw(sharp(poster).resize(width, height, { fit: "fill" }))).data

  const orders = permutations(slots)
    .sort((a, b) => inversions(a) - inversions(b))
    .filter((order, i) => {
      if (i === 0) return true // 받은 순서
      const at = order.findIndex((k) => layers[k].id === "title")
      return at < 0 || !hidesText(layers[order[at]], order.slice(at + 1).map((k) => layers[k]))
    })
    .map((order) => {
      const all = parts.map((_, i) => i)
      slots.forEach((slot, n) => (all[slot] = order[n]))
      return { all, inversions: inversions(order), before: 0, after: 0, pixels: 0, color: [0, 0, 0] }
    })
  if (orders.length < 2) return parts

  const movable = slots.map((i) => layers[i])
  const left = Math.max(0, Math.min(...movable.map((layer) => layer.x)))
  const top = Math.max(0, Math.min(...movable.map((layer) => layer.y)))
  const right = Math.min(width, Math.max(...movable.map((layer) => layer.x + layer.w)))
  const bottom = Math.min(height, Math.max(...movable.map((layer) => layer.y + layer.h)))
  const at = layers.map(() => -1) // 이 자리에서 각 조각의 픽셀 위치. 비어 있으면 -1
  for (let y = top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      let overlapping = 0
      for (const i of slots) {
        const layer = layers[i]
        const lx = x - layer.x
        const ly = y - layer.y
        const inside = lx >= 0 && ly >= 0 && lx < layer.w && ly < layer.h
        at[i] = inside ? (ly * layer.w + lx) * 4 : -1
        if (inside && layer.data[at[i] + 3] >= 16) overlapping++
      }
      if (overlapping < 2) continue
      for (let i = 0; i < layers.length; i++) {
        if (slots.includes(i)) continue
        const layer = layers[i]
        const lx = x - layer.x
        const ly = y - layer.y
        at[i] = lx >= 0 && ly >= 0 && lx < layer.w && ly < layer.h ? (ly * layer.w + lx) * 4 : -1
      }
      const target = (y * width + x) * 4
      let first = 0
      for (const [n, order] of orders.entries()) {
        const { color } = order
        color.fill(0)
        for (const i of order.all) {
          if (at[i] < 0) continue
          const { data } = layers[i]
          const alpha = data[at[i] + 3] / 255
          for (let c = 0; c < 3; c++) color[c] += (data[at[i] + c] - color[c]) * alpha
        }
        const error = color.reduce((sum, value, c) => sum + Math.abs(value - original[target + c]), 0)
        if (n === 0) {
          first = error
          continue
        }
        // 순서를 바꿔도 색이 같은 자리는 비교에서 뺍니다.
        if (color.reduce((sum, value, c) => sum + Math.abs(value - orders[0].color[c]), 0) < 12) continue
        order.before += first
        order.after += error
        order.pixels++
      }
    }

  const better = orders
    .slice(1)
    .filter((order) => order.pixels >= width * height * 0.0001 && order.after < order.before * (1 - MIN_GAIN))
  if (!better.length) return parts
  const most = Math.max(...better.map((order) => order.before - order.after))
  // 효과가 거의 같으면 받은 순서에서 덜 바꾼 쪽을 고릅니다. (inversions 가 작은 것부터 늘어서 있음)
  const best = better.find((order) => order.before - order.after >= most * 0.98)!
  return best.all.map((i) => parts[i])
}
