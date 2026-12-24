// Phase 11D 완성 그림의 가격 검사. 이 PC의 Windows OCR과 픽셀 계산만 쓰므로 무료이고, 다시 생성하지 않습니다.
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import sharp from "sharp"
import { contrastRatio } from "./studioDirection.mjs"
import { readBoxes } from "./textProof.mjs"

// 시작 기준입니다. 사람 평가 뒤 조정합니다.
export const priceLimits = { width: 25, contrast: 7 }
// 테스트에서 글자 읽기를 바꿔 끼우는 자리입니다.
export const tools = { ocr: readBoxes }

const pricePattern = /₩\s*\d[\d,]*|\d[\d,]*\s*[만천]?\s*원/g
export const pricesIn = (copy) => [...new Set(String(copy || "").match(pricePattern) || [])]
const key = (text) => text.replace(/[\s,.₩원]/g, "")

// 한 줄 안에서 이어진 낱말이 가격과 정확히 같을 때만 위치로 인정합니다.
// '원'까지 읽지 못했으면 가격 일부만 잡힌 것일 수 있어 인정하지 않습니다.
export function findPrice(lines, price) {
  for (const words of lines)
    for (let i = 0; i < words.length; i++) {
      let text = ""
      for (let j = i; j < words.length; j++) {
        text += words[j].text
        if (key(text) !== key(price) || (price.includes("원") && !text.includes("원"))) continue
        const used = words.slice(i, j + 1)
        const x = Math.min(...used.map((w) => w.x)),
          y = Math.min(...used.map((w) => w.y))
        return {
          x,
          y,
          width: Math.max(...used.map((w) => w.x + w.width)) - x,
          height: Math.max(...used.map((w) => w.y + w.height)) - y,
        }
      }
    }
  return null
}

const median = (list) =>
  [0, 1, 2].map((c) => list.map((p) => p[c]).sort((a, b) => a - b)[list.length >> 1])
const hex = (color) => "#" + color.map((v) => v.toString(16).padStart(2, "0")).join("")

// 가격 자리의 실제 글자색, 바로 뒤 배경색, 글자 폭을 잽니다. 믿을 수 없으면 null입니다.
export async function measurePrice(image, box) {
  const { width: W, height: H } = await sharp(image).metadata()
  const pad = Math.max(3, Math.round(box.height * 0.15))
  const left = Math.max(0, Math.floor(box.x - pad)),
    top = Math.max(0, Math.floor(box.y - pad))
  const width = Math.min(W, Math.ceil(box.x + box.width + pad)) - left,
    height = Math.min(H, Math.ceil(box.y + box.height + pad)) - top
  if (width < 12 || height < 12) return null
  const raw = await sharp(image)
    .extract({ left, top, width, height })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer()
  const inside = [],
    bins = Array.from({ length: 20 }, () => [])
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 3
      const color = [raw[at], raw[at + 1], raw[at + 2]]
      const px = x + left,
        py = y + top
      if (px >= box.x && px < box.x + box.width && py >= box.y && py < box.y + box.height)
        inside.push({ color, x })
      else bins[Math.floor((x / width) * 10) + (y < height / 2 ? 0 : 10)].push(color)
    }
  const ring = bins.flat()
  if (!inside.length || !ring.length) return null
  const ground = median(ring)
  for (const pixel of inside)
    pixel.far = Math.hypot(...pixel.color.map((v, c) => v - ground[c]))
  const peak = inside.map((p) => p.far).sort((a, b) => a - b)[Math.floor(inside.length * 0.98)]
  const strokes = inside.filter((p) => p.far > peak * 0.6)
  const share = strokes.length / inside.length
  if (peak < 12 || share < 0.03 || share > 0.75) return null
  const ink = median(strokes.map((p) => p.color))
  // 배경이 고르지 않으면 불리한 쪽을 씁니다. 위아래 20칸 중 옆 제목 획이 걸린 칸이 있을 수 있어 낮은 4칸은 뺍니다.
  const ratios = bins
    .filter((bin) => bin.length)
    .map((bin) => contrastRatio(hex(ink), hex(median(bin))))
    .sort((a, b) => a - b)
  let min = Infinity,
    max = -Infinity
  for (const { x } of strokes) {
    if (x < min) min = x
    if (x > max) max = x
  }
  return {
    width: max - min + 1,
    contrast: Math.min(ratios[Math.min(4, ratios.length - 1)], contrastRatio(hex(ink), hex(ground))),
    ink: hex(ink),
    ground: hex(ground),
  }
}

const unsure = "가격 위치를 자동으로 찾지 못했어요. 가격이 크고 또렷한지 직접 확인해 주세요."
const round = (value) => Math.floor(value * 10) / 10

// [기울기, 읽을 때의 포스터 폭]. 앞에서 찾으면 뒤는 하지 않습니다.
const attempts = [[0, 1752], [0, 1000], [8, 1752], [-8, 1752], [11, 1000], [-11, 1000]]
async function locate(image, prices, ocr) {
  const found = new Map()
  const { width: posterWidth } = await sharp(image).metadata()
  const folder = mkdtempSync(join(tmpdir(), "click-price-"))
  try {
    for (const [angle, readWidth] of attempts) {
      if (found.size === prices.length) break
      const turned = angle
        ? await sharp(image).rotate(angle, { background: "#808080" }).png().toBuffer()
        : image
      const scale = readWidth / posterWidth
      const file = join(folder, "read.png")
      const { width } = await sharp(turned).metadata()
      writeFileSync(
        file,
        await sharp(turned).resize({ width: Math.round(width * scale) }).png().toBuffer(),
      )
      const read = await ocr(file)
      // null은 OCR을 쓸 수 없는 환경입니다. 반복해도 같습니다.
      if (!read) break
      const { lines, angle: skew = 0 } = read
      let upright
      for (const price of prices) {
        const box = !found.has(price) && findPrice(lines, price)
        if (!box) continue
        const full = Object.fromEntries(Object.entries(box).map(([k, v]) => [k, v / scale]))
        // OCR이 글자를 바로 세운 만큼 그림도 세우고, 넓어진 캔버스만큼 자리를 옮깁니다.
        if (!upright) {
          const image = skew
            ? await sharp(turned).rotate(-skew, { background: "#808080" }).png().toBuffer()
            : turned
          const [from, to] = await Promise.all([turned, image].map((b) => sharp(b).metadata()))
          upright = { image, dx: (to.width - from.width) / 2, dy: (to.height - from.height) / 2 }
        }
        full.x += upright.dx
        full.y += upright.dy
        const measured = await measurePrice(upright.image, full)
        if (measured)
          found.set(price, {
            ...measured,
            // 기울인 만큼 되돌려 포스터 가로 폭으로 바꿉니다.
            width: ((measured.width * Math.cos(((angle - skew) * Math.PI) / 180)) / posterWidth) * 100,
          })
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  return found
}

// status: pass(통과) · warn(경고) · human(사람 확인 필요) · none(표시할 가격 없음)
export async function checkPrice(image, copy, ocr = tools.ocr) {
  const prices = pricesIn(copy)
  if (!prices.length) return { status: "none", items: [], messages: [] }
  let found = new Map()
  try {
    found = await locate(image, prices, ocr)
  } catch {
    // 검사가 실패해도 이미 만든 포스터는 그대로 두고 사람에게 확인을 맡깁니다.
  }
  const items = prices.map((price) => {
    const seen = found.get(price)
    if (!seen) return { price, status: "human", messages: [unsure] }
    const messages = []
    if (seen.width < priceLimits.width)
      messages.push(`가격이 작아요. 포스터 폭의 ${round(seen.width)}%예요. (권장 ${priceLimits.width}% 이상)`)
    if (seen.contrast < priceLimits.contrast)
      messages.push(`가격 색이 배경과 비슷해요. 대비 ${round(seen.contrast)}:1이에요. (권장 ${priceLimits.contrast}:1 이상)`)
    return {
      price,
      status: messages.length ? "warn" : "pass",
      widthPercent: round(seen.width),
      contrast: round(seen.contrast),
      ink: seen.ink,
      ground: seen.ground,
      messages,
    }
  })
  const has = (status) => items.some((item) => item.status === status)
  return {
    status: has("warn") ? "warn" : has("human") ? "human" : "pass",
    limits: priceLimits,
    items,
    messages: [...new Set(items.flatMap((item) => item.messages))],
  }
}
// price.json과 review.json에 함께 남깁니다. 기록에 실패해도 포스터는 유지합니다.
export function recordPrice(save, price) {
  try {
    save("price.json", price)
    if (save.folder)
      save("review.json", {
        ...JSON.parse(readFileSync(join(save.folder, "review.json"), "utf8")),
        price,
      })
  } catch {
    console.error("가격 검사 기록을 저장하지 못했습니다.")
  }
}
export const priceLine = ({ status, items }) =>
  ({ pass: "통과", warn: "경고", human: "사람 확인 필요", none: "표시할 가격 없음" })[status] +
  items
    .map((i) => ` · ${i.price} ${i.widthPercent === undefined ? "위치 못 찾음" : `폭 ${i.widthPercent}% 대비 ${i.contrast}:1`}`)
    .join("")

// 저장된 실험 그림 다시 검사: node --import ./lib/ai/creative/loader.mjs lib/ai/creative/priceCheck.mjs after before (읽기만 합니다)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const run of process.argv.slice(2)) {
    if (!/^(?:before|after)(?:-[a-z0-9]{1,16})?$/.test(run)) throw Error("실험 이름을 확인하세요.")
    const root = join(process.cwd(), ".tmp-phase11", run)
    for (const name of readdirSync(root).filter((f) => f.startsWith("generate-"))) {
      try {
        const copy = JSON.parse(readFileSync(join(root, name, "review.json"), "utf8")).final.copy
        const price = await checkPrice(readFileSync(join(root, name, "result.png")), copy)
        console.log(run + " · " + copy.split("\n")[0] + " · " + priceLine(price))
      } catch {
        console.log(run + " · " + name.slice(0, 17) + " · 완성된 그림이나 기록이 없습니다.")
      }
    }
  }
