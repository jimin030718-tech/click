import test from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { designClaims } from "./facts.mjs"
import { campaign, fields, reviewAppeal } from "./campaign.mjs"
import { guideFor } from "./designGuide.mjs"
import { contrastNotes, craveRule, foodRule } from "./studioDirection.mjs"
import { checkPrice, findPrice, pricesIn, tools } from "./priceCheck.mjs"
import { cases, runCase } from "./phase11Run.mjs"
import { literalCopy } from "./previewServer.mjs"
import { uri } from "./campaign.mjs"
import { calls, glyphs, place, send, solid, workspace } from "./phase10Fixture.mjs"

const W = 1000,
  H = 1333
// 가격 대신 막대 네 개를 그리고, OCR은 그 자리를 읽었다고 답합니다.
async function sheet({ width = 400, ink = "#201010", ground = "#f4efe6", under } = {}) {
  const image = await place(W, H, [
    ...(under ? [{ input: await solid(under.width, 260, under.color), left: 100, top: 970 }] : []),
    { input: await glyphs(width, 120, ink), left: 100, top: 1000 },
  ], ground)
  return image
}
// 가짜 OCR. 실제처럼 읽은 그림의 크기에 맞춘 좌표를 돌려줍니다. 기울인 그림에서는 읽지 못합니다.
const at = (width, text = "6,500원") => async (file) => {
  const read = await sharp(file).metadata()
  const k = read.width / W
  if (Math.abs(read.height / k - H) > 2) return { angle: 0, lines: [] }
  return { angle: 0, lines: [[{ text, x: 100 * k, y: 1000 * k, width: width * k, height: 120 * k }]] }
}
const check = async (options, text) =>
  checkPrice(await sheet(options), "생딸기라떼\n6,500원", at(options.width ?? 400, text))

test("a wide, strong price passes; small or pale prices warn with the measured value", async () => {
  const good = await check({})
  assert.equal(good.status, "pass")
  assert.ok(good.items[0].widthPercent > 25 && good.items[0].contrast > 7)
  assert.deepEqual(good.messages, [])

  const small = await check({ width: 240 })
  assert.equal(small.status, "warn")
  assert.equal(small.messages.length, 1)
  assert.match(small.messages[0], /작아요.*권장 25%/)

  const pale = await check({ ink: "#8a96a4" })
  assert.equal(pale.status, "warn")
  assert.equal(pale.messages.length, 1)
  assert.match(pale.messages[0], /배경과 비슷.*권장 7:1/)
})
test("an uneven background is judged by its weak side", async () => {
  // 가격 왼쪽 절반 뒤만 어둡습니다. 평균으로 보면 통과로 보일 수 있습니다.
  const half = await check({ under: { width: 170, color: "#5a4a44" } })
  assert.equal(half.status, "warn")
  assert.ok(half.items[0].contrast < 3)
})
test("an unread, different or partial price is never reported as a pass", async () => {
  const image = await sheet()
  const copy = "생딸기라떼\n6,500원"
  for (const ocr of [
    async () => null,
    async () => ({ angle: 0, lines: [] }),
    at(400, "8,500원"),
    at(400, "6,500"),
    at(400, "16,500원"),
    async () => { throw Error("ocr") },
  ]) {
    const result = await checkPrice(image, copy, ocr)
    assert.equal(result.status, "human")
    assert.match(result.messages[0], /직접 확인/)
    assert.equal(result.items[0].widthPercent, undefined)
  }
  // 위치는 읽었지만 그 자리에 글자 획이 없으면 역시 사람에게 맡깁니다.
  assert.equal((await checkPrice(await solid(W, H, "#f4efe6"), copy, at(400))).status, "human")
  // 두 가격 중 하나만 찾으면 통과가 아닙니다.
  assert.equal((await checkPrice(image, copy + "\n5,000원", at(400))).status, "human")
  assert.equal((await checkPrice(image, "설날 휴무 안내", at(400))).status, "none")
})
test("boxes from a slanted reading are mapped back to the real price", async () => {
  // 10도 기울인 포스터를 OCR이 바로 세워 읽은 상황입니다.
  const straight = await sheet()
  const slanted = await sharp(straight).rotate(10, { background: "#f4efe6" }).png().toBuffer()
  const { width: SW, height: SH } = await sharp(slanted).metadata()
  const ocr = async (file) => {
    const k = (await sharp(file).metadata()).width / SW
    const x = (100 + (SW - W) / 2) * k, y = (1000 + (SH - H) / 2) * k
    return { angle: 10, lines: [[{ text: "6,500원", x, y, width: 400 * k, height: 120 * k }]] }
  }
  const { items } = await checkPrice(slanted, "생딸기라떼\n6,500원", ocr)
  const expected = ((400 * 0.74 * Math.cos(Math.PI / 18)) / SW) * 100
  assert.ok(Math.abs(items[0].widthPercent - expected) < 1, items[0].widthPercent + " / " + expected)
  assert.ok(items[0].contrast > 7)
})
test("prices are found across split words but not inside other numbers", () => {
  const word = (text, x) => ({ text, x, y: 10, width: 50, height: 20 })
  assert.deepEqual(findPrice([[word("떡볶이", 0), word("5", 100), word("500원", 160)]], "5,500원"), { x: 100, y: 10, width: 110, height: 20 })
  assert.equal(findPrice([[word("15,500원", 0)]], "5,500원"), null)
  assert.deepEqual(pricesIn("세트\n정가 12,000원\n9,900원"), ["12,000원", "9,900원"])
  assert.deepEqual(pricesIn("오전 11시"), [])
})

const plan = (change = {}) => ({
  concepts: [1, 2, 3].map((i) => ({
    idea: "Contour idea " + i + ".", spatialMove: "Crop from the corner.", weakness: "Tight margin.",
    scores: Object.fromEntries(["originality", "productFit", "purpose", "craft", "lettering", "storeUse"].map((k) => [k, 8])),
  })),
  winner: 1, why: "", moodLine: "", copyCheck: "none",
  design: Object.fromEntries(fields.map((k) => [k, "Strong authored " + k + "."])),
  appeal: {
    light: "Low back light makes the clear liquid glow.",
    texture: "Springy strands with fine wet sheen.",
    moment: "Strands lifted by plain chopsticks from a low angle.",
    vessel: "Bright polished vessel on a pale blue ground.",
  },
  contrast: { titleInk: "#141B24", titleGround: "#F4F5F7", priceInk: "#141B24", priceGround: "#F4F5F7" },
  avoid: "Do not center the subject.",
  ...change,
})
const fakeFal = async (raw, sent = []) => {
  const image = await sheet()
  return async (url, options) => {
    const body = JSON.parse(options.body)
    sent.push(body)
    return body.messages
      ? Response.json({ choices: [{ message: { content: JSON.stringify(raw) } }] })
      : Response.json({ images: [{ url: uri(image) }] })
  }
}
async function generate(memo, raw, photo = null) {
  const sent = [],
    saved = {}
  await campaign({
    config: { fal: "test-only" }, memo, copy: literalCopy(memo) || memo, photo, usage: { llmCalls: 0, imageCalls: 0 },
    stage() {}, save: (k, v) => (saved[k] = v), send: await fakeFal(raw, sent),
  })
  assert.equal(sent.length, 2)
  return { request: sent[0], prompt: sent[1].prompt, saved }
}

test("without written ingredients the item itself carries appetite, nothing edible is added", async () => {
  const { request, prompt, saved } = await generate(cases.naengmyeon, plan())
  const system = request.messages[0].content
  assert.match(system, /texture \(always required\)/)
  assert.match(system, /at least one of the three concepts must be built on such a moment/)
  assert.match(system, /at least a quarter of the canvas width/)
  assert.match(prompt, /Nothing else edible is available/)
  assert.match(prompt, /No flat frontal light/)
  assert.match(prompt, /APPETITE TEXTURE — Springy strands/)
  assert.match(prompt, /APPETITE MOMENT — Strands lifted by plain chopsticks/)
  assert.match(prompt, /never a dark or dull vessel/)
  assert.match(prompt, /Never add a hand, finger or person/)
  assert.match(prompt, /spans at least a quarter of the canvas width/)
  assert.match(prompt, /PRICE INK — draw the price in solid #141B24 on a #F4F5F7 ground/)
  // 재료 금지 문장은 그대로입니다.
  assert.match(prompt, /named no extra ingredient, so show no ingredient props/)
  assert.match(prompt, /no ice, no mint, no cream, .*no steam, no seaweed, no egg, no cucumber/)
  assert.deepEqual(saved["review.json"].issues, [])
})
test("appetite text goes through the same fact check", async () => {
  const facts = { allowed: [], copy: "물냉면\n9,000원" }
  for (const [text, reason] of [
    ["Add ice cubes for sparkle.", /ingredients/],
    ["Steam curls upward.", /ingredients/],
    ["Cucumber ribbons catch the light.", /ingredients/],
    ["A halved egg sits on top.", /ingredients/],
    ["Sesame seeds add grain.", /ingredients/],
    ["Condensation beads on the vessel.", /ingredients/],
    ["Sweet and refreshing.", /taste/],
    ["A hand lifts the strands.", /people/],
    ["Fingers hold the chopsticks.", /people/],
  ]) {
    const { appeal, issues } = reviewAppeal({ appeal: { texture: "Fine wet sheen. " + text } }, facts)
    assert.equal(appeal.texture, "Fine wet sheen.", text)
    assert.match(issues[0].reasons.join(), reason, text)
  }
  const { prompt } = await generate(cases.naengmyeon, plan({
    appeal: { light: "Back light. Ice cubes glow.", texture: "", moment: "A hand lifts it.", vessel: "Pale vessel." },
  }))
  assert.doesNotMatch(prompt, /Ice cubes glow|A hand lifts it/)
  // 질감이 비면 기록에 남고, 기본 식감 규칙은 계속 전달됩니다.
  assert.deepEqual(reviewAppeal({}, facts).issues.map((i) => i.field), ["appeal.texture"])
  assert.match(prompt, /Show its own texture at close range/)
})
test("utensils are allowed, people are not, lettering words stay usable", () => {
  for (const text of [
    "Plain chopsticks lift the strands.", "A fork enters from the right edge.", "A hand-drawn stroke.",
    "The title hands off to the price.", "A passerby stops.", "No hands or people.",
    "Use a hand-painted signboard feel.", "A delicate hand gives the strokes warmth.",
  ])
    assert.deepEqual(designClaims(text), [], text)
  for (const text of ["Two hands hold the bowl.", "A chef leans in.", "A human hand reaches in.", "The person smiles."])
    assert.ok(designClaims(text).some((c) => c.startsWith("people:")), text)
  for (const allowed of [[], ["strawberry"]])
    for (const photo of [false, true]) assert.match(craveRule(allowed, photo), /Never add a hand/)
  assert.match(craveRule([], true), /Keep the pose, vessel and utensils/)
  assert.doesNotMatch(craveRule([], true), /may enter from the edge/)
  assert.match(foodRule([]), /nothing on top/)
  assert.doesNotMatch(guideFor(cases.naengmyeon).options.space, /seen from above/)
})
test("notices receive no food appetite and a missing price receives no price ink", async () => {
  const { prompt, saved } = await generate("설날 휴무 안내", plan({ appeal: { light: "", texture: "", moment: "", vessel: "" } }))
  assert.doesNotMatch(prompt, /APPETITE|Nothing else edible|PRICE INK/)
  assert.deepEqual(saved["review.json"].issues, [])
})
test("the planned price needs 7:1 while the large title keeps 4.5:1", () => {
  // 약 5.4:1
  const mid = contrastNotes({ titleInk: "#666666", titleGround: "#FAFAFA", priceInk: "#666666", priceGround: "#FAFAFA" })
  assert.equal(mid.notes.length, 1)
  assert.match(mid.notes[0], /planned price .*near-black.*opposite in lightness/)
})

test("a weak price is recorded and shown, and never triggers another call", async () => {
  const root = workspace()
  const before = tools.ocr
  process.env.CLICK_P11_RUN = "after-2"
  process.env.CLICK_P11_GENERATE = "2"
  const sent = [],
    lines = []
  try {
    // 폭 40% 막대 중 앞쪽만 가격으로 읽힌 것처럼 좁은 위치를 줍니다.
    tools.ocr = at(200, "9,000원")
    const result = await runCase({ id: "naengmyeon", approved: true, fal: "test-only", send: await fakeFal(plan(), sent), print: (l) => lines.push(l) })
    assert.equal(sent.length, 2)
    assert.equal(result.price.status, "warn")
    assert.match(lines.join("\n"), /가격 검사 경고 · 9,000원 폭/)
    const run = join(root, ".tmp-phase11", "after-2")
    const folder = join(run, readdirSync(run).find((f) => f.startsWith("generate-")))
    const review = JSON.parse(readFileSync(join(folder, "review.json"), "utf8"))
    assert.equal(review.price.status, "warn")
    assert.equal(review.accepted, true)
    assert.equal(review.final.copy, "물냉면\n9,000원")
    assert.ok(existsSync(join(folder, "price.json")))
    // 화면은 저장본을 열 때도 경고를 받고, 못 찾으면 사람 확인 필요를 받습니다.
    const frame = await send({ action: "generate", memo: cases.naengmyeon, resume: "yes" })
    assert.equal(frame.price.status, "warn")
    tools.ocr = async () => ({ angle: 0, lines: [] })
    const unread = await send({ action: "generate", memo: cases.naengmyeon, resume: "yes" })
    assert.equal(unread.price.status, "human")
    assert.equal(calls.length, 0)
    assert.equal(sent.length, 2)
  } finally {
    tools.ocr = before
    delete process.env.CLICK_P11_RUN
    delete process.env.CLICK_P11_GENERATE
  }
})
