// 나눈 가격 글자가 작거나 흐린지 무료로 잽니다. 숫자가 맞는지는 알 수 없으므로 사람이 확인해야 합니다.
// 기준과 배경 칸 규칙은 Phase 11D(priceCheck.mjs)와 같습니다. 거기서는 글자 읽기로 위치를 찾지만,
// 여기서는 가격이 따로 나뉘어 있어 투명도로 바로 알 수 있습니다.
type Pixels = { data: Uint8ClampedArray; width: number; height: number }

export const PRICE_LIMITS = { width: 25, contrast: 7 }

function luminance(color: number[]) {
  const [r, g, b] = color.map((value) => {
    const v = value / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: number[], b: number[]) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}
const median = (colors: number[][]) =>
  [0, 1, 2].map((c) => colors.map((color) => color[c]).sort((a, b) => a - b)[colors.length >> 1])

/** 획으로 볼 만큼 진한 픽셀만 고릅니다. */
function strokes({ data, width, height }: Pixels) {
  let peak = 0
  for (let i = 3; i < data.length; i += 4) peak = Math.max(peak, data[i])
  const found: number[] = []
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let i = 0; peak >= 12 && i < width * height; i++) {
    if (data[i * 4 + 3] <= peak * 0.6) continue
    found.push(i)
    const x = i % width
    const y = (i - x) / width
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return found.length ? { found, left, top, right, bottom } : null
}

/** 글자 그림 가로 중 실제 글자가 차지하는 비율 (0~1) */
export function inkShare(image: Pixels) {
  const ink = strokes(image)
  return ink ? (ink.right - ink.left + 1) / image.width : null
}

/** 포스터 위 가격과 바로 뒤 배경의 대비. price 는 가격만, under 는 가격을 뺀 포스터이고 크기가 같아야 합니다. */
export function inkContrast(price: Pixels, under: Pixels) {
  const { width, height } = price
  const ink = strokes(price)
  if (!ink) return null
  const seen = ink.found.map((i) => {
    const alpha = price.data[i * 4 + 3] / 255
    return [0, 1, 2].map((c) => price.data[i * 4 + c] * alpha + under.data[i * 4 + c] * (1 - alpha))
  })
  const pad = Math.max(3, Math.round((ink.bottom - ink.top + 1) * 0.15))
  const left = Math.max(0, ink.left - pad)
  const top = Math.max(0, ink.top - pad)
  const right = Math.min(width, ink.right + pad + 1)
  const bottom = Math.min(height, ink.bottom + pad + 1)
  const bins: number[][][] = Array.from({ length: 20 }, () => [])
  for (let y = top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      const at = (y * width + x) * 4
      const column = Math.floor(((x - left) / (right - left)) * 10)
      bins[column + (y - top < (bottom - top) / 2 ? 0 : 10)].push([...under.data.subarray(at, at + 3)])
    }
  const color = median(seen)
  const ratios = bins
    .filter((bin) => bin.length)
    .map((bin) => contrast(color, median(bin)))
    .sort((a, b) => a - b)
  return Math.min(ratios[Math.min(4, ratios.length - 1)], contrast(color, median(bins.flat())))
}

export type PriceLook = { width: number; contrast: number } | null

/** 사장님에게 보여 줄 안내. 기준을 넘으면 빈 목록 */
export function priceNotes(look: PriceLook) {
  if (!look) return ["가격이 크고 또렷한지 자동으로 확인하지 못했어요. 직접 확인해 주세요."]
  const small = look.width < PRICE_LIMITS.width
  const faint = look.contrast < PRICE_LIMITS.contrast
  if (!small && !faint) return []
  return [
    "가격이 작거나 흐려 보일 수 있어요.",
    ...(small
      ? [`가격 폭이 포스터의 ${Math.floor(look.width)}%예요. ${PRICE_LIMITS.width}% 이상이면 잘 보여요. 크기를 키워 보세요.`]
      : []),
    ...(faint ? ["가격 색이 뒤 배경과 비슷해요. 색 차이가 큰 자리로 옮겨 보세요."] : []),
  ]
}
