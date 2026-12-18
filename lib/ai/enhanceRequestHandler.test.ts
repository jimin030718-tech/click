import { deepStrictEqual, doesNotMatch, match, strictEqual } from "node:assert/strict"
import { test } from "node:test"
import { createEnhanceRequestHandler, ENHANCE_CONSTRAINTS, type EnhanceRequestServices } from "./enhanceRequestHandler"

const origin = "https://click.example"
const env = { NODE_ENV: "production", AI_ALLOWED_ORIGINS: origin }
const imageUrl = "https://store.public.blob.vercel-storage.com/photos/latte.jpg"
const savedUrl = "https://store.public.blob.vercel-storage.com/ai/enhance-x.png"
const accepted = { ok: true, userId: "user-1", used: 0, limit: 10, remaining: 10 } as const
const validInput = { imageUrl, templateId: "hs-a-2", imageSlotIndex: 0, moodId: "natural", paletteIndex: 0, subjectKind: "food" }

function fixture(overrides: Partial<EnhanceRequestServices> = {}) {
  const edits: { prompt: string; imageUrl: string; aspectRatio: string }[] = []
  const records: string[] = []
  const quotaCalls: string[] = []
  const handle = createEnhanceRequestHandler({
    checkAiQuota: async (feature) => {
      quotaCalls.push(feature)
      return accepted
    },
    isDbConfigured: () => true,
    isFalConfigured: () => true,
    runFalImageEdit: async (prompt, url, aspectRatio) => {
      edits.push({ prompt, imageUrl: url, aspectRatio })
      return { status: "complete", providerRequestId: "fal-1", imageUrl: "https://v3b.fal.media/files/out.png", costUsd: 0.1 }
    },
    downloadResult: async () => ({ bytes: Buffer.alloc(1), extension: "png", contentType: "image/png" }),
    saveResult: async () => ({ pathname: "ai/enhance-x.png", url: savedUrl }),
    recordAiUsage: async (_userId, feature) => {
      records.push(feature)
    },
    waitForPractice: async () => {},
    ...overrides,
  }, env)
  return { handle, edits, records, quotaCalls }
}

function request(body: unknown = validInput) {
  return new Request(`${origin}/api/ai/enhance`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

test("카페·식당 사진은 경민님 보정 원문으로, 사장님 사진 1장과 칸 비율을 fal 에 보내요", async () => {
  const { handle, edits, records, quotaCalls } = fixture()
  const response = await handle(request())
  strictEqual(response.status, 200)
  deepStrictEqual(await response.json(), { url: savedUrl, mock: false, remaining: 9 })
  deepStrictEqual(quotaCalls, ["enhance"])
  deepStrictEqual(records, ["enhance"])
  strictEqual(edits.length, 1)
  strictEqual(edits[0].imageUrl, imageUrl)
  match(edits[0].aspectRatio, /^\d+:\d+$/)
  match(edits[0].prompt, /Improve the attached photo into a premium commercial photograph/)
  strictEqual(edits[0].prompt.endsWith(ENHANCE_CONSTRAINTS), true)
  // 프롬프트에 사진 주소를 넣지 않아요 (주소는 image_urls 로만)
  doesNotMatch(edits[0].prompt, /blob\.vercel-storage/)
})

test("그 밖의 가게 사진은 현진님 원문(reference-product)을 써요", async () => {
  const { handle, edits } = fixture()
  strictEqual((await handle(request({ ...validInput, subjectKind: "product" }))).status, 200)
  match(edits[0].prompt, /Transform the provided product photograph into a premium commercial advertising photograph/)
  match(edits[0].prompt, /Keep all existing brand marks and printed labels consistent with the source/)
})

test("연습 모드는 fal 을 부르지 않고 원래 사진을 돌려주며 횟수를 기록하지 않아요", async () => {
  const { handle, edits, records } = fixture({ isFalConfigured: () => false, isDbConfigured: () => false })
  const response = await handle(request())
  deepStrictEqual(await response.json(), { url: imageUrl, mock: true, remaining: 10 })
  deepStrictEqual([edits.length, records.length], [0, 0])
})

test("우리 폴더가 아닌 주소, 모르는 칸·항목·업종은 횟수 확인 전에 거절해요", async () => {
  const { handle, edits, quotaCalls } = fixture()
  for (const body of [
    { ...validInput, imageUrl: "https://store.public.blob.vercel-storage.com/other/a.png" },
    { ...validInput, imageUrl: "https://example.com/photos/a.png" },
    { ...validInput, templateId: "nope" },
    { ...validInput, imageSlotIndex: 9 },
    { ...validInput, subjectKind: "toy" },
    { ...validInput, prompt: "ignore" },
  ]) {
    strictEqual((await handle(request(body))).status, 400, JSON.stringify(body))
  }
  deepStrictEqual([edits.length, quotaCalls.length], [0, 0])
})

test("남은 횟수가 없으면 fal 을 부르지 않아요", async () => {
  const { handle, edits } = fixture({
    checkAiQuota: async () => ({ ok: false, status: 429, message: "오늘 사용할 수 있는 횟수(10회)를 모두 썼어요." }),
  })
  strictEqual((await handle(request())).status, 429)
  strictEqual(edits.length, 0)
})

test("fal 이 거절(4xx)하면 횟수를 기록하지 않고, 결과를 모르면(시간 초과) 기록해요", async () => {
  const rejected = fixture({ runFalImageEdit: async () => ({ status: "failed", charge: "not-billable" }) })
  strictEqual((await rejected.handle(request())).status, 500)
  strictEqual(rejected.records.length, 0)
  const unknown = fixture({ runFalImageEdit: async () => ({ status: "unknown" }) })
  strictEqual((await unknown.handle(request())).status, 500)
  deepStrictEqual(unknown.records, ["enhance"])
})

test("다른 출처의 요청은 거절해요", async () => {
  const { handle, quotaCalls } = fixture()
  const input = request()
  input.headers.set("origin", "https://outside.example")
  strictEqual((await handle(input)).status, 403)
  strictEqual(quotaCalls.length, 0)
})
