// Phase 12 PR 4: 삭제, 하루 1회 정리, 가격 안내, 개인정보 설정. 실제 DB, fal, Blob 을 부르지 않습니다.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import sharp from "sharp"
import {
  DAY, ENV, fakeFal, jsonRequest, memoryLedger, memoryStorage, orderRequest, ORIGIN, picture, RESULT_URL,
} from "./phase12Fixture.mjs"
import { measurePrice } from "./priceCheck.mjs"
import { inkContrast, inkShare, PRICE_LIMITS, priceNotes } from "./priceLook.ts"
import { createGenerator } from "./service/generate.ts"
import { ACTIVE_MS } from "./service/ledger.ts"
import { createCreativeService, toResponse } from "./service/service.ts"

const SECRET = "test-only-cron-secret-0000"
const poster = await picture()

async function studio(env = {}) {
  const clock = { now: Date.now() }
  const { ledger, rows } = memoryLedger(clock)
  const fal = fakeFal()
  const storage = memoryStorage()
  const state = { user: "101" }
  const make = (change = {}) => createCreativeService({
    env: { ...ENV, ...env, ...change },
    userId: async () => state.user,
    ledger: () => ledger,
    storage: () => storage,
    generator: (saved) => createGenerator({
      falKey: "test-only", storage: saved, send: fal.send, now: () => clock.now, download: async () => poster,
    }),
    now: () => clock.now,
  })
  const service = make()
  const get = new Request(`${ORIGIN}/api/creative/status`)
  const remove = (id = "1", origin) => service.remove(jsonRequest(`projects/${id}`, {}, { method: "DELETE", origin }), id)
  const generate = async () => {
    const { job } = await service.create(await orderRequest())
    assert.equal((await service.job(get, job.id)).job.status, "succeeded")
    return job.id
  }
  const cleanup = (token, change) => make({
    VERCEL_ENV: "production", CLICK_CREATIVE_MODE: "production", CRON_SECRET: SECRET, ...change,
  }).cleanup(new Request(`${ORIGIN}/api/creative/cleanup`, { headers: token ? { authorization: token } : {} }))
  await generate()
  return { service, rows, ledger, clock, fal, storage, state, get, remove, generate, cleanup }
}
async function quiet(run) {
  const { error, info } = console
  console.error = console.info = () => {}
  try {
    return await run()
  } finally {
    Object.assign(console, { error, info })
  }
}

test("삭제: 파일은 모두 지우고 횟수와 비용 기록은 남겨요", async () => {
  const { service, rows, storage, get, remove } = await studio()
  assert.ok(storage.files.size >= 3)
  assert.deepEqual(await remove(), { ok: true, deleted: true })
  assert.equal(storage.files.size, 0)
  const status = await service.status(get)
  assert.deepEqual([status.posters, status.usage.generate.remaining], [[], 2])
  assert.deepEqual([rows[0].status, rows[0].costUsd > 0, rows[0].purged], ["succeeded", true, true])
  assert.equal((await service.file(get, "1", "poster.png")).status, 404)
  assert.equal((await remove()).status, 404)
})

test("삭제: 남의 포스터, 다른 출처, 허용되지 않은 계정, 꺼진 스위치는 막아요", async () => {
  const { storage, state, remove, rows } = await studio()
  const files = storage.files.size
  assert.equal((await remove("1", "https://evil.example")).code, "origin")
  for (const [user, status] of [["102", 404], ["999", 403], [null, 401]]) {
    state.user = user
    assert.equal((await remove()).status, status)
  }
  state.user = "101"
  for (const id of ["99", "../1", ""]) assert.equal((await remove(id)).status, 404)
  assert.deepEqual([storage.files.size, rows[0].hidden], [files, undefined])
  const off = await studio()
  const closed = createCreativeService({ env: { ...ENV, CLICK_CREATIVE_MODE: "off" }, userId: () => assert.fail(), ledger: () => assert.fail() })
  assert.equal((await closed.remove(off.get, "1")).status, 404)
})

test("삭제: 이 포스터로 하고 있는 작업이 있으면 끝날 때까지 지울 수 없어요", async () => {
  const { service, rows, storage, clock, fal, remove } = await studio()
  fal.script.state = Response.json({ status: "IN_PROGRESS" })
  await service.edit(jsonRequest("jobs", { kind: "split", parentId: "1", consent: "yes" }))
  const refused = await remove()
  assert.deepEqual([refused.status, refused.code], [409, "working"])
  assert.ok(storage.files.size > 0)
  // 30분 넘게 멈춘 작업은 삭제를 막지 않고, 늦게 끝나도 지운 폴더에 다시 저장하지 않음
  clock.now += ACTIVE_MS + 1000
  assert.equal((await remove()).deleted, true)
  fal.script.state = undefined
  fal.script.files = ["a", "b", "c", "d", "e"]
  await service.job(new Request(`${ORIGIN}/x`), "2")
  assert.deepEqual([rows[1].status, rows[1].reason, storage.files.size], ["failed", "gone", 0])
})

test("삭제: 파일을 못 지워도 바로 열 수 없고 다음 정리 때 지워요", async () => {
  const { service, rows, storage, get, remove, generate } = await studio()
  storage.state.broken = true
  assert.equal((await quiet(() => remove())).deleted, true)
  assert.deepEqual([rows[0].hidden, rows[0].purged], [true, undefined])
  storage.state.broken = false
  assert.equal((await service.file(get, "1", "poster.png")).status, 404)
  await generate()
  assert.equal(rows[0].purged, true)
  assert.ok([...storage.files.keys()].every((key) => !key.startsWith(rows[0].project)))
})

test("삭제와 겹친 새 작업은 유료 호출 전에 멈추고 횟수를 돌려줘요", async () => {
  const { service, rows, ledger, fal } = await studio()
  const reserve = ledger.reserve
  ledger.reserve = async (input) => {
    rows[0].hidden = true // 확인과 예약 사이에 삭제됨
    return reserve(input)
  }
  const result = await service.edit(jsonRequest("jobs", { kind: "split", parentId: "1", consent: "yes" }))
  assert.deepEqual([result.code, rows[1].status, fal.calls.submit], ["not-found", "cancelled", 1])
})

test("정리: 운영에서 올바른 비밀 값일 때만 열려요", async () => {
  const { cleanup, storage } = await studio()
  const token = "Bearer " + SECRET
  const status = async (...args) => toResponse(await cleanup(...args)).status
  assert.equal(await status(token, { CLICK_CREATIVE_MODE: "off" }), 404)
  assert.equal(await status(token, { VERCEL_ENV: "preview", CLICK_CREATIVE_MODE: "preview" }), 404)
  for (const wrong of [undefined, "", SECRET, "Bearer ", "Bearer wrong"]) assert.equal(await status(wrong), 401)
  // 비밀 값을 넣지 않았거나 짧으면 아무도 못 부름
  assert.equal(await status("Bearer undefined", { CRON_SECRET: undefined }), 401)
  assert.equal(await status("Bearer ", { CRON_SECRET: "" }), 401)
  assert.equal(await status("Bearer short", { CRON_SECRET: "short" }), 401)
  assert.ok(storage.files.size > 0)
  assert.equal((await quiet(() => cleanup(token))).removed, 0)
})

test("정리: 7일 지난 포스터만 지우고, 하나를 못 지워도 나머지는 계속해요", async () => {
  const { cleanup, clock, rows, storage, generate } = await studio()
  await generate()
  clock.now += 8 * DAY
  await generate()
  // 새 포스터를 만들 때 이미 정리되므로, 정리되지 않은 상태로 되돌려 시험합니다.
  for (const row of rows) delete row.purged
  for (const row of rows) await storage.save(row.project, "poster.png", "x", { replace: true })
  const remove = storage.remove
  storage.remove = async (project) => {
    if (project === rows[0].project) throw new Error("offline")
    return remove(project)
  }
  const token = "Bearer " + SECRET
  assert.equal((await quiet(() => cleanup(token))).code, "unavailable") // 실패가 Vercel 기록에 보이게 함
  assert.deepEqual(rows.map((row) => Boolean(row.purged)), [false, true, false])
  storage.remove = remove
  assert.equal((await quiet(() => cleanup(token))).removed, 1)
  assert.deepEqual(rows.map((row) => Boolean(row.purged)), [true, true, false])
  assert.ok([...storage.files.keys()].every((key) => key.startsWith(rows[2].project)))
})

test("Cron 설정은 하루 1번이고 실제 주소를 가리켜요", () => {
  const { crons, ...rest } = JSON.parse(readFileSync("vercel.json", "utf8"))
  assert.deepEqual(Object.keys(rest), ["$schema"]) // 빌드 설정은 건드리지 않음
  assert.equal(crons.length, 1)
  assert.match(crons[0].schedule, /^\d{1,2} \d{1,2} \* \* \*$/)
  assert.match(readFileSync(`app${crons[0].path}/route.ts`, "utf8"), /export async function GET/)
})

test("메모와 사진을 보내는 모든 fal 요청에서 기록 저장을 꺼요", async () => {
  const { fal, storage } = await studio()
  const sent = fal.sent.filter((item) => item.body)
  assert.equal(sent.length, 2) // 기획, 이미지
  for (const item of sent) assert.equal(item.headers["X-Fal-Store-IO"], "0", item.path)
  // 우리 저장소에는 완성된 포스터와 표시 문구만 남음
  assert.deepEqual([...storage.files.keys()].map((key) => key.split("/")[1]).sort(), ["poster.png", "preview.webp", "project.json"])
  assert.equal(RESULT_URL.startsWith("https://"), true)
})

// ---- 가격 안내 ----
const raw = async (image) => {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height }
}
const flat = (color, width = 600, height = 800) =>
  sharp({ create: { width, height, channels: 4, background: color } }).png().toBuffer()
/** 숫자처럼 획과 빈틈이 있는 그림 */
async function price({ color, width, angle = 0 }) {
  const bars = Array.from({ length: 6 }, (_, i) => `<rect x="${(i * width) / 6}" width="${width / 12}" height="50"/>`).join("")
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><g fill="${color}" transform="rotate(${angle} 300 400) translate(${300 - width / 2} 380)">${bars}<rect y="20" width="${width}" height="8"/></g></svg>`
  return sharp(Buffer.from(svg)).png().toBuffer()
}

test("가격 안내: Phase 11D 측정과 같은 판단을 해요", async () => {
  for (const [color, ground, width] of [["#ffffff", "#1a1a1a", 240], ["#2b1010", "#a51a2a", 90], ["#777777", "#999999", 200]]) {
    const [text, under] = await Promise.all([price({ color, width }), flat(ground)])
    const whole = await sharp(under).composite([{ input: text }]).png().toBuffer()
    const old = await measurePrice(whole, { x: 300 - width / 2, y: 380, width, height: 50 })
    const layer = await raw(text)
    const seen = { width: inkShare(layer) * 100, contrast: inkContrast(layer, await raw(under)) }
    assert.ok(Math.abs(seen.contrast - old.contrast) < 0.3, `${seen.contrast} ${old.contrast}`)
    assert.ok(Math.abs(seen.width - (old.width / 600) * 100) < 1)
    assert.equal(seen.contrast < PRICE_LIMITS.contrast, old.contrast < PRICE_LIMITS.contrast)
  }
})

test("가격 안내: 기울이거나 흐리게 하거나 배경이 바뀌면 다시 판단해요", async () => {
  const [white, turned, dark, light] = await Promise.all([
    price({ color: "#fff", width: 240 }).then(raw), price({ color: "#fff", width: 240, angle: 45 }).then(raw),
    flat("#1a1a1a").then(raw), flat("#eeeeee").then(raw),
  ])
  assert.ok(inkContrast(white, dark) > 14)
  assert.ok(inkContrast(turned, dark) > 14)
  assert.ok(inkContrast(white, light) < 1.5)
  const faded = { ...white, data: white.data.map((value, i) => (i % 4 === 3 ? value * 0.3 : value)) }
  assert.ok(inkContrast(faded, dark) < 7)
  const empty = await raw(await flat("#00000000"))
  assert.deepEqual([inkContrast(empty, dark), inkShare(empty)], [null, null])
})

test("가격 안내: 경계 값과 문구", () => {
  assert.deepEqual(priceNotes({ width: 25, contrast: 7 }), [])
  assert.match(priceNotes({ width: 24.9, contrast: 7 }).join(" "), /작거나 흐려.*24%.*키워/)
  assert.match(priceNotes({ width: 25, contrast: 6.9 }).join(" "), /작거나 흐려.*배경/)
  assert.equal(priceNotes({ width: 1, contrast: 1 }).length, 3)
  assert.match(priceNotes(null)[0], /직접 확인/)
})
