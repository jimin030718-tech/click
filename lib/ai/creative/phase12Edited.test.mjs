// Phase 12: 저장한 편집본 보여 주기, 조각의 앞뒤 순서. 실제 DB, fal, Blob 을 부르지 않습니다.
import assert from "node:assert/strict"
import { test } from "node:test"
import sharp from "sharp"
import { glyphs, H, layers, place, poster, solid, W } from "./phase10Fixture.mjs"
import { quiet, scene, studio } from "./phase12EditFixture.mjs"
import { jsonRequest, RESULT_URL } from "./phase12Fixture.mjs"

// ---- 저장한 편집본 ----
const bytesOf = async (result) => Buffer.from(await new Response(result.file.stream).arrayBuffer())
const pixel = async (bytes, x, y) =>
  [...(await sharp(bytes).ensureAlpha().extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())]

test("편집본: 저장하면 목록에 번호가 생기고, 미리보기와 PNG가 새 가격을 보여 줘요", async () => {
  const blue = await place(1024, 410, [{ input: await glyphs(800, 320, "#1030c0"), left: 112, top: 45 }])
  const api = await studio({ files: { newPrice: blue } })
  assert.equal((await api.poster()).edited, null)
  const { job } = await api.text()
  await api.check(job.id)
  // 새 글자를 만들기만 하고 적용하지 않았으면 아직 원본
  assert.equal((await api.poster()).edited, null)
  await api.save(scene({ price: { edit: job.id } }))
  const { edited } = await api.poster()
  assert.match(edited, /^[0-9a-f]{16}$/)

  const png = await bytesOf(await api.edited("png", edited))
  const size = await sharp(png).metadata()
  assert.deepEqual([size.format, size.width, size.height], ["png", W, H])
  const { box } = (await api.project()).edits[0]
  const { data, info } = await sharp(png).removeAlpha()
    .extract({ left: Math.round(box.x * W), top: Math.round(box.y * H), width: Math.round(box.w * W), height: Math.round(box.h * H) })
    .raw().toBuffer({ resolveWithObject: true })
  let blues = 0, reds = 0
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 2] > 150 && data[i] < 60) blues++
    if (data[i] > 100 && data[i + 2] < 60) reds++
  }
  assert.ok(blues > 1000 && reds === 0, `${blues}, ${reds}`)
  assert.equal((await sharp(await bytesOf(await api.edited("webp", edited))).metadata()).format, "webp")
  // 원본은 그대로 남아 있음
  assert.deepEqual(await bytesOf(await api.service.file(api.get, "1", "poster.png")), poster)

  await api.save(scene())
  assert.equal((await api.poster()).edited, null) // 처음 상태로 되돌리면 다시 원본
})

test("편집본: 미리보기는 편집 상태마다 한 번만 만들고, 바뀌기 전 번호로는 주지 않아요", async () => {
  const api = await studio()
  await api.save(scene({ title: { dx: 5 } }))
  const first = (await api.poster()).edited
  let writes = 0
  const save = api.storage.save
  api.storage.save = (...args) => (writes++, save(...args))
  const image = await bytesOf(await api.edited("webp", first))
  assert.deepEqual(await bytesOf(await api.edited("webp", first)), image)
  assert.equal(writes, 1)
  await api.save(scene({ title: { dx: 9 } }))
  const second = (await api.poster()).edited
  assert.notEqual(second, first)
  for (const type of ["webp", "png"]) {
    const old = await api.edited(type, first)
    assert.deepEqual([old.status, old.code], [409, "changed"])
  }
  assert.notDeepEqual(await bytesOf(await api.edited("webp", second)), image)
  // 편집하지 않은 포스터에는 편집본이 없음
  await api.save(scene())
  assert.equal((await api.edited("webp", second)).status, 409)
  assert.equal((await api.service.file(api.get, "1", "edited.json")).status, 404)
})

test("편집본: 준비하지 못하면 원본인 척하지 않아요", async () => {
  const api = await studio()
  await api.save(scene({ title: { dx: 5 } }))
  const { edited } = await api.poster()
  const read = api.storage.read
  api.storage.read = async (project, name) => {
    if (name === "scene.json") throw new Error("offline")
    return read(project, name)
  }
  const item = await quiet(() => api.poster())
  assert.deepEqual([item.id, item.edited], ["1", undefined]) // null(편집 안 함)과 구분
  assert.equal((await quiet(() => api.edited("webp", edited))).status, 503)
  api.storage.read = async (project, name) => (name === "part-title.png" ? null : read(project, name))
  for (const type of ["webp", "png"]) assert.equal((await quiet(() => api.edited(type, edited))).status, 503)
})

test("편집본: 남에게 보이지 않고, 그리는 사이에 지운 포스터의 파일을 남기지 않아요", async () => {
  const api = await studio()
  await api.save(scene({ title: { dx: 5 } }))
  const { edited } = await api.poster()
  for (const [user, status] of [["102", 404], ["999", 403], [null, 401]]) {
    api.state.user = user
    assert.equal((await api.edited("png", edited)).status, status)
  }
  api.state.user = "101"
  const save = api.storage.save
  api.storage.save = async (project, name, ...rest) => {
    if (name === "edited.json") await api.service.remove(jsonRequest("projects/1", {}, { method: "DELETE" }), "1")
    return save(project, name, ...rest)
  }
  assert.equal((await api.edited("webp", edited)).status, 404)
  assert.equal(api.storage.files.size, 0)
})

// ---- 조각의 앞뒤 순서 ----
// 원본: 상품명 끝이 상품 뒤에 있고, 장식이 상품 앞에 있음
const scenery = {
  decoration: await place(W, H, [{ input: await solid(160, 160, "#20a040"), left: 420, top: 850 }]),
  title: await place(W, H, [{ input: await solid(600, 120, "#203020"), left: 300, top: 500 }]),
}
const compose = (names, set = { ...layers, ...scenery }) =>
  place(W, H, names.map((id) => ({ input: set[id] })), "#f4e9d8")
const overlapped = async (set) => ({ ...scenery, ...set, [RESULT_URL]: await compose(["title", "product", "decoration", "price"], { ...layers, ...scenery, ...set }) })
const orderOf = async (api) => (await api.project()).layers.parts.map((part) => part.id)

test("순서: 원본에서 앞에 있던 장식은 앞으로, 뒤에 있던 상품명 끝은 뒤로 가요", async () => {
  // 상품명의 약 7%만 상품과 겹침
  const title = await place(W, H, [{ input: await solid(600, 120, "#203020"), left: 300, top: 490 }])
  const api = await studio({ files: await overlapped({ title }) })
  assert.deepEqual(await orderOf(api), ["background", "title", "product", "decoration", "price"])
  assert.equal(api.fal.calls.submit, 2) // 생성과 분리뿐
})

test("순서: 원본과 비슷해도 상품명을 읽기 어렵게 가리면 상품명을 앞에 둬요", async () => {
  const covered = await place(W, H, [{ input: await solid(600, 120, "#203020"), left: 300, top: 560 }])
  assert.deepEqual(await orderOf(await studio({ files: await overlapped({ title: covered }) })),
    ["background", "product", "decoration", "title", "price"])
  // 전체로는 조금이지만 획 하나가 통째로 가려짐
  const stroke = await place(W, H, [
    { input: await solid(600, 120, "#203020"), left: 300, top: 440 },
    { input: await solid(60, 20, "#203020"), left: 600, top: 620 },
  ])
  assert.deepEqual(await orderOf(await studio({ files: await overlapped({ title: stroke }) })),
    ["background", "product", "decoration", "title", "price"])
})

test("순서: 겹치지 않거나 원본과 같으면 바꾸지 않아요", async () => {
  assert.deepEqual(await orderOf(await studio()), ["background", "product", "title", "price"])
  const same = { ...scenery, [RESULT_URL]: await compose(["decoration", "product", "title", "price"]) }
  assert.deepEqual(await orderOf(await studio({ files: same })), ["background", "decoration", "product", "title", "price"])
})

test("순서: 예전에 나눈 포스터도 열 때 무료로 맞추고, 저장한 배치는 그대로 둬요", async () => {
  const title = await place(W, H, [{ input: await solid(600, 120, "#203020"), left: 300, top: 490 }])
  const api = await studio({ files: await overlapped({ title }) })
  const key = `${api.rows[0].project}/layers.json`
  // 이 기능이 없을 때 저장한 모양으로 되돌림
  const old = JSON.parse(api.storage.files.get(key))
  delete old.ordered
  const before = ["background", "decoration", "product", "title", "price"]
  old.parts.sort((a, b) => before.indexOf(a.id) - before.indexOf(b.id))
  const legacy = Buffer.from(JSON.stringify(old))
  api.storage.files.set(key, legacy)
  const saved = { version: 3, parts: before.map((id) => ({ id, dx: id === "price" ? 4 : 0, dy: 0, size: 100, angle: 0, opacity: 1, visible: true })) }
  assert.equal((await api.save(JSON.stringify(saved))).saved, true)
  const { edited } = await api.poster()
  const calls = api.fal.sent.length

  // 순서를 저장하지 못해도 편집은 열림
  const save = api.storage.save
  api.storage.save = async () => { throw new Error("offline") }
  assert.deepEqual(await quiet(() => orderOf(api)), before)
  api.storage.save = save

  const project = await api.project()
  assert.deepEqual(project.layers.parts.map((part) => part.id), ["background", "title", "product", "decoration", "price"])
  assert.deepEqual(project.scene, saved)
  assert.equal((await api.poster()).edited, edited)
  assert.deepEqual([api.fal.sent.length, api.rows.length], [calls, 2])
  // 두 번째부터는 다시 계산하지 않음
  let writes = 0
  api.storage.save = (...args) => (writes++, save(...args))
  await api.project()
  assert.equal(writes, 0)
  // 편집본은 저장한 순서대로 그림: 장식이 상품 뒤
  const png = await bytesOf(await api.edited("png", edited))
  assert.deepEqual((await pixel(png, 500, 950)).slice(0, 3), [0xb0, 0x20, 0x30])
})
