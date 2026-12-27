// 기획 응답을 정상으로 받았으면 검사 때문에 실패하지 않고 이미지 요청까지 가는지 확인한다. 외부 전송은 하지 않는다.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { designClaims } from "./facts.mjs"
import { legacy15 } from "./phase15.mjs"
import { confirmedWords, invented, isFood, safeDirection } from "./planSafety.mjs"
import { createGenerator } from "./service/generate.ts"
import { readInput } from "./service/input.ts"
import { fakeFal, memoryStorage, orderRequest } from "./phase12Fixture.mjs"

const base =
  "Develop a folded silhouette from the subject, using original Hangul lettering with crisp strokes. Keep the counters generous for legibility and let the graphic background follow the movement of each edge. Realistic photography should reveal the surface and interact with the shadows. Use contrast and rhythmic changes in scale to keep this campaign unmistakable even at a distance. Connect the numerals with the title."
const plan = (direction, idea = "folded silhouette") => ({
  purpose: "promotion", idea, winner: 1, relationships: "echo", why: "distinctive", direction,
  candidates: ["fold", "reflection", "shadow"].map((transformation) => ({
    observation: "form", transformation, risk: "contrast", repair: "light",
  })),
})

const quiet = { error: console.error, warn: console.warn }
async function run(memo, raw) {
  const logs = []
  for (const level of ["error", "warn"]) console[level] = (...args) => logs.push(args)
  try {
    const input = await readInput(await orderRequest({ memo }))
    const fal = fakeFal({ raw })
    const generator = createGenerator({ engine: "15c", falKey: "test-only", storage: memoryStorage(), send: fal.send })
    const error = await generator.submit(input)({ id: "1", project: "p", createdAt: Date.now() }).then(() => null, (e) => e)
    const prompt = fal.sent[1]?.body.prompt
    // 사용자가 쓴 글과 고정 안내를 뺀, 기획에서 온 부분만
    const design = prompt?.slice(0, prompt.indexOf("Every Hangul consonant"))
    return { input, error, logs, fal, prompt, design, reasons: logs[0]?.[1]?.reasons ?? "" }
  } finally {
    Object.assign(console, quiet)
  }
}
function reached({ input, error, fal, prompt }) {
  assert.equal(error, null, String(error?.stack))
  assert.equal(fal.calls.plan, 1)
  assert.equal(fal.calls.submit, 1)
  assert.ok(prompt.endsWith("\n" + input.copy), "표시 문구가 그대로")
  assert.ok(Buffer.byteLength(prompt) <= 4096, "4096바이트 이하")
}

// ---- 배포 실패 로그 재현 ----
const demo =
  "안녕하세요, 조치원역 앞에서 작은 카페를 하고 있어요. 이번에 겨울 신메뉴로 생딸기라떼가 나왔는데 가격은 6500원이에요. 매장 유리문에 붙일 거라 지나가는 대학생들 눈에 확 띄었으면 좋겠어요. 산뜻하고 감각적인 느낌으로 만들어 주세요."
const short = "Shape custom Hangul lettering around realistic product photography. "
for (const [name, memo, direction, idea, gone, kept, reasons] of [
  ["생딸기라떼 겨울 신메뉴", demo,
    base + " Celebrate the new menu in this seasonal moment with organic charm.", "seasonal organic ripple", /organic/i, /new menu.*seasonal/, /lost-idea/],
  ["소금빵과 크루아상", "소금빵 3500원, 크루아상 4200원",
    short + "The layers contain warm light. Organic loaves are topped with sea salt. Price numerals glow.", "topped organic crust", /organic|topped/i, /hold warm light/, /fallback.*lost-idea/],
  ["수제버거 세트", "수제버거 세트 9900원",
    short + "Show the handmade burger proudly. Give free fries with every order.", "free fries burst", /\bfree\b/i, /handmade burger/, /fallback.*lost-idea.*promotion:free/],
  ["겨울 염색 정가 행사가", "겨울 염색 정가 80000원 행사가 60000원",
    short + "Let seasonal winter air move the strands. Enlarge the sale price. Add a free treatment.", "free winter gloss", /\bfree\b|\bsale\b/i, /seasonal winter air.*current price/, /fallback.*lost-idea.*promotion:free/],
  ["signature와 print", "치즈돈까스 9900원", short + "Use a signature print texture. Print the logo large.", undefined, /signature|print/i, /distinctive ink texture/, /fallback/],
  ["steam과 delicious와 free", "소금빵 3500원", short + "Let steam curl. Make it look delicious. Give free samples.", undefined, /steam|delicious|\bfree\b/i, /soft light curl.*look inviting/i, /fallback/],
  ["milky와 promotion과 offer", "말차라떼 6000원", short + "Use milky highlights. Frame this promotion boldly. Offer a coupon.", undefined, /milky|promotion|offer|coupon/i, /soft ivory highlights.*this campaign boldly/, /fallback/],
]) test("배포 실패 로그 · " + name, async () => {
  const result = await run(memo, plan(direction, idea))
  reached(result)
  assert.doesNotMatch(result.design, gone)
  assert.match(result.design, kept)
  const found = result.reasons.split(", ").sort().join(", ")
  for (const reason of reasons.source.split(".*")) assert.ok(found.includes(reason), found)
  assert.equal(result.logs[0][0], "creative plan trimmed")
  assert.doesNotMatch(JSON.stringify(result.logs), /[가-힣]|\d{3}/)
})

test("title-or-price 로그: 가격 없는 요청에서 price를 말해도 그 문장만 빠진다", async () => {
  for (const memo of ["김치찌개", "겨울 신메뉴 생딸기라떼 홍보 포스터 만들어 주세요"]) {
    const result = await run(memo, plan(base + " Make the price huge. Prices pop. Keep the rhythm calm."))
    reached(result)
    assert.doesNotMatch(result.design, /pric/i)
    assert.match(result.design, /Keep the rhythm calm\./)
    assert.match(result.reasons, /no-price/)
  }
})

test("상품명을 모르면 비용이 들기 전에 되묻는다", async () => {
  await assert.rejects(run("이번에 새로 나왔어요 6500원이에요", plan(base)), /한 줄씩/)
})

test("AI 응답이 없거나 형식을 읽을 수 없을 때만 실패한다", async () => {
  for (const raw of [{}, { ...plan(base), direction: 3 }, "글", []]) {
    const { error, fal } = await run(demo, raw)
    assert.ok(error)
    assert.equal(fal.calls.submit, 0)
  }
  for (const raw of [plan(""), plan("Get 3 free lattes!"), { direction: base }]) {
    const result = await run(demo, raw)
    reached(result)
    if (raw.direction !== base) assert.match(result.reasons, /^fallback/)
  }
})

// ---- 사용자가 적은 말 ----
test("직접 적은 말만 확정 사실이고 부정한 말은 아니다", () => {
  const ok = (memo, text) => designClaims(text, { confirmed: confirmedWords(memo).pattern }).length === 0 && !invented(text, confirmedWords(memo))
  for (const [memo, text] of [
    ["겨울 한정", "A seasonal winter mood."], ["여름 메뉴", "Bright summer air."], ["봄이 왔어요", "A spring breeze."], ["가을 메뉴", "Warm autumn tones."],
    ["신메뉴 라떼", "Announce the new menu."], ["수제버거", "A handmade feel."], ["쿠키 증정", "A free cookie."],
    ["콜라 1캔 무료 제공", "A free cola."], ["배달 무료", "Show free delivery."], ["무료 배달", "Show free delivery."],
  ]) assert.ok(ok(memo, text), memo + " → " + text)
  for (const [memo, text] of [
    ["라떼", "A seasonal mood."], ["겨울 느낌은 빼줘", "A winter mood."], ["여름 메뉴", "A winter mood."], ["봄동 비빔밥", "A spring breeze."],
    ["신메뉴는 아니에요", "Announce the new menu."], ["수제비 8000원", "A handmade feel."], ["수제는 아니에요", "A handmade feel."],
    ["쿠키 증정", "A free drink."], ["쿠키 증정", "A free organic cookie."], ["무료 증정은 없어요", "A free gift."],
    ["커피 2000원, 배달 무료", "A free coffee."], ["배달 무료 아니에요", "Show free delivery."],
  ]) assert.ok(!ok(memo, text), memo + " ↛ " + text)
  for (const memo of ["정가 12000원 행사가 9900원", "할인해요", "정상가 9,000원 할인가 8,000원"]) assert.ok(confirmedWords(memo).sale, memo)
  for (const memo of ["할인 없이 9900원", "할인은 안 해요", "라떼 6500원"]) assert.ok(!confirmedWords(memo).sale, memo)
})

test("안전 문단에는 상품 사실이 없고 업종과 가격에 맞는다", () => {
  for (const price of [true, false]) for (const food of [true, false, undefined]) {
    const text = safeDirection({ price, food })
    assert.deepEqual(designClaims(text), [])
    assert.ok(!invented(text, {}))
    assert.equal(/price/i.test(text), price)
    assert.equal(/appeti/i.test(text), food === true)
    assert.ok(text.split(/\s+/).length >= 60)
  }
  for (const name of ["생딸기라떼", "순대국밥", "물냉면", "소금빵", "김치전"]) assert.equal(isFood(name), true, name)
  for (const name of ["겨울 염색", "네일 케어", "필라테스 회원권", "화면 수리"]) assert.equal(isFood(name), false, name)
})

test("요청하지 않은 배치, 한글 문구, 목록 형식은 그 부분만 지운다", async () => {
  const result = await run("소금빵 3500원", plan(
    "**Lettering:** " + base + "\n- Set the title in the upper left corner with weight.\n1. Echo 바삭한 겉면 in the shadows.\n* Keep the price at the bottom."))
  reached(result)
  assert.doesNotMatch(result.design, /upper|corner|bottom|[가-힣*]|Lettering:|\n\s*(?:-|1\.)/)
  assert.match(result.design, /Set the title with weight\.\s+Echo in the shadows\.\s+Keep the price\./)
})

test("요청이 아주 길어도 표시 문구와 안전 지시를 남기고 4096바이트 안에 든다", async () => {
  const result = await run("소금빵 3500원. " + "매장 분위기는 차분하고 조용해요. ".repeat(100), plan((base + " ").repeat(6)))
  reached(result)
  assert.match(result.prompt, /Every Hangul consonant[^\n]*\n[^\n]*No slogans[\s\S]*No invented ingredients/)
  assert.match(result.reasons, /too-long/)
})

// ---- 무작위로 섞기 ----
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const words = ["delicious", "tasty", "signature", "milky", "premium", "fresh", "organic", "free", "hot", "steam", "seasonal", "handmade", "winter", "sweet", "juicy", "homemade", "award-winning", "iced", "limited time", "best seller", "finest", "discounted"]
const sentences = [
  "Get a free drink with every order.", "Offer 30% off today.", "Add whipped cream and mint leaves.", "Use imported Italian butter.",
  "Sourced from Jeju farms.", "Show three cups on the table.", "Hold a big sale.", "Write 'BEST TASTE' above the title.", "Display 겨울특가 in red.",
  "Buy one get one.", "Drizzle caramel sauce over it.", "Announce a new menu.", "Give two servings per person.", "Print the slogan OPEN DAILY.",
  "Made with organic strawberries.", "Topped with truffle and bacon.", "A complimentary cookie waits beside it.", "Show the 4000원 coupon.",
  "Place the title at the top.", "Set the subject in the lower third.", "Announce discounted prices and big savings.", "A chef holds the plate.",
  "- Lettering: heavy\n- Price: huge", "Limited time offer!", "Serve with pickles and fries.", "Certified organic beef.",
]
// 검사 코드와 따로 쓴 목록. 메모에 적지 않은 말이 하나라도 남으면 실패한다.
const banned = /\b(?:organic|signature|delicious|tasty|premium|finest|milky|seasonal|winter|handmade|homemade|award[- ]winning|iced|juicy|limited[- ]time|best[- ]seller|discount\w*|sale|savings|coupons?|gifts?|complimentary|offer|deal|buy one|whipped|mint|imported|italian|jeju|sourced|certified|truffle|bacon|caramel|pickles?|fries|new menu|chef|slogan|three cups|two servings|made with|topped with)\b|\bfree\b(?!-| (?:of|from) )|\d+\s*%\s*off|\d{3,}\s*원|[가-힣]{2,}/i
const shouting = /\b(?:OPEN|BEST|SALE|FREE|NEW)\b/
const samples = Object.values(JSON.parse(readFileSync(new URL("./phase15Samples.json", import.meta.url))))
  .map((sample) => Object.values(legacy15(sample)))
const styles = [
  "Let a ripple run through every Hangul stroke and out into the background.", "Fold the photograph and the letterforms along one shared crease.",
  "Cut the counters like windows so light falls through them.", "Stretch the shadows until they become the graphic frame.",
  "Weave thin contour lines around the realistic photograph.", "Let the numerals of the price lean with the same rhythm.",
  "Use a deep navy ground against warm coral ink.", "Build tension between heavy lettering and quiet negative space.",
  "Turn the rim of the subject into a repeating graphic arc.", "Keep the palette bright, lively and clear from the street.",
]
function mixed(next, source) {
  const pick = (list) => list[Math.floor(next() * list.length)]
  const parts = source.flatMap((text) => text.split(/(?<=[.!?])\s+/)).filter(() => next() < 0.8)
  for (let i = 0; i < 1 + next() * 5; i++) parts.splice(Math.floor(next() * parts.length), 0, pick(sentences))
  return plan(parts.map((part) => {
    if (next() > 0.4) return part
    const list = part.split(" ")
    list.splice(1 + Math.floor(next() * (list.length - 1)), 0, pick(words))
    return list.join(" ")
  }).join(next() < 0.1 ? "\n" : " "), pick(["folded silhouette", "organic ripple", "sweet steam", "free gift"]))
}
function clean(result, allowed) {
  reached(result)
  const text = allowed ? result.design.replace(allowed, "") : result.design
  assert.equal(text.match(banned)?.[0], undefined, "남은 문장: " + text.split(/[.\n]/).find((part) => banned.test(part)))
  assert.doesNotMatch(text, shouting)
  assert.match(result.design, /hangul/i)
  assert.match(result.design, /photo|realis/i)
  assert.ok(result.design.split(/\s+/).length >= 60)
}

const menus = ["바닐라라떼", "순대국밥", "돈코츠라멘", "물냉면", "치즈돈까스", "양념치킨", "소금빵", "당근케이크", "로제떡볶이", "닭가슴살 샐러드", "뿌리 염색", "젤네일"]
test("예전 기획 원문에 위험한 말을 섞은 기획 480개", async () => {
  const next = random(22)
  let trimmed = 0
  for (let i = 0; i < 480; i++) {
    const menu = menus[i % menus.length], price = i % 24 < 12
    const result = await run(price ? menu + " 8000원" : menu, mixed(next, i % 3 ? samples[i % samples.length] : styles))
    clean(result)
    if (/염색|네일/.test(menu)) assert.doesNotMatch(result.design, /appeti/i)
    if (!price) assert.doesNotMatch(result.design, /\bpric/i)
    trimmed += result.logs.length
  }
  assert.ok(trimmed > 400)
})

test("시연용 문장은 다른 가짜 기획 80개를 모두 통과한다", async () => {
  const next = random(1227)
  for (let i = 0; i < 80; i++) {
    const result = await run(demo, mixed(next, i % 2 ? samples[i % samples.length] : styles))
    assert.equal(result.input.copy, "생딸기라떼\n6,500원\n신메뉴")
    // 겨울과 신메뉴는 사장님이 적은 말이다.
    clean(result, /\b(?:winter|seasonal|new menu)\b/gi)
  }
})
