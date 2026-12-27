import test from "node:test"
import assert from "node:assert/strict"
import { readInput } from "./service/input.ts"
import { createGenerator } from "./service/generate.ts"
import { planFailureReasons } from "./service/planLog.ts"
import { fakeFal, memoryStorage, orderRequest } from "./phase12Fixture.mjs"

// 실제 사장님 입력으로 문구 확정 → 기획 검사 → 서버 로그까지 확인한다. 외부 전송은 하지 않는다.
const saleMemo =
  "치즈돈까스 정가 12000원 행사가 9900원, 1월 5일부터 1월 11일까지. 배달 가능. 가게 앞에 붙일 거라 멀리서도 가격이 잘 보이게 해 주세요. 빈티지한 경양식집 느낌으로요."
const latteMemo =
  "안녕하세요 조치원역 앞에서 카페 하고 있어요. 이번에 겨울 신메뉴로 생딸기라떼 나왔는데 가격은 6500원이에요. 1월 5일부터 1월 18일까지는 포장 주문 시 1000원 할인도 해드려요."

const direction =
  "Develop a folded silhouette from the subject, using original Hangul lettering with crisp strokes. Keep the counters generous for legibility and let the graphic background follow the movement of each edge. Realistic photography should reveal the surface and interact with the shadows. Use contrast and rhythmic changes in scale to keep this campaign unmistakable even at a distance. Connect the price with the title."
const plan = (extra = "", idea = "folded silhouette") => ({
  purpose: "promotion", idea, winner: 1, relationships: "echo", why: "distinctive",
  candidates: ["fold", "reflection", "shadow"].map((transformation) => ({
    observation: "form", transformation, risk: "contrast", repair: "light",
  })),
  direction: direction + " " + extra,
})
async function run(t, memo, raw, copy = "") {
  const logs = []
  t.mock.method(console, "error", (...args) => logs.push(args))
  t.mock.method(console, "warn", (...args) => logs.push(args))
  const input = await readInput(await orderRequest({ memo, copy }))
  const fal = fakeFal({ raw })
  const generator = createGenerator({ engine: "15c", falKey: "test-only", storage: memoryStorage(), send: fal.send })
  const error = await generator.submit(input)({ id: "1", project: "p", createdAt: Date.now() }).then(() => null, (e) => e)
  t.mock.restoreAll()
  return { input, fal, error, logs, prompt: fal.sent[1]?.body.prompt }
}

test("행사 입력: 정가·행사가·기간 표현이 중립어로 바뀌어 통과한다", async (t) => {
  const { input, error, logs, prompt } = await run(t, saleMemo, plan(
    "Let the sale price echo the bold ribbon. Keep the offer dates quiet, and place the offer period near the offer conditions. Balance the original and sale prices.",
    "the sale price echo",
  ))
  assert.equal(input.copy, "치즈돈까스\n정가 12,000원\n행사가 9,900원\n1월 5일부터 1월 11일까지\n배달 가능")
  assert.equal(error, null)
  assert.deepEqual(logs, [])
  assert.match(prompt, /Let the current price echo the bold ribbon/)
  assert.match(prompt, /the supplied dates quiet, and place the supplied period near the supplied conditions/)
  assert.doesNotMatch(prompt, /\b(?:sale|offer|discount)\b/i)
})

test("AI가 지시문을 그대로 따라 써도 검사에 걸리지 않는다", async (t) => {
  const first = await run(t, saleMemo, plan())
  const system = first.fal.sent[0].body.messages.find((m) => m.role === "system").content
  const rules = JSON.stringify(system).match(/Distinguish the original[^\\]*/)[0].replace(/"[\s\S]*$/, "")
  assert.match(rules, /Make the supplied conditions legible/)
  const { error } = await run(t, saleMemo, plan(rules))
  assert.equal(error, null)
})

const blocked = [
  "Add a special offer badge.", "Make it feel like a limited time event.", "Show a free gift.",
  "Celebrate 1+1 pairs.", "Buy one more feeling.", "Suggest a discount.", "Hold a big sale.", "Paint SALE price tags.",
  "Frame the special offer dates.", "Frame the limited-time offer dates.", "Frame the BOGO offer period.",
  "Frame the flash sale price.", "Use the limited-time feeling around the offer dates.", "Offer a deal.",
]
for (const phrase of blocked) test("행사를 적었어도 적지 않은 혜택은 이미지 AI에 보내지 않는다 · " + phrase, async (t) => {
  const { error, prompt, logs } = await run(t, saleMemo, plan(phrase))
  assert.equal(error, null)
  assert.ok(prompt.startsWith(direction))
  assert.ok(!prompt.includes(phrase))
  assert.equal(logs.length, 1)
  assert.equal(logs[0][0], "creative plan trimmed")
})

for (const [memo, phrase, reason] of [
  ["치즈돈까스 9900원", "Enlarge the sale price.", "promotion:sale"],
  ["치즈돈까스 9900원", "Keep the offer dates quiet.", "unverified:offer"],
  ["치즈돈까스 9900원", "Show the offer conditions.", "unverified:offer"],
  ["치즈돈까스 9900원, 배달 가능", "Show the offer conditions.", "unverified:offer"],
  ["치즈돈까스 9900원, 1월 5일부터 1월 11일까지", "Enlarge the sale price.", "promotion:sale"],
  ["치즈돈까스 정가 12000원 행사가 9900원", "Keep the offer period quiet.", "unverified:offer"],
]) test("적지 않은 행사 정보는 빼고 이유를 남긴다 · " + memo + " · " + phrase, async (t) => {
  const { error, prompt, logs } = await run(t, memo, plan(phrase))
  assert.equal(error, null)
  assert.ok(!prompt.includes(phrase))
  assert.deepEqual(logs, [["creative plan trimmed", { reasons: reason }]])
})

test("로그에는 분류와 영어 검사어만 남고 입력·문구·AI 원문은 남지 않는다", async (t) => {
  const { logs } = await run(t, latteMemo, plan("Write '겨울특가' and 'Secret Words' beside NEW. Add 딸기폭탄 with whipped cream. A sale of 7000."))
  assert.equal(logs.length, 1)
  const text = JSON.stringify(logs)
  assert.match(text, /hidden-copy/)
  assert.match(text, /promotion:sale/)
  assert.match(text, /composition:whipped cream/)
  assert.doesNotMatch(text, /[가-힣]|Secret|NEW|7000|hidden-copy:/)
  assert.equal(planFailureReasons({ issues: ["hidden-copy:생딸기라떼", "taste:맛있"] }, ""), "hidden-copy, taste")
  assert.equal(planFailureReasons(undefined, "알 수 없는 오류 " + latteMemo), "other")
})

// [입력, 확정 문구]. null 이면 메뉴 이름을 확신할 수 없어 되묻는다.
const greetings = [
  [latteMemo, "생딸기라떼|6,500원|신메뉴|1월 5일부터 1월 18일까지|포장 주문 시|1000원 할인"],
  ["안녕하세요~ 분식집 하는데요 이번에 치즈떡볶이 새로 나왔어요 5500원이에요", "치즈떡볶이|5,500원"],
  ["안녕하세요 사장입니다. 흑임자라떼 6000원 포스터 만들어 주세요", "흑임자라떼|6,000원"],
  ["반갑습니다! 저희 가게에서 직접 만든 수제 티라미수를 7000원에 팔고 있어요", "수제 티라미수|7,000원"],
  ["안녕하세요, 동네 빵집이에요. 소금빵이 새로 나왔어요. 가격은 3500원입니다.", "소금빵|3,500원"],
  ["수고하세요 저희 국밥집인데요 얼큰순대국 9000원으로 홍보하고 싶어요", "얼큰순대국|9,000원"],
  ["안녕하세요 홍대에서 떡볶이를 팔고 있어요. 이번에 로제떡볶이 출시했어요. 8000원이고 배달 가능해요.", "로제떡볶이|8,000원|배달 가능"],
  ["안녕하세요. 저희 신메뉴는 말차크림라떼예요. 6800원이에요", "말차크림라떼|6,800원|신메뉴"],
  ["안녕하세요 치킨집 합니다 마늘간장치킨 정가 19000원 행사가 16000원 1월 3일부터 1월 10일까지 해요", "마늘간장치킨|정가 19,000원|행사가 16,000원|1월 3일부터 1월 10일까지"],
  ["사장님들 안녕하세요 ㅎㅎ 군고구마 나왔어요 한 개에 2000원이에요", "군고구마|2,000원"],
  ["안녕하세요 김밥 3500원이고요 떡볶이 5000원이에요", "김밥|3,500원|떡볶이|5,000원"],
  ["안녕하세요 이번에 새로 나온 유자차예요. 5500원입니다", "유자차|5,500원"],
  ["안녕하세요 처음 이용해봐요. 카페 하는데 포스터 하나 만들고 싶어요", null],
  ["안녕하세요 새로 오픈한 카페예요. 잘 부탁드려요. 5000원이에요", null],
  ["안녕하세요 커피랑 샌드위치 팔아요. 7000원이에요", null],
  ["안녕하세요 저희 카페 신메뉴 나왔어요 가격은 6500원이에요", null],
  ["안녕하세요 떡볶이 팔아요. 이번에 튀김이 새로 나왔어요. 떡볶이 5000원이에요", null],
  ["안녕하세요 대전에서 작은 베이커리 운영 중입니다. 이번 신메뉴 밤식빵 홍보 부탁드립니다. 8500원입니다.", "밤식빵|8,500원|신메뉴"],
  ["안녕하세요 요즘 추워서 뱅쇼 팔기 시작했어요 7000원", "뱅쇼|7,000원"],
  ["안녕하세요 저희는 칼국수집이에요. 겨울이라 들깨칼국수를 시작했습니다. 가격 9500원이고 포장 가능해요", "들깨칼국수|9,500원|포장 가능"],
  ["딸기를 듬뿍 넣은 생크림케이크 35000원", "생크림케이크|35,000원"],
  ["떡볶이 포스터 만들어줘", "떡볶이"],
  ["안녕하세요 딸기를 듬뿍 넣었어요 5000원이에요", null],
  ["이 사진으로 포스터 만들어줘", null],
]
for (const [memo, expected] of greetings) test("사장님 말투 · " + memo, async () => {
  const input = readInput(await orderRequest({ memo }))
  if (expected === null) return assert.rejects(input, /한 줄씩/)
  assert.equal((await input).copy, expected.replaceAll("|", "\n"))
})
