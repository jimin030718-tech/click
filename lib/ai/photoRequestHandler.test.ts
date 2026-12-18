import { deepStrictEqual, strictEqual } from "node:assert/strict"
import { test } from "node:test"
import { isTrustedAiOrigin } from "./aiRequest"
import type { AiPhotoFeature } from "./config"
import { createPhotoRequestHandler, isPublicBlobUrl } from "./photoRequestHandler"

const origin = "https://click.example"
const imageUrl = "https://store.public.blob.vercel-storage.com/photos/test.png"
const resultUrl = "https://store.public.blob.vercel-storage.com/ai/result.png"
const env = { NODE_ENV: "production", AI_ALLOWED_ORIGINS: origin }
const validBody = JSON.stringify({ imageUrl })
const accepted = { ok: true, userId: "user-1", used: 0, limit: 10, remaining: 10 } as const
type Services = Parameters<typeof createPhotoRequestHandler>[0]

function fixture(overrides: Partial<Services> = {}, settings: typeof env | Readonly<Record<string, string | undefined>> = env) {
  const calls: AiPhotoFeature[] = []
  const quotaCalls: AiPhotoFeature[] = []
  const check = overrides.checkAiQuota ?? (async () => accepted)
  const handle = createPhotoRequestHandler({
    isDbConfigured: () => true,
    isFalConfigured: () => true,
    downloadResult: async () => ({ bytes: Buffer.alloc(1), extension: "png", contentType: "image/png" }),
    saveResult: async () => resultUrl,
    recordAiUsage: async () => {},
    waitForPractice: async () => {},
    ...overrides,
    checkAiQuota: async (feature) => {
      quotaCalls.push(feature)
      return check(feature)
    },
    runFalPhotoTool: async (feature) => {
      calls.push(feature)
      return "https://v3b.fal.media/files/photo.png"
    },
  }, settings)
  return { handle, calls, quotaCalls }
}

function request(body: BodyInit = validBody, headers: Record<string, string> = {}) {
  return new Request(`${origin}/api/ai/remove-bg`, {
    method: "POST",
    headers: { origin, "content-type": "application/json", ...headers },
    body,
    duplex: "half",
  } as RequestInit)
}

test("POST handler accepts the existing single imageUrl contract", async () => {
  const { handle, calls } = fixture()
  const response = await handle(request(validBody, { "content-type": "application/json; charset=UTF-8",
    "content-length": String(Buffer.byteLength(validBody)) }), "remove-bg")
  strictEqual(response.status, 200)
  deepStrictEqual(await response.json(), { url: resultUrl, mock: false, remaining: 9 })
  deepStrictEqual(calls, ["remove-bg"])
})

test("only our Blob folders (photos/, logos/, ai/) are accepted", async () => {
  for (const path of ["photos/a.jpg", "logos/logo-x.png", "ai/remove-bg-x.png"]) {
    strictEqual(isPublicBlobUrl(`https://store.public.blob.vercel-storage.com/${path}`), true)
  }
  for (const path of ["other/a.png", "a.png", "photosx/a.png", "photos/../other/a.png"]) {
    strictEqual(isPublicBlobUrl(`https://store.public.blob.vercel-storage.com/${path}`), false)
  }
  const { handle, calls } = fixture()
  const response = await handle(request(JSON.stringify({ imageUrl: "https://store.public.blob.vercel-storage.com/other/a.png" })), "remove-bg")
  strictEqual(response.status, 400)
  strictEqual(calls.length, 0)
})

test("POST rejects claimed and streamed oversized bodies, including understated lengths", async () => {
  for (const length of [undefined, "5"]) {
    const { handle, calls, quotaCalls } = fixture()
    let cancelled = false
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < 5; i++) controller.enqueue(new Uint8Array(4096))
      },
      cancel() { cancelled = true },
    })
    const response = await handle(request(body, length ? { "content-length": length } : {}), "remove-bg")
    strictEqual(response.status, 413)
    strictEqual(cancelled, true)
    deepStrictEqual([calls.length, quotaCalls.length], [0, 0])
  }
  const { handle } = fixture()
  strictEqual((await handle(request(validBody, { "content-length": "16385" }), "remove-bg")).status, 413)
})

test("POST rejects malformed lengths, JSON, UTF-8, fields and media types before checking quota", async () => {
  const { handle, calls, quotaCalls } = fixture()
  for (const length of ["1", String(Buffer.byteLength(validBody) + 1), "7, 8", "-1"]) {
    strictEqual((await handle(request(validBody, { "content-length": length }), "remove-bg")).status, 400)
  }
  for (const body of ["{", "[]", "null", JSON.stringify({ imageUrl, userId: "other" }), new Uint8Array([0xc0, 0xaf])]) {
    strictEqual((await handle(request(body), "remove-bg")).status, 400)
  }
  const invalidHeaders: Record<string, string>[] = [{ "content-type": "text/plain" },
    { "content-type": "application/json; charset=latin1" }, { "content-encoding": "gzip" }]
  for (const headers of invalidHeaders) {
    strictEqual((await handle(request(validBody, headers), "remove-bg")).status, 415)
  }
  deepStrictEqual([calls.length, quotaCalls.length], [0, 0])
})

test("POST rejects missing or forged Origins regardless of request URL and proxy headers", async () => {
  const { handle, calls, quotaCalls } = fixture()
  for (const value of [undefined, "null", "https://outside.example", "https://click.example.outside.example", "https://click.example/path"]) {
    const input = request(validBody, { host: "outside.example", "x-forwarded-host": "outside.example" })
    if (value === undefined) input.headers.delete("origin")
    else input.headers.set("origin", value)
    strictEqual((await handle(input, "remove-bg")).status, 403)
  }
  deepStrictEqual([calls.length, quotaCalls.length], [0, 0])
})

test("Origin configuration is exact, fails closed and supports development loopback", () => {
  const browser = (value: string) => request(validBody, { origin: value })
  strictEqual(isTrustedAiOrigin(browser(origin), { NODE_ENV: "production" }), false)
  strictEqual(isTrustedAiOrigin(browser(origin), { NODE_ENV: "production", VERCEL_URL: "click.example" }), true)
  strictEqual(isTrustedAiOrigin(browser(origin), { NODE_ENV: "production", AUTH_URL: `${origin}/api/auth` }), true)
  strictEqual(isTrustedAiOrigin(browser(origin), { NODE_ENV: "production", NEXTAUTH_URL: origin }), true)
  strictEqual(isTrustedAiOrigin(browser(origin), { NODE_ENV: "production", AI_ALLOWED_ORIGINS: `${origin}, *` }), false)
  strictEqual(isTrustedAiOrigin(browser(origin), { NODE_ENV: "production", VERCEL_URL: "click.example", AI_ALLOWED_ORIGINS: "https://custom.example" }), false)
  strictEqual(isTrustedAiOrigin(browser("http://localhost:3000"), { NODE_ENV: "development" }), true)
  strictEqual(isTrustedAiOrigin(browser("http://[::1]:3001"), { NODE_ENV: "development" }), true)
  strictEqual(isTrustedAiOrigin(browser("http://localhost:3000"), { NODE_ENV: "production" }), false)
})

const guardCases: Array<[string, Partial<Services>, number]> = [
  ["DB 미설정", { isDbConfigured: () => false }, 503],
  ["DB 연결 예외", { checkAiQuota: async () => { throw new Error("internal DB error") } }, 503],
  ["사용량 조회 실패", { checkAiQuota: async () => ({ ok: false, status: 500, message: "잠시 후 다시 시도해 주세요." }) }, 500],
  ["인증 실패", { checkAiQuota: async () => ({ ok: false, status: 401, message: "로그인이 필요해요." }) }, 401],
  ["사용량 초과", { checkAiQuota: async () => ({ ok: false, status: 429, message: "한도를 사용했어요." }) }, 429],
]
for (const [name, services, status] of guardCases) {
  test(`POST ${name}: 배경 지우기 fal 0회`, async () => {
    const { handle, calls } = fixture(services)
    const response = await handle(request(), "remove-bg")
    strictEqual(response.status, status)
    strictEqual((await response.text()).includes("internal DB error"), false)
    strictEqual(calls.length, 0)
  })
}

test("without a fal key the authenticated practice response works without DB", async () => {
  const { handle, calls } = fixture({ isDbConfigured: () => false, isFalConfigured: () => false })
  const response = await handle(request(), "remove-bg")
  deepStrictEqual(await response.json(), { url: imageUrl, mock: true, remaining: 10 })
  strictEqual(calls.length, 0)
})
