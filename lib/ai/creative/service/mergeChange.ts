// "말로 고치기"의 합치기. AI가 고친 그림에서 바뀐 부분만 바탕 그림에 옮깁니다. 외부 호출도 저장도 없습니다.
//
// 순서: 밀림·밝기 맞추기 → 다른 픽셀 찾기 → 가림판 만들기 → 합치기 → 가림판 밖이 그대로인지 확인
// 같은 그림을 넣으면 언제나 같은 결과가 나옵니다.
import sharp from "sharp"

/** [ymin, xmin, ymax, xmax], 0~1000 */
export type Spot = [number, number, number, number]
type Rect = { x0: number; y0: number; x1: number; y1: number }

const MAX_SHIFT = 12
const MAX_LIGHT = 12
const MARGIN = 0.05
const MAX_MARGIN = 0.15
const TEXT_MARGIN = 0.01
const MIN_CHANGED = 0.0015

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** 자리를 픽셀로 바꿉니다. margin 은 그림 크기에 대한 비율이고 [위, 왼쪽, 아래, 오른쪽] 순서입니다. */
function toRect([top, left, bottom, right]: Spot, margin: readonly number[], w: number, h: number): Rect {
  return {
    x0: clamp(Math.floor((left / 1000 - margin[1]) * w), 0, w),
    y0: clamp(Math.floor((top / 1000 - margin[0]) * h), 0, h),
    x1: clamp(Math.ceil((right / 1000 + margin[3]) * w), 0, w),
    y1: clamp(Math.ceil((bottom / 1000 + margin[2]) * h), 0, h),
  }
}

function paint(map: Uint8Array, w: number, { x0, y0, x1, y1 }: Rect, value: number) {
  for (let y = y0; y < y1; y++) map.fill(value, y * w + x0, y * w + x1)
}

/** 둘레 r 픽셀까지의 합. 그림 밖은 가장자리 값이 이어진다고 봅니다. */
function around(map: Uint8Array, w: number, h: number, r: number) {
  const rows = new Int32Array(w * h)
  for (let y = 0; y < h; y++) {
    const at = y * w
    let sum = map[at] * (r + 1)
    for (let x = 1; x <= r; x++) sum += map[at + Math.min(x, w - 1)]
    for (let x = 0; x < w; x++) {
      rows[at + x] = sum
      sum += map[at + Math.min(x + r + 1, w - 1)] - map[at + Math.max(x - r, 0)]
    }
  }
  const out = new Int32Array(w * h)
  const sums = new Int32Array(w)
  for (let k = -r; k <= r; k++) {
    const at = clamp(k, 0, h - 1) * w
    for (let x = 0; x < w; x++) sums[x] += rows[at + x]
  }
  for (let y = 0; y < h; y++) {
    const at = y * w
    const add = Math.min(y + r + 1, h - 1) * w
    const drop = Math.max(y - r, 0) * w
    for (let x = 0; x < w; x++) {
      out[at + x] = sums[x]
      sums[x] += rows[add + x] - rows[drop + x]
    }
  }
  return out
}
const widen = (map: Uint8Array, w: number, h: number, r: number) => around(map, w, h, r).map((sum) => (sum ? 1 : 0))
const shrink = (map: Uint8Array, w: number, h: number, r: number) => {
  const all = (2 * r + 1) ** 2
  return around(map, w, h, r).map((sum) => (sum === all ? 1 : 0))
}
const bytes = (map: Int32Array) => Uint8Array.from(map)

function gray(rgb: Uint8Array, n: number) {
  const out = new Uint8Array(n)
  for (let i = 0, j = 0; i < n; i++, j += 3) out[i] = (rgb[j] * 77 + rgb[j + 1] * 150 + rgb[j + 2] * 29) >> 8
  return out
}

/** 바꾸지 않은 곳(outside)을 비교해 그림이 몇 픽셀 밀렸는지, 채널별로 얼마나 밝아졌는지 잽니다. */
function measure(before: Uint8Array, after: Uint8Array, outside: Uint8Array, w: number, h: number) {
  const a = gray(before, w * h)
  const b = gray(after, w * h)
  const gaps: number[] = []
  const lines = new Uint8Array(w * h)
  for (let y = MAX_SHIFT; y < h - MAX_SHIFT; y++)
    for (let x = MAX_SHIFT; x < w - MAX_SHIFT; x++) {
      const i = y * w + x
      if (!outside[i]) continue
      if (i % 37 === 0) gaps.push(b[i] - a[i])
      if (Math.abs(a[i + 1] - a[i - 1]) + Math.abs(a[i + w] - a[i - w]) > 24) lines[i] = 1
    }
  // 윤곽선 위의 점만 보면 번진 그림에서 엉뚱한 이동이 더 비슷해 보이므로 둘레까지 함께 봅니다.
  let edges: number[] = []
  widen(lines, w, h, MAX_SHIFT >> 1).forEach((near, i) => {
    const x = i % w
    const y = (i - x) / w
    if (near && outside[i] && x >= MAX_SHIFT && y >= MAX_SHIFT && x < w - MAX_SHIFT && y < h - MAX_SHIFT) edges.push(i)
  })
  const light = gaps.sort((p, q) => p - q)[gaps.length >> 1] ?? 0
  const step = Math.ceil(edges.length / 30_000)
  if (step > 1) edges = edges.filter((_, i) => i % step === 0)

  let shift = { x: 0, y: 0 }
  if (edges.length >= 200) {
    const cost = (dx: number, dy: number) => {
      let sum = 0
      for (const i of edges) sum += Math.min(100, Math.abs(b[i + dy * w + dx] - a[i] - light))
      return sum
    }
    const still = cost(0, 0)
    let best = still * 0.95 // 뚜렷이 나아질 때만 옮깁니다.
    const moves: [number, number][] = []
    for (let dy = -MAX_SHIFT; dy <= MAX_SHIFT; dy++)
      for (let dx = -MAX_SHIFT; dx <= MAX_SHIFT; dx++) moves.push([dx, dy])
    moves.sort((p, q) => p[0] ** 2 + p[1] ** 2 - q[0] ** 2 - q[1] ** 2)
    for (const [dx, dy] of moves) {
      const value = cost(dx, dy)
      if (value < best) [best, shift] = [value, { x: dx, y: dy }]
    }
  }

  const sums = [0, 0, 0]
  let count = 0
  for (let y = MAX_SHIFT; y < h - MAX_SHIFT; y += 3)
    for (let x = MAX_SHIFT; x < w - MAX_SHIFT; x += 3) {
      const i = y * w + x
      const j = i + shift.y * w + shift.x
      if (!outside[i] || Math.abs(b[j] - a[i] - light) > 24) continue
      count++
      for (let c = 0; c < 3; c++) sums[c] += after[j * 3 + c] - before[i * 3 + c]
    }
  return { shift, light: sums.map((sum) => (count ? clamp(Math.round(sum / count), -MAX_LIGHT, MAX_LIGHT) : 0)) }
}

/** 밀림과 밝기를 되돌린 그림 */
function straighten(after: Uint8Array, { shift, light }: ReturnType<typeof measure>, w: number, h: number) {
  const out = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = (clamp(y + shift.y, 0, h - 1) * w + clamp(x + shift.x, 0, w - 1)) * 3
      const to = (y * w + x) * 3
      for (let c = 0; c < 3; c++) out[to + c] = clamp(after[from + c] - light[c], 0, 255)
    }
  return out
}

/**
 * 픽셀마다 얼마나 달라졌는지. 바로 옆 픽셀까지의 색 범위 안이면 같다고 봐서,
 * 1픽셀이 안 되게 밀린 윤곽선을 바뀐 것으로 착각하지 않습니다.
 */
function compare(before: Uint8Array, after: Uint8Array, w: number, h: number) {
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const up = Math.max(y - 1, 0) * w
    const mid = y * w
    const down = Math.min(y + 1, h - 1) * w
    for (let x = 0; x < w; x++) {
      const l = Math.max(x - 1, 0)
      const r = Math.min(x + 1, w - 1)
      let most = 0
      for (let c = 0; c < 3; c++) {
        const value = after[(mid + x) * 3 + c]
        const here = before[(mid + x) * 3 + c]
        if (Math.abs(value - here) <= most) continue
        let low = here
        let high = here
        for (const row of [up, mid, down])
          for (let k = l; k <= r; k++) {
            const near = before[(row + k) * 3 + c]
            if (near < low) low = near
            else if (near > high) high = near
          }
        most = Math.max(most, low - value, value - high)
      }
      out[mid + x] = most
    }
  }
  return bytes(around(out, w, h, 1).map((sum) => Math.round(sum / 9)))
}

/**
 * 뚜렷이 바뀐 덩어리(core)에서 시작해 이어진 약한 변화(그림자)까지 담고, 작은 점은 버립니다.
 * core 에는 얇은 선이 없습니다. AI가 다시 그리면 원래 물건의 윤곽선도 조금 번지기 때문입니다.
 */
function findChanged(diff: Uint8Array, core: Uint8Array, allowed: Uint8Array, weak: number, w: number, h: number) {
  const n = w * h
  const out = new Uint8Array(n)
  const seen = new Uint8Array(n)
  const stack = new Int32Array(n)
  const least = Math.max(30, Math.round(n * 0.00005))
  let area = 0
  for (let start = 0; start < n; start++) {
    if (!allowed[start] || seen[start] || !core[start]) continue
    let end = 0
    stack[end++] = start
    seen[start] = 1
    for (let k = 0; k < end; k++) {
      const i = stack[k]
      const x = i % w
      const y = (i - x) / w
      for (let v = Math.max(y - 1, 0); v <= Math.min(y + 1, h - 1); v++)
        for (let u = Math.max(x - 1, 0); u <= Math.min(x + 1, w - 1); u++) {
          const j = v * w + u
          if (seen[j] || !allowed[j] || diff[j] <= weak) continue
          seen[j] = 1
          stack[end++] = j
        }
    }
    if (end < least) continue
    area += end
    for (let k = 0; k < end; k++) out[stack[k]] = 1
  }
  return { map: out, area }
}

/** 둘러싸인 빈 곳을 채웁니다. */
function fillHoles(map: Uint8Array, w: number, h: number) {
  const open = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  let end = 0
  const visit = (i: number) => {
    if (open[i] || map[i]) return
    open[i] = 1
    stack[end++] = i
  }
  for (let x = 0; x < w; x++) (visit(x), visit((h - 1) * w + x))
  for (let y = 0; y < h; y++) (visit(y * w), visit(y * w + w - 1))
  while (end) {
    const i = stack[--end]
    const x = i % w
    if (x) visit(i - 1)
    if (x < w - 1) visit(i + 1)
    if (i >= w) visit(i - w)
    if (i < w * (h - 1)) visit(i + w)
  }
  return open.map((value) => 1 - value)
}

export type Merged = { image: Buffer; mask: Uint8Array } | { problem: "image" | "change-none" }

const decode = async (image: Buffer) => {
  const { data, info } = await sharp(image).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true })
  if (info.channels !== 3) throw new Error("channels")
  return { data, w: info.width, h: info.height }
}

/** mask 는 합친 정도입니다. 0인 픽셀은 바탕 그림과 완전히 같습니다. */
export async function mergeChange(beforePng: Buffer, afterPng: Buffer, boxes: Spot[], texts: Spot[]): Promise<Merged> {
  const { data: before, w, h } = await decode(beforePng)
  const n = w * h
  const { data: raw } = await decode(await sharp(afterPng).resize(w, h, { fit: "fill" }).png({ compressionLevel: 1 }).toBuffer())

  const letters = new Uint8Array(n)
  for (const text of texts) paint(letters, w, toRect(text, Array(4).fill(TEXT_MARGIN), w, h), 1)
  const outside = new Uint8Array(n).fill(1)
  for (const box of boxes) paint(outside, w, toRect(box, [0, 0, 0, 0], w, h), 0)
  for (let i = 0; i < n; i++) if (letters[i]) outside[i] = 0

  const after = straighten(raw, measure(before, raw, outside, w, h), w, h)
  const diff = compare(before, after, w, h)

  // 바꾸지 않은 곳에서도 이만큼은 다릅니다. 그보다 뚜렷한 것만 바뀐 것으로 봅니다.
  const noise: number[] = []
  for (let i = 0; i < n; i += 7) if (outside[i]) noise.push(diff[i])
  noise.sort((p, q) => p - q)
  if (noise.length && noise[noise.length >> 1] > 24) return { problem: "image" } // 그림 전체를 새로 그림
  const usual = noise[Math.floor(noise.length * 0.95)] ?? 0
  const weak = clamp(usual + 3, 7, 20)
  const strong = clamp(usual + 12, 18, 45)
  const core = bytes(shrink(diff.map((value) => (value > strong ? 1 : 0)), w, h, Math.max(2, Math.round(w * 0.0015))))

  // 바뀐 모양이 끝에 걸리면 그 방향만 넓혀 다시 찾습니다.
  const margins = boxes.map(() => [MARGIN, MARGIN, MARGIN, MARGIN])
  let allowed: Uint8Array
  let found: ReturnType<typeof findChanged>
  for (;;) {
    allowed = new Uint8Array(n)
    const rects = boxes.map((box, i) => toRect(box, margins[i], w, h))
    for (const rect of rects) paint(allowed, w, rect, 1)
    for (let i = 0; i < n; i++) if (letters[i]) allowed[i] = 0
    found = findChanged(diff, core, allowed, weak, w, h)
    let grown = false
    rects.forEach(({ x0, y0, x1, y1 }, i) => {
      const cut = (inside: number, step: number, count: number, out: number) => {
        let hits = 0
        for (let k = 0; k < count; k++) {
          const p = inside + k * step
          if (found.map[p] && !allowed[p + out] && !letters[p + out] && diff[p + out] > weak) hits++
        }
        return hits >= 3
      }
      const sides = [
        y0 > 0 && cut(y0 * w + x0, 1, x1 - x0, -w),
        x0 > 0 && cut(y0 * w + x0, w, y1 - y0, -1),
        y1 < h && cut((y1 - 1) * w + x0, 1, x1 - x0, w),
        x1 < w && cut(y0 * w + x1 - 1, w, y1 - y0, 1),
      ]
      sides.forEach((touched, side) => {
        if (!touched || margins[i][side] >= MAX_MARGIN) return
        margins[i][side] = Math.min(MAX_MARGIN, margins[i][side] + MARGIN)
        grown = true
      })
    })
    if (!grown) break
  }
  if (found.area < n * MIN_CHANGED) return { problem: "change-none" }

  // 가림판: 가까운 조각을 잇고, 구멍을 메우고, 조금 넓힌 뒤 경계를 부드럽게 합니다.
  const soft = Math.max(2, Math.round(w * 0.004))
  const join = Math.max(2, Math.round(w * 0.004))
  const joined = fillHoles(bytes(widen(found.map, w, h, join + soft + 1)), w, h)
  const shape = around(bytes(shrink(joined, w, h, join)), w, h, soft)
  // 허용한 자리의 끝과 글자 앞에서는 서서히 사라져 0이 됩니다.
  const limit = around(bytes(shrink(allowed, w, h, soft)), w, h, soft)
  const all = (2 * soft + 1) ** 2
  const mask = new Uint8Array(n)
  const out = Buffer.from(before)
  for (let i = 0; i < n; i++) {
    const part = allowed[i] ? Math.min(shape[i], limit[i]) / all : 0
    mask[i] = Math.round(part * 255)
    if (!mask[i]) continue
    for (let c = i * 3; c < i * 3 + 3; c++) out[c] = Math.round(before[c] + (after[c] - before[c]) * part)
  }

  const image = await sharp(out, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()
  const saved = await decode(image)
  if (saved.w !== w || saved.h !== h) return { problem: "image" }
  for (let i = 0; i < n; i++)
    if (!mask[i] || letters[i])
      for (let c = i * 3; c < i * 3 + 3; c++) if (saved.data[c] !== before[c]) return { problem: "image" }
  return { image, mask }
}
