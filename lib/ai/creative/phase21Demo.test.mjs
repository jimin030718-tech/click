// 배포에서 실패한 실제 입력: 문구 읽기 → 기획 검사 → 이미지 요청까지. 외부 전송은 하지 않는다.
import assert from "node:assert/strict"
import test from "node:test"
import { servedHot } from "./facts.mjs"
import { copyLines } from "./posterParts.mjs"
import { createGenerator } from "./service/generate.ts"
import { readInput } from "./service/input.ts"
import { fakeFal, memoryStorage, orderRequest } from "./phase12Fixture.mjs"

const demo =
  "내가 준 사진은 소고기 버섯 라멘이야. 가격은 원래 13000원이지만 현재 오픈 기념 특가로 2027년 1월까지 11000원에 치킨 가라아게 3조각과 함께 나오는 세트를 팔고 있어. 매장용 비치용 홍보 포스터 만들어줘"
const demoCopy = "소고기 버섯 라멘\n정가 13,000원\n행사가 11,000원\n오픈 기념 특가\n2027년 1월까지\n치킨 가라아게 3조각 세트"
const base =
  "Develop a folded silhouette from the subject, using original Hangul lettering with crisp strokes. Keep the counters generous for legibility and let the graphic background follow the movement of each edge. Realistic photography should reveal the surface and interact with the shadows. Use contrast and rhythmic changes in scale to keep this campaign unmistakable even at a distance. Connect the price with the title."
const plan = (direction, idea = "folded silhouette") => ({
  purpose: "promotion", idea, winner: 1, relationships: "echo", why: "distinctive", direction,
  candidates: ["fold", "reflection", "shadow"].map((transformation) => ({
    observation: "form", transformation, risk: "contrast", repair: "light",
  })),
})
async function run(t, memo, raw) {
  const logs = []
  for (const level of ["error", "warn"]) t.mock.method(console, level, (...args) => logs.push(args))
  const input = await readInput(await orderRequest({ memo }))
  const fal = fakeFal({ raw })
  const generator = createGenerator({ engine: "15c", falKey: "test-only", storage: memoryStorage(), send: fal.send })
  const error = await generator.submit(input)({ id: "1", project: "p", createdAt: Date.now() }).then(() => null, (e) => e)
  t.mock.restoreAll()
  return { input, fal, error, logs, prompt: fal.sent[1]?.body.prompt }
}

test("실패했던 입력을 목표 문구로 읽고, 나머지 줄은 행사 조건으로 나눈다", async () => {
  const { copy } = await readInput(await orderRequest({ memo: demo }))
  assert.equal(copy, demoCopy)
  assert.deepEqual(copyLines(copy).names, ["소고기 버섯 라멘"])
  // 따로 가격이 붙은 세트는 여전히 메뉴다.
  assert.deepEqual(copyLines("우동\n8,000원\n초밥 10개 세트\n12,000원").names, ["우동", "초밥 10개 세트"])
})

// 배포 로그에 남은 표현 6개
for (const [extra, sent, reasons] of [
  ["Let organic ribbons carry the motion.", /naturally curved ribbons/, null],
  ["Shape steam into the strokes.", /Shape steam into the strokes/, null],
  ["Celebrate this offer loudly.", null, "unverified:offer"],
  ["Rising steam frames the title.", /Rising steam frames/, null],
  ["Let the hot broth glow.", /hot broth glow/, null],
  ["Use free brush strokes.", /loose brush strokes/, null],
]) test("로그의 표현 · " + extra, async (t) => {
  const { error, prompt, logs } = await run(t, demo, plan(base + " " + extra))
  assert.equal(error, null)
  if (sent) assert.match(prompt, sent)
  else assert.ok(!prompt.includes(extra))
  assert.deepEqual(logs, reasons ? [["creative plan trimmed", { reasons }]] : [])
})

test("두 실패 로그의 표현이 한 번에 나와도 위험한 문장만 빠진다", async (t) => {
  const { error, prompt, logs } = await run(t, demo, plan(
    base + " Serve organic beef. Let steam rise. Promote the offer. Keep the hot bowl vivid. Give a free topping. Add three pieces."))
  assert.equal(error, null)
  assert.match(prompt, /Let steam rise\..*Keep the hot bowl vivid\./)
  assert.doesNotMatch(prompt.replace(demo, ""), /organic|\boffer\b|\bfree\b|three pieces/i)
  assert.equal(logs.length, 1)
  assert.match(logs[0][1].reasons, /origin-or-quality:organic/)
  assert.match(logs[0][1].reasons, /unverified:offer/)
  assert.match(logs[0][1].reasons, /promotion:free/)
  assert.doesNotMatch(JSON.stringify(logs), /[가-힣]|Serve|pieces|13000/)
})

for (const menu of ["물냉면", "냉라멘", "망고빙수", "아이스 아메리카노", "비빔국수"])
  test("차가운 메뉴에는 김과 뜨거운 표현을 보내지 않는다 · " + menu, async (t) => {
    const { error, prompt, logs } = await run(t, menu + " 9000원", plan(base + " Let steam rise. Keep the hot bowl vivid."))
    assert.equal(error, null)
    assert.doesNotMatch(prompt, /\bsteam|\bhot\b/i)
    assert.deepEqual(logs, [["creative plan trimmed", { reasons: "ingredients:steam, temperature:hot" }]])
  })

test("뜨거운 메뉴인지 이름으로 가른다", () => {
  for (const name of ["소고기 버섯 라멘", "순대국밥", "김치찌개", "갈비탕", "곱창전골", "유부우동", "해물칼국수", "로제떡볶이", "냉이된장찌개"])
    assert.equal(servedHot([name]), true, name)
  for (const name of ["냉라멘", "냉우동", "물냉면", "팥빙수", "아이스티", "사탕", "탕후루", "크루아상", "비빔라면"])
    assert.equal(servedHot([name]), false, name)
  assert.equal(servedHot(["우동", "냉모밀"]), false)
  assert.equal(servedHot(["라멘"], "차가운 국물이에요"), false)
})

test("상품을 꾸미는 organic은 그 말만 바뀐다", async (t) => {
  for (const phrase of ["Use organic beef.", "The beef is organic."]) {
    const { error, prompt } = await run(t, demo, plan(base + " " + phrase))
    assert.equal(error, null)
    assert.doesNotMatch(prompt, /organic/i)
    assert.ok(prompt.includes(phrase.replace("organic", "vivid")))
  }
})

for (const phrase of [
  "Add a free topping.", "Get one free.", "Free delivery.", "Free drink with purchase.",
  "Free graphics sticker with every order.", "Show a hot deal.", "Drizzle hot sauce.",
  "Offer free lettering gifts.", "Print 'FREE' in the background.", "Paint HOT beside the title.", "Certified organic ingredients.",
]) test("혜택과 품질 주장은 이미지 AI에 보내지 않는다 · " + phrase, async (t) => {
  const { error, prompt, logs } = await run(t, demo, plan(base + " " + phrase))
  assert.equal(error, null)
  assert.equal(prompt.split("\n")[0].trim(), base)
  assert.equal(logs[0][0], "creative plan trimmed")
})

test("배치·선·글자·움직임을 꾸미는 free와 organic은 중립 표현이 되고, 선정 아이디어로도 쓸 수 있다", async (t) => {
  for (const [idea, extra, kept] of [
    ["organic rhythm", "An organic rhythm links the page.", /A naturally flowing rhythm links/],
    ["free, flowing strokes", "Build free, flowing strokes.", /Build loose flowing strokes/],
    ["lettering feels organic", "The lettering feels organic.", /lettering feels fluid/],
    ["", "Each curve breaks free from the grid.", /moves beyond the grid/],
  ]) {
    const { error, prompt, logs } = await run(t, demo, plan(base + " " + extra, idea || undefined))
    assert.equal(error, null, extra)
    assert.match(prompt, kept)
    assert.deepEqual(logs, [])
  }
})

for (const [why, direction, idea, reason] of [
  ["60단어 미만", "Fold original Hangul lettering, realistic photography, graphic shadows and the price into a folded silhouette. " +
    "Give a free gift with bold strokes and generous counters across the whole campaign so that every viewer notices the surprise from far away. ".repeat(3), undefined, "fallback"],
  ["필수 지시(가격)가 빠짐", base.replace("Connect the price with the title.", "Connect the price with a free gift."), undefined, "fallback"],
  ["선정 아이디어가 빠짐", base + " Let a gift ribbon hold a free topping.", "gift ribbon", "lost-idea"],
]) test("문장을 뺀 뒤 부족해도 채워서 이미지까지 간다 · " + why, async (t) => {
  const { error, fal, logs } = await run(t, demo, plan(direction, idea))
  assert.equal(error, null)
  assert.equal(fal.calls.submit, 1)
  assert.equal(logs.length, 1)
  assert.equal(logs[0][0], "creative plan trimmed")
  assert.match(logs[0][1].reasons, new RegExp(reason))
  assert.match(logs[0][1].reasons, /promotion:free/)
})

// [입력, 확정 문구]. null 이면 비용이 들기 전에 되묻는다.
const owners = [
  ["이 사진은 얼큰 순대국밥이에요. 원래 10000원인데 지금 8500원에 팔아요", "얼큰 순대국밥|정가 10,000원|행사가 8,500원"],
  ["첨부한 사진은 김치찌개예요. 9000원이고 포장 가능해요", "김치찌개|9,000원|포장 가능"],
  ["사진은 저희 가게 부대찌개인데 원래 12000원이지만 이번 주말 특가로 9900원이에요", "부대찌개|정가 12,000원|행사가 9,900원|이번 주말|특가"],
  ["안녕하세요 우동집인데요 유부우동 원래 8000원인데 오픈 기념 특가로 6500원에 드려요", "유부우동|정가 8,000원|행사가 6,500원|오픈 기념 특가"],
  ["제가 올린 사진은 로제떡볶이예요. 7000원이고 2027년 2월까지 해요", "로제떡볶이|7,000원|2027년 2월까지"],
  ["샤브샤브 전골 원래 25000원이었는데 1월 말까지 19900원입니다", "샤브샤브 전골|정가 25,000원|행사가 19,900원|1월 말까지"],
  ["해물칼국수 9000원에 왕만두 2개와 함께 나오는 세트예요", "해물칼국수|9,000원|왕만두 2개 세트"],
  ["사진 속 메뉴는 마라탕이에요. 원래 15000원인데 할인해서 12000원에 팔아요", "마라탕|정가 15,000원|행사가 12,000원"],
  ["갈비탕 원래 가격은 15000원인데요 개업 기념 특가로 12000원이에요. 깍두기 1접시와 함께 드리는 세트입니다", "갈비탕|정가 15,000원|행사가 12,000원|개업 기념 특가|깍두기 1접시 세트"],
  ["사진은 빼고 갈비탕 13000원 포스터 만들어줘", "갈비탕|13,000원"],
  ["라멘에 튀김이 같이 나와요. 12000원이에요", null],
  ["돈코츠라멘 11000원인데 교자랑 함께 나오는 세트예요", null],
  ["만두 3개와 콜라 1캔이 함께 나오는 라면 세트 8000원", null],
  ["떡볶이는 원래 5000원인데 김밥은 3500원이에요", null],
  ["현재 13000원이지만 11000원에 팔아요", null],
]
for (const [memo, expected] of owners) test("사장님 말투 · " + memo, async () => {
  const input = readInput(await orderRequest({ memo }))
  if (expected === null) return assert.rejects(input, /한 줄씩/)
  assert.equal((await input).copy, expected.replaceAll("|", "\n"))
})

test("‘이지만’의 만을 금액으로 읽지 않는다", async () => {
  for (const [memo, copy] of [
    ["라멘 원래 13000원이지만 11000원이에요", "라멘\n정가 13,000원\n행사가 11,000원"],
    ["마라탕 만 5000원", "마라탕\n15,000원"],
    ["마라탕 이만 5000원", "마라탕\n25,000원"],
  ]) assert.equal((await readInput(await orderRequest({ memo }))).copy, copy)
})

test("정가보다 비싸거나 문장 조각이 이름이 되면 되묻는다", async () => {
  for (const memo of ["국밥 원래 8000원인데 지금 9000원이에요", "이지만 5000원", "현재 라멘 9000원", "현재 5000원"])
    await assert.rejects(readInput(await orderRequest({ memo })), /한 줄씩/, memo)
})
