// CLICK_CHECK_MODE=relaxed only: save each experiment under .tmp-aesthetic/ (git-ignored).
import { mkdirSync, writeFileSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { randomUUID } from "node:crypto"
const loadSharp = () => import("sharp").then((m) => m.default)
import { png } from "./transport.mjs"

export const repoRoot = fileURLToPath(new URL("../../../", import.meta.url))
export const aestheticRoot = join(repoRoot, ".tmp-aesthetic")
const W = 1500,
  H = 2100,
  S = W / 600

export function aestheticFolder(root = aestheticRoot, date = new Date()) {
  const stamp = date.toISOString().replace(/[-:]/g, "").replace(/\..+/, "")
  return join(root, stamp + "-" + randomUUID().slice(0, 8))
}
export const shortPath = (path) => relative(repoRoot, path) || path

const xml = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c],
  )
// Approximate glyph width without a font engine: Hangul/CJK full width, Latin narrower.
const advance = (ch) => (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1 : 0.58)
function wrap(text, width, size) {
  const lines = [""]
  let used = 0
  for (const ch of text) {
    const w = advance(ch) * size
    if (ch === "\n" || (used + w > width && lines.at(-1))) {
      lines.push("")
      used = 0
    }
    if (ch === "\n") continue
    lines[lines.length - 1] += ch
    used += w
  }
  return lines
}
const family = (f) =>
  f === "serif"
    ? "Noto Serif KR, Batang, serif"
    : "Pretendard, Malgun Gothic, Noto Sans KR, Noto Sans CJK KR, sans-serif"

const luminance = (rgb) =>
  rgb.reduce((l, v, i) => {
    v /= 255
    return l + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  }, 0)
const hex = (c) => c.slice(1).match(/../g).map((v) => parseInt(v, 16))
// Studio rule: outline a text box when over 2.5% of its backdrop is under 4.5:1.
export async function needsOutline(backdrop, box, color) {
  const sharp = await loadSharp()
  const left = Math.max(0, Math.round(box.x * S)),
    top = Math.max(0, Math.round(box.y * S))
  const width = Math.min(W - left, Math.max(1, Math.round(box.w * S))),
    height = Math.min(H - top, Math.max(1, Math.round(box.h * S)))
  const { data, info } = await sharp(backdrop)
    .extract({ left, top, width, height })
    .resize(30, 30, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const ink = luminance(hex(color))
  let bad = 0
  for (let i = 0; i < data.length; i += info.channels) {
    const l = luminance([data[i], data[i + 1], data[i + 2]])
    if ((Math.max(l, ink) + 0.05) / (Math.min(l, ink) + 0.05) < 4.5) bad++
  }
  return bad / (data.length / info.channels) > 0.025
}

// Same shrink-to-fit rule as the studio canvas (line height 1.25, minimum 18).
export function textSvg(design, outlines = new Set()) {
  const page = design.pages[0]
  const labels = page
    .filter((b) => b.role !== "photo")
    .map((b) => {
      const style = design.typography?.[b.id]
      let size = b.size,
        lines
      do {
        lines = wrap(b.text, b.w, size)
        if (lines.length * size * 1.25 <= b.h) break
        size -= 1
      } while (size >= 18)
      const align = style?.align || "center"
      const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle"
      const x = align === "left" ? b.x : align === "right" ? b.x + b.w : b.x + b.w / 2
      const weight = style?.weight || (["detail", "copy"].includes(b.role) ? 600 : 900)
      return lines
        .map((line, i) => {
          const y = b.y + b.h / 2 + (i - (lines.length - 1) / 2) * size * 1.25
          return `<text x="${x}" y="${y}" dominant-baseline="central" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" font-family="${family(style?.family || design.font)}" fill="${style?.color || design.ink}"${outlines.has(b.id) ? ` stroke="${design.bg}" stroke-width="${Math.max(2, size * 0.08)}" paint-order="stroke" stroke-linejoin="round"` : ""}>${xml(line)}</text>`
        })
        .join("")
    })
    .join("\n")
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 600 840">${labels}</svg>`
}

// Server-side approximation of the studio canvas, using installed system fonts.
export async function composePoster({ design, image, layered, files = [] }) {
  const sharp = await loadSharp()
  const page = design.pages[0]
  const backdrop = layered
    ? await sharp(png(image)).resize(W, H, { fit: "cover", position: "centre" }).png().toBuffer()
    : null
  const base = layered
    ? sharp(backdrop)
    : sharp({ create: { width: W, height: H, channels: 4, background: design.bg } })
  const outlines = new Set()
  if (layered)
    for (const b of page.filter((b) => b.role !== "photo"))
      if (await needsOutline(backdrop, b, design.typography?.[b.id]?.color || design.ink))
        outlines.add(b.id)
  const layers = []
  for (const b of page.filter((b) => b.role === "photo")) {
    if (layered && b.id === "art") continue
    const data = b.id === "art" ? image : files.find((f) => f.id === b.id)?.data
    if (!data) continue
    const box = { width: Math.round(b.w * S), height: Math.round(b.h * S) }
    const input = await sharp(png(data))
      .resize({ ...box, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()
    layers.push({ input, left: Math.round(b.x * S), top: Math.round(b.y * S) })
  }
  layers.push({ input: Buffer.from(textSvg(design, outlines)), left: 0, top: 0 })
  return base.composite(layers).png().toBuffer()
}

export async function saveAesthetic(record, usage) {
  const { folder } = record
  mkdirSync(folder, { recursive: true })
  const save = (name, data) => writeFileSync(join(folder, name), data)
  const json = (value) => JSON.stringify(value, null, 2)
  save(
    "plan.json",
    json({
      checkMode: "relaxed",
      action: record.action,
      status: record.status,
      plan: record.plan ?? null,
      typography: record.design?.typography ?? null,
      pages: record.design?.pages ?? null,
    }),
  )
  save(
    "warnings.json",
    json({ checkMode: "relaxed", count: record.warnings.length, warnings: record.warnings, error: record.error ?? null }),
  )
  save("usage.json", json(usage))
  const saved = ["plan.json", "warnings.json", "usage.json"]
  if (record.image && record.design) {
    save("source.png", png(record.image))
    save("poster.png", await composePoster(record))
    saved.push("source.png", "poster.png")
  }
  return saved
}
