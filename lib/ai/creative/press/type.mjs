import opentype from "opentype.js"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { openFonts } from "./fonts.mjs"
const cache = new Map()
const local = (name) =>
  fileURLToPath(new URL("./node_modules/press-fonts/" + name, import.meta.url))
export function font(id) {
  if (!Object.hasOwn(openFonts, id)) throw Error("Unknown font")
  if (!cache.has(id))
    cache.set(id, opentype.loadSync(local(openFonts[id] + ".ttf")))
  return cache.get(id)
}
export function embed(ids) {
  const css = [],
    licenses = new Set()
  for (const id of ids) {
    const name = openFonts[id]
    licenses.add(
      readFileSync(
        local(name.split("-")[0].toLowerCase() + "-OFL.txt"),
        "utf8",
      ),
    )
    css.push(
      `@font-face{font-family:p-${id};src:url(data:font/ttf;base64,${readFileSync(local(name + ".ttf")).toString("base64")}) format('truetype')}`,
    )
  }
  return (
    "<metadata><![CDATA[" +
    [...licenses].join("\n") +
    "]]></metadata><style>" +
    css.join("") +
    "</style>"
  )
}
const rad = (d) => (d * Math.PI) / 180
const rotate = (x, y, a) => [
  x * Math.cos(rad(a)) - y * Math.sin(rad(a)),
  x * Math.sin(rad(a)) + y * Math.cos(rad(a)),
]
function bounds(points) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
export function shape(b) {
  const {
    size,
    tracking = 0,
    leading = 115,
    angle = 0,
    align = "left",
    vertical = false,
    radius = 0,
    stroke = 0,
    shadow = 0,
  } = b
  if (
    ![size, tracking, leading, angle, radius, stroke, shadow, b.x, b.y].every(
      Number.isFinite,
    ) ||
    size < 10 ||
    size > 300 ||
    stroke < 0 ||
    stroke > 4 ||
    shadow < 0 ||
    shadow > 4 ||
    leading < 90 ||
    leading > 200 ||
    !["left", "center", "right"].includes(align) ||
    !b.text ||
    b.text.length > 120
  )
    throw Error("Invalid type parameters")
  if (b.outline && !/^#[0-9a-f]{6}$/i.test(b.outline))
    throw Error("Invalid outline")
  if (
    b.id === "price" &&
    (vertical ||
      radius ||
      angle ||
      b.split ||
      b.text.includes("\n") ||
      b.runs?.length)
  )
    throw Error("Price must stay intact")
  let text = b.text.normalize("NFC")
  if (b.split) text = text.slice(0, b.split) + "\n" + text.slice(b.split)
  const glyphs = [],
    points = []
  let index = 0
  for (const [lineNo, line] of text.split("\n").entries()) {
    if (!line.trim() || /^[,.)원]/.test(line) || /[（(]$/.test(line))
      throw Error("Unsafe line break")
    let pen = 0
    const row = []
    for (const char of line) {
      const run = b.runs?.find((r) => index >= r.from && index < r.to) || {}
      index++
      const face = run.font || b.font,
        f = font(face),
        g = f.charToGlyph(char),
        s = run.size ?? size
      if (!g.index) throw Error("Missing glyph " + face + " " + char)
      const sx = run.sx ?? b.sx ?? 1,
        sy = run.sy ?? b.sy ?? 1,
        turn = run.angle ?? 0
      if (
        ![s, sx, sy, turn].every(Number.isFinite) ||
        s < 10 ||
        s > 300 ||
        Math.min(sx, sy) < 0.45 ||
        Math.max(sx, sy) > 2
      )
        throw Error("Invalid glyph")
      const advance = ((g.advanceWidth * s) / f.unitsPerEm) * sx
      const color = run.color || b.color
      if (!/^#[0-9a-f]{6}$/i.test(color)) throw Error("Invalid color")
      if (char !== " ")
        row.push({
          char,
          face,
          s,
          sx,
          sy,
          turn,
          color,
          path: g.getPath(0, 0, s),
          advance,
          mid: pen + advance / 2,
        })
      pen += (vertical ? s : advance) + tracking
    }
    const width = pen - tracking
    if (radius && width > 2 * Math.PI * Math.abs(radius))
      throw Error("Arc overflow")
    for (const g of row) {
      const { path, mid, advance, sx, sy } = g
      const theta = radius ? (mid - width / 2) / radius : 0
      const a = g.turn + (theta * 180) / Math.PI
      const baseline = (lineNo * size * leading) / 100
      const x = vertical
        ? -baseline
        : radius
          ? radius * Math.sin(theta)
          : mid - width / 2
      const y = vertical ? mid : baseline + radius * (1 - Math.cos(theta))
      const [ox, oy] = rotate(x, y, angle)
      const bb = path.getBoundingBox()
      const corners = []
      for (const xx of [bb.x1, bb.x2])
        for (const yy of [bb.y1, bb.y2]) {
          const [dx, dy] = rotate(xx * sx - advance / 2, yy * sy, a + angle)
          corners.push([ox + dx, oy + dy])
        }
      points.push(...corners)
      glyphs.push({
        ...g,
        box: bounds(corners),
        matrix: `translate(${ox} ${oy}) rotate(${a + angle}) translate(${-advance / 2} 0) scale(${sx} ${sy})`,
      })
    }
  }
  const [l, t, r, d] = bounds(points)
  const pad = stroke + shadow
  const left = b.x - (r - l) * { left: 0, center: 0.5, right: 1 }[align]
  const box = [left - pad, b.y - pad, left + r - l + pad, b.y + d - t + pad]
  const render = (editable) => {
    const body = glyphs
      .map((g) => {
        const attrs = `transform="${g.matrix}" fill="${g.color}" stroke="${
          stroke ? b.outline || g.color : "none"
        }" stroke-width="${stroke}" stroke-linejoin="round"`
        return editable
          ? `<text ${attrs} font-size="${g.s}" font-family="p-${g.face}">${g.char.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</text>`
          : `<path ${attrs} d="${g.path.toPathData(3)}"/>`
      })
      .join("")
    return `<g transform="translate(${left - l} ${b.y - t})">${
      shadow
        ? `<g transform="translate(${shadow} ${shadow})" opacity=".2">${body}</g>`
        : ""
    }${body}</g>`
  }
  return { box, render, faces: glyphs.map((g) => g.face), glyphs }
}
