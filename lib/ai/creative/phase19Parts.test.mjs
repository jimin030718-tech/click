// 확정 문구를 어떤 조각으로 나누는지 확인합니다. 외부 호출은 없습니다.
import test from "node:test"
import assert from "node:assert/strict"
import { interpret } from "./brief.mjs"
import { copyLines, posterParts } from "./posterParts.mjs"

const pieces = (copy, logo = false) => posterParts(copy, logo).map((part) => part.name)
const pork = "치즈돈까스\n정가 12,000원\n행사가 9,900원\n1월 5일부터 1월 11일까지\n배달 가능"
const ONE = ["배경", "장식 및 보조 요소", "주요 상품", "상품명", "가격"]

for (const [name, copy, expected] of [
  ["돈까스: 정가와 행사가, 기간, 배달 가능", pork, [...ONE, "행사 조건"]],
  ["메뉴 2개", "김밥 3,500원\n떡볶이 5,000원", ["배경", "장식 및 보조 요소", "김밥", "떡볶이", "상품명", "가격"]],
  ["메뉴 2개, 이름과 가격이 다른 줄", "김밥\n3,500원\n떡볶이\n5,000원", ["배경", "장식 및 보조 요소", "김밥", "떡볶이", "상품명", "가격"]],
  ["메뉴 2개 + 배달 가능", "김밥 3,500원\n떡볶이 5,000원\n배달 가능", ["배경과 장식", "김밥", "떡볶이", "상품명", "가격", "행사 조건"]],
  ["메뉴 2개 + 배달 가능, 다른 줄", "김밥\n3,500원\n떡볶이\n5,000원\n배달 가능", ["배경과 장식", "김밥", "떡볶이", "상품명", "가격", "행사 조건"]],
  ["신메뉴 + 기간 + 포장 할인", "생딸기라떼\n6,500원\n신메뉴\n1월 5일부터 1월 18일까지\n포장 주문 시\n1000원 할인", [...ONE, "행사 조건"]],
  ["상품 1개 + 가격 1개", "생딸기라떼\n6,500원", ONE],
  ["정상가와 할인가만 있으면 조건 조각이 없다", "치즈돈까스\n정상가 12,000원\n할인가 9,900원", ONE],
])
  test("조각 나누기 · " + name, () => assert.deepEqual(pieces(copy), expected))

test("조각은 로고가 있어도 여섯 개를 넘지 않는다", () => {
  for (const copy of [pork, "김밥 3,500원\n떡볶이 5,000원\n배달 가능", "생딸기라떼\n6,500원\n신메뉴"])
    assert.ok(posterParts(copy, true).length <= 6, copy)
})

test("안내 문구는 조건이고, 첫 줄은 항상 상품명이다", () => {
  for (const line of ["배달 가능", "포장 전용", "포장 및 배달 가능", "포장 주문 시", "2개 구매 시", "신메뉴", "특가"])
    assert.deepEqual(copyLines("치즈돈까스\n9,900원\n" + line).terms, [line])
  for (const title of ["특가", "특가 돈까스", "주말 브런치", "무한리필 가능 세트", "신메뉴 라떼"])
    assert.deepEqual(copyLines(title + "\n9,900원\n배달 가능").names, [title])
  // 첫 줄이 아니어도 우연히 글자가 들어간 상품명은 남는다.
  assert.deepEqual(copyLines("김밥\n특가 돈까스\n3,500원\n5,000원").names, ["김밥", "특가 돈까스"])
})

test("brief.mjs가 만든 조건은 모두 상품명에서 빠진다", () => {
  for (const memo of [
    "치즈돈까스 정가 12000원 행사가 9900원, 1월 5일부터 1월 11일까지. 배달 가능.",
    "떡볶이 4천원, 포장 및 배달 가능",
    "신메뉴 치즈 토스트 4천원",
    "포장 주문 시 초밥 1천원 할인",
    "떡볶이 5000원 2개 구매 시 1000원 할인",
    "떡볶이 5000원 특가",
    "떡볶이 5000원 오늘만",
    "떡볶이 5000원 이번 주말",
    "떡볶이 5000원 음료 증정",
    "떡볶이 5000원 오후 5시~8시",
    "떡볶이 5000원 1월 5일",
    "떡볶이 5000원 1월 5일~1월 11일",
  ]) {
    const { lines } = interpret(memo)
    assert.ok(lines?.length > 1, memo)
    assert.deepEqual(copyLines(lines.join("\n")).names, [lines[0]], memo)
  }
})

test("행사 조건 지시문은 배달·포장 안내와 신메뉴 글자도 포함한다", () => {
  const { description } = posterParts(pork, false).find((part) => part.id === "condition")
  assert.match(description, /배달\/포장/)
  assert.match(description, /신메뉴/)
})
