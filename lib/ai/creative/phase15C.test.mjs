import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { lock15 } from "./phase15.mjs"
import { trials, request15C, review15C, run15C } from "./phase15C.mjs"

const direction = `Turn the tension between crisp edges and quiet intervals into the identity of this storefront poster. Let realistic product photography reveal the surface through raking light. Draw custom Hangul lettering whose changing stroke widths echo that surface, keeping the counters open and syllables readable.

Carry the same rhythm through graphic shadows and negative space. Allow the price numerals to share the terminals of the title, with strong contrast at viewing distance. Let the artist discover a memorable composition.`
const raw = {
  purpose: "street poster",
  why: "strong recognition and distinctive rhythm",
  winner: 2,
  idea: "crisp edges",
  relationships: "edges and spacing",
  direction,
  candidates: ["shadow", "edge", "reflection"].map((transformation) => ({
    transformation,
    observation: "surface",
    risk: "contrast",
    repair: "open counters",
  })),
}
const creative =
  "You are free to invent the overall composition, scale, and balance of photography and type."
for (const memo of Object.values(trials)) {
  test("15C-2 창작 권한과 무료 행사 구분 · " + memo, () => {
    const check = (extra) =>
      review15C(lock15(memo), { ...raw, direction: direction + " " + extra })
    const result = check(creative)
    assert.match(
      result.direction,
      /creative judgment to invent the overall composition/,
    )
    assert.ok(result.payload.prompt.startsWith(result.direction + "\n"))
    for (const offer of [
      "Free drink with purchase.",
      "Get one free.",
      "You are free to invent the overall composition and offer free delivery.",
      "Feel free to add a free topping.",
      "Sugar-free.",
    ]) {
      // 그 문장만 빠지고 나머지 기획은 그대로 남는다.
      const { direction: kept, payload } = check(offer)
      assert.equal(kept.trim(), direction)
      assert.ok(!payload.prompt.includes(offer))
    }
  })
}
test("15C-2 미확인 아이스 조건 제거, 확인된 조건과 촬영 의도 보존", () => {
  const draft = {
    ...raw,
    direction:
      direction +
      " Show the iced beverage in a clear glass with frosty white milk.",
  }
  const { payload } = review15C(lock15(trials.latte), draft)
  assert.doesNotMatch(payload.prompt, /\b(?:iced|frosty)\b/i)
  assert.match(payload.prompt, /beverage in a clear glass/)
  assert.ok(
    review15C(
      lock15(trials.latte, { facts: "아이스 전용" }),
      draft,
    ).payload.prompt.includes("아이스 전용"),
  )
  for (const extra of [
    "Add ice cubes.",
    "Add whipped cream.",
    "Get a free drink.",
  ])
    assert.ok(
      !review15C(lock15(trials.latte), {
        ...draft,
        direction: draft.direction + " " + extra,
      }).payload.prompt.includes(extra),
    )
  // 선정 아이디어가 사라져도 진행하고 기록만 남긴다.
  const saved = {}
  review15C(lock15(trials.latte), { ...draft, idea: "iced beverage" }, (name, value) => { saved[name] = value })
  assert.ok(saved.review.dropped.includes("선정 아이디어 손실"))
})
const fixture = async ({ cost = 0.01, plan = raw } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "click15c-"))
  const calls = []
  const image = await sharp({
    create: { width: 300, height: 400, channels: 3, background: "white" },
  })
    .png()
    .toBuffer()
  const send = async (url, opts) => {
    assert.equal(new URL(url).hostname, "fal.run")
    const body = JSON.parse(opts.body)
    calls.push(body)
    if (calls.length === 1) {
      assert.equal(body.model, "google/gemini-helium")
      assert.equal(body.max_tokens, 4096)
      assert.equal(body.image_urls, undefined)
      return Response.json({
        usage: { cost },
        choices: [{ message: { content: JSON.stringify(plan) } }],
      })
    }
    assert.equal(url, "https://fal.run/google/nano-banana-3")
    return Response.json({
      usage: { cost: 0.12 },
      images: [{ url: "data:image/png;base64," + image.toString("base64") }],
    })
  }
  return {
    calls,
    root,
    options: { root, send, fal: "mock", approved: true, limitUSD: 0.7 },
  }
}
for (const [id, memo] of Object.entries(trials))
  test("15C 모의 전송 동일성 " + id, async () => {
    const { calls, options, root } = await fixture()
    const result = await run15C(id, options)
    const { model, ...body } = JSON.parse(
      readFileSync(join(root, id, "prompt.json")),
    )
    assert.deepEqual(calls[1], body)
    assert.equal(body.seed, 140025)
    assert.equal(body.image_urls, undefined)
    assert.equal(body.num_images, 1)
    assert.equal(result.direction, direction)
    assert.ok(body.prompt.startsWith(direction + "\nPortrait"))
    assert.ok(body.prompt.endsWith(memo.replace(" ", "\n")))
    assert.doesNotMatch(
      body.prompt,
      /candidate|strong recognition|reflection|horizontal bands|centered glass/i,
    )
    assert.equal(calls.length, 2)
    await assert.rejects(run15C(id, options), { code: "EEXIST" })
    assert.equal(calls.length, 2)
  })
test("제품을 바꿔도 동일한 시스템과 스키마, 낯선 이름과 행사 보존", () => {
  const { system, schema, input } = request15C("밤양갱 3400원 차분하게", {
    facts: "국산 밤",
    copy: ["주말 한정"],
  })
  assert.equal(system, request15C(trials.latte).system)
  assert.deepEqual(schema, request15C(trials.tofu).schema)
  assert.doesNotMatch(
    system,
    /strawberry|latte|crimson|ivory|croissant|stratified|두부|140025/i,
  )
  const { payload } = review15C(JSON.parse(input), raw)
  for (const term of ["국산 밤", "차분하게", "주말 한정", "밤양갱", "3400원"])
    assert.ok(payload.prompt.includes(term))
  assert.throws(() => request15C(trials.latte, { logo: "asset" }))
})
test("15B-1 문맥 보정 후 문단 보존, 사실·고정 배치·설계 손실 차단", () => {
  const lock = lock15(trials.latte)
  const check = (extra) =>
    review15C(lock, { ...raw, direction: direction + " " + extra })
  assert.match(
    check("Upper stems echoing rising cream. Organic graphic shapes.")
      .direction,
    /sweeping upward.*naturally curved/i,
  )
  // 요청하지 않은 배치는 그 부분만 지운다.
  for (const [bad, kept] of [
    ["Keep the price at the bottom.", "Keep the price."],
    ["Light a centered glass softly.", "Light a glass softly."],
    ["Horizontal bands divide the background.", "bands animate the background."],
  ])
    assert.equal(check(bad).direction.trim(), direction + " " + kept)
  for (const bad of [
    "Made with organic strawberries.",
    "Topped with whipped cream.",
    "Display 5000원.",
    "Imported premium butter.",
    "Add a logo.",
  ])
    assert.equal(check(bad).direction.trim(), direction)
  // 필수 지시가 없으면 안전 문단으로 채우고, 아이디어나 후보 비교가 부족해도 진행한다.
  assert.match(
    review15C(lock, {
      ...raw,
      direction: direction.replace("price numerals", "secondary detail"),
    }).direction,
    /Give the price bold numerals/,
  )
  assert.equal(review15C(lock, { ...raw, idea: "lost visual idea" }).direction.trim(), direction)
  assert.equal(review15C(lock, { ...raw, candidates: Array(3).fill(raw.candidates[0]) }).direction.trim(), direction)
  assert.throws(() => review15C(lock, { ...raw, direction: undefined }))
})
test("승인 누락, 비용 불명·초과 및 검증 실패시 추가 요청 없음", async () => {
  for (const opts of [
    { cost: null },
    { cost: 0.05 },
    { plan: { ...raw, direction: undefined } },
  ]) {
    const { calls, options, root } = await fixture(opts)
    await assert.rejects(run15C("latte", { ...options, approved: false }))
    await assert.rejects(run15C("latte", { ...options, limitUSD: 0.69 }))
    assert.equal(calls.length, 0)
    await assert.rejects(run15C("latte", options))
    assert.equal(calls.length, 1)
    assert.ok(!existsSync(join(root, "latte", "result.png")))
  }
})
