// Phase 12 서버 안전장치(PR 1)와 생성(PR 2). 실제 DB, fal, Blob 을 부르지 않습니다.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { neonConfig } from "@neondatabase/serverless"
import { fakeFal, memoryStorage, orderRequest, ORIGIN, picture, plan, RESULT_URL } from "./phase12Fixture.mjs"
import { literalCopy as devLiteralCopy } from "./previewServer.mjs"
import { RESERVE_USD } from "./service/costs.ts"
import { createGenerator } from "./service/generate.ts"
import { literalCopy } from "./service/input.ts"
import { ACTIVE_MS, CLAIM_MS, createLedger } from "./service/ledger.ts"
import { CreativeJobError, createCreativeService, toFileResponse, toResponse } from "./service/service.ts"
import { enabledEnvironment, isReady, readSettings } from "./service/settings.ts"
import { cleanUp, createStorage, projectsToRemove } from "./service/storage.ts"

const DAY = 24 * 60 * 60 * 1000
const ENV = {
  NODE_ENV: "production",
  VERCEL: "1",
  VERCEL_ENV: "preview",
  AI_ALLOWED_ORIGINS: ORIGIN,
  CLICK_CREATIVE_MODE: "preview",
  CLICK_CREATIVE_ALLOWED_USERS: "101, 102",
  CLICK_CREATIVE_DAILY_GENERATE: "3",
  CLICK_CREATIVE_DAILY_SPLIT: "1",
  CLICK_CREATIVE_DAILY_TEXT: "3",
  CLICK_CREATIVE_DAILY_USD: "2",
  CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "test-private",
  FAL_KEY: "test-only",
  DATABASE_URL: "test-only",
}

// ledger.ts 와 같은 규칙의 메모리 장부. 예약은 DB 잠금처럼 한 번에 하나씩 처리합니다.
function memoryLedger(clock) {
  const rows = []
  let lock = Promise.resolve()
  const active = (row) =>
    ["reserved", "submitted", "finalizing"].includes(row.status) && clock.now - row.createdAt < ACTIVE_MS
  const counted = () =>
    rows.filter((row) => row.status !== "cancelled" && clock.now - row.createdAt < DAY)
  const ledger = {
    reserve(input) {
      const run = async () => {
        await new Promise((resolve) => setTimeout(resolve, 1))
        const mine = rows.filter((row) => row.userId === input.userId)
        const same = mine.find((row) => row.key === input.key)
        if (same) return { result: "duplicate", job: { ...same } }
        if (mine.some(active)) return { result: "busy" }
        if (counted().filter((row) => row.userId === input.userId && row.kind === input.kind).length >= input.dailyLimit)
          return { result: "limit" }
        const spent = counted().reduce((sum, row) => sum + (row.costUsd ?? row.reservedUsd), 0)
        if (spent + input.reserveUsd > input.budgetUsd + 1e-9) return { result: "budget" }
        const row = {
          v: 1, env: "preview", id: String(rows.length + 1), userId: input.userId, kind: input.kind,
          key: input.key, status: "reserved", reservedUsd: input.reserveUsd, costUsd: null,
          project: input.project, parent: input.parent, providerId: null, createdAt: clock.now,
        }
        rows.push(row)
        return { result: "reserved", job: { ...row } }
      }
      return (lock = lock.then(run))
    },
    async get(userId, id) {
      const row = rows.find((item) => item.id === id && item.userId === userId)
      return row ? { ...row } : null
    },
    async usage(userId) {
      const used = { generate: 0, split: 0, text: 0 }
      for (const row of counted()) if (row.userId === userId) used[row.kind]++
      const spentUsd = counted().reduce((sum, row) => sum + (row.costUsd ?? row.reservedUsd), 0)
      return { used, spentUsd, active: rows.findLast((row) =>
        row.userId === userId && ["reserved", "submitted", "finalizing"].includes(row.status)) ?? null }
    },
    async projects(userId) {
      return rows
        .filter((row) => row.userId === userId && row.kind === "generate" && row.status !== "cancelled" && !row.purged)
        .map((row) => ({ ...row }))
        .reverse()
    },
    async claim(userId, id) {
      const row = rows.find((item) => item.id === id && item.userId === userId)
      const free = row?.status === "submitted" ||
        (row?.status === "finalizing" && clock.now - row.claimedAt * 1000 > CLAIM_MS)
      if (free) Object.assign(row, { status: "finalizing", claimedAt: clock.now / 1000 })
      return free
    },
    async expired() {
      return []
    },
    async markPurged(id) {
      rows.find((row) => row.id === id).purged = true
    },
    async update(userId, id, from, patch) {
      const row = rows.find((item) => item.id === id && item.userId === userId && from.includes(item.status))
      if (!row) return false
      Object.assign(row, patch)
      return true
    },
  }
  return { ledger, rows }
}

function setup({ env = {}, user = "101" } = {}) {
  const clock = { now: Date.UTC(2026, 11, 24, 3) }
  const { ledger, rows } = memoryLedger(clock)
  const state = { user, calls: 0, opened: 0 }
  const service = createCreativeService({
    env: { ...ENV, ...env },
    userId: async () => state.user,
    ledger: () => (state.opened++, ledger),
    now: () => clock.now,
  })
  const submit = async () => (state.calls++, { providerId: "fal-1" })
  const start = (input = {}, run = submit) =>
    service.start(
      new Request(`${ORIGIN}/api/creative/jobs`, { method: "POST", headers: { origin: ORIGIN } }),
      { kind: "generate", key: randomUUID(), ...input },
      run,
    )
  return { service, state, rows, clock, start, ledger, get: new Request(`${ORIGIN}/api/creative/status`) }
}

async function quiet(run) {
  const original = console.error
  const logs = []
  console.error = (...args) => logs.push(args)
  try {
    return { value: await run(), logs }
  } finally {
    console.error = original
  }
}

test("스위치는 기본으로 꺼져 있고 실제 환경 이름까지 같아야 켜져요", () => {
  const vercel = (name, mode) =>
    enabledEnvironment({ VERCEL: "1", VERCEL_ENV: name, NODE_ENV: "production", CLICK_CREATIVE_MODE: mode })
  assert.equal(enabledEnvironment({}), null)
  assert.equal(vercel("preview", undefined), null)
  assert.equal(vercel("preview", "off"), null)
  assert.equal(vercel("preview", "true"), null)
  assert.equal(vercel("production", "preview"), null)
  assert.equal(vercel("preview", "production"), null)
  assert.equal(vercel(undefined, "production"), null)
  assert.equal(vercel("preview", "preview"), "preview")
  assert.equal(vercel("production", "production"), "production")
  assert.equal(enabledEnvironment({ NODE_ENV: "development", CLICK_CREATIVE_MODE: "development" }), "development")
  assert.equal(enabledEnvironment({ NODE_ENV: "development", CLICK_CREATIVE_MODE: "preview" }), null)
  // 내 PC 의 next start 는 어느 환경인지 알 수 없으므로 닫힘
  assert.equal(enabledEnvironment({ NODE_ENV: "production", CLICK_CREATIVE_MODE: "production" }), null)
})

test("꺼져 있으면 모든 주소가 404이고 로그인과 장부도 확인하지 않아요", async () => {
  for (const mode of [undefined, "off", "production"]) {
    const { service, state, start, get } = setup({ env: { CLICK_CREATIVE_MODE: mode } })
    for (const result of [await service.status(get), await service.job(get, "1"), await start()]) {
      const response = toResponse(result)
      assert.equal(response.status, 404)
      assert.equal(response.headers.get("cache-control"), "private, no-store")
    }
    assert.equal(state.opened, 0)
    assert.equal(state.calls, 0)
  }
})

test("비로그인과 허용되지 않은 계정은 장부에 닿기 전에 막아요", async () => {
  for (const [options, status] of [
    [{ user: null }, 401],
    [{ user: "999" }, 403],
    [{ env: { CLICK_CREATIVE_ALLOWED_USERS: undefined } }, 403],
    [{ env: { CLICK_CREATIVE_ALLOWED_USERS: "*" } }, 403],
  ]) {
    const { service, state, start, get } = setup(options)
    for (const result of [await service.status(get), await service.job(get, "1"), await start()])
      assert.equal(result.status, status)
    assert.equal(state.opened, 0)
    assert.equal(state.calls, 0)
  }
})

test("다른 사이트에서 온 유료 요청은 막아요", async () => {
  const { service, state } = setup()
  for (const headers of [{}, { origin: "https://evil.example" }]) {
    const request = new Request(`${ORIGIN}/api/creative/jobs`, { method: "POST", headers })
    const result = await service.start(request, { kind: "generate", key: randomUUID() }, async () => {
      state.calls++
      return { providerId: "x" }
    })
    assert.equal(result.code, "origin")
  }
  assert.equal(state.calls, 0)
})

test("설정이 하나라도 없거나 잘못되면 유료 경로가 닫혀요", async () => {
  for (const name of ["FAL_KEY", "DATABASE_URL", "CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN"]) {
    const { service, state, start, get } = setup({ env: { [name]: undefined } })
    assert.equal((await start()).code, "not-ready")
    assert.deepEqual(await service.status(get), { ok: true, available: false })
    assert.equal(state.calls, 0)
  }
  // 기존 Public 저장소 토큰을 잘못 넣은 경우
  assert.equal(isReady({ ...ENV, BLOB_READ_WRITE_TOKEN: ENV.CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN }), false)

  const empty = readSettings({})
  assert.deepEqual([empty.limits, empty.budgetUsd, empty.allowedUsers.size], [{ generate: 0, split: 0, text: 0 }, 0, 0])
  for (const value of ["-1", "3.5", "abc", "1e3", ""]) {
    assert.equal(readSettings({ CLICK_CREATIVE_DAILY_GENERATE: value }).limits.generate, 0)
  }
  for (const value of ["-1", "abc", "1e3", "Infinity"]) {
    assert.equal(readSettings({ CLICK_CREATIVE_DAILY_USD: value }).budgetUsd, 0)
  }
  assert.equal((await setup({ env: { CLICK_CREATIVE_DAILY_GENERATE: undefined } }).start()).code, "limit")
  assert.equal((await setup({ env: { CLICK_CREATIVE_DAILY_USD: undefined } }).start()).code, "budget")
})

test("성공하면 예약액을 실제 비용으로 바꾸고 한 번만 정산해요", async () => {
  const { service, rows, start, get } = setup()
  const result = await start()
  assert.equal(result.created, true)
  assert.equal(result.job.status, "submitted")
  assert.deepEqual([rows[0].reservedUsd, rows[0].costUsd, rows[0].providerId], [RESERVE_USD.generate, null, "fal-1"])
  assert.equal(await service.finish("102", "1", { status: "succeeded", costUsd: 0.13 }), false)
  assert.equal(await service.finish("101", "1", { status: "succeeded", costUsd: 0.13 }), true)
  assert.equal(await service.finish("101", "1", { status: "failed", costUsd: 0 }), false)
  assert.deepEqual([rows[0].status, rows[0].costUsd], ["succeeded", 0.13])
  const status = await service.status(get)
  assert.deepEqual(status.usage.generate, { limit: 3, remaining: 2, budgetLeft: true })
  assert.equal(status.active, null)
  // 비용 값이 없거나 이상하면 예약액을 유지
  await start()
  await service.finish("101", "2", { status: "succeeded", costUsd: Number.NaN })
  assert.deepEqual([rows[1].status, rows[1].costUsd], ["succeeded", null])
})

test("1인 하루 횟수를 넘으면 호출하지 않아요", async () => {
  const { service, state, clock, start } = setup()
  for (let i = 1; i <= 3; i++) {
    assert.equal((await start()).ok, true)
    await service.finish("101", String(i), { status: "succeeded", costUsd: 0.13 })
  }
  const denied = await start()
  assert.deepEqual([denied.code, denied.status], ["limit", 429])
  assert.equal(state.calls, 3)
  state.user = "102"
  assert.equal((await start()).ok, true)
  clock.now += DAY
  state.user = "101"
  assert.equal((await start()).ok, true)
})

test("전체 하루 예산은 여러 사람의 예약액까지 더해서 막아요", async () => {
  const { service, state, start, get } = setup({ env: { CLICK_CREATIVE_DAILY_USD: "0.5" } })
  assert.equal((await start()).ok, true)
  state.user = "102"
  assert.equal((await start()).ok, true)
  await service.finish("102", "2", { status: "succeeded", costUsd: 0.26 })
  const denied = await start()
  assert.deepEqual([denied.code, denied.status], ["budget", 429])
  assert.equal((await service.status(get)).usage.generate.budgetLeft, false)
  assert.equal(state.calls, 2)
})

test("동시 요청은 한도와 예산을 넘지 않아요", async () => {
  const one = setup()
  const pair = await Promise.all([one.start(), one.start()])
  assert.deepEqual(pair.map((item) => item.code ?? "ok").sort(), ["busy", "ok"])
  assert.equal(one.state.calls, 1)

  // 서로 다른 10명, 예산은 2건까지
  const ids = Array.from({ length: 10 }, (_, i) => String(200 + i))
  const many = setup({ env: { CLICK_CREATIVE_DAILY_USD: "0.5", CLICK_CREATIVE_ALLOWED_USERS: ids.join() } })
  const results = await Promise.all(ids.map((id) => ((many.state.user = id), many.start())))
  assert.equal(results.filter((item) => item.ok).length, 2)
  assert.equal(many.state.calls, 2)
})

test("같은 요청 번호는 동시에 와도 나중에 와도 한 번만 처리해요", async () => {
  const { service, state, rows, start } = setup()
  const key = randomUUID()
  const results = await Promise.all(Array.from({ length: 10 }, () => start({ key })))
  assert.equal(results.filter((item) => item.created).length, 1)
  assert.deepEqual(new Set(results.map((item) => item.job.id)), new Set(["1"]))
  await service.finish("101", "1", { status: "succeeded", costUsd: 0.13 })
  const again = await start({ key })
  assert.deepEqual([again.created, again.job.status], [false, "succeeded"])
  assert.equal((await start({ key, kind: "split", parentId: "1" })).code, "key-reused")
  assert.deepEqual([state.calls, rows.length], [1, 1])
})

test("비용 없는 실패는 예약을 취소해 횟수와 예산을 돌려주고, 자동으로 다시 부르지 않아요", async () => {
  const { service, state, rows, start, get } = setup()
  const key = randomUUID()
  const denied = await start({ key }, async () => {
    state.calls++
    throw new CreativeJobError(0)
  })
  assert.equal(denied.code, "failed")
  assert.equal(rows[0].status, "cancelled")
  assert.deepEqual((await service.status(get)).usage.generate, { limit: 3, remaining: 3, budgetLeft: true })
  assert.equal(state.calls, 1)
  // 같은 번호는 다시 호출하지 않고, 새 번호로만 다시 만들 수 있음
  assert.deepEqual([(await start({ key })).job.status, state.calls], ["cancelled", 1])
  assert.equal((await start()).created, true)
})

test("비용이 든 실패는 실제 비용을, 결과를 모르는 실패는 예약액을 남겨요", async () => {
  const { service, rows, start, get } = setup()
  const paid = await start({}, async () => {
    throw new CreativeJobError(0.01)
  })
  assert.equal(paid.code, "failed-paid")
  assert.deepEqual([rows[0].status, rows[0].costUsd], ["failed", 0.01])
  const lost = await start({}, async () => {
    throw new Error("timeout")
  })
  assert.equal(lost.code, "unknown")
  assert.deepEqual([rows[1].status, rows[1].costUsd, rows[1].reservedUsd], ["unknown", null, 0.25])
  assert.equal((await service.status(get)).usage.generate.remaining, 1)
  // 나중에 과금되지 않은 것을 확인하면 돌려줄 수 있음
  assert.equal(await service.finish("101", "2", { status: "failed", costUsd: 0 }), true)
  assert.equal((await service.status(get)).usage.generate.remaining, 2)
})

test("장부가 고장 나면 호출하지 않고, 오류 내용을 기록이나 화면에 남기지 않아요", async () => {
  const { state, ledger, start } = setup()
  ledger.reserve = async () => {
    throw new Error("postgres-secret-address")
  }
  const { value, logs } = await quiet(() => start())
  assert.deepEqual([value.code, state.calls], ["unavailable", 0])
  assert.doesNotMatch(JSON.stringify([value, logs]), /secret/)
})

test("30분 넘게 안 끝난 작업은 새 작업을 막지 않지만 예약액은 남아요", async () => {
  const { service, rows, clock, start, get } = setup()
  await start()
  assert.equal((await service.status(get)).active.id, "1")
  clock.now += ACTIVE_MS + 1
  assert.equal((await service.job(get, "1")).job.status, "unknown")
  assert.equal((await start()).ok, true)
  assert.equal(rows[0].reservedUsd, 0.25)
  assert.equal((await service.status(get)).usage.generate.remaining, 1)
})

test("남의 작업은 조회와 분리 모두 없는 작업처럼 보여요", async () => {
  const { service, state, start, get } = setup()
  await start()
  await service.finish("101", "1", { status: "succeeded", costUsd: 0.13 })
  const { job } = await service.job(get, "1")
  assert.deepEqual(Object.keys(job).sort(), ["createdAt", "id", "kind", "parentId", "status"])
  state.user = "102"
  assert.deepEqual(await service.job(get, "1"), await service.job(get, "777"))
  assert.equal((await service.job(get, "1")).status, 404)
  assert.equal((await service.job(get, "1 OR 1=1")).status, 404)
  assert.equal((await start({ kind: "split", parentId: "1" })).code, "not-found")
  assert.equal(state.calls, 1)
})

test("분리는 완성되고 보관 중인 내 포스터에만, 같은 폴더로 시작해요", async () => {
  const { service, rows, clock, start } = setup()
  assert.equal((await start({ kind: "split" })).code, "invalid")
  assert.equal((await start({ parentId: "1" })).code, "invalid")
  assert.equal((await start({ key: "x" })).code, "invalid")
  assert.equal((await start({ kind: "toString" })).code, "invalid")
  await start()
  assert.equal((await start({ kind: "split", parentId: "1" })).code, "not-found")
  await service.finish("101", "1", { status: "succeeded", costUsd: 0.13 })
  assert.equal((await start({ kind: "split", parentId: "1" })).job.parentId, "1")
  assert.equal(rows[1].project, rows[0].project)
  await service.finish("101", "2", { status: "succeeded", costUsd: 0.38 })
  assert.equal((await start({ kind: "split", parentId: "1" })).code, "limit")
  clock.now += 7 * DAY + 1
  assert.equal((await start({ kind: "split", parentId: "1" })).code, "not-found")
})

// 실제 Neon 드라이버로 문장을 만들고 네트워크만 가짜로 바꿉니다.
async function captureSql(run, reply) {
  const previous = { url: process.env.DATABASE_URL, fetch: neonConfig.fetchFunction }
  const sent = []
  process.env.DATABASE_URL = "postgresql://test:test@localhost/test"
  neonConfig.fetchFunction = async (_url, init) => {
    const body = JSON.parse(init.body)
    sent.push({ queries: body.queries ?? [body], headers: init.headers })
    const results = (body.queries ?? [body]).map((_, i) => {
      const rows = reply(i)
      const names = Object.keys(rows[0] ?? {})
      return {
        command: "SELECT", rowCount: rows.length,
        fields: names.map((name) => ({ name, dataTypeID: 25 })),
        rows: rows.map((row) => names.map((name) => row[name])),
      }
    })
    return Response.json(body.queries ? { results } : results[0])
  }
  try {
    const { sql, transaction } = await import("../../db/index.ts")
    return { value: await run(createLedger({ sql, transaction }, "preview")), sent }
  } finally {
    neonConfig.fetchFunction = previous.fetch
    if (previous.url === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = previous.url
  }
}

const reserveInput = () => ({
  userId: "101", kind: "generate", key: randomUUID(), project: randomUUID(), parent: null,
  reserveUsd: 0.25, dailyLimit: 3, budgetUsd: 2,
})
const savedRow = (extra = {}) => ({
  id: "7", feature: "creative-generate", at: "1000",
  detail: JSON.stringify({ v: 1, env: "preview", status: "reserved", ...extra }),
})

test("예약 SQL은 한 트랜잭션에서 잠금을 먼저 잡고 조건부로만 추가해요", async () => {
  const input = reserveInput()
  const { value, sent } = await captureSql(
    (ledger) => ledger.reserve(input),
    (i) => (i === 2 ? [savedRow()] : i === 3 ? [{ active: "1", used: "1", over: "0" }] : []),
  )
  assert.deepEqual([value.result, value.job.id, value.job.kind], ["reserved", "7", "generate"])
  assert.equal(sent.length, 1)
  const { queries, headers } = sent[0]
  assert.equal(new Headers(headers).get("Neon-Batch-Isolation-Level"), "ReadCommitted")
  assert.match(queries[0].query, /^SELECT pg_advisory_xact_lock\(\$1::bigint\)$/)
  assert.match(queries[2].query, /INSERT INTO ai_usage[\s\S]+WHERE f\.same_key = 0 AND f\.active = 0/)
  for (const { query, params } of queries) {
    const used = [...query.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]))
    assert.equal(Math.max(0, ...used), params.length)
    assert.doesNotMatch(query, /undefined|\[object|ALTER|CREATE|DROP|DELETE/)
    assert.equal(query.includes(input.key), false)
  }
  const detail = JSON.parse(queries[2].params.find((value) => String(value).startsWith("{")))
  assert.deepEqual([detail.status, detail.reservedUsd, detail.costUsd, detail.env], ["reserved", 0.25, null, "preview"])
})

test("예약하지 못한 이유를 구분해요", async () => {
  const cases = [
    ["duplicate", { active: "1", used: "1", over: "0" }, [savedRow()]],
    ["busy", { active: "1", used: "3", over: "1" }, []],
    ["limit", { active: "0", used: "3", over: "0" }, []],
    ["budget", { active: "0", used: "0", over: "1" }, []],
    // 앞 작업이 그 순간 끝난 경우를 예산 부족으로 잘못 안내하지 않음
    ["busy", { active: "0", used: "1", over: "0" }, []],
  ]
  for (const [result, state, existing] of cases) {
    const { value } = await captureSql(
      (ledger) => ledger.reserve(reserveInput()),
      (i) => (i === 3 ? [state] : i === 4 ? existing : []),
    )
    assert.equal(value.result, result)
  }
})

test("조회와 정산 SQL은 항상 주인과 환경을 함께 확인해요", async () => {
  const { sent } = await captureSql(async (ledger) => {
    assert.equal(await ledger.get("101", "7"), null)
    assert.equal(await ledger.update("101", "7", ["reserved"], { status: "cancelled", costUsd: 0 }), false)
    await ledger.projects("101")
  }, () => [])
  assert.equal(sent.length, 3)
  for (const { queries } of sent) {
    assert.match(queries[0].query, /kakao_id = \$\d/)
    assert.ok(queries[0].params.includes("101") && queries[0].params.includes("preview"))
  }
})

test("Private 저장소는 전용 토큰이 있을 때만 켜지고 주소에 개인 정보가 없어요", async () => {
  assert.equal(createStorage({}), null)
  assert.equal(createStorage({ BLOB_READ_WRITE_TOKEN: "same" }), null)
  assert.equal(createStorage({ BLOB_READ_WRITE_TOKEN: "same", CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "same" }), null)
  // 비밀값이 달라도 저장소가 같으면 기존 Public 저장소이므로 쓰지 않음
  assert.equal(createStorage({
    BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_public_a", CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_public_b",
  }), null)
  assert.ok(createStorage({
    BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_public_a", CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_private_a",
  }))
  const calls = []
  const record = (name, result) => async (...args) => (calls.push([name, ...args]), result)
  const project = randomUUID()
  const storage = createStorage(ENV, {
    put: record("put"), del: record("del"), get: record("get", null),
    list: record("list", { blobs: [{ url: "https://blob.example/a" }] }),
  })
  await storage.save(project, "poster.png", Buffer.from("x"))
  assert.equal(await storage.read(project, "poster.png"), null)
  await storage.remove(project)
  assert.equal(calls[0][1], `creative/${project}/poster.png`)
  assert.deepEqual([calls[0][3].access, calls[0][3].allowOverwrite], ["private", false])
  assert.equal(calls[1][2].access, "private")
  for (const call of calls) assert.equal(call.at(-1).token ?? call[1].token, "test-private")
  for (const [folder, name] of [["../x", "a.png"], [project, "../a.png"], [project, "a.svg"], ["", "a.png"]])
    await assert.rejects(storage.save(folder, name, "x"))
})

test("7일이 지났거나 최근 5개를 넘는 작업만 지워요", async () => {
  const now = 100 * DAY
  const job = (id, days, status = "succeeded") => ({ id: String(id), status, project: randomUUID(), createdAt: now - days * DAY })
  const jobs = [job(1, 0), job(2, 1), job(3, 2), job(4, 3), job(5, 4), job(6, 5), job(7, 1, "unknown"), job(8, 8, "failed")]
  assert.deepEqual(projectsToRemove(jobs, now).map((item) => item.id), ["6", "8"])
  assert.deepEqual(projectsToRemove(jobs.slice(0, 5), now), [])

  const removed = []
  const purged = []
  const ledger = {
    projects: async () => jobs,
    expired: async () => [jobs[7], job(9, 9)],
    markPurged: async (id) => purged.push(id),
  }
  const storage = { remove: async (project) => removed.push(project) }
  assert.equal(await cleanUp(ledger, storage, "101", now), 3)
  assert.deepEqual(purged, ["6", "8", "9"])
  // 파일을 못 지웠으면 지웠다고 적지 않음
  purged.length = 0
  const failing = { remove: async () => { throw new Error("offline") } }
  const { value } = await quiet(() => cleanUp(ledger, failing, "101", now))
  assert.deepEqual([value, purged.length], [0, 0])
})

// ---- PR 2: 생성, 마무리, 파일 전달 ----
async function studio({ env, script, download } = {}) {
  const clock = { now: Date.UTC(2026, 11, 24, 3) }
  const { ledger, rows } = memoryLedger(clock)
  const fal = fakeFal(script)
  const storage = memoryStorage()
  const poster = await picture()
  const state = { user: "101", downloads: 0 }
  const service = createCreativeService({
    env: { ...ENV, ...env },
    userId: async () => state.user,
    ledger: () => ledger,
    storage: () => storage,
    generator: (files) => createGenerator({
      falKey: "test-only", storage: files, send: fal.send, now: () => clock.now,
      download: async (url) => {
        state.downloads++
        assert.equal(url, RESULT_URL)
        return download ? download() : poster
      },
    }),
    now: () => clock.now,
  })
  const get = new Request(`${ORIGIN}/api/creative/status`)
  return {
    service, rows, clock, fal, storage, state, poster, get, ledger,
    order: async (values, origin) => service.create(await orderRequest(values, origin)),
    check: (id = "1") => service.job(get, id),
  }
}

test("생성: 접수 → 대기 → 완료 → 정산 → PNG 전달까지 이어져요", async () => {
  const { service, rows, fal, storage, poster, get, order, check } = await studio({
    script: { state: Response.json({ status: "IN_PROGRESS" }) },
  })
  const created = await order()
  assert.deepEqual([created.created, created.job.status], [true, "submitted"])
  assert.deepEqual([rows[0].providerId, rows[0].planUsd], ["fal-request-1", 0.01])
  assert.equal((await check()).job.status, "submitted")
  assert.equal(fal.calls.result, 0)

  fal.script.state = undefined
  assert.equal((await check()).job.status, "succeeded")
  assert.deepEqual([rows[0].status, rows[0].costUsd], ["succeeded", 0.13])
  assert.deepEqual([fal.calls.plan, fal.calls.submit], [1, 1])

  const image = toFileResponse(await service.file(get, "1", "poster.png"), true)
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), poster)
  assert.match(image.headers.get("content-disposition"), /attachment; filename="CLICK-poster\.png"/)
  assert.equal(image.headers.get("cache-control"), "private, no-store")
  assert.equal((await service.file(get, "1", "preview.webp")).ok, true)
  // 표시 문구는 저장소에만 있고 파일 주소로는 받을 수 없음
  assert.match(storage.files.get(rows[0].project + "/project.json").toString(), /생딸기라떼/)
  assert.equal((await service.file(get, "1", "project.json")).status, 404)

  const status = await service.status(get)
  assert.deepEqual([status.posters.map((item) => item.id), status.active, status.keep], [["1"], null, { count: 5, days: 7 }])
  // 화면으로 가는 값에 비용, 저장 위치, 공급자 정보가 없음
  assert.doesNotMatch(JSON.stringify([created, status]), /fal|Usd|project|blob/i)
})

test("fal 요청은 재시도와 기록 저장을 끄고, 상태 주소에 /edit를 넣지 않아요", async () => {
  const { fal, order, check, rows } = await studio()
  const photo = new File([await picture(300, 400)], "photo.png", { type: "image/png" })
  await order({ photo, memo: "생딸기라떼 6500원 비밀메모" })
  const submit = fal.sent[1]
  assert.equal(submit.path, "https://queue.fal.run/google/nano-banana-3/edit")
  assert.equal(submit.headers["X-Fal-No-Retry"], "1")
  assert.equal(submit.headers["X-Fal-Store-IO"], "0")
  assert.deepEqual(
    [submit.body.aspect_ratio, submit.body.resolution, submit.body.num_images, submit.body.sync_mode, submit.body.image_urls.length],
    ["3:4", "2K", 1, false, 1],
  )
  await check()
  assert.deepEqual(fal.sent.slice(2).map((item) => item.path), [
    "https://queue.fal.run/google/nano-banana-3/requests/fal-request-1/status",
    "https://queue.fal.run/google/nano-banana-3/requests/fal-request-1",
  ])
  // 장부에는 메모가 남지 않음
  assert.doesNotMatch(JSON.stringify(rows), /딸기|비밀/)
  // 사진 없이 만들면 기본 모델
  const plain = await studio()
  await plain.order()
  assert.equal(plain.fal.sent[1].path, "https://queue.fal.run/google/nano-banana-3")
})

test("재료 규칙은 그대로 적용돼 입력에 없는 재료 지시가 그림 요청에 들어가지 않아요", async () => {
  const raw = plan()
  raw.design.graphics = "One quiet band. Mint leaves on top."
  const { fal, order } = await studio({ script: { raw } })
  await order()
  const { prompt } = fal.sent[1].body
  assert.match(prompt, /One quiet band\./)
  assert.doesNotMatch(prompt, /Mint leaves/)
  assert.match(prompt, /strawberry/)
})

test("입력이 잘못되면 예약도 호출도 하지 않아요", async () => {
  const { fal, rows, order } = await studio()
  for (const [values, message] of [
    [{ memo: " " }, /메뉴와 가격/],
    [{ memo: "가".repeat(2001) }, /너무 길어요/],
    [{ consent: "" }, /동의/],
    [{ memo: "치킨 19000원 할인해서 16000원" }, /한 줄씩/],
    [{ key: "x" }, /확인/],
    [{ photo: new File(["not an image"], "a.png", { type: "image/png" }) }, /사진을 읽지/],
  ]) {
    const result = await order(values)
    assert.equal(result.status, 400)
    assert.match(result.message, message)
  }
  assert.equal((await order({}, "https://evil.example")).code, "origin")
  assert.deepEqual([rows.length, fal.sent.length], [0, 0])
})

test("표시 문구를 뽑는 규칙은 개발 화면과 같아요", () => {
  for (const memo of ["생딸기라떼 6500원", "신메뉴 물냉면 9,000원 시원하게", "우리 가게 라떼 5000원", "치킨 19000원 할인", "커피", "김밥 3000원 라면 4000원"])
    assert.equal(literalCopy(memo), devLiteralCopy(memo))
})

test("스위치, 로그인, 허용 계정, 연결 준비를 통과해야 접수해요", async () => {
  for (const [env, user, status] of [
    [{ CLICK_CREATIVE_MODE: "off" }, "101", 404],
    [{}, null, 401],
    [{}, "999", 403],
    [{ CLICK_CREATIVE_BLOB_READ_WRITE_TOKEN: undefined }, "101", 503],
  ]) {
    const { service, state, fal, rows, order } = await studio({ env })
    state.user = user
    assert.equal((await order()).status, status)
    assert.equal(await service.canUse(), false)
    assert.deepEqual([rows.length, fal.sent.length], [0, 0])
  }
  assert.equal(await (await studio()).service.canUse(), true)
})

test("같은 번호로 두 번 눌러도 기획과 이미지 호출은 1번씩이에요", async () => {
  const { fal, order } = await studio()
  const key = randomUUID()
  const results = await Promise.all([order({ key }), order({ key }), order({ key })])
  assert.deepEqual(results.map((item) => item.job.id), ["1", "1", "1"])
  assert.deepEqual([fal.calls.plan, fal.calls.submit], [1, 1])
  assert.equal((await order()).code, "busy")
})

test("접수 단계의 실패는 쓴 돈만큼만 기록하고 다시 부르지 않아요", async () => {
  const ambiguous = plan({ productTitle: "" })
  for (const [script, memo, expected] of [
    // 기획 공급자가 거절: 비용 없음
    [{ plan: Response.json({}, { status: 503 }) }, undefined, ["cancelled", 0, "provider"]],
    [{ plan: Response.json({}, { status: 401 }) }, undefined, ["cancelled", 0, "provider"]],
    // 기획 응답을 못 받음: 모름
    [{ plan: new TypeError("reset") }, undefined, ["unknown", null, "provider"]],
    // 상품명을 뽑지 못함, 기획 검사 실패: 기획 비용만
    [{ raw: ambiguous }, "따뜻한 느낌으로 부탁해요", ["failed", 0.01, "copy"]],
    [{ raw: plan({ design: {} }) }, undefined, ["failed", 0.01, "plan"]],
    // 이미지 접수 거절: 기획 비용만 / 응답 없음, 5xx: 모름
    [{ submit: Response.json({}, { status: 422 }) }, undefined, ["failed", 0.01, "provider"]],
    [{ submit: new TypeError("reset") }, undefined, ["unknown", null, "unclear"]],
    [{ submit: Response.json({}, { status: 502 }) }, undefined, ["unknown", null, "unclear"]],
  ]) {
    const { rows, fal, order } = await studio({ script })
    const result = await order(memo ? { memo } : {})
    assert.equal(result.ok, false)
    assert.deepEqual([rows[0].status, rows[0].costUsd, rows[0].reason], expected)
    assert.match(result.message, expected[0] === "cancelled" ? /횟수는 줄지 않았/ : /횟수에 포함/)
    assert.ok(fal.calls.plan === 1 && fal.calls.submit <= 1)
  }
})

test("저장소가 고장 나면 비싼 이미지 호출 전에 멈춰요", async () => {
  const { rows, fal, storage, order } = await studio()
  storage.state.broken = true
  assert.equal((await order()).ok, false)
  assert.deepEqual([rows[0].status, rows[0].reason, fal.calls.submit], ["failed", "storage", 0])
})

test("그림 단계의 실패는 과금 규칙대로 정산해요", async () => {
  for (const [script, expected] of [
    [{ result: Response.json({}, { status: 500 }) }, ["failed", 0.01, "provider"]],
    [{ result: Response.json({}, { status: 504 }) }, ["failed", 0.01, "provider"]],
    [{ result: Response.json({}, { status: 422 }) }, ["unknown", null, "rejected"]],
    [{ result: Response.json({}, { status: 404 }) }, ["unknown", null, "late"]],
    [{ state: Response.json({}, { status: 404 }) }, ["unknown", null, "late"]],
    [{ result: Response.json({ images: [], usage: { cost: 0.12 } }) }, ["failed", 0.13, "image"]],
    // 금액이 없으면 성공해도 예약액을 유지
    [{ result: Response.json({ images: [{ url: RESULT_URL }] }) }, ["succeeded", null, undefined]],
  ]) {
    const { rows, fal, order, check } = await studio({ script })
    await order()
    const { job } = await check()
    assert.deepEqual([rows[0].status, rows[0].costUsd, rows[0].reason], expected)
    assert.equal(job.status, expected[0])
    await check()
    assert.equal(fal.calls.submit, 1)
  }
  const wrong = await studio({ download: () => picture(1500, 1500) })
  await wrong.order()
  await wrong.check()
  assert.deepEqual([wrong.rows[0].status, wrong.rows[0].costUsd, wrong.rows[0].reason], ["failed", 0.13, "image"])
})

test("두 창이 동시에 물어도 한 번만 마무리하고, 중간에 멈추면 3분 뒤 무료로 이어받아요", async () => {
  const { rows, clock, fal, storage, state, order, check } = await studio()
  await order()
  storage.state.broken = true
  const { logs } = await quiet(() => Promise.all([check(), check(), check()]))
  assert.equal(logs.length, 1)
  assert.deepEqual([rows[0].status, state.downloads], ["finalizing", 1])
  storage.state.broken = false
  assert.equal((await check()).job.status, "finalizing")
  assert.equal(state.downloads, 1)
  clock.now += CLAIM_MS + 1000
  assert.equal((await check()).job.status, "succeeded")
  assert.deepEqual([rows[0].costUsd, fal.calls.plan, fal.calls.submit], [0.13, 1, 1])
})

test("이미지를 계속 못 받으면 fal 보관 시간까지만 다시 시도하고 정산해요", async () => {
  const { rows, clock, state, order, check } = await studio({ download: () => Promise.reject(new Error("offline")) })
  await order()
  await quiet(() => check())
  assert.equal(rows[0].status, "finalizing")
  clock.now += 2 * 60 * 60 * 1000 + 1000
  assert.equal((await check()).job.status, "failed")
  assert.deepEqual([rows[0].costUsd, rows[0].reason, state.downloads], [0.13, "late", 2])
  await check()
  assert.equal(state.downloads, 2)
})

test("상태를 못 물으면 그대로 두고, 30분이 지나도 안 끝나면 결과 모름으로 남겨요", async () => {
  const { rows, clock, fal, get, service, order, check } = await studio({ script: { state: new TypeError("offline") } })
  await order()
  await quiet(() => check())
  assert.equal(rows[0].status, "submitted")
  fal.script.state = Response.json({ status: "IN_QUEUE" })
  clock.now += ACTIVE_MS + 1
  // 창을 닫았다 돌아와도 마저 확인할 수 있게 보임
  assert.equal((await service.status(get)).active.id, "1")
  assert.equal((await check()).job.status, "unknown")
  assert.deepEqual([rows[0].status, rows[0].costUsd, rows[0].reason], ["unknown", null, "late"])
  assert.equal((await service.status(get)).active, null)
})

test("남의 포스터, 지운 포스터, 7일 지난 포스터는 받을 수 없어요", async () => {
  const { service, rows, clock, state, get, order, check } = await studio()
  await order()
  assert.equal((await service.file(get, "1", "poster.png")).status, 404)
  await check()
  state.user = "102"
  assert.deepEqual(await service.file(get, "1", "poster.png"), await service.file(get, "9", "poster.png"))
  state.user = "999"
  assert.equal((await service.file(get, "1", "poster.png")).status, 403)
  state.user = "101"
  assert.equal((await service.file(get, "1", "../poster.png")).status, 404)
  clock.now += 7 * DAY + 1
  assert.equal((await service.file(get, "1", "poster.png")).status, 404)
  clock.now -= 7 * DAY + 1
  rows[0].purged = true
  assert.equal((await service.file(get, "1", "poster.png")).status, 404)
})

test("6번째 포스터가 완성되면 가장 오래된 것만 지우고, 실패했을 때는 지우지 않아요", async () => {
  const { service, rows, clock, fal, storage, get, order, check } = await studio({
    env: { CLICK_CREATIVE_DAILY_GENERATE: "10", CLICK_CREATIVE_DAILY_USD: "10" },
  })
  for (let i = 1; i <= 5; i++) {
    clock.now += 60_000
    await order()
    await check(String(i))
  }
  fal.script.result = Response.json({}, { status: 500 })
  await order()
  await check("6")
  assert.equal((await service.status(get)).posters.length, 5)
  assert.equal(rows.some((row) => row.purged), false)
  fal.script.result = undefined
  clock.now += 60_000
  await order()
  assert.equal((await check("7")).job.status, "succeeded")
  assert.deepEqual(rows.filter((row) => row.purged).map((row) => row.id), ["1"])
  assert.equal([...storage.files.keys()].some((key) => key.startsWith(rows[0].project)), false)
  assert.deepEqual((await service.status(get)).posters.map((item) => item.id), ["7", "5", "4", "3", "2"])
})
