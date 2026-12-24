import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, readdirSync, writeFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { clientIngredients, designClaims, unsupportedClaims } from "./facts.mjs"
import { campaign, fields, reviewConcept, reviewDesign } from "./campaign.mjs"
import { campaign as beforeCampaign } from "./before11/campaign.mjs"
import { guideFor } from "./designGuide.mjs"
import { contrastNotes, contrastRatio, copyRoles, foodRule } from "./studioDirection.mjs"
import { experiment } from "./phase11Slots.mjs"
import { cases, runCase } from "./phase11Run.mjs"
import { literalCopy } from "./previewServer.mjs"
import { uri } from "./campaign.mjs"
import { H, W, calls, glyphs, layers, open, place, reply, respond, sceneOf, send, solid, workspace } from "./phase10Fixture.mjs"

const none = new Map()
const latte = { allowed: ["strawberry"], copy: "생딸기라떼\n6,500원" }

// ---- 1. 색·모양 오탐과 허위 정보 ----
test("colour, shape and light words are design language in both checkers", () => {
  for (const text of [
    "First glance locks onto the subject crossing the bold crimson-cream divide.",
    "The title is anchored in the quiet cream void.",
    "Use a cream-colored background.",
    "A cream ribbon passes behind the lettering.",
    "Thick cream brush strokes on deep green.",
    "Build it from organic strokes and an organic curved ribbon.",
    "A hot red swoosh crosses a cold blue field with hot highlights.",
    "Keep it free of clutter with one free-flowing band.",
    "Shadows fall diagonally with soft light fall-off.",
    "The lettering spans 70% of the width and about 25% of the canvas area.",
  ]) {
    assert.deepEqual(unsupportedClaims(text, none), [], text)
    assert.deepEqual(designClaims(text, latte), [], text)
  }
})
test("invented food, offers and quality stay blocked in both checkers", () => {
  for (const text of [
    "The subject is topped with cream.",
    "Cream background, subject topped with cream.",
    "A cream filling shows through.",
    "A cream cheese ribbon.",
    "A cream ribbon drizzled over the subject.",
    "Fresh cream #F3ECE1 filling.",
    "Highlight each organic ingredient.",
    "Organic milk in soft light.",
    "Take 75% off.",
    "Show 70% of the menu.",
    "Enjoy 50% size up.",
    "A fall menu mood.",
    "Free drink for everyone.",
    "Free of charge.",
    "Free of additives.",
    "A hot drink.",
    "Ice cubes catch the light.",
    "Add syrup and berries on milk foam.",
  ]) {
    assert.ok(unsupportedClaims(text, none).length, text)
    assert.ok(designClaims(text, { copy: latte.copy }).length, text)
  }
})
test("copy hidden inside creative fields is blocked, approved copy and jamo are not", () => {
  for (const text of [
    'Add a "NEW" badge.',
    "A stamp reading '오늘만 특가' sits in the corner.",
    "Set 오늘의 추천 along the edge.",
    "Print BEST above the subject.",
    "A half-price sticker leans on the subject.",
    "Suggest it is freshly picked and homemade.",
    "Show 6,500원 in the corner.",
    "Put 5,000원 beside it.",
  ]) {
    const field = Object.fromEntries(fields.map((k) => [k, "Strong plain form."]))
    const report = reviewDesign({ ...field, graphics: "One quiet band. " + text }, latte)
    assert.equal(report.design.graphics, "One quiet band.", text)
    // 남는 문장이 없으면 칸 전체를 제외합니다.
    assert.equal(reviewDesign({ ...field, graphics: text }, latte).design.graphics, undefined)
  }
  assert.deepEqual(designClaims("Open the 'ㅇ' counter toward the rim.", latte), [])
  assert.deepEqual(designClaims("The subject's edge meets the letter's tail.", latte), [])
})

// ---- 입력에 적힌 재료만 소품 허용 ----
test("only ingredients the client wrote are recognised, refusals are respected", () => {
  assert.deepEqual(clientIngredients(cases.latte), ["strawberry"])
  for (const id of ["tteokbokki", "croissant", "naengmyeon"])
    assert.deepEqual(clientIngredients(cases[id]), [])
  assert.deepEqual(clientIngredients("딸기와 우유로 만든 라떼"), ["strawberry", "milk"])
  assert.deepEqual(clientIngredients("딸기라떼. 민트나 크림은 넣지 마"), ["strawberry"])
  assert.deepEqual(clientIngredients("얼음 없이 딸기라떼"), ["strawberry"])
  assert.deepEqual(clientIngredients("크림색 배경의 크루아상"), [])
  assert.deepEqual(clientIngredients("김치찌개"), ["kimchi"])
})
test("one written ingredient never licenses another", () => {
  for (const text of ["Strawberry halves rest beside the subject.", "Two slices of strawberry lean on the glass."])
    assert.deepEqual(designClaims(text, latte), [], text)
  assert.ok(designClaims("Strawberry halves beside it.", { copy: "떡볶이" }).length)
  for (const text of [
    "Ice cubes beside the strawberry.", "Mint leaves on top.", "Strawberry with cream.", "Strawberry syrup runs down.",
    "Strawberry milk swirl.", "Steam rises.", "A boiled egg half.", "Seaweed strips.", "Cucumber ribbons.",
    "Sesame seeds scattered around.", "Organic strawberry.",
  ])
    assert.ok(designClaims(text, latte).length, text)
  assert.deepEqual(designClaims("A mint green field with butter yellow type.", latte), [])
  assert.match(foodRule(["strawberry"]), /strawberry.*prop.*no ice, no mint/)
  assert.match(foodRule([]), /no ingredient props.*no steam, no seaweed, no egg/)
  assert.doesNotMatch(foodRule(["egg"]), /no egg/)
  assert.match(foodRule(["strawberry"], true), /exact product.*apart from the untouched serving/)
})

// ---- 2~6. 기획과 프롬프트 ----
const pitch = (change = {}) => ({
  concepts: [1, 2, 3].map((i) => ({
    idea: "Contour idea " + i + ".",
    spatialMove: "Crop from the corner.",
    weakness: "Tight margin.",
    scores: Object.fromEntries(
      ["originality", "productFit", "purpose", "craft", "lettering", "storeUse"].map((k) => [k, 8]),
    ),
  })),
  winner: 2,
  why: "",
  moodLine: "",
  copyCheck: "none",
  design: Object.fromEntries(
    fields.map((k) => [k, "Strong authored " + k + (k === "hierarchy" ? " in a cream void." : ".")]),
  ),
  contrast: { titleInk: "#3A0A10", titleGround: "#F6F1EA", priceInk: "#262220", priceGround: "#A61C2C" },
  avoid: "Do not center the subject.",
  ...change,
})
async function plan(make, memo, raw, copy = literalCopy(memo)) {
  const sent = [],
    saved = {}
  const image = await solid(300, 400, "#aa2030")
  await make({
    config: { fal: "test-only" }, memo, copy, usage: { llmCalls: 0, imageCalls: 0 },
    stage() {}, save: (k, v) => (saved[k] = v),
    send: async (url, options) => {
      sent.push(JSON.parse(options.body))
      return sent.length === 1
        ? Response.json({ choices: [{ message: { content: JSON.stringify(raw) } }] })
        : Response.json({ images: [{ url: uri(image) }] })
    },
  })
  assert.equal(sent.length, 2)
  return { system: sent[0].messages[0].content, input: JSON.parse(sent[0].messages[1].content), prompt: sent[1].prompt, saved }
}
test("the image model receives scale, roles, idea, one price rule and the contrast fix", async () => {
  const { system, input, prompt, saved } = await plan(campaign, cases.latte, pitch())
  assert.match(system, /quarter of the canvas area/)
  assert.match(system, /stock template could produce cannot win/)
  assert.deepEqual(input.clientIngredients, ["strawberry"])
  assert.equal(input.guide.industry, "drink-cafe")
  assert.ok(!/separate/.test(JSON.stringify(input.principles)))
  assert.match(prompt, /\{"role":"headline","text":"생딸기라떼"\},\{"role":"price","text":"6,500원"\}/)
  assert.match(prompt, /one line or stack on two/)
  assert.doesNotMatch(prompt, /one line per string/)
  assert.match(prompt, /CORE IDEA — Contour idea 2\./)
  assert.match(prompt, /AVOID — Do not center the subject\./)
  assert.match(prompt, /CONTRAST FIX — the planned price .*pale ivory/)
  assert.doesNotMatch(prompt, /planned headline/)
  assert.match(prompt, /HIERARCHY — Strong authored hierarchy in a cream void\./)
  assert.deepEqual(saved["review.json"].issues, [])
  assert.equal(saved["review.json"].final.copy, "생딸기라떼\n6,500원")
})
test("the before path keeps the old prompt, the after path never leaks into it", async () => {
  const { system, prompt } = await plan(beforeCampaign, cases.latte, pitch())
  assert.match(prompt, /one line per string/)
  assert.doesNotMatch(prompt, /CORE IDEA|CONTRAST FIX|HIERARCHY/)
  assert.doesNotMatch(system, /quarter of the canvas/)
})
test("concept text passes the same fact check before it reaches the image", async () => {
  const raw = pitch({ avoid: "Avoid flat type. Add a \"SALE\" burst." })
  raw.concepts[1].idea = "Let the rim become a letter. Finish it with mint and ice cubes. See REF-120."
  const { concept, issues } = reviewConcept(raw, latte)
  assert.equal(concept.idea, "Let the rim become a letter.")
  assert.equal(concept.avoid, "Avoid flat type.")
  assert.equal(issues.length, 2)
  const { prompt } = await plan(campaign, cases.latte, raw)
  assert.doesNotMatch(prompt, /mint and ice|SALE|REF-120/)
})
test("older plans without contrast data still work and odd colours never guess", () => {
  assert.deepEqual(contrastNotes(undefined).notes, [])
  assert.equal(contrastRatio("red", "#ffffff"), null)
  assert.ok(contrastRatio("#262220", "#A61C2C") < 2.2)
  assert.match(contrastNotes({ priceInk: "#ffffff", priceGround: "#F6F1EA" }).notes[0], /near-black/)
})
test("roles never alter approved characters", () => {
  assert.deepEqual(copyRoles(["신메뉴", "생딸기라떼", "6,500원"]), [
    { role: "small launch word", text: "신메뉴" },
    { role: "headline", text: "생딸기라떼" },
    { role: "price", text: "6,500원" },
  ])
  assert.deepEqual(copyRoles(["점심 할인", "오전 11시부터"]).map((r) => r.role), ["headline", "supporting information"])
})
test("guide follows trade and purpose, stays optional and claims no food", () => {
  const pick = (memo) => {
    const { industry, purpose } = guideFor(memo, literalCopy(memo))
    return [industry, purpose]
  }
  assert.deepEqual(pick(cases.latte), ["drink-cafe", "menu"])
  assert.deepEqual(pick(cases.tteokbokki), ["bunsik", "menu"])
  assert.deepEqual(pick(cases.croissant), ["bakery-dessert", "menu"])
  assert.deepEqual(pick(cases.naengmyeon), ["korean-meal", "menu"])
  assert.deepEqual(pick("우리 카페에서 파는 신메뉴 크루아상 4200원"), ["bakery-dessert", "launch"])
  assert.deepEqual(pick("우리 가게 점심 할인 포스터"), ["open", "promotion"])
  assert.deepEqual(pick("설날 휴무 안내"), ["open", "notice"])
  for (const memo of [...Object.values(cases), "치즈버거 7900원", "파스타 9000원", "휴무 안내", "점심 할인"]) {
    const guide = guideFor(memo, literalCopy(memo))
    assert.match(guide.note, /Not a template/)
    for (const text of Object.values(guide.options)) assert.deepEqual(designClaims(text), [], text)
  }
})

// ---- 11C 저장 공간 ----
const quiet = { fal: "test-only", print() {} }
test("each experiment name has its own folder, slots and prompt version", async () => {
  const root = workspace()
  const image = await solid(300, 400, "#aa2030")
  const prompts = []
  const fake = async (url, options) => {
    const body = JSON.parse(options.body)
    if (body.messages) return Response.json({ choices: [{ message: { content: JSON.stringify(pitch()) } }] })
    prompts.push(body.prompt)
    return Response.json({ images: [{ url: uri(image) }] })
  }
  const run = (name, id, limit, approved = true) => {
    process.env.CLICK_P11_RUN = name
    process.env.CLICK_P11_GENERATE = String(limit)
    return runCase({ ...quiet, id, approved, send: fake })
  }
  try {
    assert.equal((await run("before", "latte", 1, false)).usage, null)
    assert.equal(existsSync(join(root, ".tmp-phase11")), false)
    // 같은 문장이 Phase 9에 저장돼 있어도 막히거나 예전 그림이 나오지 않습니다.
    await run("before", "latte", 1)
    await run("after", "latte", 2)
    assert.match(prompts[0], /one line per string/)
    assert.match(prompts[1], /CORE IDEA/)
    await assert.rejects(run("before", "tteokbokki", 1), /승인 횟수/)
    await assert.rejects(run("after", "latte", 2), /중복 호출/)
    await run("after", "tteokbokki", 2)
    await assert.rejects(run("after", "croissant", 5), /승인 횟수/)
    await run("after-2", "latte", 1)
    assert.equal(prompts.length, 4)
    assert.deepEqual(readdirSync(join(root, ".tmp-phase11")).sort(), ["after", "after-2", "before"])
    assert.deepEqual(readdirSync(join(root, ".tmp-phase9")).filter((f) => f.endsWith(".lock")), [])
    // /creative에서도 해당 실험의 저장본만 추가 호출 없이 엽니다.
    process.env.CLICK_P11_RUN = "after"
    const frame = await send({ action: "generate", memo: cases.latte, resume: "yes" })
    assert.equal(frame.error, undefined)
    assert.deepEqual([frame.width, frame.height], [300, 400])
    assert.equal(calls.length, 0)
    process.env.CLICK_P11_RUN = "../x"
    assert.throws(() => experiment(), /CLICK_P11_RUN/)
  } finally {
    delete process.env.CLICK_P11_RUN
    delete process.env.CLICK_P11_GENERATE
  }
})
test("a failed call keeps its record, spends the slot and never retries", async () => {
  const root = workspace()
  process.env.CLICK_P11_RUN = "after"
  process.env.CLICK_P11_GENERATE = "1"
  let count = 0
  const fail = async () => (count++, Response.json({}, { status: 500 }))
  try {
    await assert.rejects(runCase({ ...quiet, id: "naengmyeon", approved: true, send: fail }))
    assert.equal(count, 1)
    await assert.rejects(runCase({ ...quiet, id: "croissant", approved: true, send: fail }), /승인 횟수/)
    assert.equal(count, 1)
    const run = join(root, ".tmp-phase11", "after")
    assert.ok(existsSync(join(run, readdirSync(run).find((f) => f.startsWith("generate-")), "usage.json")))
  } finally {
    delete process.env.CLICK_P11_RUN
    delete process.env.CLICK_P11_GENERATE
  }
})

// ---- Phase 10 객체 편집: 큰 두 줄 제목이 상품과 겹치는 경우 ----
test("a large two-line title overlapping the product still splits and edits", async () => {
  const lines = async (width) => [
    { input: await solid(width, 220, "#203020"), left: 120, top: 100 },
    { input: await solid(Math.round(width * 0.7), 220, "#203020"), left: 120, top: 420 },
  ]
  const title = await place(W, H, await lines(900))
  const image = await place(W, H, [layers.product, title, layers.price].map((input) => ({ input })), "#f4e9d8")
  workspace({ replace: { title }, image })
  const { frame, parts } = await open()
  const found = parts.find((part) => part.id === "title")
  assert.ok(found.h * H > 530 && found.w * W > 890)

  const request = { action: "text", part: "title", id: frame.id, value: "딸기라떼", scene: sceneOf(parts) }
  const check = (await send({ ...request, action: "textCheck", consent: "", value: "딸기우유라떼" })).check
  assert.ok(check.wide, "길어지는 이름은 넓히기 미리보기를 보여 준다")
  process.env.CLICK_P10_NAME = "1"
  respond(async () => reply(await place(1000, 720, (await lines(760)).map((l) => ({ ...l, top: l.top - 10 })))))
  const named = await send(request)
  assert.equal(named.error, undefined)
  assert.equal(named.report.changedOutside, 0)

  process.env.CLICK_P10_PRICE = "1"
  respond(async () => reply(await glyphs(700, 280, "#7a1020")))
  const priced = await send({ ...request, part: "price", value: "8,500원" })
  assert.equal(priced.error, undefined)
  assert.equal(calls.length, 2)
})
