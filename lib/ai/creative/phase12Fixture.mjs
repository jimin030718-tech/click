// Phase 12 시험용 가짜 fal, 가짜 저장소. 실제 네트워크를 쓰지 않습니다.
import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { fields } from "./campaign.mjs"
import { ACTIVE_MS, CLAIM_MS, isUnfinished } from "./service/ledger.ts"

export const ORIGIN = "https://preview.example"
export const RESULT_URL = "https://v3b.fal.media/files/test/poster.png"

export const plan = (change = {}) => ({
  concepts: [1, 2, 3].map((i) => ({
    idea: `Contour idea ${i}.`, spatialMove: "Crop from the corner.", weakness: "Tight margin.",
    scores: Object.fromEntries(
      ["originality", "productFit", "purpose", "craft", "lettering", "storeUse"].map((k) => [k, 8]),
    ),
  })),
  winner: 1, why: "", moodLine: "", copyCheck: "none",
  design: Object.fromEntries(fields.map((k) => [k, `Strong authored ${k}.`])),
  appeal: { light: "Low back light.", texture: "Fine wet sheen.", moment: "Low angle.", vessel: "Bright vessel." },
  contrast: { titleInk: "#141B24", titleGround: "#F4F5F7", priceInk: "#141B24", priceGround: "#F4F5F7" },
  avoid: "Do not center the subject.",
  ...change,
})

export const picture = (width = 1500, height = 2000) =>
  sharp({ create: { width, height, channels: 3, background: "#e9d8c0" } }).png().toBuffer()

/** 대기열을 흉내 냅니다. script 의 값을 바꿔 실패 상황을 만듭니다. */
export function fakeFal(script = {}) {
  const calls = { plan: 0, submit: 0, state: 0, result: 0 }
  const sent = []
  const reply = (value) => (value instanceof Error ? Promise.reject(value) : value.clone())
  const send = async (url, options = {}) => {
    const path = String(url)
    sent.push({ path, headers: options.headers, body: options.body ? JSON.parse(options.body) : null })
    if (path.includes("openrouter")) {
      calls.plan++
      if (script.plan) return reply(script.plan)
      return Response.json({
        choices: [{ message: { content: JSON.stringify(script.raw ?? plan()) } }],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20, cost: script.planCost ?? 0.01 },
      })
    }
    if (options.method === "POST") {
      calls.submit++
      return script.submit ? reply(script.submit) : Response.json({ request_id: "fal-request-1" })
    }
    if (path.endsWith("/status")) {
      calls.state++
      return script.state ? reply(script.state) : Response.json({ status: "COMPLETED" })
    }
    calls.result++
    if (script.files)
      return Response.json({
        [script.files.length > 1 ? "layers" : "images"]: script.files.map((url) => ({ url })),
        usage: { cost: script.cost ?? 0.05 },
      })
    return script.result
      ? reply(script.result)
      : Response.json({ images: [{ url: RESULT_URL }], usage: { cost: 0.12 } })
  }
  return { script, calls, sent, send }
}

export function memoryStorage() {
  const files = new Map()
  const state = { broken: false }
  const guard = () => {
    if (state.broken) throw new Error("storage offline")
  }
  return {
    files,
    state,
    async save(project, name, body, { replace = false } = {}) {
      guard()
      const key = `${project}/${name}`
      if (files.has(key) && !replace) throw new Error("exists")
      files.set(key, Buffer.from(body))
    },
    async read(project, name) {
      guard()
      const body = files.get(`${project}/${name}`)
      return body
        ? { stream: new Blob([body]).stream(), contentType: name.endsWith("webp") ? "image/webp" : "image/png", size: body.length }
        : null
    },
    async remove(project) {
      guard()
      for (const key of [...files.keys()]) if (key.startsWith(project)) files.delete(key)
    },
  }
}

export async function orderRequest(values = {}, origin = ORIGIN) {
  const form = new FormData()
  const all = { key: randomUUID(), memo: "생딸기라떼 6500원", copy: "", consent: "yes", ...values }
  for (const [name, value] of Object.entries(all)) if (value !== undefined) form.set(name, value)
  const packed = new Response(form)
  const body = Buffer.from(await packed.arrayBuffer())
  return new Request(`${ORIGIN}/api/creative/jobs`, {
    method: "POST",
    headers: { origin, "content-type": packed.headers.get("content-type"), "content-length": String(body.length) },
    body,
  })
}

export const DAY = 24 * 60 * 60 * 1000
export const ENV = {
  NODE_ENV: "production",
  VERCEL: "1",
  VERCEL_ENV: "preview",
  AI_ALLOWED_ORIGINS: ORIGIN,
  CLICK_CREATIVE_MODE: "preview",
  // 대기열과 정산 시험은 문구를 AI에게 맡기지 않는 옛 기획을 쓴다. 새 방식은 phase24Reader에서 시험한다.
  CLICK_CREATIVE_READER: "rules",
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
export function memoryLedger(clock) {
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
    async children(userId, parentId) {
      return rows
        .filter((row) => row.userId === userId && row.parent === parentId)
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
    async hide(userId, id) {
      const row = rows.find((item) => item.id === id && item.userId === userId && item.kind === "generate")
      const working = rows.some((item) => item.parent === id && isUnfinished(item.status) &&
        (clock.now - item.createdAt < ACTIVE_MS || clock.now - (item.claimedAt ?? 0) * 1000 < CLAIM_MS))
      if (row?.status !== "succeeded" || working) return false
      row.hidden = true
      return true
    },
    async expired(olderThanMs, limit) {
      return rows
        .filter((row) => row.kind === "generate" && row.status !== "cancelled" && !row.purged &&
          (row.hidden || clock.now - row.createdAt > olderThanMs))
        .slice(0, limit)
        .map((row) => ({ ...row }))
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

export const jsonRequest = (path, body, { method = "POST", origin = ORIGIN } = {}) => {
  const text = JSON.stringify(body)
  return new Request(`${ORIGIN}/api/creative/${path}`, {
    method,
    headers: { origin, "content-type": "application/json", "content-length": String(Buffer.byteLength(text)) },
    body: text,
  })
}
