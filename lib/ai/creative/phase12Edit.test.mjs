// Phase 12 PR 3: 분리, 글자 수정, 편집 상태 저장. 실제 DB, fal, Blob 을 부르지 않습니다.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import sharp from "sharp"
import { glyphs, H, layers, place, poster, solid, W } from "./phase10Fixture.mjs"
import {
  DAY, ENV, fakeFal, jsonRequest, memoryLedger, memoryStorage, orderRequest, ORIGIN, RESULT_URL,
} from "./phase12Fixture.mjs"
import { createGenerator } from "./service/generate.ts"
import { CLAIM_MS } from "./service/ledger.ts"
import { createCreativeService, toFileResponse } from "./service/service.ts"

const names = ["background", "decoration", "product", "title", "price"]
const PRICE = await place(1024, 410, [{ input: await glyphs(800, 320, "#7a1020"), left: 112, top: 45 }])

async function studio({ env, split = true, files: change = {} } = {}) {
  const clock = { now: Date.UTC(2026, 11, 24, 3) }
  const { ledger, rows } = memoryLedger(clock)
  const fal = fakeFal()
  const storage = memoryStorage()
  const files = { [RESULT_URL]: poster, price: PRICE, ...layers, ...change }
  files.newPrice = files.newPrice ?? PRICE
  const state = { user: "101", downloads: 0 }
  const service = createCreativeService({
    env: { ...ENV, CLICK_CREATIVE_DAILY_USD: "20", ...env },
    userId: async () => state.user,
    ledger: () => ledger,
    storage: () => storage,
    generator: (saved) => createGenerator({
      falKey: "test-only", storage: saved, send: fal.send, now: () => clock.now,
      download: async (url) => {
        state.downloads++
        assert.ok(files[url], url)
        return files[url]
      },
    }),
    now: () => clock.now,
  })
  const get = new Request(`${ORIGIN}/api/creative/status`)
  const api = {
    service, rows, clock, fal, storage, state, get, files,
    check: (id) => service.job(get, id),
    split: (body = {}, origin) =>
      service.edit(jsonRequest("jobs", { kind: "split", parentId: "1", consent: "yes", ...body }, { origin })),
    inspect: (body = {}) =>
      service.check(jsonRequest("check", { parentId: "1", part: "price", value: "8,500원", scene: scene(), ...body })),
    text: (body = {}) =>
      service.edit(jsonRequest("jobs", {
        kind: "text", key: randomUUID(), parentId: "1", part: "price", value: "8,500원", scene: scene(), consent: "yes", ...body,
      })),
    save: (value, id = "1") => service.save(jsonRequest("projects/1", JSON.parse(value), { method: "PUT" }), id),
    project: () => service.project(get, "1"),
  }
  await service.create(await orderRequest())
  assert.equal((await api.check("1")).job.status, "succeeded")
  if (split) {
    fal.script.files = names
    fal.script.cost = 0.38
    const { job } = await api.split()
    assert.equal((await api.check(job.id)).job.status, "succeeded")
    fal.script.files = ["newPrice"]
    fal.script.cost = 0.055
  }
  return api
}
const scene = (change = {}, version = 1) =>
  JSON.stringify({
    version,
    parts: ["background", "product", "title", "price"].map((id) => ({
      id, dx: 0, dy: 0, size: 100, angle: 0, opacity: 1, visible: true, ...change[id],
    })),
  })
async function quiet(run) {
  const original = console.error
  console.error = () => {}
  try {
    return await run()
  } finally {
    console.error = original
  }
}
const money = ({ rows }) => rows.map((row) => [row.kind, row.status, row.costUsd])

test("분리: 접수 → 완료 → 조각 저장까지 이어지고 원본과 같은 폴더를 써요", async () => {
  const api = await studio({ split: false })
  const { fal, rows, service, get } = api
  assert.equal((await api.project()).layers, null)
  fal.script.files = names
  fal.script.cost = 0.38
  fal.script.state = Response.json({ status: "IN_PROGRESS" })
  const { job, created } = await api.split()
  assert.deepEqual([created, job.status, job.kind, job.parentId], [true, "submitted", "split", "1"])
  // 새로고침해도 진행 중인 분리를 찾을 수 있음
  assert.equal((await api.project()).active.id, job.id)
  assert.equal((await service.status(get)).active.parentId, "1")
  fal.script.state = undefined
  assert.equal((await api.check(job.id)).job.status, "succeeded")
  assert.deepEqual([rows[1].project === rows[0].project, rows[1].parent, rows[1].costUsd], [true, "1", 0.38])

  const project = await api.project()
  // 비어 있는 장식 조각은 빠짐
  assert.deepEqual(project.layers.parts.map((part) => part.id), ["background", "product", "title", "price"])
  assert.deepEqual([project.layers.width, project.layers.height, project.scene, project.edits], [W, H, null, []])
  assert.equal(project.layers.reveal.price.verdict, "clear")
  for (const { id } of project.layers.parts) {
    const response = toFileResponse(await service.file(get, "1", `part-${id}.png`), false)
    assert.equal(response.headers.get("content-type"), "image/png")
  }
  assert.doesNotMatch(JSON.stringify(project), /fal-|Usd|blob|base64/i)
  for (const name of ["layers.json", "scene.json", "project.json", "part-secret.png", "../part-price.png"])
    assert.equal((await service.file(get, "1", name)).status, 404)
})

test("분리와 글자 수정의 상태 주소에 세 번째 칸을 넣지 않아요 (405)", async () => {
  const api = await studio()
  const { job } = await api.text()
  await api.check(job.id)
  const paths = api.fal.sent.map((item) => item.path).filter((path) => path.includes("queue.fal.run"))
  assert.deepEqual(paths.filter((path) => !path.includes("/requests/")), [
    "https://queue.fal.run/google/nano-banana-3",
    "https://queue.fal.run/google/nano-banana-3/layer-decomposition",
    "https://queue.fal.run/google/nano-banana-3/edit",
  ])
  for (const path of paths.filter((item) => item.includes("/requests/")))
    assert.match(path, /^https:\/\/queue\.fal\.run\/google\/nano-banana-3\/requests\//)
  const [split, text] = api.fal.sent.filter((item) => item.body && !item.body.messages).slice(-2)
  assert.deepEqual([split.body.layers.length, split.body.resolution, split.body.aspect_ratio], [5, "2K", "3:4"])
  assert.deepEqual(
    [text.body.resolution, text.body.background, text.body.output_format, text.body.sync_mode, text.body.image_urls.length, "mask_url" in text.body],
    ["1K", "transparent", "png", false, 1, false],
  )
  for (const item of [split, text])
    assert.deepEqual([item.headers["X-Fal-No-Retry"], item.headers["X-Fal-Store-IO"]], ["1", "0"])
})

test("같은 포스터는 한 번만 나눠요. 동시에 눌러도, 끝난 뒤 다시 눌러도 유료 호출은 1번이에요", async () => {
  const api = await studio({ split: false, env: { CLICK_CREATIVE_DAILY_SPLIT: "9" } })
  api.fal.script.files = names
  const results = await Promise.all([api.split(), api.split(), api.split()])
  assert.deepEqual(results.map((item) => item.job?.id), ["2", "2", "2"])
  await api.check("2")
  const again = await api.split({ consent: "" })
  assert.deepEqual([again.created, again.job.id, api.fal.calls.submit], [false, "2", 2])
})

test("분리에 실패하면 원본은 그대로이고, 비용이 든 실패만 횟수에 들어가요", async () => {
  const broken = await studio({ split: false, files: { background: await solid(W, H, "#00aa55") } })
  broken.fal.script.files = names
  broken.fal.script.cost = 0.38
  await broken.split()
  const { job } = await broken.check("2")
  assert.equal(job.status, "failed")
  assert.match(job.message, /나누지 못했어요.*그대로 저장.*횟수에 포함/)
  assert.deepEqual(money(broken)[1], ["split", "failed", 0.38])
  assert.equal((await broken.project()).layers, null)
  assert.equal((await broken.service.file(broken.get, "1", "poster.png")).ok, true)
  assert.equal((await broken.split()).code, "limit")

  // 조각 개수가 다름 / fal 서버 오류 / 입력 거절
  for (const [script, expected] of [
    [{ files: names.slice(0, 4) }, ["split", "failed", 0.05]],
    [{ result: Response.json({}, { status: 500 }) }, ["split", "cancelled", 0]],
    [{ result: Response.json({}, { status: 422 }) }, ["split", "unknown", null]],
    [{ submit: Response.json({}, { status: 422 }) }, ["split", "cancelled", 0]],
    [{ submit: new TypeError("reset") }, ["split", "unknown", null]],
  ]) {
    const api = await studio({ split: false })
    Object.assign(api.fal.script, script)
    const result = await api.split()
    if (result.ok) await api.check("2")
    assert.deepEqual(money(api)[1], expected)
  }
  // 비용 없이 실패했으면 다시 할 수 있음
  const retry = await studio({ split: false })
  retry.fal.script.submit = Response.json({}, { status: 422 })
  await retry.split()
  delete retry.fal.script.submit
  retry.fal.script.files = names
  assert.equal((await retry.split()).created, true)
})

test("분리 전에 저장한 포스터를 못 읽으면 유료 호출을 하지 않아요", async () => {
  const api = await studio({ split: false })
  api.storage.state.broken = true
  assert.equal((await api.split()).ok, false)
  assert.deepEqual([money(api)[1], api.fal.calls.submit], [["split", "cancelled", 0], 1])
})

test("무료 검사는 예약도 호출도 하지 않고, 잘못된 입력은 이유를 알려 줘요", async () => {
  const api = await studio()
  const calls = api.fal.sent.length
  const { check } = await api.inspect()
  assert.deepEqual([check.value, check.previous, check.ghost.verdict, check.wide], ["8,500원", "6,500원", "clear", null])
  assert.match(check.hidden, /^data:image\/webp/)
  const wide = (await api.inspect({ value: "1,250,000원" })).check.wide
  assert.match(wide.preview, /^data:image\/webp/)
  for (const [body, message] of [
    [{ value: "6500" }, /지금 가격과 같/],
    [{ value: "공짜" }, /숫자로/],
    [{ part: "title", value: "특가 세트" }, /상품명만/],
    [{ part: "product" }, /가격이나 상품명/],
    [{ scene: "{}" }, /캔버스 상태/],
    [{ scene: scene({ price: { visible: false } }) }, /화면에 표시/],
    [{ scene: scene({ price: { edit: "999" } }) }, /캔버스 상태/],
  ]) {
    const result = await api.inspect(body)
    assert.equal(result.status, 400)
    assert.match(result.message, message)
    assert.doesNotMatch(result.message, /객체/)
  }
  assert.deepEqual([api.fal.sent.length, api.rows.length], [calls, 2])
})

test("글자 수정: 원래 상자를 지키고 자리 밖 픽셀은 하나도 바뀌지 않아요", async () => {
  const api = await studio()
  const moved = scene({ price: { dx: 3, dy: -2 }, product: { angle: 15 } })
  const { job } = await api.text({ scene: moved })
  assert.deepEqual([job.kind, job.status], ["text", "submitted"])
  assert.equal((await api.check(job.id)).job.status, "succeeded")
  assert.deepEqual(money(api)[2], ["text", "succeeded", 0.055])
  const { edits, layers: found } = await api.project()
  const original = found.parts.find((part) => part.id === "price")
  assert.deepEqual([edits[0].key, edits[0].part, edits[0].value, edits[0].previous], [job.id, "price", "8,500원", "6,500원"])
  assert.deepEqual(edits[0].box, { x: original.x, y: original.y, w: original.w, h: original.h })
  const { file } = await api.service.file(api.get, "1", `edit-${job.id}.png`)
  const size = await sharp(Buffer.from(await new Response(file.stream).arrayBuffer())).metadata()
  assert.deepEqual([size.width, size.height], [Math.round(original.w * W), Math.round(original.h * H)])
  // 장부에는 글자 내용이 남지 않음
  assert.doesNotMatch(JSON.stringify(api.rows), /8,500|딸기/)
})

test("길어진 글자는 상자를 고르고, 미리보기와 같은 상자에만 동의할 수 있어요", async () => {
  const wideImage = await place(1024, 205, [{ input: await glyphs(1000, 200, "#7a1020"), left: 12, top: 2 }])
  const api = await studio({ files: { newPrice: wideImage } })
  const value = "12,500원"
  const { check } = await api.inspect({ value })
  const calls = api.fal.calls.submit
  assert.match((await api.text({ value })).message, /먼저 선택/)
  assert.match((await api.text({ value, fit: "wide", agreed: "old" })).message, /미리보기와 상자가 다릅니다/)
  assert.deepEqual([api.fal.calls.submit, api.rows.length], [calls, 2])
  const { job } = await api.text({ value, fit: "wide", agreed: check.wide.key })
  assert.equal((await api.check(job.id)).job.status, "succeeded")
  const { edits, layers: found } = await api.project()
  assert.ok(edits[0].box.w > found.parts.find((part) => part.id === "price").w)
})

test("이전 글자가 남아 있을 수 있으면 직접 확인해야 접수해요", async () => {
  const ghost = await place(W, H, [{ input: layers.price }], "#f4e9d8")
  const api = await studio({ files: { background: ghost } })
  assert.equal((await api.inspect()).check.ghost.verdict, "suspected")
  assert.match((await api.text()).message, /먼저 확인/)
  assert.equal(api.rows.length, 2)
  assert.equal((await api.text({ ghostConfirmed: "yes" })).created, true)
  const { reveal } = (await api.project()).layers
  assert.deepEqual([reveal.price.verdict, reveal.price.image], ["suspected", true])
  assert.equal((await api.service.file(api.get, "1", "reveal-price.png")).ok, true)
})

test("쓸 수 없는 글자 그림은 저장하지 않고 이유를 알려 줘요", async () => {
  const api = await studio({ files: { newPrice: await solid(1024, 410, "#ffffff") } })
  const { job } = await api.text()
  const result = (await api.check(job.id)).job
  assert.equal(result.status, "failed")
  assert.match(result.message, /지금 글자는 그대로/)
  assert.deepEqual((await api.project()).edits, [])
  assert.equal((await api.service.file(api.get, "1", `edit-${job.id}.png`)).status, 404)
})

test("같은 번호로 두 번 보내면 1건이고, 하루 3번을 넘으면 접수하지 않아요", async () => {
  const api = await studio()
  const key = randomUUID()
  const both = await Promise.all([api.text({ key }), api.text({ key })])
  assert.equal(new Set(both.map((item) => item.job.id)).size, 1)
  assert.equal(api.fal.calls.submit, 3)
  assert.equal((await api.text()).code, "busy")
  await api.check("3")
  assert.equal((await api.text({ key })).created, false)
  for (const id of ["4", "5"]) {
    assert.equal((await api.text()).job.id, id)
    await api.check(id)
  }
  assert.equal((await api.text()).code, "limit")
  assert.equal((await api.text({ consent: "" })).code, "invalid")
})

test("편집 상태를 저장하면 순서, 삭제, 새 글자까지 그대로 돌아와요", async () => {
  const api = await studio()
  const { job } = await api.text()
  await api.check(job.id)
  const parts = JSON.parse(scene({ title: { dx: 5, size: 120, angle: 15, opacity: 0.5 }, price: { edit: job.id } })).parts
  const edited = JSON.stringify({ version: 7, parts: [parts[0], parts[3], { ...parts[2], extra: "x" }] })
  assert.equal((await api.save(edited)).saved, true)
  const saved = (await api.project()).scene
  assert.deepEqual(saved, { version: 7, parts: [parts[0], parts[3], parts[2]] })
  // 잘못된 상태는 저장하지 않고 직전 상태를 지킴
  for (const bad of [scene({ price: { dx: 999 } }), scene({ price: { edit: "77" } }), scene({ title: { edit: job.id } }), "[]"])
    assert.equal((await api.save(bad)).status, 400)
  assert.deepEqual((await api.project()).scene, saved)
})

test("저장이 중간에 멈추면 3분 뒤 추가 비용 없이 이어받아요", async () => {
  const api = await studio({ split: false })
  api.fal.script.files = names
  await api.split()
  const save = api.storage.save
  api.storage.save = async (project, name, ...rest) => {
    if (name === "layers.json") throw new Error("offline")
    return save(project, name, ...rest)
  }
  await quiet(() => Promise.all([api.check("2"), api.check("2")]))
  assert.equal(api.rows[1].status, "finalizing")
  assert.equal((await api.project()).layers, null)
  api.storage.save = save
  api.clock.now += CLAIM_MS + 1000
  assert.equal((await api.check("2")).job.status, "succeeded")
  assert.equal(api.fal.calls.submit, 2)
})

test("남의 포스터, 다른 출처, 꺼진 스위치, 지운 포스터는 편집할 수 없어요", async () => {
  const api = await studio()
  const all = (run) => Promise.all([run.split(), run.inspect(), run.text(), run.save(scene()), run.project()])
  api.state.user = "102"
  for (const result of await all(api)) assert.equal(result.status, 404)
  api.state.user = "999"
  for (const result of await all(api)) assert.equal(result.status, 403)
  api.state.user = null
  for (const result of await all(api)) assert.equal(result.status, 401)
  api.state.user = "101"
  assert.equal((await api.split({}, "https://evil.example")).code, "origin")
  assert.equal((await api.split({ parentId: "2" })).status, 404) // 분리 작업은 포스터가 아님
  api.clock.now += 7 * DAY + 1
  for (const result of await all(api)) assert.equal(result.status, 404)
  api.clock.now -= 7 * DAY + 1
  api.rows[0].purged = true
  for (const result of await all(api)) assert.equal(result.status, 404)
  assert.equal(api.fal.calls.submit, 2)
})

test("마무리 전에 포스터가 지워졌으면 저장하지 않고 비용만 정산해요", async () => {
  const api = await studio()
  const { job } = await api.text()
  api.rows[0].purged = true
  api.storage.files.clear()
  assert.equal((await api.check(job.id)).job.status, "failed")
  assert.deepEqual([money(api)[2], api.storage.files.size], [["text", "failed", 0.055], 0])
})

test("보관 정리는 조각, 새 글자, 편집 상태까지 함께 지워요", async () => {
  const api = await studio({ env: { CLICK_CREATIVE_DAILY_GENERATE: "10" } })
  const { job } = await api.text()
  await api.check(job.id)
  await api.save(scene())
  const mine = () => [...api.storage.files.keys()].filter((key) => key.startsWith(api.rows[0].project))
  assert.ok(["part-price.png", "layers.json", "scene.json", `edit-${job.id}.png`].every((name) => mine().some((key) => key.endsWith(name))))
  delete api.fal.script.files
  for (let i = 0; i < 5; i++) {
    api.clock.now += 60_000
    const { job: next } = await api.service.create(await orderRequest())
    await api.check(next.id)
  }
  assert.equal(api.rows[0].purged, true)
  assert.deepEqual(mine(), [])
})
