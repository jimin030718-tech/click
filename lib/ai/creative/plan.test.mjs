import { test } from "node:test"
import assert from "node:assert/strict"
import { plan, won } from "./plan.js"
const run = (m, d = "") =>
  plan(m, d ? [{ id: "sheet", text: d }] : [], "2026-12-27T16:00:00Z")
const show = (r) => r.blocks.map((b) => b.text).join(" ")
test("만천", () => assert.equal(won("1만 2천원"), 12000))
test("comma", () => assert.equal(won("9,000원"), 9000))
test("implicit", () => assert.equal(won("천 원"), 1000))
test("range", () => assert.throws(() => won("99999999999원")))
test("empty", () => assert.ok(run("").question))
test("kst", () => assert.match(show(run("오늘 휴무")), /2026-12-28/))
test("year boundary", () =>
  assert.match(show(run("다음 주 금요일 휴무")), /2027-01-08/))
test("clock", () => assert.throws(() => plan("내일", [], "oops")))
test("price correction", () =>
  assert.equal(run("메밀 5천원 아니 6천원").facts[0].prices[0], 6000))
test("ambiguous", () => assert.ok(run("냉면 7000원 또는 8000원").question))
test("discount", () =>
  assert.equal(run("국밥 9천원에서 천 원 할인").calculations[0].result, 8000))
test("rate", () =>
  assert.equal(run("국밥 정가 9000원 20% 할인").calculations[0].result, 7200))
test("invalid rate", () => assert.ok(run("111% 할인").question))
test("no base", () => assert.equal(run("500원 할인").calculations.length, 0))
test("csv", () => assert.match(show(run("전체 메뉴판", "우동,4500")), /4500원/))
test("source conflict", () => assert.ok(run("빵 3000원", "빵 4000원").question))
test("skip irrelevant", () =>
  assert.doesNotMatch(show(run("내일 휴무", "빵 4000원")), /빵/))
test("intent", () =>
  assert.ok(!run("국수 9천원. 만두 4천원").goals.includes("전체 메뉴판")))
test("compound", () => assert.ok(run("리뷰 이벤트 1+1").goals.length >= 2))
test("holiday", () => assert.ok(run("휴무 안내").question))
test("hide amount", () =>
  assert.doesNotMatch(show(run("버거 4000원. 가격 빼줘")), /4000/))
test("secret", () =>
  assert.doesNotMatch(show(run("원가 3000원. 커피 홍보")), /3000/))
test("unsafe", () =>
  assert.doesNotMatch(show(run("<script>alert()")), /script/))
test("contact", () => assert.doesNotMatch(show(run("010-9999-1111")), /9999/))
test("conditions", () =>
  assert.match(show(run("식사 한정 10% 할인. 주말 제외")), /주말 제외/))
test("no negative", () => assert.ok(run("커피 500원에서 1000원 할인").question))
