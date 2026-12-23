import { toScene } from "./handoff.mjs"
import sharp from "sharp"
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { shape, embed } from "./type.mjs"
import { copy } from "./brief.mjs"

// Conservative single-glass estimate on a smooth background, never an occlusion mask.
export async function locate(input) {
  const a = await sharp(input).resize(300, 420).greyscale().raw().toBuffer()
  const rows = []
  for (let y = 0; y < 420; y += 10) {
    const hits = []
    for (let x = 0; x < 300; x += 10) {
      let count = 0
      for (let i = x; i < x + 10; i++)
        for (let j = y; j < y + 10; j++) {
          const k = j * 300 + i
          if (i < 299 && Math.abs(a[k] - a[k + 1]) > 9) count++
        }
      if (count >= 4) hits.push(x)
    }
    if (hits.length >= 2) rows.push([hits[0], y, hits.at(-1) + 10, y + 10])
  }
  if (rows.length < 6) throw Error("Product unclear; manual review required")
  return [
    2 * Math.min(...rows.map((r) => r[0])) - 6,
    2 * rows[0][1] - 10,
    2 * Math.max(...rows.map((r) => r[2])) + 6,
    2 * rows.at(-1)[3] + 8,
  ]
}
export const overlaps = ([l, t, r, b], [x, y, u, v], gap = 5) =>
  l < u + gap && r > x - gap && t < v + gap && b > y - gap
export function position(layers, protectedAreas) {
  const occupied = [...protectedAreas]
  const out = []
  for (const layer of layers) {
    if (Object.hasOwn(copy, layer.id) && layer.text !== copy[layer.id])
      throw Error("Copy mismatch")
    const variants = [layer]
    if (layer.id === "note")
      for (let size = layer.size - 1; size >= 20; size--)
        variants.push({ ...layer, size })
    const valid = (box) =>
      box[0] >= 20 &&
      box[1] >= 20 &&
      box[2] <= 580 &&
      box[3] <= 820 &&
      !occupied.some((b) => overlaps(box, b))
    let adjusted
    for (const variant of variants) {
      const sh = shape(variant)
      for (let step = 0; step <= 180 && !adjusted; step += 2) {
        for (const [dx, dy] of [
          [0, step],
          [0, -step],
          [step, 0],
          [-step, 0],
        ]) {
          const box = sh.box.map((n, i) => n + (i % 2 ? dy : dx))
          if (valid(box)) {
            adjusted = { ...variant, x: variant.x + dx, y: variant.y + dy, box }
            break
          }
        }
      }
      if (adjusted) break
    }
    if (!adjusted) throw Error("No safe position: " + layer.id)
    occupied.push(adjusted.box)
    out.push(adjusted)
  }
  return out
}
export async function publish(source, scene, dir) {
  const {
    frame: [x, y, w],
    paper,
    decor = "",
    layers,
  } = scene
  const ratio = w / 600
  const product = (await locate(source)).map(
    (n, i) => n * ratio + (i % 2 ? y : x),
  )
  if (product[0] < 0 || product[1] < 0 || product[2] > 600 || product[3] > 840)
    throw Error("Product cropped")
  for (const panel of scene.panels || [])
    if (overlaps(product, panel, 1)) throw Error("Panel masks product")
  for (const id of Object.keys(copy))
    if (layers.filter((b) => b.id === id).length !== 1)
      throw Error("Missing or duplicate " + id)
  const placed = position(layers, [product])
  const shapes = placed.map(shape)
  const svg = (body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 600 840" width="1500" height="2100">${body}</svg>`
  const img = `<rect width="600" height="840" fill="${paper}"/><image x="${x}" y="${y}" width="${w}" height="${840 * ratio}" xlink:href="data:image/png;base64,${readFileSync(source).toString("base64")}"/>${decor}`
  const proof = svg(img + shapes.map((s) => s.render(false)).join(""))
  const editable = svg(
    embed(new Set(shapes.flatMap((s) => s.faces))) +
      img +
      shapes.map((s) => s.render(true)).join(""),
  )
  mkdirSync(dir, { recursive: true })
  const save = (file, data) => writeFileSync(join(dir, file), data)
  save(
    "background.png",
    await sharp(Buffer.from(svg(img)))
      .png()
      .toBuffer(),
  )
  save("scene.json", JSON.stringify(toScene(placed, paper), null, 2))
  save("poster.svg", editable)
  save("preview.svg", proof)
  save("poster.png", await sharp(Buffer.from(proof)).png().toBuffer())
  save(
    "layout.json",
    JSON.stringify(
      { ...scene, product, placed, review: "Manual proof required" },
      null,
      2,
    ),
  )
  return placed
}
