// 한 칸에 대화하듯 적은 글: AI가 고른 문구(items)를 확인하고 이미지 요청까지 보낸다. 외부 전송은 하지 않는다.
import assert from "node:assert/strict"
import test from "node:test"
import { copyLines, posterParts } from "./posterParts.mjs"
import { createCreativeService } from "./service/service.ts"
import { createGenerator } from "./service/generate.ts"
import { ENV, fakeFal, memoryLedger, memoryStorage, orderRequest } from "./phase12Fixture.mjs"

const direction =
  "Develop a folded silhouette from the subject, using original Hangul lettering with crisp strokes. Keep the counters generous for legibility and let the graphic background follow the movement of each edge. Realistic photography should reveal the surface and interact with the shadows. Use contrast and rhythmic changes in scale to keep this campaign unmistakable even at a distance. Connect the numerals with the title."
const list = (text) => text.split("|").map((part) => {
  const [, kind, value] = part.match(/^(\w+):(.*)$/s)
  return { kind, text: value }
})

/** 실제 접수 화면과 같은 길로 보낸다. */
async function run(memo, items, { copy = "", env = {} } = {}) {
  const logs = []
  const real = { warn: console.warn, error: console.error }
  for (const level of ["warn", "error"]) console[level] = (...args) => logs.push(args)
  try {
    const clock = { now: Date.UTC(2026, 11, 27, 3) }
    const { ledger, rows } = memoryLedger(clock)
    const storage = memoryStorage()
    const fal = fakeFal({ raw: { idea: "folded silhouette", direction, ...(items !== undefined && { items: typeof items === "string" ? list(items) : items }) } })
    const service = createCreativeService({
      env: { ...ENV, CLICK_CREATIVE_READER: undefined, ...env }, userId: async () => "101",
      ledger: () => ledger, storage: () => storage, now: () => clock.now,
      generator: (store) => createGenerator({ engine: "15c", falKey: "test-only", storage: store, send: fal.send, now: () => clock.now }),
    })
    const answer = await service.create(await orderRequest({ memo, copy }))
    const saved = [...storage.files].find(([name]) => name.endsWith("project.json"))?.[1]
    return {
      answer, fal, logs, row: rows[0], prompt: fal.sent[1]?.body.prompt,
      lines: saved && JSON.parse(saved.toString()).copy.split("\n").join("|"),
      kinds: logs.find(([name]) => name === "creative reader fallback")?.[1].kinds ?? [],
    }
  } finally {
    Object.assign(console, real)
  }
}
async function check(memo, items, expected, kinds = []) {
  const result = await run(memo, items)
  assert.equal(result.fal.calls.plan, 1)
  assert.equal(result.lines, expected, JSON.stringify(result.logs))
  assert.equal(result.fal.calls.submit, 1)
  assert.ok(result.prompt.endsWith("\n" + expected.replaceAll("|", "\n")))
  assert.ok(Buffer.byteLength(result.prompt) <= 4096)
  assert.deepEqual(result.kinds, kinds)
  assert.doesNotMatch(JSON.stringify(result.logs), /[가-힣]|\d{3}/)
  return result
}

const gukbap = "더동양국밥. 소머리국밥. 기존 가격은 13000원, 할인가는 10000원. 이벤트 기간은 12월 25일부터 1월 31일까지야. 네이버 영수증 리뷰를 하면 음료수 1캔을 주는 이벤트"
const gukbapItems = "storeName:더동양국밥|product:소머리국밥|regularPrice:13,000원|salePrice:10,000원|period:12월 25일부터 1월 31일까지|event:네이버 영수증 리뷰 시 음료수 1캔 제공"
const gukbapLines = "소머리국밥|정가 13,000원|할인가 10,000원|12월 25일부터 1월 31일까지|네이버 영수증 리뷰 시 음료수 1캔 제공|더동양국밥"
const latte = "안녕하세요, 조치원역 앞에서 작은 카페를 하고 있어요. 이번에 겨울 신메뉴로 생딸기라떼가 나왔는데 가격은 6500원이에요. 매장 유리문에 붙일 거라 지나가는 대학생들 눈에 확 띄었으면 좋겠어요. 산뜻하고 감각적인 느낌으로 만들어 주세요."
const ondam = "카페 온담이에요. 겨울 신메뉴 생딸기라떼 6500원, 매일 10시부터 9시까지 해요. 산뜻하게 만들어 주세요."

for (const [name, memo, items, expected] of [
  ["국밥", gukbap, gukbapItems, gukbapLines],
  ["라떼 시연 문장", latte, "product:생딸기라떼|price:6,500원|condition:겨울 신메뉴", "생딸기라떼|6,500원|겨울 신메뉴"],
  ["가게 이름과 영업시간", ondam, "storeName:카페 온담|product:생딸기라떼|price:6500원|condition:겨울 신메뉴|hours:매일 10시부터 9시까지",
    "생딸기라떼|6,500원|겨울 신메뉴|카페 온담|매일 10시부터 9시까지"],
  ["전화번호", "족발 1만3천원이고 전화는 010 1234 5678이에요", "product:족발|price:13,000원|phone:010-1234-5678", "족발|13,000원|010-1234-5678"],
  ["SNS와 주소", "소금빵 3500원, 인스타 ondam_cafe 팔로우해 주세요. 새내로 12번지예요", "product:소금빵|price:3,500원|sns:인스타그램 @ondam_cafe|address:새내로 12번지",
    "소금빵|3,500원|새내로 12번지|인스타그램 @ondam_cafe"],
  ["메뉴 3개", "김밥은 3500원 라볶이는 6000원 그리고 어묵탕 5천원이에요", "product:김밥|price:3,500원|product:라볶이|price:6,000원|product:어묵탕|price:5,000원",
    "김밥|3,500원|라볶이|6,000원|어묵탕|5,000원"],
  ["메뉴를 먼저 모두 적은 답", "김밥 3500원 라볶이 6000원", "product:김밥|product:라볶이|price:3,500원|price:6,000원", "김밥|3,500원|라볶이|6,000원"],
  ["가격 없음", "우리 분식집 떡볶이 진짜 맛있는데 홍보 좀 해줘", "product:떡볶이", "떡볶이"],
  ["미용실", "온담헤어인데 겨울 염색 원래 8만원이고 지금은 6만원에 해요. 예약 필수", "storeName:온담헤어|product:겨울 염색|regularPrice:80,000원|salePrice:60,000원|condition:예약 필수",
    "겨울 염색|정가 80,000원|할인가 60,000원|예약 필수|온담헤어"],
  ["휴무 안내", "저희 가게 1월 1일은 쉬어요. 안내문으로 만들어 주세요", "product:휴무 안내|hours:1월 1일 휴무", "휴무 안내|1월 1일 휴무"],
  ["상품이 없는 휴무 안내", "저희 가게 1월 1일은 쉬어요", "hours:1월 1일 휴무", "휴무 안내|1월 1일 휴무"],
  ["직접 부탁한 광고 문구", "소금빵 3500원, 광고 문구도 하나 지어줘", "product:소금빵|price:3,500원|condition:겉바속촉의 정석", "소금빵|3,500원|겉바속촉의 정석"],
  ["시각을 다르게 적은 답", "라떼 5000원 오전 10시부터 오후 9시까지 영업", "product:라떼|price:5,000원|hours:영업시간 10:00~21:00", "라떼|5,000원|영업시간 10:00~21:00"],
  ["한글 수량", "치킨 19000원 두 마리 시키면 콜라 한 병 드려요", "product:치킨|price:19,000원|event:2마리 주문 시 콜라 1병 증정", "치킨|19,000원|2마리 주문 시 콜라 1병 증정"],
]) test("AI가 고른 문구 · " + name, () => check(memo, items, expected))

for (const [name, memo, items, expected, kinds] of [
  ["틀린 가격", ondam, "product:생딸기라떼|price:5,600원|storeName:카페 온담", "생딸기라떼|6,500원|카페 온담", ["price"]],
  ["빠진 가격", ondam, "product:생딸기라떼|storeName:카페 온담", "생딸기라떼|6,500원|카페 온담", ["price"]],
  ["틀린 전화번호", "족발 32000원 전화 주문 02-123-4567", "product:족발|price:32,000원|phone:02-123-4568", "족발|32,000원|전화 주문 02-123-4567", ["phone"]],
  ["빠진 전화번호", "족발 32000원 전화 주문 02-123-4567", "product:족발|price:32,000원", "족발|32,000원|전화 주문 02-123-4567", ["phone"]],
  ["지어낸 할인", latte, "product:생딸기라떼|price:6,500원|event:오픈 기념 할인|event:10% 할인|event:쿠키 증정", "생딸기라떼|6,500원", ["event"]],
  ["지어낸 할인가", latte, "product:생딸기라떼|regularPrice:6,500원|salePrice:5,000원", "생딸기라떼|6,500원", ["salePrice"]],
  ["틀린 수량", gukbap, gukbapItems.replace("1캔", "2캔"), gukbapLines, ["event"]],
  ["틀린 날짜", gukbap, gukbapItems.replace("31일", "30일"), gukbapLines, ["period"]],
  ["틀린 SNS", "소금빵 3500원 인스타 ondam_cafe", "product:소금빵|price:3,500원|sns:@ondam_coffee", "소금빵|3,500원", ["sns"]],
  ["틀린 상품명", "소금빵 3500원", "product:버터크루아상|price:3,500원", "소금빵|3,500원", ["product"]],
  ["부탁하는 말", "소금빵 3500원 예쁘게 만들어줘", "product:소금빵|price:3,500원|condition:예쁘게 만들어줘", "소금빵|3,500원", ["condition"]],
  ["이름이 없는 가게", latte, "product:생딸기라떼|price:6,500원|storeName:조치원역 앞 작은 카페", "생딸기라떼|6,500원", ["storeName"]],
  ["40자를 넘는 줄", "소금빵 3500원 " + "포장 가능 ".repeat(9), "product:소금빵|price:3,500원|condition:" + "포장 가능 ".repeat(9), "소금빵|3,500원|포장 가능", ["condition"]],
  ["빼 달라고 한 가격", "소금빵 3500원인데 가격은 빼줘", "product:소금빵|price:3,500원", "소금빵", []],
]) test("AI가 틀리면 그 항목만 고친다 · " + name, () => check(memo, items, expected, kinds))

test("배달비를 상품 가격으로 채우지 않는다", async () => {
  await check("떡볶이 홍보해요 배달비는 3000원이에요", "product:떡볶이", "떡볶이")
})

test("정가가 할인가보다 작으면 바꾼다", async () => {
  await check(gukbap, gukbapItems.replace("13,000", "X").replace("10,000", "13,000").replace("X", "10,000"), gukbapLines)
})

test("items가 없거나 읽을 수 없으면 규칙 결과로 만들고, 둘 다 없으면 이미지 전에 되묻는다", async () => {
  for (const items of [undefined, [], "product: ", [null, 3, { kind: "menu", text: "라떼" }], { product: "라떼" }])
    await check(latte, items, "생딸기라떼|6,500원|신메뉴", ["items"])
  for (const [memo, items] of [
    ["안녕하세요 카페 하는데 포스터 하나 만들고 싶어요", undefined],
    ["안녕하세요 카페 하는데 포스터 하나 만들고 싶어요", "condition:카페"],
    // 가격을 적었는데 어느 메뉴의 값인지 확인하지 못했다.
    ["커피랑 샌드위치 팔아요. 7000원이고 5000원이에요", "product:커피|price:6,000원|product:샌드위치|price:5,000원"],
  ]) {
    const { answer, fal, row, logs } = await run(memo, items)
    assert.equal(fal.calls.plan, 1)
    assert.equal(fal.calls.submit, 0)
    assert.equal(row.reason ?? answer.job?.reason ?? "copy", "copy")
    assert.match(JSON.stringify(answer), /적어 주세요/)
    assert.doesNotMatch(JSON.stringify(logs), /[가-힣]/)
  }
})

test("규칙이 못 읽는 글도 막지 않고, 알릴 내용이 전혀 없을 때만 접수 전에 되묻는다", async () => {
  await check("치킨 19000원 할인해서 16000원", "product:치킨|regularPrice:19,000원|salePrice:16,000원", "치킨|정가 19,000원|할인가 16,000원")
  for (const memo of ["이 사진으로 포스터 만들어줘", "안녕하세요 예쁘게 만들어 주세요", "포스터 하나", "???"]) {
    const { answer, fal } = await run(memo, "product:라떼")
    assert.equal(answer.ok, false)
    assert.equal(fal.calls.plan, 0)
  }
})

test("메뉴나 업종이 한 마디라도 있으면 기획까지 간다", async () => {
  for (const memo of ["떡 팔아요", "미용실 홍보해줘", "카페 하는데 포스터 하나 만들고 싶어요", "네일샵이요"])
    assert.equal((await run(memo, "product:라떼")).fal.calls.plan, 1, memo)
})

test("메뉴가 많아도 10줄 안에 모든 메뉴와 가격이 들어간다", async () => {
  const menus = ["김밥", "라면", "우동", "쫄면", "만두", "튀김"].map((name, i) => [name, 3000 + i * 500])
  const { lines } = await run(menus.map(([name, price]) => `${name} ${price}원`).join(", "),
    menus.map(([name, price]) => `product:${name}|price:${price}원`).join("|"))
  assert.equal(lines.split("|").length, 6)
  assert.ok(lines.startsWith("김밥 3,000원|라면 3,500원"))
})

test("문구 칸을 적었거나 rules 스위치를 켜면 지금 방식 그대로다", async () => {
  const written = await run("소금빵 3500원", "product:라떼|price:9,000원", { copy: "포장 가능" })
  assert.equal(written.lines, "소금빵|3,500원|포장 가능")
  assert.ok(!JSON.stringify(written.fal.sent[0].body).includes("storeName"))
  const rules = await run(latte, "product:라떼|price:9,000원", { env: { CLICK_CREATIVE_READER: "rules" } })
  assert.equal(rules.lines, "생딸기라떼|6,500원|신메뉴")
  const blocked = await run("치킨 19000원 할인해서 16000원", "product:치킨", { env: { CLICK_CREATIVE_READER: "rules" } })
  assert.equal(blocked.answer.ok, false)
  assert.equal(blocked.fal.calls.plan, 0)
})

test("기획 호출은 한 번이고 AI에게 items와 읽는 방법을 알려 준다", async () => {
  const { fal } = await run(ondam, "product:생딸기라떼|price:6,500원")
  const body = JSON.stringify(fal.sent[0].body)
  assert.match(body, /"items"/)
  assert.match(body, /기존\/원래\/평소/)
  assert.match(body, /Never invent information/)
  assert.equal(fal.calls.plan, 1)
})

test("가게 이름과 안내는 두 번째 상품이 아니라 행사 조건 조각이 된다", () => {
  for (const [lines, names] of [
    [gukbapLines, ["소머리국밥"]],
    ["생딸기라떼|6,500원|카페 온담", ["생딸기라떼"]],
    ["소금빵|3,500원|새내로 12번지|인스타그램 @ondam_cafe", ["소금빵"]],
    ["김밥|3,500원|라볶이|6,000원|온담분식", ["김밥", "라볶이"]],
  ]) {
    const copy = lines.replaceAll("|", "\n")
    assert.deepEqual(copyLines(copy).names, names)
    assert.ok(posterParts(copy, false).some((part) => part.id === "condition"))
    assert.equal(posterParts(copy, false).some((part) => part.id === "companion"), names.length === 2)
  }
})
