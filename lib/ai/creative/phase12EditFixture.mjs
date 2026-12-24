// Phase 12 편집 시험이 함께 쓰는 준비 과정. 실제 DB, fal, Blob 을 부르지 않습니다.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { glyphs, layers, place, poster } from "./phase10Fixture.mjs"
import { ENV, fakeFal, jsonRequest, memoryLedger, memoryStorage, orderRequest, ORIGIN, RESULT_URL } from "./phase12Fixture.mjs"
import { createGenerator } from "./service/generate.ts"
import { createCreativeService } from "./service/service.ts"

export const names = ["background", "decoration", "product", "title", "price"]
const PRICE = await place(1024, 410, [{ input: await glyphs(800, 320, "#7a1020"), left: 112, top: 45 }])

export async function studio({ env, split = true, files: change = {} } = {}) {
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
    poster: async () => (await service.status(get)).posters.find((item) => item.id === "1"),
    edited: (type, key, id = "1") =>
      service.file(new Request(`${ORIGIN}/api/creative/files/${id}/edited.${type}?v=${key}`), id, `edited.${type}`),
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
export const scene = (change = {}, version = 1) =>
  JSON.stringify({
    version,
    parts: ["background", "product", "title", "price"].map((id) => ({
      id, dx: 0, dy: 0, size: 100, angle: 0, opacity: 1, visible: true, ...change[id],
    })),
  })
export async function quiet(run) {
  const original = console.error
  console.error = () => {}
  try {
    return await run()
  } finally {
    console.error = original
  }
}
