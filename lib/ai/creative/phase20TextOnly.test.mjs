// 글자만 다시 만든 편집본: 원본 포스터에 새 글자만 넣는지 확인합니다. 실제 DB, fal, Blob 을 부르지 않습니다.
import assert from "node:assert/strict"
import { test } from "node:test"
import sharp from "sharp"
import { glyphs, place, poster, solid } from "./phase10Fixture.mjs"
import { scene, studio } from "./phase12EditFixture.mjs"
import { RESULT_URL } from "./phase12Fixture.mjs"
import { sceneChange } from "./sceneChange.ts"

const bytesOf = async (result) => Buffer.from(await new Response(result.file.stream).arrayBuffer())
const raw = (bytes) => sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const blue = await place(1024, 410, [{ input: await glyphs(800, 320, "#1030c0"), left: 112, top: 45 }])
// 분리 결과에는 없는 원본만의 그림(배지 바탕처럼 빠진 부분). 합성본에는 나오지 않습니다.
const badge = await place(1200, 1600, [
  { input: poster }, { input: await solid(70, 70, "#10a0a0"), left: 1080, top: 60 },
])
const BADGE = [1110, 90]

async function edited(api, change) {
  await api.save(scene(change))
  const { edited: key } = await api.poster()
  return { key, png: key && (await bytesOf(await api.edited("png", key))) }
}
async function made(api, body = {}) {
  const { job } = await api.text(body)
  assert.equal((await api.check(job.id)).job.status, "succeeded")
  return job.id
}
const at = ({ data, info }, [x, y]) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 3)]
/** 글자 상자(가림판이 번지는 여백 포함) 밖에서 달라진 픽셀 수와, 안에서 달라진 수 */
async function changes(before, after, boxes) {
  const [a, b] = await Promise.all([raw(before), raw(after)])
  assert.deepEqual([b.info.width, b.info.height], [a.info.width, a.info.height])
  const { width, height } = a.info
  const pad = Math.ceil((width / 160) * 3) + 1
  let outside = 0, inside = 0
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data.readUInt32LE(i) === b.data.readUInt32LE(i)) continue
    const x = (i / 4) % width, y = Math.floor(i / 4 / width)
    const near = boxes.some((box) =>
      x >= box.x * width - pad && x <= (box.x + box.w) * width + pad && y >= box.y * height - pad && y <= (box.y + box.h) * height + pad)
    if (near) inside++
    else outside++
  }
  return { outside, inside }
}
async function boxesOf(api, ids) {
  const { layers, edits } = await api.project()
  return ids.flatMap((id) => [layers.parts.find((part) => part.id === id), ...edits.filter((edit) => edit.part === id).map((edit) => edit.box)])
}
const count = ({ data }, match) => {
  let n = 0
  for (let i = 0; i < data.length; i += 4) if (match(data[i], data[i + 1], data[i + 2])) n++
  return n
}

test("가격만 바꾸면 글자 밖은 원본과 완전히 같고, 이전 글자는 남지 않아요", async () => {
  const api = await studio({ files: { [RESULT_URL]: badge, newPrice: blue } })
  const { png } = await edited(api, { price: { edit: await made(api) } })
  const { outside, inside } = await changes(badge, png, await boxesOf(api, ["price"]))
  assert.equal(outside, 0)
  assert.ok(inside > 1000)
  const image = await raw(png)
  assert.deepEqual(at(image, BADGE), [0x10, 0xa0, 0xa0])
  assert.ok(count(image, (r, g, b) => b > 150 && r < 60 && g < 80) > 1000)
  assert.equal(count(image, (r, g, b) => r > 100 && r < 140 && g < 40 && b < 50), 0) // 이전 가격 색
})

test("포스터가 조각보다 커도 포스터 크기로 그리고 글자 밖은 원본과 같아요", async () => {
  const big = await sharp(badge).resize(1500, 2000).png().toBuffer()
  const api = await studio({ files: { [RESULT_URL]: big, newPrice: blue } })
  const { png } = await edited(api, { price: { edit: await made(api) } })
  assert.equal((await changes(big, png, await boxesOf(api, ["price"]))).outside, 0)
})

test("상품명과 가격을 함께 바꿔도 각각 적용되고 나머지는 원본과 같아요", async () => {
  const api = await studio({ files: { [RESULT_URL]: badge, newPrice: blue } })
  const price = await made(api)
  api.files.newPrice = await place(1024, 205, [{ input: await glyphs(1000, 200, "#208030"), left: 12, top: 2 }])
  const title = await made(api, { part: "title", value: "말차라떼" })
  const { png } = await edited(api, { price: { edit: price }, title: { edit: title } })
  assert.equal((await changes(badge, png, await boxesOf(api, ["price", "title"]))).outside, 0)
  const image = await raw(png)
  assert.ok(count(image, (r, g, b) => b > 150 && r < 60 && g < 80) > 1000)
  assert.ok(count(image, (r, g, b) => g > 110 && r < 60 && b < 80) > 1000)
  assert.equal(count(image, (r, g, b) => r === 0x20 && g === 0x30 && b === 0x20), 0) // 이전 상품명 색
})

test("조각을 하나라도 옮기거나 바꾸면 지금처럼 조각을 모두 합쳐요", async () => {
  const api = await studio({ files: { [RESULT_URL]: badge, newPrice: blue } })
  const edit = await made(api)
  const keys = new Set()
  for (const change of [
    { price: { edit, dx: 1 } },
    { price: { edit }, product: { size: 90 } },
    { price: { edit }, title: { tint: "#1f4fbf" } },
    { price: { edit }, product: { visible: false } },
  ]) {
    const { key, png } = await edited(api, change)
    keys.add(key)
    assert.deepEqual(at(await raw(png), BADGE), [0xf4, 0xe9, 0xd8], JSON.stringify(change)) // 조각에는 배지가 없음
  }
  // 지운 조각이 있을 때
  const less = JSON.parse(scene({ price: { edit } }))
  less.parts = less.parts.filter((part) => part.id !== "title")
  await api.save(JSON.stringify(less))
  const { edited: key } = await api.poster()
  assert.deepEqual(at(await raw(await bytesOf(await api.edited("png", key))), BADGE), [0xf4, 0xe9, 0xd8])
  assert.equal(keys.size, 4)
})

test("미리보기와 PNG가 같은 그림이고, 잠금은 그림을 바꾸지 않으며, 되돌리면 원본이에요", async () => {
  const api = await studio({ files: { [RESULT_URL]: badge, newPrice: blue } })
  const edit = await made(api)
  const { key, png } = await edited(api, { price: { edit } })
  const preview = await bytesOf(await api.edited("webp", key))
  const expected = await sharp(png).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 86 }).toBuffer()
  assert.ok(preview.equals(expected))

  const locked = await edited(api, { price: { edit, locked: true }, product: { locked: true } })
  assert.equal(locked.key, key)
  assert.ok(locked.png.equals(png))

  assert.equal((await edited(api, {})).key, null)
  assert.ok((await bytesOf(await api.service.file(api.get, "1", "poster.png"))).equals(badge))
})

test("무엇이 바뀌었는지 가르는 기준", () => {
  const originals = JSON.parse(scene()).parts
  const change = (value) => sceneChange(JSON.parse(scene(value)).parts, originals)
  assert.equal(change({}), "none")
  assert.equal(change({ product: { locked: true } }), "none")
  assert.equal(change({ title: { angle: 360, edit: "3" } }), "text")
  assert.equal(change({ product: { edit: "3" } }), "other")
  assert.equal(change({ title: { edit: "3", opacity: 0.5 } }), "other")
  assert.equal(sceneChange([...originals].reverse(), originals), "other")
  assert.equal(sceneChange([...originals, { ...originals[1], id: "product_copy_1" }], originals), "other")
})
