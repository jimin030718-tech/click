// Local only. Compare decoded RGBA values, including alpha. No image uploads.
import sharp from "sharp"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { referenceKnowledge } from "./referenceKnowledge.mjs"
import assert from "node:assert/strict"
const json = (file) => JSON.parse(readFileSync(file, "utf8"))
const catalog = json("reference/CLICK_reference_catalog_213.json").references
const { reviewedReferenceIds } = json("reference/phase6-visual-review.json")
const ids = new Set(catalog.map((c) => c.id))
assert.equal(ids.size, catalog.length)
for (const id of reviewedReferenceIds) assert.ok(ids.has(id))
for (const p of referenceKnowledge)
  for (const id of p.evidenceReferenceIds)
    assert.ok(reviewedReferenceIds.includes(id))
console.log({
  catalog: ids.size,
  previousVisualReviews: new Set(reviewedReferenceIds).size,
})
async function diff(a, b, mask) {
  const read = (file) =>
    sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const [first, last] = await Promise.all([read(a), read(b)])
  const { width, height } = first.info
  assert.equal(width, last.info.width)
  assert.equal(height, last.info.height)
  assert.equal(first.info.channels, 4)
  assert.equal(last.info.channels, 4)
  let inside = 0,
    outside = 0
  for (let i = 0; i < width * height; i++) {
    if (first.data.readUInt32BE(4 * i) === last.data.readUInt32BE(4 * i))
      continue
    if (mask(i, i % width, Math.floor(i / width))) inside++
    else outside++
  }
  console.log(b, { width, height, inside, outside })
  assert.ok(inside > 0)
  assert.equal(outside, 0)
}
for (const [run, id] of [
  ["20261222174848287-aa667ff1", "premium-latte-price"],
  ["20261222175410700-1a0e3815", "brush-latte-title"],
  ["20261222175410700-1a0e3815", "burger-price"],
]) {
  const root = join(".tmp-press/phase6-edits-" + run, id)
  const mask = await sharp(join(root, "mask.png"))
    .ensureAlpha()
    .raw()
    .toBuffer()
  await diff(
    join(root, "original.png"),
    join(root, "edited.png"),
    (i) => mask[i * 4] === 255,
  )
}
const { rect: r } = json(".tmp-phase7-proof/edit.json")
await diff(
  ".tmp-phase7-proof/before.png",
  ".tmp-phase7-proof/after.png",
  (_, x, y) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height,
)
