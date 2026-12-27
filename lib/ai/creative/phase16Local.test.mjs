import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import { openLocal } from "./service/local.ts"
import { readAll } from "./service/storage.ts"
import { enabledEnvironment, isReady } from "./service/settings.ts"
import { createGenerator } from "./service/generate.ts"
import { createCreativeService, toFileResponse } from "./service/service.ts"
import {
  ENV,
  ORIGIN,
  fakeFal,
  orderRequest,
  picture,
} from "./phase12Fixture.mjs"

const env = {
  ...ENV,
  VERCEL: undefined,
  VERCEL_ENV: undefined,
  NODE_ENV: "development",
  CLICK_CREATIVE_MODE: "development",
  DATABASE_URL: "",
  CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "",
  CLICK_CREATIVE_STORAGE: "local",
  CLICK_CREATIVE_DAILY_GENERATE: "1",
  CLICK_CREATIVE_DAILY_SPLIT: "0",
  CLICK_CREATIVE_DAILY_TEXT: "0",
  CLICK_CREATIVE_DAILY_USD: "0.25",
  CLICK_CREATIVE_LOCAL_ONCE: "yes",
}
const memo =
  "우리 카페에서 생딸기라떼를 판매하고 있어. 가격은 6500원이고, 매장 입구에 붙일 건데 전문 디자이너가 만든 것처럼 감각적이고 독창적인 포스터로 만들어줘."
const raw = {
  purpose: "recognition",
  winner: 1,
  why: "unique",
  idea: "sweeping arcs",
  relationships: "shared forms",
  candidates: ["arc", "shadow", "contrast"].map((transformation) => ({
    transformation,
    observation: "form",
    risk: "density",
    repair: "spacing",
  })),
  direction:
    "Create sweeping arcs from the outline of the subject. Draw custom Hangul lettering with changing stroke widths that echo this silhouette. Let the graphic background carry the gesture across the surface. Use realistic product photography with soft directional light to reveal texture and depth. Keep the counters open for legibility at a distance and let the price echo the curves of the title. Use organic brush strokes.",
}
function fixture(t, script = { raw }, settings = env) {
  const base = mkdtempSync(join(tmpdir(), "click-local-"))
  t.after(() => rmSync(base, { force: true, recursive: true }))
  const fal = fakeFal(script)
  const open = () => openLocal(settings, base)
  const connect = (user = "101") => {
    const { ledger, storage } = open()
    return createCreativeService({
      env: settings,
      userId: async () => user,
      ledger: () => ledger,
      storage: () => storage,
      generator: () =>
        createGenerator({
          engine: "15c",
          audit: true,
          storage,
          falKey: "test",
          send: fal.send,
          download: () => picture(),
        }),
    })
  }
  return { open, fal, connect, base }
}
for (const [input, lines] of [
  ["소금빵 3500원", "소금빵\n3,500원"],
  ["아메리카노랑 크루아상 세트 6900원, 평일 오전 11시까지", "아메리카노랑 크루아상 세트\n6,900원\n평일 오전 11시까지"],
  ["샌드위치 4900원, 주말 오후 2시 30분까지", "샌드위치\n4,900원\n주말 오후 2시 30분까지"],
]) {
  test("자유 입력 승인·원문·사실 보존 · " + input, async (t) => {
    const plan = { ...raw, direction: raw.direction + " Use honey-gold rim light on the freshly baked product against cream-white paper." }
    const { open, fal, connect, base } = fixture(t, { raw: plan }, {
      ...env, CLICK_CREATIVE_FREEFORM: "yes", CLICK_CREATIVE_ENGINE: "15c",
      CLICK_CREATIVE_LOCAL_ONCE: "", CLICK_CREATIVE_LOCAL_AUDIT: "yes",
      CLICK_CREATIVE_DAILY_GENERATE: "3", CLICK_CREATIVE_DAILY_USD: "1",
    })
    const submit = async () => connect().create(await orderRequest({ memo: input }))
    assert.equal((await submit()).ok, false)
    assert.equal(fal.calls.plan, 0)
    const marker = join(base, ".tmp-creative-local", "approve-1.once")
    writeFileSync(marker, "")
    const past = new Date(Date.now() - 7200000)
    utimesSync(marker, past, past)
    assert.equal((await submit()).ok, false)
    const recent = new Date(Date.now() - 1000)
    utimesSync(marker, recent, recent)
    const results = await Promise.all([submit(), submit()])
    assert.equal(results.filter(r => r.created).length, 1)
    assert.equal(fal.calls.plan, 1)
    assert.equal(fal.calls.submit, 1)
    const { ledger, storage } = open()
    const job = await ledger.get("101", "1")
    const record = JSON.parse(await readAll(storage, job.project, "planning.json"))
    assert.deepEqual(JSON.parse(record.heliumRaw), plan)
    assert.equal(record.memo, input)
    assert.equal(record.copy, lines)
    assert.ok(record.prompt.endsWith(lines))
    assert.match(record.prompt, /warm gold rim light on the product against ivory paper/)
    assert.equal(record.review.issues.length, 0)
    assert.ok(record.review.edits.length)
    assert.deepEqual(record.request.body, fal.sent[1].body)
    assert.equal((await ledger.usage("101")).approved, false)
  })
}
test("개발 전용 스위치와 DB 격리", () => {
  assert.ok(isReady(env))
  for (const patch of [
    { CLICK_CREATIVE_STORAGE: "" },
    { NODE_ENV: "production" },
    { VERCEL: "1" },
    { VERCEL_ENV: "preview" },
    { VERCEL_ENV: "production" },
    { DATABASE_URL: "test" },
    { DATABASE_URL_UNPOOLED: "test" },
    { CLICK_CREATIVE_MODE: "preview" },
  ]) {
    const values = { ...env, ...patch }
    assert.throws(() => openLocal(values))
    assert.equal(isReady(values), false)
  }
  assert.equal(
    enabledEnvironment({
      ...env,
      VERCEL_ENV: "preview",
      CLICK_CREATIVE_MODE: "preview",
    }),
    null,
  )
  assert.equal(isReady(ENV), true)
})
test("로컬 실제 서비스 요청 형식, 단일 예약, 재시작 후 파일과 편집 복구", async (t) => {
  const { connect, fal, open } = fixture(t)
  const get = new Request(ORIGIN + "/api/creative/status")
  assert.equal((await connect(null).status(get)).status, 401)
  assert.equal((await connect("999").status(get)).status, 403)
  const key = randomUUID()
  const result = await Promise.all(
    [1, 2].map(async () => connect().create(await orderRequest({ memo, key }))),
  )
  assert.equal(result.filter((r) => r.created).length, 1)
  assert.equal((await connect().status(get)).active.id, "1")
  assert.equal((await connect("102").job(get, "1")).status, 404)
  assert.equal((await connect().job(get, "1")).job.status, "succeeded")
  const { storage, ledger } = open(),
    job = await ledger.get("101", "1")
  assert.equal(job.costUsd, 0.13)
  const read = async (name) =>
    JSON.parse(await readAll(storage, job.project, name))
  const audit = await read("planning.json")
  assert.ok(audit.review.edits.length)
  assert.equal(audit.prompt, fal.sent[1].body.prompt)
  assert.ok(audit.prompt.endsWith("생딸기라떼\n6,500원"))
  assert.equal((await read("usage.json")).costUsd, 0.13)
  assert.equal((await connect("102").file(get, "1", "poster.png")).status, 404)
  assert.equal((await connect().file(get, "1", "planning.json")).status, 404)
  for (const name of ["poster.png", "preview.webp"]) {
    const response = toFileResponse(await connect().file(get, "1", name), true)
    assert.equal(response.status, 200)
    const data = Buffer.from(await response.arrayBuffer())
    assert.deepEqual(data, await readAll(storage, job.project, name))
    if (name === "poster.png") assert.deepEqual(data, await picture())
  }
  assert.equal((await connect().project(get, "1")).ok, true)
  assert.equal((await connect().create(await orderRequest({ memo }))).ok, false)
  assert.equal(fal.calls.plan, 1)
  assert.equal(fal.calls.submit, 1)
})
test("17B 재개는 동일 소유자의 기획 실패 뒤 한 번만 예약하고 이전 실비를 유지한다", async (t) => {
  const base = mkdtempSync(join(tmpdir(), "click-resume-"))
  t.after(() => rmSync(base, { force: true, recursive: true }))
  const open = () => openLocal({ ...env, CLICK_CREATIVE_RESUME17: "yes" }, base).ledger
  const input = {
    userId: "101", kind: "generate", key: randomUUID(), project: randomUUID(),
    parent: null, reserveUsd: 0.25, dailyLimit: 2, budgetUsd: 0.26,
  }
  assert.equal((await open().reserve(input)).result, "limit")
  const ledger = openLocal(env, base).ledger
  await ledger.reserve({ ...input, key: randomUUID(), project: randomUUID() })
  await ledger.update("101", "1", ["reserved"], {
    status: "failed", reason: "plan", costUsd: 0.0086055,
  })
  assert.equal((await open().reserve({ ...input, userId: "102" })).result, "limit")
  assert.equal((await open().reserve({ ...input, budgetUsd: 0.25 })).result, "budget")
  assert.equal((await open().reserve(input)).result, "reserved")
  assert.equal((await open().reserve(input)).result, "duplicate")
  assert.equal((await open().reserve({ ...input, key: randomUUID() })).result, "limit")
  assert.equal((await open().get("101", "1")).costUsd, 0.0086055)
})
test("접수 응답 유실 뒤 재시작해도 재호출 없음", async (t) => {
  const { connect, fal, open } = fixture(t, {
    raw,
    submit: new Error("offline"),
  })
  const key = randomUUID()
  await connect().create(await orderRequest({ memo, key }))
  await connect().create(await orderRequest({ memo, key }))
  await connect().create(await orderRequest({ memo }))
  assert.equal((await open().ledger.get("101", "1")).status, "unknown")
  assert.equal(fal.calls.submit, 1)
  assert.equal(fal.calls.plan, 1)
})
test("소유 작업 외부 경로와 원본 덮어쓰기 거절", async (t) => {
  const { open } = fixture(t),
    project = randomUUID()
  const { storage } = open()
  await assert.rejects(storage.save("..", "poster.png", "x"))
  await assert.rejects(storage.read(project, "../owner.txt"))
  await storage.save(project, "poster.png", "a")
  await assert.rejects(storage.save(project, "poster.png", "b"))
  await storage.save(project, "scene.json", "v1")
  await storage.save(project, "scene.json", "v2", { replace: true })
  assert.equal(
    (await readAll(open().storage, project, "scene.json")).toString(),
    "v2",
  )
  await storage.remove(project)
  assert.equal(await storage.read(project, "poster.png"), null)
})
