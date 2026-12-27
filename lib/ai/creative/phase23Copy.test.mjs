// 홍보할 내용과 '포스터에 꼭 넣을 문구'를 합쳐 인쇄할 문구를 정하는 규칙. 외부 전송은 하지 않는다.
import assert from "node:assert/strict"
import test from "node:test"
import { interpret } from "./brief.mjs"
import { isAsking } from "./briefNotes.mjs"
import { copyLines } from "./posterParts.mjs"
import { createGenerator } from "./service/generate.ts"
import { readInput } from "./service/input.ts"
import { fakeFal, memoryStorage, orderRequest } from "./phase12Fixture.mjs"

const memo = "해물 짬뽕 포스터 만들어줘. 13000원이지만 현재 할인 이벤트로 11000원에 판매 중이야. 이벤트는 1월 말일까지 진행해. 네온느낌의 레트로한 포스터로 만들어줘."
const copy = "포스터 하단에는 네이버 영수증 리뷰를 하면 음료수 1캔 제공한다는 내용도 넣어서 만들어줘."
const goal = "해물 짬뽕|정가 13,000원|행사가 11,000원|1월 말일까지|네이버 영수증 리뷰 시 음료수 1캔 제공"

// [홍보할 내용, 꼭 넣을 문구, 인쇄할 문구]. null 이면 비용이 들기 전에 되묻는다.
const cases = [
  [memo, copy, goal],
  [memo, "", "해물 짬뽕|정가 13,000원|행사가 11,000원|1월 말일까지"],
  // 문구 칸 합치기
  ["소금빵 3500원", "우유식빵\n5000원", "우유식빵|5000원"],
  ["소금빵 3500원", "소금빵", "소금빵|3,500원"],
  ["소금빵 3500원 포장 가능", "포장가능\n매일 아침 직접 구워요", "소금빵|3,500원|포장 가능|매일 아침 직접 구워요"],
  ["소금빵 3500원 1월 말까지", "1월 말까지 2개 구매 시 1개 증정", "소금빵|3,500원|1월 말까지 2개 구매 시 1개 증정"],
  ["네일", "45000원", "네일|45000원"],
  ["네일 40000원", "45000원", null],
  ["분위기 있게", "소금빵\n오픈 기념 특가", "소금빵|오픈 기념 특가"],
  // 부탁하는 말
  ["소금빵 3500원", "맨 아래에 전화번호 044-123-4567 라고 적어줘", "소금빵|3,500원|전화번호 044-123-4567"],
  ["소금빵 3500원", "주차 가능하다는 문구도 넣어 주세요", "소금빵|3,500원|주차 가능"],
  ["소금빵 3500원", "\"매일 아침 구워요\"라고 크게 적어줘", "소금빵|3,500원|매일 아침 구워요"],
  ["소금빵 3500원", "하단에 매주 월요일은 쉰다는 내용도 넣어줘", "소금빵|3,500원|매주 월요일 휴무"],
  ["소금빵 3500원", "소금빵\n3,500원\n포스터 만들어줘", null],
  ["소금빵 3500원", "리뷰 이벤트 내용도 넣어줘", null],
  ["소금빵 3500원", "예쁘게 만들어줘", null],
  ["소금빵 3500원", "하단에는 가게 이름 넣어줘", null],
  ["우동 8000원 하단에 리뷰 이벤트 내용도 넣어줘", "", null],
  // 정가와 행사가
  ["국밥 9000원인데 할인 행사로 7500원이에요", "", "국밥|정가 9,000원|행사가 7,500원"],
  ["아메리카노 4500원인데 케이크 6000원", "", "아메리카노|4,500원|케이크|6,000원"],
  ["아메리카노 4500원인데 이벤트로 케이크 4000원", "", null],
  ["국밥 7500원인데 할인 행사로 9000원이에요", "", null],
  // 기간과 안내
  ["김치찌개 9000원 이번 달 말까지", "", "김치찌개|9,000원|이번 달 말까지"],
  ["돈까스 9000원 월말까지 해요", "", "돈까스|9,000원|월말까지"],
  ["딸기 생크림 케이크 예약 받아요", "", "딸기 생크림 케이크|예약 받아요"],
  ["아메리카노 2000원 테이크아웃만 해당돼요", "", "아메리카노|2,000원|테이크아웃만"],
  ["저희 가게 1월 1일은 쉬어요. 안내문으로 만들어 주세요", "", null],
  ["은 쉬어요 5000원", "", null],
  ["순두부찌개 9000원이고 평일 점심만 7500원", "", null],
  // 조건이나 부정이 빠진 채 인쇄되면 안 된다
  ["만두 5000원 증정은 없어요", "", null],
  ["국밥 9000원인데 배달 무료 아니에요", "", null],
  // 리뷰 이벤트, 증정, 영업시간, 전화번호를 섞은 사장님 말투 15개
  ["안녕하세요 분식집이에요. 치즈떡볶이 6000원이고 네이버 리뷰 써주시면 콜라 1캔 드려요", "", "치즈떡볶이|6,000원|네이버 리뷰 시 콜라 1캔 증정"],
  ["저희 가게 돈코츠라멘 11000원이에요. 인스타 팔로우하면 교자 3개 서비스로 드려요. 영업시간은 11시부터 21시까지예요", "", "돈코츠라멘|11,000원|인스타 팔로우 시 교자 3개 무료|영업시간 11시부터 21시까지"],
  ["수제버거 9900원, 두 개 이상 구매하면 감자튀김 무료로 드립니다", "", "수제버거|9,900원|두 개 이상 구매 시 감자튀김 무료"],
  ["치킨 19000원이에요 전화 주문은 041-123-4567로 주세요. 포장하면 2000원 할인", "", "치킨|19,000원|전화 주문 041-123-4567|포장 시 2000원 할인"],
  ["망고빙수 13000원 여름 한정이고 매주 월요일은 쉬어요", "", "망고빙수|13,000원|여름 한정|매주 월요일 휴무"],
  ["소금빵 3500원 3개 구매 시 1개 증정", "", "소금빵|3,500원|3개 구매 시 1개 증정"],
  ["삼겹살 15000원 공기밥은 무료예요. 예약 문의 02-345-6789", "", "삼겹살|15,000원|공기밥 무료|예약 문의 02-345-6789"],
  ["겨울 염색 정가 80000원 행사가 60000원이고 트리트먼트 무료로 해드려요. 예약 필수", "", "겨울 염색|정가 80,000원|행사가 60,000원|트리트먼트 무료|예약 필수"],
  ["돈까스 10000원. 24시간 영업해요. 배달도 돼요", "", "돈까스|10,000원|24시간 영업|배달 가능"],
  ["카페라떼 4500원 영업시간 08:00~22:00 문의 010-1234-5678", "", "카페라떼|4,500원|영업시간 08:00~22:00|문의 010-1234-5678"],
  ["생크림 케이크 38000원 하루 전 예약 필수예요. 초 무료 제공", "", "생크림 케이크|38,000원|하루 전 예약 필수|초 무료"],
  ["족발 32000원이지만 이벤트로 28000원에 팔아요. 리뷰 이벤트로 음료수 1캔 제공해요", "", "족발|정가 32,000원|행사가 28,000원|리뷰 시 음료수 1캔 제공"],
  ["피자 20000원인데 2판 주문하면 콜라 1병 무료", "", "피자|20,000원|2판 주문 시 콜라 1병 무료"],
  ["치킨 20000원 사이드 1개 제공, 하단에는 전화번호 031-111-2222 넣어줘", "", "치킨|20,000원|사이드 1개 제공|전화번호 031-111-2222"],
  ["리뷰 쓰면 음료수 1캔 드려요 포스터 만들어줘", "", null],
]
for (const [text, written, expected] of cases) test("문구 읽기 · " + text + (written && " + " + written), async () => {
  const input = readInput(await orderRequest({ memo: text, copy: written }))
  if (expected === null) return assert.rejects(input, /한 줄씩/)
  const { copy: lines } = await input
  assert.equal(lines, expected.replaceAll("|", "\n"))
  assert.ok(!lines.split("\n").some(isAsking))
  // 정해진 문구는 다시 읽어도 바뀌지 않는다.
  assert.deepEqual(interpret(text, lines, { checked: true }).lines, lines.split("\n"))
})

test("혜택, 기간, 영업시간, 전화번호는 조각을 나눌 때 행사 조건이다", () => {
  for (const [, , expected] of cases) {
    if (!expected) continue
    const lines = expected.split("|")
    const { names, terms } = copyLines(lines.join("\n"))
    for (const line of lines.slice(1))
      if (/제공|증정|무료|까지|시간|휴무|예약|가능|-\d{4}$|만$/.test(line)) assert.ok(terms.includes(line), line)
    if (!expected.includes("케이크|6,000원") && !/구워요/.test(expected)) assert.equal(names.length, 1, expected)
  }
})

test("실패했던 입력이 이미지 요청까지 가고 혜택 문구가 그대로 들어간다", async () => {
  const input = await readInput(await orderRequest({ memo, copy }))
  const fal = fakeFal({ raw: { direction: "Shape neon Hangul strokes around a free drink and a steaming bowl. Offer a big discount.", idea: "neon bowl" } })
  await createGenerator({ engine: "15c", falKey: "test-only", storage: memoryStorage(), send: fal.send })
    .submit(input)({ id: "1", project: "p", createdAt: Date.now() })
  const { prompt } = fal.sent[1].body
  assert.ok(prompt.endsWith("\n" + goal.replaceAll("|", "\n")))
  assert.match(prompt, /around a free drink and a steaming bowl/)
  assert.doesNotMatch(prompt, /Offer a big discount/)
})
