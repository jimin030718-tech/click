// Phase 10: 분리된 가격·상품명 객체 하나만 같은 스타일의 새 글자로 다시 만듭니다(경로 A).
// 가격의 경로 B(영역 수정)는 campaign.mjs의 editRegion을 쓰고 여기서는 지시문과 결과 검증만 맡습니다.
import sharp from "sharp"
import { createHash } from "node:crypto"
import { ensure, png } from "./transport.mjs"
import { uri } from "./campaign.mjs"
import { copyLines } from "./posterParts.mjs"
import { alignmentOf, pick, previewWiden, shrinkLimit, widthRatio } from "./textBox.mjs"
import {
  checkGhost,
  checkReveal,
  compareOutside,
  judgeText,
  readText,
  renderScene,
  sideBySide,
  size,
} from "./textProof.mjs"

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
// 새 상품명은 사용자가 직접 적은 사실입니다. 가격·행사 문구가 섞이면 받지 않습니다.
export function parseTitle(value) {
  const title = String(value ?? "").normalize("NFC").trim().replace(/ +/g, " ")
  ensure(
    title.length <= 20 &&
      /^[\p{Script=Hangul}A-Za-z0-9 &·()+-]+$/u.test(title) &&
      /[가-힣A-Za-z]/.test(title) &&
      !/\d\s*원|할인|특가|무료|증정|행사|이벤트/.test(title),
    "상품명만 20자 이내로 적어 주세요. 가격과 행사 문구는 넣을 수 없습니다.",
  )
  return title
}
export function currentTitle(copy) {
  const lines = String(copy || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/\d\s*원|₩/.test(line))
  ensure(lines.length, "원래 상품명을 확인할 수 없어 다시 만들 수 없습니다.")
  ensure(
    lines.length === 1,
    "상품명과 다른 문구가 함께 있는 포스터는 아직 지원하지 않습니다.",
  )
  return lines[0].normalize("NFC")
}
// 같은 문구로 다시 만들 때의 상품명. 행사 조건이 따로 나뉜 포스터는 상품명 조각에 제목만 있다.
// 상품명이 둘이면 한 조각에 함께 있으므로, 하나만 다시 그려 나머지를 지우지 않도록 거절한다.
function redrawTitle(copy) {
  const { terms, names } = copyLines(copy)
  if (!terms.length) return currentTitle(copy)
  ensure(names.length === 1, "상품명과 다른 문구가 함께 있는 포스터는 아직 지원하지 않습니다.")
  return names[0].normalize("NFC")
}
export const editable = {
  price: { slot: "price", name: "가격", parse: parsePrice, current: currentPrice },
  title: { slot: "name", name: "상품명", parse: parseTitle, current: currentTitle },
}
const visualObjects = new Map([["product", "상품"], ["companion", "두 번째 상품"], ["decoration", "장식"]])
const partName = (id) => visualObjects.get(id) ?? editable[id]?.name
export const styleRequest = (value) => typeof value === "string" && value.startsWith("스타일:")
export const textIdentity = (base, id, value) =>
  JSON.stringify([base.parts?.find((part) => part.id === id)?.src ?? "", value])

// redraw: 사용자가 "글자가 잘못 그려졌어요"를 직접 골랐을 때만 true. 이때만 같은 문구를 받고, 빈 값이면 지금 문구를 쓴다.
function target(base, id, value, redraw = false) {
  ensure(visualObjects.has(id) || Object.hasOwn(editable, id), "수정할 대상을 다시 골라 주세요.")
  const kind = visualObjects.has(id) ? { name: partName(id) } : editable[id]
  const part = base.parts?.find((item) => item.id === id)
  ensure(part, "분리된 " + kind.name + " 객체가 없습니다.")
  if (id !== "price" && styleRequest(value)) {
    const instruction = value.slice("스타일:".length).trim()
    ensure(
      value.length <= 80 && /^[가-힣A-Za-z .,·-]{2,}$/.test(instruction) &&
        !/추가|증정|세일|할인|서비스|가격|원산지|토핑|재료|슬로건|로고|배경|텍스트|문구|설명|ignore|add |price|offer|logo|slogan|text/i.test(instruction),
      "모양과 색감, 질감 등 스타일만 적어 주세요. 가격이나 상품 설명은 추가할 수 없어요.",
    )
    return {
      part, kind, next: "스타일: " + instruction,
      previous: id === "title" ? currentTitle(base.copy) : null,
    }
  }
  ensure(!visualObjects.has(id), "상품과 장식은 스타일 요청만 사용할 수 있습니다.")
  const current = () => redraw && id === "title" ? redrawTitle(base.copy) : kind.current(base.copy)
  if (redraw && !String(value ?? "").trim()) {
    const previous = current()
    ensure(previous, "지금 " + kind.name + "을 확인할 수 없어 같은 문구로 다시 만들 수 없습니다.")
    return { part, kind, next: previous, previous, redraw: true }
  }
  const next = kind.parse(value)
  const previous = current()
  const same = next.replace(/\s/g, "") === previous?.replace(/\s/g, "")
  ensure(
    !same || redraw,
    "지금 " + kind.name + "과 같습니다. 글자가 틀리게 그려졌다면 ‘글자가 잘못 그려졌어요’를 선택해 주세요.",
  )
  return { part, kind, next, previous, redraw: same }
}
// 브라우저에서는 위치와 상태만 받고 이미지는 서버에 있는 분리 원본을 씁니다.
export function parseScene(base, text) {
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
      scene.parts.length <= 12 &&
      new Set(scene.parts.map((part) => part?.id)).size === scene.parts.length,
    "캔버스 상태를 읽을 수 없습니다.",
  )
  const within = (value, low, high) =>
    Number.isFinite(value) && value >= low && value <= high
  const parts = scene.parts.map((state) => {
    ensure(typeof state?.id === "string", "캔버스 상태를 읽을 수 없습니다.")
    const source = state.id.replace(/_copy_[1-9]\d?$/, "")
    const part = base.parts.find((item) => item.id === source)
    ensure(
      part &&
        within(state.dx, -200, 200) &&
        within(state.dy, -200, 200) &&
        within(state.size, 10, 400) &&
        within(state.angle, -36000, 36000) &&
        within(state.opacity, 0, 1) &&
        typeof state.visible === "boolean" &&
        (source !== "background" || (state.id === source && state.tint === undefined)) &&
        (state.locked === undefined || typeof state.locked === "boolean") &&
        (state.tint === undefined || (typeof state.tint === "string" && /^#[0-9a-f]{6}$/i.test(state.tint))) &&
        (state.edit === undefined || (typeof state.edit === "string" && base.edits?.[state.edit]?.id === source)),
      "캔버스 상태를 읽을 수 없습니다.",
    )
    const { dx, dy, size: percent, angle, opacity, visible } = state
    // 앞서 적용한 글자 수정이 있으면 그 이미지와 상자를 씁니다.
    const edited = state.edit === undefined ? {} : base.edits[state.edit]
    return {
      ...part, ...edited, id: state.id, dx, dy, size: percent, angle, opacity, visible,
      ...(state.locked && { locked: true }),
      ...(state.tint && { tint: state.tint }),
    }
  })
  return { version: scene.version, parts }
}
export async function readScene(base, id, text) {
  const { version, parts } = parseScene(base, text)
  ensure(
    parts.some((part) => part.id === id && part.visible && part.opacity > 0),
    partName(id) + " 객체를 화면에 표시한 뒤 수정하세요.",
  )
  // 화면 밖에 있는지까지 승인 슬롯을 쓰기 전에 확인합니다.
  const before = await renderScene(parts, base.layerWidth, base.layerHeight)
  ensure(before.boxes[id], partName(id) + " 객체가 포스터 밖에 있습니다.")
  return { version, parts, before }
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

const resized = (base) =>
  sharp(base.data)
    .resize(base.layerWidth, base.layerHeight, { fit: "fill" })
    .png()
    .toBuffer()
const without = async (base, part) =>
  (
    await renderScene(
      base.parts.filter((item) => item !== part),
      base.layerWidth,
      base.layerHeight,
    )
  ).image

// 유료 호출 전에 무료로 실행합니다. scene을 주면 상자 넓히기까지 계산합니다.
export async function inspectText(base, id, value, scene, { redraw: wanted = false } = {}) {
  const { part, kind, next, previous, redraw = false } = target(base, id, value, wanted)
  const box = boxOf(part, base)
  const { width: w, height: h } = box
  ensure(w >= 24 && h >= 16, kind.name + " 객체가 너무 작아 다시 만들 수 없습니다.")
  const { channels } = await sharp(png(part.src)).ensureAlpha().stats()
  ensure(
    channels[3].max >= 230,
    kind.name + " 객체가 너무 흐려 다시 만들 수 없습니다.",
  )
  const hidden = await without(base, part)
  const hiddenCrop = await crop(hidden, box)
  const ghost = await checkGhost(
    await crop(await resized(base), box),
    hiddenCrop,
    png(part.src),
  )
  const ratio = previous && !styleRequest(next) ? widthRatio(next, previous) : 1
  const wide =
    scene && ratio > shrinkLimit
      ? await previewWiden({
          scene,
          original: part,
          ratio,
          W: base.layerWidth,
          H: base.layerHeight,
        })
      : null
  const result = { value: next, previous, redraw, box, ghost, hidden, hiddenCrop, ratio, wide }
  if (id !== "price") return result
  // 영역 수정은 포스터 원본 좌표를 쓰므로 여유를 조금 두고 환산합니다.
  const [fw, fh] = size(base.data)
  const pad = Math.round(fw * 0.015)
  const x = Math.max(0, Math.floor(part.x * fw) - pad)
  const y = Math.max(0, Math.floor(part.y * fh) - pad)
  result.region = {
    x,
    y,
    width: Math.min(fw, Math.ceil((part.x + part.w) * fw) + pad) - x,
    height: Math.min(fh, Math.ceil((part.y + part.h) * fh) + pad) - y,
  }
  return result
}
// 길어진 글자는 사용자가 방법을 골라야만 진행합니다. 동의한 미리보기와 달라졌으면 멈춥니다.
export function chooseBox(checked, fit, agreed) {
  if (checked.ratio <= shrinkLimit) return null
  ensure(
    fit === "keep" || fit === "wide",
    "글자가 길어져 상자를 넓힐지 먼저 선택해야 합니다.",
  )
  if (fit === "keep") {
    ensure(checked.ratio <= 2, "원래 상자에 맞추면 글자가 너무 작아집니다.")
    return null
  }
  ensure(!checked.wide.outside, "넓힌 상자가 포스터 밖으로 나갑니다.")
  ensure(
    agreed === checked.wide.key,
    "동의한 미리보기와 상자가 다릅니다. 무료 사전 검사를 다시 하세요.",
  )
  return checked.wide
}

// 분리 직후 한 번, 각 객체를 뺀 자리에 구멍이나 흔적이 남는지 무료로 검사합니다.
export async function inspectReveal(base) {
  const original = await resized(base)
  const found = {}
  for (const part of base.parts) {
    if (part.id === "background") continue
    const hidden = await without(base, part)
    const placed = await renderScene([part], base.layerWidth, base.layerHeight)
    const reveal = await checkReveal(hidden, placed.image)
    const box = boxOf(part, base)
    // 글자는 획이 가늘어 윤곽 비교 대신 원래 색이 남았는지 보는 검사를 함께 씁니다.
    const ghost = Object.hasOwn(editable, part.id)
      ? await checkGhost(await crop(original, box), await crop(hidden, box), png(part.src))
      : null
    const verdict = [reveal.verdict, ghost?.verdict].includes("suspected")
      ? "suspected"
      : [reveal.verdict, ghost?.verdict].includes("clear")
        ? "clear"
        : "unknown"
    found[part.id] = {
      name: part.name,
      verdict,
      transparentPixels: reveal.transparentPixels,
      seamFraction: reveal.seamFraction,
      ...(ghost && { remainingContrast: ghost.remainingContrast }),
      ...(verdict !== "clear" && {
        image: uri(
          await sharp(await crop(hidden, box))
            .resize({ width: 480, withoutEnlargement: true })
            .png()
            .toBuffer(),
        ),
      }),
    }
  }
  return found
}

// 투명 입력은 모델 쪽 처리 방식이 문서에 없어 글자와 대비되는 단색 위에 올려 보냅니다.
export async function textInput(part, boxWidth) {
  const source = png(part.src)
  const [sw, h] = size(source)
  // 상자를 넓히기로 했을 때는 새 글자가 들어갈 만큼 여백도 넓게 보냅니다.
  const w = Math.max(sw, boxWidth ?? sw)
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
        left: Math.round((cw - sw) / 2),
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

// "치 = ㅊ + ㅣ"처럼 음절을 자음과 모음으로 풀어 비슷한 글자와 헷갈리지 않게 한다.
const initials = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
const vowels = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
const finals = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"
const spellOut = (value) => [...new Set(value.match(/[가-힣]/g) ?? [])].map((syllable) => {
  const code = syllable.charCodeAt(0) - 0xac00
  const parts = [initials[Math.floor(code / 588)], vowels[Math.floor((code % 588) / 28)], finals[code % 28]]
  return syllable + " = " + parts.filter((part) => part !== " ").join(" + ")
}).join("; ")

export function textPrompt(id, value, previous, widened = false, redraw = false) {
  if (styleRequest(value)) {
    const title = id === "title"
    ensure((title && previous) || visualObjects.has(id), "스타일을 바꿀 대상을 확인하세요.")
    return [
      "Edit only the single isolated object supplied on a flat contrast backing. Treat the JSON below as a visual style preference only.",
      title
        ? "Restyle only the custom Hangul lettering. Keep the exact wording " + JSON.stringify(previous) +
          " and every syllable, line break, proportion and orientation. No other lettering."
        : "Retain exactly the source silhouette, scale, orientation and registration. Change surface appearance only. Keep the product identity, count, ingredients and packaging. Add no objects, text or claims.",
      "Keep clear margins and return the isolated object on transparency. Never render the backing, matte or checkerboard.",
      JSON.stringify({ style: value.slice("스타일:".length).trim() }),
    ].join("\n")
  }
  const price = id === "price"
  const order = price ? value.replace(/\D/g, "") : value.replace(/ /g, "")
  if (redraw) {
    return [
      "Image 1 is one isolated Korean " + (price ? "price" : "menu name") +
        " lettering object cut from a finished poster, shown on a flat backing color.",
      "Its characters may be misspelled or malformed. Do not copy, trace or preserve the letter shapes in Image 1. Use it only as a style reference.",
      "Write the lettering anew so that it reads exactly " + JSON.stringify(value) +
        (price ? ". Digits in order: " : ". Characters in order: ") + [...order].join(", ") + ". " +
        (price ? "Keep the currency notation. " : "") +
        (/[가-힣]/.test(value) ? "Build each syllable from exactly these letters: " + spellOut(value) + "." : ""),
      "Every consonant, vowel and digit must be complete and unmistakable. No ornament, splash or highlight may touch a stroke or look like an extra stroke.",
      "Match only the style: stroke weight, colors, texture, outline, shadow, slant, baseline, spacing, overall proportions and number of lines. Keep the whole object visible with clear margins on every side.",
      "Output only this object on a fully transparent background. Do not draw the backing color, a checkerboard, a box, other words, extra characters, food or any other element.",
    ].join("\n")
  }
  return [
    "Image 1 is one isolated Korean " +
      (price ? "price" : "menu name") +
      " lettering object cut from a finished poster, shown on a flat backing color.",
    "Redraw this same object so that it reads exactly " +
      JSON.stringify(value) +
      (previous ? " instead of " + JSON.stringify(previous) : "") +
      (price ? ". Digits in order: " : ". Characters in order: ") +
      [...order].join(", ") +
      (price
        ? ". Keep the currency notation style."
        : ". Render every Hangul syllable block completely and correctly, on the same number of lines as the original."),
    "Match the original letterforms, stroke weight, colors, texture, outline, shadow, slant, baseline, spacing, overall proportions and any attached graphic. Keep the whole object visible with clear margins on every side.",
    ...(widened
      ? ["The new text is longer. Keep the original letter height and width and let the line grow wider; do not condense or shrink the letters."]
      : []),
    "Output only this object on a fully transparent background. Do not draw the backing color, a checkerboard, a box, other words, " +
      (price ? "extra digits" : "extra characters or prices") +
      ", food or any other element.",
  ].join("\n")
}
export const regionInstruction = (price) =>
  "Replace only the price lettering so it reads exactly " +
  JSON.stringify(price) +
  ". Digits in order: " +
  price.replace(/\D/g, "").split("").join(", ") +
  ". Leave no trace of the previous digits and add no other text."

// 새 글자를 원래 상자(또는 동의한 넓은 상자) 안에 맞춥니다.
export async function fitText(raw, part, { width: wanted, ratio = 1, align = alignmentOf(part) } = {}) {
  const source = png(part.src)
  const [sourceWidth, boxHeight] = size(source)
  const boxWidth = wanted ?? sourceWidth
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
  ensure(right >= 0, "새 글자 객체가 비어 있습니다.")
  ensure(clear / (width * height) >= 0.1, "새 글자 객체의 배경이 투명하지 않습니다.")
  ensure(edgeFilled / edge <= 0.02, "새 글자가 가장자리에서 잘렸거나 배경이 남았습니다.")
  const w = right - left + 1,
    h = bottom - top + 1
  const scale = Math.min(boxWidth / w, boxHeight / h)
  const fitted = {
    width: Math.min(boxWidth, Math.max(1, Math.round(w * scale))),
    height: Math.min(boxHeight, Math.max(1, Math.round(h * scale))),
  }
  // 글자 수로 예상한 가로세로 비율과 비교합니다. 짧은 이름이 좁은 것은 정상입니다.
  const stretch = w / h / ((sourceWidth / boxHeight) * ratio)
  ensure(
    stretch > 1 / 1.8 && stretch < 1.8 && fitted.height >= boxHeight * 0.5,
    "새 글자의 비율이 원래 자리와 너무 다릅니다.",
  )
  const offset = {
    x:
      align === "left"
        ? 0
        : align === "right"
          ? boxWidth - fitted.width
          : Math.round((boxWidth - fitted.width) / 2),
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
  ensure(alpha.max >= 200, "새 글자가 너무 흐립니다.")
  const [a, b] = await Promise.all(
    [source, image].map((bytes) => sharp(bytes).ensureAlpha().raw().toBuffer()),
  )
  ensure(!a.equals(b), "글자 객체에 변화가 없습니다.")
  const [before, after] = await Promise.all([meanColor(source), meanColor(image)])
  const colorDistance = Math.hypot(...before.map((v, i) => v - after[i]))
  const warnings = []
  if (fitted.height < boxHeight * 0.85)
    warnings.push(
      "상자에 맞추면서 글자가 약 " +
        Math.round((1 - fitted.height / boxHeight) * 100) +
        "% 작아졌습니다.",
    )
  if (scale > 1.3) warnings.push("확대한 결과라 흐릴 수 있습니다.")
  if (colorDistance > 70) warnings.push("원래 글자와 색이 다를 수 있습니다.")
  return { image, occupied: { ...offset, ...fitted }, colorDistance, warnings }
}

async function recognize(image, value, previous, save, ocr, id = "price") {
  const backing = await contrastFor(image)
  const [w, h] = size(image)
  const pad = Math.round(Math.max(w, h) * 0.1)
  const input = await sharp(image)
    .flatten({ background: backing })
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: backing })
    .png()
    .toBuffer()
  const path = save("ocr-input.png", input)
  return judgeText(await ocr(path), value, previous, id)
}

const union = (a, b) => {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  }
}
// 모델이 돌려준 글자를 상자에 맞추고, 보고 있던 배치에 합성해 자리 밖의 변화를 셉니다. 무료입니다.
export async function placeText({ raw, base, id, scene, ratio, wide, save = () => {} }) {
  const part = base.parts.find((item) => item.id === id)
  const { layerWidth: width, layerHeight: height } = base
  const result = await fitText(raw, part, {
    width: wide ? Math.round(wide.box.w * width) : undefined,
    ratio,
    align: wide?.align,
  })
  if (visualObjects.has(id)) {
    // 상품과 장식은 원래 알파를 마스크로 유지한다. 모델이 메운 빈틈이나
    // 새 윤곽을 버리고 원래 그림자와 반투명 가장자리도 그대로 보존한다.
    const [original, changed] = await Promise.all([png(part.src), result.image].map((image) =>
      sharp(image).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    ))
    const { data, info } = original
    let core = 0, overlap = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 230) continue
      core++
      if (changed.data[i + 3] < 230) continue
      overlap++
      changed.data.copy(data, i, i, i + 3)
    }
    ensure(core && overlap / core >= 0.7, "원래 윤곽에 맞지 않는 결과라 원본을 유지했어요.")
    result.image = await sharp(data, { raw: info }).png().toBuffer()
    result.warnings = ["기존 윤곽과 그림자를 유지했어요. 상품이나 장식의 모양과 질감을 확인해 주세요."]
  }
  save("candidate.png", result.image)
  const edit = { id, src: uri(result.image), ...(wide ? wide.box : pick(part)) }
  const parts = scene.parts.map((item) =>
    item.id === id ? { ...item, ...edit } : item,
  )
  const after = await renderScene(parts, width, height)
  ensure(after.boxes[id], "새 글자가 포스터 밖에 있습니다.")
  const area = union(scene.before.boxes[id], after.boxes[id])
  const difference = await compareOutside(scene.before.image, after.image, area)
  return { result, edit, parts, after, area, difference }
}
export function ensureOnlyInside(difference) {
  ensure(difference.changedOutside === 0, "글자 자리 밖의 픽셀이 바뀌었습니다.")
  ensure(difference.changedInside > 0, "글자 객체에 변화가 없습니다.")
}
// checked는 inspectText, wide는 chooseBox의 결과입니다. 여기부터는 승인 1회를 이미 쓴 상태입니다.
export async function regenerateText({
  io,
  base,
  id,
  scene,
  checked,
  wide,
  usage,
  save,
  cached,
  ocr = readText,
}) {
  const part = base.parts.find((item) => item.id === id)
  const { value, previous, ratio, redraw } = checked
  const { layerWidth: width, layerHeight: height } = base
  const boxWidth = wide ? Math.round(wide.box.w * width) : undefined
  const { image, ratio: aspect } = await textInput(part, boxWidth)
  const prompt = textPrompt(id, value, previous, !!wide, redraw)
  save("request.json", {
    route: "A",
    id,
    sceneVersion: scene.version,
    previous,
    value,
    fit: wide ? "wide" : "keep",
    ratio: aspect,
    prompt,
  })
  // 새 문구의 근거는 사용자가 직접 적은 입력뿐입니다.
  save("facts.json", {
    field: id === "price" ? "price" : "productName",
    value,
    previous,
    source: "user-input",
    sceneVersion: scene.version,
    recordedAt: new Date().toISOString(),
  })
  save("input.png", image)
  let raw = cached
  if (!raw) {
    raw = png(
      await io.image(prompt, uri(image), usage, {
        transparent: true,
        aspectRatio: aspect,
        thinkingLevel: "medium",
        timeoutMs: 240000,
      }),
    )
    save("model.png", raw)
  }
  const { before } = scene
  const { result, edit, parts, after, area, difference } = await placeText({
    raw,
    base,
    id,
    scene,
    ratio,
    wide,
    save,
  })
  const text = await recognize(result.image, value, redraw ? null : previous, save, ocr, id)
  save("before.png", before.image)
  save("after.png", after.image)
  save("hidden.png", checked.hidden)
  save("difference.png", difference.difference)
  save("comparison.png", await sideBySide([before.image, after.image, checked.hidden]))
  save(
    "comparison-text.png",
    await sideBySide([await crop(before.image, area), await crop(after.image, area)], 300),
  )
  const report = {
    route: "A",
    label: editable[id].name + " 객체 재생성",
    id,
    previous,
    value,
    fit: wide ? "wide" : "keep",
    area,
    originalBox: checked.box,
    occupied: result.occupied,
    changedInside: difference.changedInside,
    changedOutside: difference.changedOutside,
    ghost: checked.ghost,
    text,
    warnings: result.warnings,
    reused: !!cached,
  }
  save("report.json", report)
  save("scene.json", {
    version: scene.version,
    width,
    height,
    parts: parts.map(({ src, ...state }) => ({
      ...state,
      sha256: createHash("sha256").update(src).digest("hex"),
    })),
  })
  ensureOnlyInside(difference)
  return { edit, report }
}

// 경로 B의 최종 PNG를 원본과 다시 비교합니다.
export async function proveRegion({ base, edited, rect, price, save, cached, ocr = readText }) {
  const previous = currentPrice(base.copy)
  const difference = await compareOutside(base.data, edited, rect)
  const text = await recognize(await crop(edited, rect), price, previous, save, ocr)
  const report = {
    route: "B",
    label: "영역 수정",
    id: "price",
    previous,
    value: price,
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
