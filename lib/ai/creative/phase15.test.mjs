import test from "node:test"
import { createTransport } from "./transport.mjs"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { menus } from "./phase14Run.mjs"
import { legacy15, lock15, review15, plan15 } from "./phase15.mjs"

const samples = JSON.parse(
  readFileSync(new URL("./phase15Samples.json", import.meta.url)),
)
for (const [key, raw] of Object.entries(samples)) {
  test("14C 원문 자동 보정 " + key, () => {
    const lock = lock15(menus[key.split("/")[0]])
    const { after, payload } = review15(lock, legacy15(raw))
    assert.match(
      after.idea,
      key.startsWith("latte") ? /cross-section/ : /lifted/,
    )
    assert.match(after.lettering, /counter|terminal/)
    assert.match(after.price, /price/)
    assert.doesNotMatch(
      payload.prompt,
      /\b(?:milk|compote|pulp|steaming|ice|cold|chili|condensation)\b/i,
    )
    if (key === "latte/B")
      assert.match(after.lettering, /딸 and 떼 echo dense fruit texture/)
    for (const line of lock.lines)
      assert.equal(payload.prompt.split(line).length, 2)
  })
}

const raw = {
  purpose: "storefront",
  candidates: ["fold", "cut", "cast shadow"],
  winner: 1,
  why: "preserves outline",
  idea: "Carry the folded edge through every plane.",
  identity: "Keep the whole folded silhouette visible.",
  shot: "Raking side light separates thin edges.",
  lettering: "Fold Hangul terminals to echo the ridges.",
  graphics: "Extend the folds into dry paper shadows.",
  space: "Cool blue space isolates the bright edge.",
  price: "Repeat the fold interval between numerals.",
}
const latte = lock15(menus.latte)
for (const phrase of [
  "organic graphic shapes",
  "organic flowing lettering",
  "cream-colored background",
  "silky visual rhythm",
  "buttery yellow typography",
  "chocolate-brown graphic shapes",
  "milk-white lettering",
]) {
  test("시각적 수식 보존 · " + phrase, () => {
    const { after } = review15(latte, { ...raw, graphics: phrase })
    assert.ok(after.graphics.endsWith(phrase.split(" ").at(-1)))
  })
}
const claims = [
  "made with organic strawberries",
  "topped with whipped cream",
  "imported premium butter",
  "sugar-free",
  "100% natural ingredients",
  "organic strawberries",
  "add milk",
  "add pistachios",
  "rising cream in the glass",
  "show whipped cream on the drink",
]
for (const claim of claims) {
  test("디자인 필드의 상품 주장 차단 · " + claim, () => {
    assert.throws(
      () => review15(latte, { ...raw, lettering: claim + "." }),
      /핵심/,
    )
    const { after, payload } = review15(latte, {
      ...raw,
      graphics: "Use organic graphic shapes; " + claim + ".",
    })
    assert.match(after.graphics, /graphic shapes/)
    assert.ok(!payload.prompt.includes(claim))
  })
}
test("한 문장 안에서 재료 지시만 제외하고 색과 그래픽 유지", () => {
  const { after } = review15(latte, {
    ...raw,
    graphics: "Use cream-colored background and add whipped cream.",
  })
  assert.equal(after.graphics, "Use ivory background")
  assert.equal(
    review15(latte, { ...raw, space: "Add cream-colored background." }).after
      .space,
    "Add ivory background.",
  )
  assert.throws(
    () => review15(latte, { ...raw, space: "Add fresh milk to the glass." }),
    /핵심/,
  )
  assert.throws(
    () =>
      review15(latte, {
        ...raw,
        graphics: "Organic shapes made with organic strawberries.",
      }),
    /핵심/,
  )
})
test("사용자가 확인한 사실만 원문 그대로 전달", () => {
  for (const facts of [
    "유기농 딸기 사용",
    "made with organic strawberries",
    "topped with whipped cream",
    "sugar-free",
    "100% natural ingredients",
  ]) {
    const { payload } = review15(lock15(menus.latte, { facts }), {
      ...raw,
      shot: raw.shot + " " + facts + ". Imported premium butter.",
    })
    assert.equal(payload.prompt.split(facts).length, 2)
    assert.doesNotMatch(payload.prompt, /premium butter/i)
  }
})
test("15B 최초 응답의 획과 배경 관계를 유지하고 모호한 비유는 중단", () => {
  const { after } = review15(latte, {
    ...raw,
    lettering:
      "Custom Hangul strokes with heavy rounded bases mimicking settled pulp and delicate, slightly rounded upper stems echoing rising cream, keeping all syllable counters wide and open.",
    graphics:
      "Organic undulating horizontal bands divide the background into deep berry red below and warm off-white above, subtly marbled at the exact meeting seam.",
  })
  assert.match(
    after.lettering,
    /heavy rounded bases.*upper stems sweeping upward.*counters wide and open/,
  )
  assert.match(
    after.graphics,
    /undulating horizontal bands.*deep berry red below.*off-white above/,
  )
  assert.throws(
    () => review15(latte, { ...raw, lettering: "A rising cream effect." }),
    /핵심/,
  )
})
for (const memo of Object.values(menus)) {
  test("단일 기획 호출과 기록 " + memo, async () => {
    let calls = 0
    const log = {}
    const { payload } = await plan15(
      memo,
      {},
      async (system, input, schema, usage, record) => {
        calls++
        assert.deepEqual(JSON.parse(input).lines, memo.split(" "))
        record(JSON.stringify(raw))
        return raw
      },
      (k, v) => (log[k] = v),
    )
    assert.equal(calls, 1)
    assert.deepEqual(JSON.parse(log.helium.text), log.before)
    assert.deepEqual(payload, log.prompt)
    assert.equal(payload.seed, 140025)
    assert.equal(payload.image_urls, undefined)
    assert.ok(!payload.prompt.includes("cast shadow"))
    for (const line of Object.values(log.review.after))
      assert.ok(payload.prompt.includes(line))
  })
}
test("첨부·사실·문구 및 핵심 손실 방어", () => {
  const lock = lock15("별모양과자 3000원 차분하게", {
    facts: "국산 쌀",
    copy: ["주말 한정"],
  })
  assert.throws(() => lock15(menus.latte, { photo: "x" }))
  assert.throws(() => lock15(menus.latte, { logo: "x" }))
  for (const idea of [
    "Add mint leaves.",
    "Made in Italy.",
    "Write SALE.",
    "Print 8800원.",
    "Add cheese.",
    "Give 30% off.",
    "제주산 감자",
    "Add a logo.",
  ]) {
    assert.throws(() => review15(lock, { ...raw, idea }), /핵심/)
  }
  const { payload } = review15(lock, {
    ...raw,
    shot: raw.shot + " Add mint leaves.",
  })
  for (const term of ["국산 쌀", "차분하게", "주말 한정", raw.shot])
    assert.ok(payload.prompt.includes(term))
  assert.ok(!payload.prompt.includes("mint"))
})
test("중복 후보 실패 후 재시도 없음", async () => {
  let calls = 0
  await assert.rejects(
    plan15(
      menus.latte,
      {},
      async () => {
        calls++
        return { ...raw, candidates: ["a", "a", "b"] }
      },
      () => {},
    ),
  )
  assert.equal(calls, 1)
})
test("fal 구조화 기획 한 건과 요청 비용 기록", async () => {
  const log = {}
  const io = createTransport(
    {
      fal: "mock",
      keepRequests: false,
      provider: "fal-openrouter",
      model: "google/gemini-helium",
    },
    async (url, opts) => {
      assert.equal(new URL(url).hostname, "fal.run")
      const body = JSON.parse(opts.body)
      assert.equal(body.model, "google/gemini-helium")
      assert.equal(body.max_tokens, 4096)
      assert.equal(body.image_urls, undefined)
      assert.equal(body.response_format.json_schema.strict, true)
      return Response.json({
        choices: [{ message: { content: JSON.stringify(raw) } }],
        usage: { cost: 0.01 },
      })
    },
  )
  await plan15(menus.latte, {}, io.plan, (k, v) => (log[k] = v))
  assert.equal(log.usage.llmCalls, 1)
  assert.equal(log.usage.imageCalls, 0)
  assert.equal(log.usage.falLlmCostUSD, 0.01)
})
