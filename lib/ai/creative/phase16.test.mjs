import test from "node:test"
import assert from "node:assert/strict"
import { readInput } from "./service/input.ts"
import { createGenerator } from "./service/generate.ts"
import { liveCampaign } from "./liveCampaign.mjs"
import {
  fakeFal,
  memoryStorage,
  orderRequest,
  picture,
} from "./phase12Fixture.mjs"
const examples = [
  ["생딸기라떼 6500원", "생딸기라떼|6,500원"],
  [
    "우리 카페에 딸기라떼 신메뉴가 나왔어. 6500원이야.",
    "딸기라떼|6,500원|신메뉴",
  ],
  ["김치찌개 홍보 포스터 만들어줘", "김치찌개"],
  ["떡볶이 5500원인데 엄청 힙하고 강렬하게", "떡볶이|5,500원"],
  ["파스타를 이탈리아 빈티지 광고처럼 만들어줘", "파스타"],
  ["크루아상 신메뉴 출시", "크루아상|신메뉴"],
  ["이번 주말 아메리카노 50% 할인", "아메리카노|이번 주말|50% 할인"],
  ["떡볶이 5500원 순대 6000원", "떡볶이|5,500원|순대|6,000원"],
  ["우리 가게 점심특선 홍보하고 싶어", "점심특선"],
  ["물냉면 9천원 좀 시원한 느낌으로", "물냉면|9,000원"],
  ["치즈버거 가격은 만이천원이야", "치즈버거|12,000원"],
  ["가격은 넣지 말고 상품명만 보여줘. 망고빙수야.", "망고빙수"],
  ["포장 주문 시 2000원 할인", null],
  ["신메뉴라는 글자는 빼고 딸기라떼랑 가격만 넣어줘", "딸기라떼"],
  ["사진에 있는 파스타를 고급스럽게 홍보해줘", "파스타"],
  ["커피", "커피"],
  ["신메뉴 물냉면 9,000원 시원하게", "물냉면|9,000원|신메뉴"],
  ["우리 가게 라떼 5000원", "라떼|5,000원"],
  ["김밥 3000원 라면 4000원", "김밥|3,000원|라면|4,000원"],
  ["우동 8천원", "우동|8,000원"],
  ["마라탕 만원", "마라탕|10,000원"],
  ["쿠키 이천오백원", "쿠키|2,500원"],
  ["오늘만 콜라 15% 할인", "콜라|오늘만|15% 할인"],
  ["바닐라 라떼 4900원", "바닐라 라떼|4,900원"],
  ["매운 닭발 출시", "매운 닭발"],
  ["곰탕 홍보하고 싶어", "곰탕"],
  ["소금빵 3,500원", "소금빵|3,500원"],
  ["피자 13000원 치킨 19000원", "피자|13,000원|치킨|19,000원"],
  ["라면과 김밥 4000원", null],
  ["햄버거 5000원 6000원", null],
  ["치킨 19000원 할인해서 16000원", null],
  ["떡볶이 포장 주문 시 2000원 할인", "떡볶이|포장 주문 시|2000원 할인"],
]
for (const [memo, expected] of examples)
  test("자연어 " + memo, async () => {
    const result = readInput(await orderRequest({ memo }))
    if (expected === null) return assert.rejects(result, /한 줄씩/)
    assert.equal((await result).copy, expected.split("|").join("\n"))
  })
test("직접 쓴 문구도 금지 조건과 행사 기간을 지켜야 해요", async () => {
  for (const values of [
    {
      memo: "신메뉴라는 글자는 빼고 딸기라떼랑 가격만 넣어줘",
      copy: "신메뉴\n딸기라떼",
    },
    { memo: "이번 주말 아메리카노 5000원 50% 할인", copy: "아메리카노\n5000원\n50% 할인" },
  ])
    await assert.rejects(readInput(await orderRequest(values)))
  // 문구 칸에 가격이 없으면 홍보할 내용에서 읽은 행사 기간이 함께 들어간다.
  assert.equal((await readInput(await orderRequest({ memo: "이번 주말 아메리카노 50% 할인", copy: "아메리카노\n50% 할인" }))).copy,
    "아메리카노\n이번 주말\n50% 할인")
})
const direction =
  "Use sculpted shadows to connect the product with custom Hangul lettering. Draw each stroke from the changes in weight across its silhouette and open the counters to preserve recognition. Let realistic photography reveal the surface in soft light. Carry the gesture through the graphic background with a rhythm of contrasting hues. Shape negative space to lead the eye and let the price share the terminals of the lettering."
function setup(extra = "", base = direction) {
  const raw = {
    purpose: "identity",
    idea: "sculpted shadows",
    relationships: "shadows",
    winner: 1,
    why: "contrast",
    direction: base + " " + extra,
    candidates: ["a", "b", "c"].map((transformation) => ({
      transformation,
      observation: "form",
      risk: "scale",
      repair: "space",
    })),
  }
  const fal = fakeFal({ raw })
  const run = createGenerator({
    engine: "15c",
    falKey: "test",
    send: fal.send,
    storage: memoryStorage(),
  })
  return {
    fal,
    raw,
    submit: async (values) =>
      run.submit(await readInput(await orderRequest(values)))({ project: "x" }),
  }
}
for (const phrase of [
  "Free to invent the composition.",
  "Feel free to invent the composition.",
  "Organic brush strokes.",
  "Use a cream-colored background.",
  "Strokes echoing rising cream.",
  "Organic undulating horizontal bands.",
  "An iced beverage.",
])
  test("시각 표현 " + phrase, async () => {
    const { fal, submit } = setup(phrase)
    await submit()
    assert.equal(fal.calls.plan, 1)
    assert.equal(fal.calls.submit, 1)
    assert.equal(fal.sent[1].body.seed, undefined)
  })
for (const phrase of [
  "Add whipped cream.",
  "Free delivery.",
  "Organic milk.",
  "50% off.",
  "From Jeju.",
  "Two servings.",
  "Add 8000원.",
  "Premium quality.",
])
  test("이미지 전 차단 " + phrase, async () => {
    const { fal, submit } = setup(phrase)
    await submit()
    assert.equal(fal.calls.plan, 1)
    assert.ok(!fal.sent[1].body.prompt.includes(phrase))
    assert.ok(fal.sent[1].body.prompt.startsWith(direction))
  })
test("이미지 두 장은 이미지 요청에만 순서대로 전달", async () => {
  const { fal, submit } = setup()
  const photo = new File([await picture(20, 30)], "food.png")
  const logo = new File([await picture(30, 30)], "brand.png")
  await submit({ photo, logo })
  assert.equal(fal.sent[1].body.image_urls.length, 2)
  assert.ok(!JSON.stringify(fal.sent[0].body).includes("base64"))
})
test("가격 없는 상품", async () => {
  const { fal, submit } = setup("", direction.replace("price", "graphic"))
  await submit({ memo: "김치찌개" })
  assert.match(fal.sent[1].body.prompt, /No price/)
  assert.doesNotMatch(fal.sent[1].body.prompt, /원/)
})
test("기획에서 임의 금액이나 조건을 추가하면 보내지 않아요", async () => {
  for (const extra of [{ price: "3000원" }, { conditions: ["이번 주말"] }]) {
    const { fal, raw, submit } = setup()
    Object.assign(raw, extra)
    // 덧붙인 칸은 읽지 않으므로 실패시키지 않고, 이미지 요청에도 들어가지 않는다.
    await submit()
    assert.equal(fal.calls.submit, 1)
    assert.doesNotMatch(fal.sent[1].body.prompt, /3000원|3,000원|이번 주말/)
  }
})
test("복잡한 문장에서 모델이 추출한 이름도 원문에서 대조해요", async () => {
  for (const title of ["딸기라떼", "바나나우유"]) {
    // 웹 입력은 이름을 먼저 확정하므로, 문구 없이 직접 부르는 경로에서 확인한다.
    const { fal, raw } = setup()
    raw.productTitle = title
    let prompt
    const run = liveCampaign({
      config: { fal: "offline" }, memo: "고급스러운 느낌의 딸기라떼 6500원", copy: "", usage: { llmCalls: 0 },
      send: fal.send, onCopy: () => {}, deliver: (request) => { prompt = request.body.prompt },
    })
    if (title === "딸기라떼") {
      await run
      assert.ok(prompt.endsWith("딸기라떼\n6,500원"))
    } else {
      await assert.rejects(run)
      assert.equal(prompt, undefined)
    }
  }
})
test("17A 색상·조형 비유와 추가 금지 목록은 행사나 재료가 아니다", async () => {
  const { fal, submit, raw } = setup(
    "The composition breaks free of stacked menu formulas. Use cream-white ink without adding any extra slogans, ingredients, garnishes, or decorative clutter.",
  )
  raw.idea = "marbled milk-stained Hangul"
  raw.direction = raw.direction.replace("sculpted shadows", raw.idea)
  await submit()
  assert.match(fal.sent[1].body.prompt, /marbled ivory-stained Hangul/)
  assert.doesNotMatch(fal.sent[1].body.prompt, /cream-white|breaks free/)
})
for (const extra of [
  "Add cream-white milk to the product.",
  "Free delivery with purchase.",
  "Add slogans, ingredients, garnishes, or decorative clutter.",
  "Offer a free topping.",
])
  test("17A 실제 추가 지시 차단 " + extra, async () => {
    const { fal, submit } = setup(extra)
    await submit()
    assert.ok(!fal.sent[1].body.prompt.includes(extra))
  })
