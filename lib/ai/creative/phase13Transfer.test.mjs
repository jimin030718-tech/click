// Phase 13: Private Blob 전송량 줄이기. 브라우저 보관은 주인 확인 뒤에만, 서버 기억은 바뀌지 않는 파일만.
// 실제 DB, fal, Blob 을 부르지 않습니다.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { poster } from "./phase10Fixture.mjs"
import { scene, studio } from "./phase12EditFixture.mjs"
import { DAY, jsonRequest, ORIGIN } from "./phase12Fixture.mjs"
import { toFileResponse } from "./service/service.ts"
import { createMemory, createStorage, readAll } from "./service/storage.ts"

/** 가짜 Blob. 저장소까지 간 읽기만 적습니다. */
function fakeBlob() {
  const blobs = new Map()
  const reads = []
  const name = (path) => path.split("/").at(-1)
  return {
    blobs,
    reads,
    count: (pattern) => reads.filter((item) => pattern.test(item)).length,
    sdk: {
      put: async (path, body) => void blobs.set(path, Buffer.from(body)),
      get: async (path) => {
        reads.push(name(path))
        const body = blobs.get(path)
        return body ? { statusCode: 200, stream: new Blob([body]).stream(), blob: { size: body.length } } : null
      },
      list: async ({ prefix }) => ({ blobs: [...blobs.keys()].filter((key) => key.startsWith(prefix)).map((url) => ({ url })) }),
      del: async (urls) => urls.forEach((url) => blobs.delete(url)),
    },
  }
}
const TOKEN = { CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "test-private" }

async function open({ memory = createMemory() } = {}) {
  const blob = fakeBlob()
  const api = await studio({ storage: createStorage(TOKEN, blob.sdk, memory) })
  /** 브라우저의 <img> 가 보내는 요청 */
  const image = async (name, { tag, dest = "image", id = "1" } = {}) => {
    const request = new Request(`${ORIGIN}/api/creative/files/${id}/${name}`, {
      headers: { ...(dest && { "sec-fetch-dest": dest }), ...(tag && { "if-none-match": tag }) },
    })
    return toFileResponse(await api.service.file(request, id, name.split("?")[0]), false)
  }
  return { ...api, blob, image }
}

test("그림 다시 쓰기: 주인을 확인한 뒤 304로 답하고 저장소는 읽지 않아요", async () => {
  const { image, blob } = await open({ memory: undefined })
  for (const name of ["poster.png", "preview.webp", "part-product.png"]) {
    const first = await image(name)
    assert.equal(first.status, 200)
    assert.equal(first.headers.get("cache-control"), "private, no-cache") // 공용 캐시 금지, 쓸 때마다 서버에 확인
    const tag = first.headers.get("etag")
    assert.match(tag, /^"[0-9a-f]{24}"$/)
    const before = blob.reads.length
    const again = await image(name, { tag })
    assert.deepEqual([again.status, again.headers.get("etag"), (await again.arrayBuffer()).byteLength], [304, tag, 0])
    assert.equal((await image(name, { tag: "W/" + tag })).status, 304)
    assert.equal(blob.reads.length, before)
    assert.equal((await image(name, { tag: '"000000000000000000000000"' })).status, 200)
  }
  assert.notEqual((await image("poster.png")).headers.get("etag"), (await image("preview.webp")).headers.get("etag"))
})

test("그림 다시 쓰기: 로그아웃, 다른 계정, 삭제, 기간 만료 뒤에는 번호가 맞아도 주지 않아요", async () => {
  const api = await open()
  const tag = (await api.image("poster.png")).headers.get("etag")
  const refused = async (status) => {
    const response = await api.image("poster.png", { tag })
    assert.deepEqual([response.status, response.headers.get("cache-control"), response.headers.get("etag")], [status, "private, no-store", null])
  }
  for (const [user, status] of [[null, 401], ["102", 404], ["999", 403]]) {
    api.state.user = user
    await refused(status)
  }
  api.state.user = "101"
  assert.equal((await api.image("poster.png", { tag })).status, 304)
  api.clock.now += 8 * DAY
  await refused(404)
  api.clock.now -= 8 * DAY
  await api.service.remove(jsonRequest("projects/1", {}, { method: "DELETE" }), "1")
  await refused(404)
  assert.equal(api.blob.blobs.size, 0)
})

test("그림 다시 쓰기: 주소를 직접 열거나 내려받을 때는 보관하지 않아요", async () => {
  const { image } = await open()
  const tag = (await image("poster.png")).headers.get("etag")
  for (const dest of [null, "document", "empty"]) {
    const response = await image("poster.png", { tag, dest })
    assert.deepEqual([response.status, response.headers.get("cache-control"), response.headers.get("etag")], [200, "private, no-store", null])
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), poster) // 최종 PNG 는 저장한 그대로
  }
})

test("편집본 미리보기: 편집이 바뀌면 예전 번호로는 다시 쓸 수 없고, PNG는 보관하지 않아요", async () => {
  const api = await open()
  await api.save(scene({ title: { dx: 5 } }))
  const { edited } = await api.poster()
  const first = await api.image("edited.webp?v=" + edited)
  const tag = first.headers.get("etag")
  assert.equal((await api.image("edited.webp?v=" + edited, { tag })).status, 304)
  assert.equal((await api.image("edited.png?v=" + edited)).headers.get("cache-control"), "private, no-store")
  await api.save(scene({ title: { dx: 9 } }))
  assert.equal((await api.image("edited.webp?v=" + edited, { tag })).status, 409)
  const next = (await api.poster()).edited
  assert.equal((await api.image("edited.webp?v=" + next, { tag })).status, 200)
})

test("서버 기억: 가격 확인부터 저장까지 원본과 조각을 다시 받지 않고, 기억이 없어도 결과가 같아요", async () => {
  const png = async (memory) => {
    const api = await open({ memory })
    api.blob.reads.length = 0
    assert.equal((await api.inspect()).ok, true)
    const { job } = await api.text()
    assert.equal((await api.check(job.id)).job.status, "succeeded")
    await api.save(scene({ price: { edit: job.id } }))
    const { edited } = await api.poster()
    const { file } = await api.edited("png", edited)
    return { big: api.blob.count(/^(poster|part-)/), body: Buffer.from(await new Response(file.stream).arrayBuffer()) }
  }
  const [warm, cold] = await Promise.all([png(createMemory()), png(null)])
  assert.equal(warm.big, 0)
  assert.ok(cold.big > 10, String(cold.big))
  assert.deepEqual(warm.body, cold.body)
})

test("서버 기억: 바뀌는 파일은 기억하지 않고, 지우면 함께 잊어요", async () => {
  const blob = fakeBlob()
  const memory = createMemory()
  const storage = createStorage(TOKEN, blob.sdk, memory)
  const project = randomUUID()
  const text = async (name) => (await readAll(storage, project, name))?.toString()
  // 다른 서버가 바꾼 내용이 바로 보여야 하는 파일
  for (const name of ["scene.json", "edited.json", "layers.json"]) {
    await storage.save(project, name, "{}", { replace: true })
    assert.equal(await text(name), "{}")
    blob.blobs.set(`creative/${project}/${name}`, Buffer.from("new"))
    assert.equal(await text(name), "new")
  }
  await storage.save(project, "poster.png", "p", { replace: true })
  await storage.save(project, "layers.json", '{"ordered":true}', { replace: true })
  blob.reads.length = 0
  assert.deepEqual([await text("poster.png"), await text("layers.json"), blob.reads.length], ["p", '{"ordered":true}', 0])
  // 새로 켜진 서버는 저장소에서 읽음
  assert.equal((await readAll(createStorage(TOKEN, blob.sdk, createMemory()), project, "poster.png")).toString(), "p")
  assert.equal(blob.reads.length, 1)
  await storage.remove(project)
  assert.deepEqual([await text("poster.png"), await text("layers.json")], [undefined, undefined])
})

test("서버 기억: 정한 크기와 시간을 넘으면 오래 안 쓴 것부터 버려요", () => {
  const clock = { now: 0 }
  const memory = createMemory({ maxBytes: 10, keepMs: 100, now: () => clock.now })
  const put = (key, size) => memory.set(key, Buffer.alloc(size))
  put("a", 4), put("b", 4)
  memory.get("a")
  put("c", 4) // 넘치면 가장 오래 안 쓴 b 를 버림
  assert.deepEqual(["a", "b", "c"].map((key) => memory.get(key)?.length), [4, undefined, 4])
  put("big", 11)
  assert.equal(memory.get("big"), null)
  clock.now = 100
  assert.deepEqual(["a", "c"].map((key) => memory.get(key)), [null, null])
})

test("예전에 나눈 포스터(앞뒤 순서를 정하기 전)도 그대로 열리고, 정한 순서를 기억해요", async () => {
  const api = await open()
  const key = [...api.blob.blobs.keys()].find((item) => item.endsWith("layers.json"))
  const { ordered: _ordered, ...old } = JSON.parse(api.blob.blobs.get(key))
  api.blob.blobs.set(key, Buffer.from(JSON.stringify(old)))
  const fresh = createStorage(TOKEN, api.blob.sdk, createMemory())
  Object.assign(api.storage, { read: fresh.read, save: fresh.save, keep: fresh.keep })
  const first = await api.project()
  assert.equal(first.ok, true)
  assert.equal(JSON.parse(api.blob.blobs.get(key)).ordered, true)
  api.blob.reads.length = 0
  assert.deepEqual((await api.project()).layers, first.layers)
  assert.equal(api.blob.count(/layers|part-|poster/), 0)
})
