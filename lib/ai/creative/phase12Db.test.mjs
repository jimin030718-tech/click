// Phase 12 비용 예약을 진짜 Postgres 에서 확인합니다. fal 과 Blob 은 부르지 않습니다.
//
// 평소 테스트에서는 건너뜁니다. 시험용 DB 주소가 든 파일을 알려 줄 때만 돕니다(파일 안에는 DATABASE_URL=... 한 줄).
//   PowerShell:  $env:CLICK_PHASE12_DB_TEST_FILE = ".env.phase12-test.local"
//                node --import ./lib/ai/creative/loader.mjs --test lib/ai/creative/phase12Db.test.mjs
//
// 안전장치: .env.local(운영)과 호스트가 같거나, 시험용이 아닌 회원이 한 명이라도 있으면 아무것도 쓰지 않고 멈춥니다.
import assert from "node:assert/strict"
import { randomInt, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { after, before, beforeEach, test } from "node:test"
import { parseEnv } from "node:util"
import { fakeFal, jsonRequest, memoryStorage, orderRequest, ORIGIN, picture } from "./phase12Fixture.mjs"
import { createGenerator } from "./service/generate.ts"
import { createLedger } from "./service/ledger.ts"
import { CreativeJobError, createCreativeService } from "./service/service.ts"

const file = process.env.CLICK_PHASE12_DB_TEST_FILE
const options = { skip: file ? false : "시험용 DB 주소 파일을 주지 않았어요." }

const readEnv = (path) => parseEnv(readFileSync(path, "utf8").replace(/^\uFEFF/, ""))
function host(value) {
  try {
    return new URL(value).hostname.toLowerCase().replace("-pooler.", ".")
  } catch {
    // 오류 내용에 주소가 들어가지 않게 다시 만듭니다.
    throw new Error("DB 주소 형식이 올바르지 않아요.")
  }
}

let sql
let ledger
const clean = () => sql`DELETE FROM users WHERE kakao_id LIKE '0000%'`

if (file) {
  before(async () => {
    const url = readEnv(file).DATABASE_URL
    const production = readEnv(".env.local")
    assert.ok(production.DATABASE_URL, "운영 주소와 비교할 수 없어 멈춰요.")
    const same = [production.DATABASE_URL, production.DATABASE_URL_UNPOOLED]
      .filter(Boolean)
      .some((value) => host(value) === host(url))
    assert.equal(same, false, "운영 DB와 같은 곳이라 멈춰요.")
    process.env.DATABASE_URL = url
    const db = await import("../../db/index.ts")
    const [{ real }] = await db.sql`SELECT count(*)::int AS real FROM users WHERE kakao_id NOT LIKE '0000%'`
    assert.equal(real, 0, "시험용이 아닌 회원이 있어 멈춰요.")
    sql = db.sql // 여기까지 통과해야만 아래에서 DB 를 쓸 수 있음
    ledger = createLedger(db, "preview")
  })
  beforeEach(clean)
  after(async () => {
    if (!sql) return
    await clean()
    const [left] = await sql`SELECT (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM ai_usage)::int AS usage`
    assert.deepEqual(left, { users: 0, usage: 0 })
  })
}

// 카카오 회원번호는 0으로 시작하지 않으므로 실제 번호와 겹치지 않습니다.
const fakeUser = () => `0000${randomInt(1e9, 1e10)}`
const request = new Request(`${ORIGIN}/api/creative/jobs`, { method: "POST", headers: { origin: ORIGIN } })

function setup(users) {
  const state = { calls: 0 }
  const env = {
    NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview", AI_ALLOWED_ORIGINS: ORIGIN,
    CLICK_CREATIVE_MODE: "preview", CLICK_CREATIVE_ALLOWED_USERS: users.join(),
    CLICK_CREATIVE_DAILY_GENERATE: "3", CLICK_CREATIVE_DAILY_SPLIT: "1", CLICK_CREATIVE_DAILY_TEXT: "3",
    CLICK_CREATIVE_DAILY_USD: "2", CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "test-only", FAL_KEY: "test-only", DATABASE_URL: "test-only",
  }
  const as = (user) => createCreativeService({ env, userId: async () => user, ledger: () => ledger })
  const submit = async () => ({ providerId: `fake-${++state.calls}` })
  const start = (user, input = {}, run = submit) =>
    as(user).start(request, { kind: "generate", key: randomUUID(), ...input }, run)
  return { as, start, state, env }
}

const rowsOf = async (user) =>
  (await sql`SELECT id::text AS id, feature, detail FROM ai_usage WHERE kakao_id = ${user} AND feature LIKE 'creative-%' ORDER BY id`)
    .map((row) => ({ ...JSON.parse(row.detail), id: row.id, feature: row.feature }))
const codes = (results) => {
  const total = {}
  for (const item of results) total[item.ok ? "ok" : item.code] = (total[item.ok ? "ok" : item.code] ?? 0) + 1
  return total
}

test("DB: 예약 SQL이 실행되고 다른 기능의 기록과 섞이지 않아요", options, async () => {
  const user = fakeUser()
  const { as, start } = setup([user])
  // 기존 AI 기능이 적는 일반 글자
  await sql`INSERT INTO users (kakao_id, name) VALUES (${user}, '시험')`
  const [old] = await sql`INSERT INTO ai_usage (kakao_id, feature, detail) VALUES (${user}, 'enhance', 'hs-a-2') RETURNING id::text AS id`
  const result = await start(user)
  assert.equal(result.created, true)
  const row = (await rowsOf(user))[0]
  assert.deepEqual(
    [row.feature, row.status, row.reservedUsd, row.costUsd, row.providerId, row.env],
    ["creative-generate", "submitted", 0.25, null, "fake-1", "preview"],
  )
  assert.equal((await as(user).job(request, old.id)).code, "not-found")
  const status = await as(user).status(request)
  assert.deepEqual([status.usage.generate.remaining, status.active.id], [2, row.id])
  assert.equal((await sql`SELECT name FROM users WHERE kakao_id = ${user}`)[0].name, "시험")
})

test("DB: 같은 요청 번호 10개가 동시에 와도 예약은 1건이에요", options, async () => {
  const user = fakeUser()
  const { start, state } = setup([user])
  const key = randomUUID()
  const results = await Promise.all(Array.from({ length: 10 }, () => start(user, { key })))
  assert.deepEqual(codes(results), { ok: 10 })
  assert.equal(results.filter((item) => item.created).length, 1)
  assert.equal(new Set(results.map((item) => item.job.id)).size, 1)
  assert.deepEqual([(await rowsOf(user)).length, state.calls], [1, 1])
})

test("DB: 한 사람이 서로 다른 요청 10개를 동시에 보내면 진행 중 1건만 예약돼요", options, async () => {
  const user = fakeUser()
  const { start, state } = setup([user])
  const results = await Promise.all(Array.from({ length: 10 }, () => start(user)))
  assert.deepEqual(codes(results), { ok: 1, busy: 9 })
  assert.deepEqual([(await rowsOf(user)).length, state.calls], [1, 1])
})

test("DB: 요청 10개가 계속 경쟁해도 하루 3건까지만 예약돼요", options, async () => {
  const user = fakeUser()
  const { as, start, state } = setup([user])
  // 앞 작업이 끝나면 곧바로 다시 시도하는 10명분의 창
  const results = await Promise.all(Array.from({ length: 10 }, async () => {
    for (let i = 0; i < 40; i++) {
      const result = await start(user)
      if (result.ok) {
        assert.equal(await as(user).finish(user, result.job.id, { status: "succeeded", costUsd: 0.13 }), true)
        return result
      }
      if (result.code !== "busy") return result
    }
    throw new Error("계속 진행 중이에요.")
  }))
  assert.deepEqual(codes(results), { ok: 3, limit: 7 })
  assert.deepEqual([(await rowsOf(user)).length, state.calls], [3, 3])
})

test("DB: 12명이 동시에 요청해도 예약 합계가 $2를 넘지 않아요", options, async () => {
  const users = Array.from({ length: 12 }, fakeUser)
  const { as, start, state } = setup(users)
  const total = async () => {
    const all = (await Promise.all(users.map(rowsOf))).flat()
    return all.reduce((sum, row) => sum + (row.costUsd ?? row.reservedUsd), 0)
  }
  const results = await Promise.all(users.map((user) => start(user)))
  assert.deepEqual(codes(results), { ok: 8, budget: 4 }) // 0.25 × 8 = 2.00
  assert.equal(await total(), 2)
  assert.equal(state.calls, 8)

  // 실제 비용이 예약보다 적으면 그만큼만 다시 열림: 2 - 0.12 × 2 = 1.76, 아직 0.25가 안 들어감
  const done = results.flatMap((item, i) => (item.ok ? [[users[i], item.job.id]] : [])).slice(0, 2)
  for (const [user, id] of done) await as(user).finish(user, id, { status: "succeeded", costUsd: 0.13 })
  const waiting = users.filter((_, i) => !results[i].ok)
  assert.deepEqual(codes(await Promise.all(waiting.map((user) => start(user)))), { budget: 4 })
  const [user, id] = [users[results.findLastIndex((item) => item.ok)], results.findLast((item) => item.ok).job.id]
  await as(user).finish(user, id, { status: "failed", costUsd: 0 })
  assert.deepEqual(codes(await Promise.all(waiting.map((item) => start(item)))), { ok: 1, budget: 3 })
  assert.ok((await total()) <= 2)
})

test("DB: 정산, 취소, 결과 모름이 올바르게 남아요", options, async () => {
  const user = fakeUser()
  const { as, start, state } = setup([user])
  const remaining = async () => (await as(user).status(request)).usage.generate.remaining

  const first = await start(user)
  const finish = (outcome) => as(user).finish(user, first.job.id, outcome)
  assert.deepEqual(
    (await Promise.all([1, 2, 3].map(() => finish({ status: "succeeded", costUsd: 0.131 })))).sort(),
    [false, false, true],
  )
  assert.equal(await finish({ status: "failed", costUsd: 0 }), false)

  const key = randomUUID()
  const failed = await start(user, { key }, async () => {
    throw new CreativeJobError(0)
  })
  assert.equal(failed.code, "failed")
  assert.equal(await remaining(), 2)
  assert.deepEqual([(await start(user, { key })).job.status, state.calls], ["cancelled", 1])

  const lost = await start(user, {}, async () => {
    throw new Error("timeout")
  })
  assert.equal(lost.code, "unknown")
  assert.equal(await remaining(), 1)
  assert.deepEqual(
    (await rowsOf(user)).map((row) => [row.status, row.reservedUsd, row.costUsd]),
    [["succeeded", 0.25, 0.131], ["cancelled", 0.25, 0], ["unknown", 0.25, null]],
  )
  assert.equal((await ledger.usage(user)).spentUsd, 0.381)
})

test("DB: 남의 작업은 조회, 정산, 분리할 수 없어요", options, async () => {
  const [owner, other] = [fakeUser(), fakeUser()]
  const { as, start } = setup([owner, other])
  const { job } = await start(owner)
  assert.equal(await as(other).finish(other, job.id, { status: "failed", costUsd: 0 }), false)
  await as(owner).finish(owner, job.id, { status: "succeeded", costUsd: 0.13 })
  assert.equal((await as(owner).job(request, job.id)).job.status, "succeeded")
  assert.equal((await as(other).job(request, job.id)).status, 404)
  assert.equal((await start(other, { kind: "split", parentId: job.id })).code, "not-found")
  assert.equal((await start(owner, { kind: "split", parentId: job.id })).job.parentId, job.id)
})

test("DB: 어제 기록은 세지 않고, 오래 멈춘 작업은 새 작업을 막지 않아요", options, async () => {
  const user = fakeUser()
  const { start } = setup([user])
  const { job } = await start(user)
  await sql`UPDATE ai_usage SET created_at = now() - interval '31 minutes' WHERE id = ${job.id}::bigint`
  // 마저 확인할 수 있게 계속 보이지만 새 작업은 막지 않음
  assert.equal((await ledger.usage(user)).active.id, job.id)
  const second = await start(user)
  assert.equal(second.ok, true)
  // 한국 시간 어제 마지막 1초
  await sql`UPDATE ai_usage
    SET created_at = (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul') - interval '1 second'
    WHERE kakao_id = ${user}`
  const usage = await ledger.usage(user)
  assert.deepEqual([usage.used.generate, usage.spentUsd], [0, 0])
})

test("DB: 보관 목록과 만료 조회가 되고 지운 작업은 다시 나오지 않아요", options, async () => {
  const user = fakeUser()
  const { as, start } = setup([user])
  const { job } = await start(user)
  await as(user).finish(user, job.id, { status: "succeeded", costUsd: 0.13 })
  const ids = async (list) => (await list).map((item) => item.id)
  assert.deepEqual(await ids(ledger.projects(user)), [job.id])
  assert.deepEqual(await ids(ledger.expired(7 * 864e5, 3)), [])
  await sql`UPDATE ai_usage SET created_at = now() - interval '8 days' WHERE id = ${job.id}::bigint`
  assert.deepEqual(await ids(ledger.expired(7 * 864e5, 3)), [job.id])
  await ledger.markPurged(job.id)
  assert.deepEqual([await ids(ledger.projects(user)), await ids(ledger.expired(7 * 864e5, 3))], [[], []])
})

test("DB: 접수 → 완료 → 정산이 이어지고 동시에 물어도 한 번만 마무리해요", options, async () => {
  const user = fakeUser()
  const fal = fakeFal()
  const storage = memoryStorage()
  const poster = await picture()
  let downloads = 0
  const { env } = setup([user])
  const service = createCreativeService({
    env,
    userId: async () => user,
    ledger: () => ledger,
    storage: () => storage,
    generator: (files) => createGenerator({
      falKey: "test-only", storage: files, send: fal.send, download: async () => (downloads++, poster),
    }),
  })
  const key = randomUUID()
  const orders = await Promise.all([1, 2, 3].map(async () => service.create(await orderRequest({ key }))))
  const id = orders[0].job.id
  assert.deepEqual(orders.map((item) => item.job?.id), [id, id, id])
  assert.deepEqual([fal.calls.plan, fal.calls.submit], [1, 1])
  assert.deepEqual((await rowsOf(user)).map((row) => [row.status, row.providerId, row.planUsd]), [["submitted", "fal-request-1", 0.01]])

  await Promise.all(Array.from({ length: 5 }, () => service.job(request, id)))
  assert.equal(downloads, 1)
  const [row] = await rowsOf(user)
  assert.deepEqual([row.status, row.costUsd, row.reservedUsd], ["succeeded", 0.13, 0.25])
  const status = await service.status(request)
  assert.deepEqual([status.usage.generate.remaining, status.active, status.posters[0].id], [2, null, id])
  assert.equal((await service.file(request, id, "poster.png")).ok, true)
  assert.doesNotMatch(JSON.stringify(row), /딸기/)
})

test("DB: 마무리 중 멈춘 작업은 3분 뒤에만 이어받아요", options, async () => {
  const user = fakeUser()
  const { start } = setup([user])
  const { job } = await start(user)
  assert.deepEqual((await Promise.all([1, 2, 3, 4].map(() => ledger.claim(user, job.id)))).sort(), [false, false, false, true])
  assert.equal(await ledger.claim("00001", job.id), false)
  await sql`UPDATE ai_usage SET detail = (detail::jsonb || jsonb_build_object('claimedAt', extract(epoch FROM now())::int - 181))::text
    WHERE id = ${job.id}::bigint`
  assert.deepEqual((await Promise.all([1, 2, 3].map(() => ledger.claim(user, job.id)))).sort(), [false, false, true])
  assert.equal((await start(user)).code, "busy")
})

test("DB: 분리와 글자 수정이 같은 폴더와 부모로 정산되고, 동시에 눌러도 분리는 1건이에요", options, async () => {
  // 가짜 그림 자료는 전역 fetch 를 바꾸므로 DB 연결에 쓰는 fetch 를 돌려놓습니다.
  const real = globalThis.fetch
  const { glyphs, layers, place, poster } = await import("./phase10Fixture.mjs")
  globalThis.fetch = real
  const newPrice = await place(1024, 410, [{ input: await glyphs(800, 320, "#7a1020"), left: 112, top: 45 }])
  const files = { ...layers, poster, newPrice }
  const [user, other] = [fakeUser(), fakeUser()]
  const fal = fakeFal({ files: ["poster"], cost: 0.12 })
  const storage = memoryStorage()
  const { env } = setup([user, other])
  const as = (id) => createCreativeService({
    env, userId: async () => id, ledger: () => ledger, storage: () => storage,
    generator: (saved) => createGenerator({ falKey: "test-only", storage: saved, send: fal.send, download: async (url) => files[url] }),
  })
  const mine = as(user)
  const { job: made } = await mine.create(await orderRequest())
  assert.equal((await mine.job(request, made.id)).job.status, "succeeded")

  fal.script.files = ["background", "decoration", "product", "title", "price"]
  fal.script.cost = 0.38
  const split = () => mine.edit(jsonRequest("jobs", { kind: "split", parentId: made.id, consent: "yes" }))
  const splits = await Promise.all([split(), split(), split(), split()])
  assert.equal(new Set(splits.map((item) => item.job?.id)).size, 1)
  assert.equal((await mine.project(request, made.id)).active.kind, "split")
  await Promise.all([1, 2, 3].map(() => mine.job(request, splits[0].job.id)))
  assert.equal((await split()).created, false)

  fal.script.files = ["newPrice"]
  fal.script.cost = 0.055
  const { parts } = (await mine.project(request, made.id)).layers
  const scene = JSON.stringify({ version: 0, parts: parts.map(({ id }) => ({ id, dx: 0, dy: 0, size: 100, angle: 0, opacity: 1, visible: true })) })
  const text = { kind: "text", key: randomUUID(), parentId: made.id, part: "price", value: "8,500원", scene, consent: "yes" }
  assert.equal((await as(other).edit(jsonRequest("jobs", text))).code, "not-found")
  const { job } = await mine.edit(jsonRequest("jobs", text))
  assert.equal((await mine.job(request, job.id)).job.status, "succeeded")

  const rows = await rowsOf(user)
  assert.deepEqual(rows.map((row) => [row.feature, row.status, row.costUsd, row.parent]), [
    ["creative-generate", "succeeded", 0.13, null],
    ["creative-split", "succeeded", 0.38, made.id],
    ["creative-text", "succeeded", 0.055, made.id],
  ])
  assert.equal(new Set(rows.map((row) => row.project)).size, 1)
  const project = await mine.project(request, made.id)
  assert.deepEqual([project.edits.map((edit) => edit.key), project.usage.split.remaining, project.usage.text.remaining], [[job.id], 0, 2])
  assert.equal(fal.calls.submit, 3)
  assert.doesNotMatch(JSON.stringify(rows), /8,500|딸기/)
})

test("DB: 진행 중이면 지울 수 없고, 지운 포스터는 비용 기록만 남아요", options, async () => {
  const [user, other] = [fakeUser(), fakeUser()]
  const { as, start } = setup([user, other])
  const { job } = await start(user)
  assert.equal(await ledger.hide(user, job.id), false) // 아직 완성 전
  await as(user).finish(user, job.id, { status: "succeeded", costUsd: 0.13 })
  const split = await start(user, { kind: "split", parentId: job.id })
  assert.deepEqual([await ledger.hide(user, job.id), await ledger.hide(other, job.id)], [false, false])
  await as(user).finish(user, split.job.id, { status: "succeeded", costUsd: 0.38 })
  assert.equal(await ledger.hide(user, split.job.id), false) // 분리 작업은 포스터가 아님
  assert.equal(await ledger.hide(user, job.id), true)

  // 파일을 지우기 전까지는 다음 정리 대상. 새 작업은 시작할 수 없음
  assert.deepEqual((await ledger.expired(7 * 864e5, 9)).map((item) => item.id), [job.id])
  assert.equal((await start(user, { kind: "text", parentId: job.id })).code, "not-found")
  await ledger.markPurged(job.id)
  assert.deepEqual(await ledger.expired(7 * 864e5, 9), [])
  const usage = await ledger.usage(user)
  assert.deepEqual([usage.used.generate, usage.used.split, usage.spentUsd], [1, 1, 0.51])
})

test("DB: 지우기와 새 작업이 동시에 와도 지운 포스터에 유료 호출을 하지 않아요", options, async () => {
  const users = Array.from({ length: 6 }, fakeUser)
  const { as, start, state } = setup(users)
  await Promise.all(users.map(async (user) => {
    const { job } = await start(user)
    await as(user).finish(user, job.id, { status: "succeeded", costUsd: 0.01 })
    const before = { calls: 0 }
    const [hidden, text] = await Promise.all([
      ledger.hide(user, job.id),
      start(user, { kind: "text", parentId: job.id }, async () => ({ providerId: `text-${++before.calls}` })),
    ])
    // 둘 중 하나만 이깁니다.
    assert.deepEqual([hidden, before.calls], text.ok ? [false, 1] : [true, 0])
    assert.equal((await ledger.usage(user)).used.text, before.calls)
  }))
  assert.equal(state.calls, 6)
})
