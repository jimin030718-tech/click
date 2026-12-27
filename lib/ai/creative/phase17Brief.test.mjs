import test from "node:test"
import assert from "node:assert/strict"
import { readInput } from "./service/input.ts"
import { liveCampaign } from "./liveCampaign.mjs"
import { fakeFal, orderRequest, picture } from "./phase12Fixture.mjs"

// 웹 서비스 입력 검사와 최종 이미지 요청 조립까지 확인한다. 외부 전송은 하지 않는다.
const cases = [
  ["에스프레소", "에스프레소"],
  ["메밀막국수", "메밀막국수"],
  ["토마토 바질 샌드위치", "토마토 바질 샌드위치"],
  ["흑임자 크림 라떼 포스터", "흑임자 크림 라떼"],
  ["고구마 케이크 광고 만들어 줘", "고구마 케이크"],
  ["치킨 가격 없이 홍보해줘", "치킨"],
  ["가격 빼고 커피 4500원", "커피"],
  ["피자 19000원 가격 빼줘", "피자"],
  ["바닐라라떼 3천원", "바닐라라떼|3,000원"],
  ["초코쿠키 3.5천원", "초코쿠키|3,500원"],
  ["머핀 3.25천 원", "머핀|3,250원"],
  ["닭갈비 1.2만원", "닭갈비|12,000원"],
  ["된장찌개 1만 2천원", "된장찌개|12,000원"],
  ["파이 삼천오백원", "파이|3,500원"],
  ["비빔밥 10,500원", "비빔밥|10,500원"],
  ["소금빵 3500원", "소금빵|3,500원"],
  ["냉면: 9500원", "냉면|9,500원"],
  ["수프는 5000원", "수프|5,000원"],
  ["김밥 3500원, 떡볶이 5000원", "김밥|3,500원|떡볶이|5,000원"],
  ["오렌지주스 4천원 / 키위주스 4.5천원", "오렌지주스|4,000원|키위주스|4,500원"],
  ["메밀면 8000원\n만두 5000원\n수육 21000원", "메밀면|8,000원|만두|5,000원|수육|21,000원"],
  ["아메리카노랑 크루아상 세트 6900원, 평일 오전 11시까지", "아메리카노랑 크루아상 세트|6,900원|평일 오전 11시까지"],
  ["라면과 김밥 세트 6000원", "라면과 김밥 세트|6,000원"],
  ["수프 + 빵 콤보 7천원", "수프 + 빵 콤보|7,000원"],
  ["오렌지 주스 20% 할인", "오렌지 주스|20% 할인"],
  ["오늘만 치즈케이크 15 % 할인", "치즈케이크|오늘만|15 % 할인"],
  ["포장 주문 시 초밥 1천원 할인", "초밥|포장 주문 시|1천원 할인"],
  ["피자 정상가 19000원 할인가 15000원", "피자|정상가 19,000원|할인가 15,000원"],
  ["토스트 정가 5천원 → 행사가 3.5천원", "토스트|정가 5,000원|행사가 3,500원"],
  ["월요일만 우동 5000원", "우동|5,000원|월요일만"],
  ["매주 수요일 아메리카노 30% 할인", "아메리카노|매주 수요일|30% 할인"],
  ["금요일부터 일요일까지 버거 8000원", "버거|8,000원|금요일부터 일요일까지"],
  ["라떼 4000원, 평일 오전 9시부터 오후 1시까지", "라떼|4,000원|평일 오전 9시부터 오후 1시까지"],
  ["오후 2시 반까지 브런치 1만원", "브런치|10,000원|오후 2시 반까지"],
  ["크림빵 3000원, 주말 10:00~12:30", "크림빵|3,000원|주말 10:00~12:30"],
  ["오전 10시 이후 모닝커피 2000원", "모닝커피|2,000원|오전 10시 이후"],
  ["아이스티 2500원, 6월 1일부터 6월 30일까지", "아이스티|2,500원|6월 1일부터 6월 30일까지"],
  ["8월 5일~15일 팥빙수 20% 할인", "팥빙수|8월 5일~15일|20% 할인"],
  ["8월 1일만 망고주스 1+1", "망고주스|8월 1일만|1+1"],
  ["첫눈라떼 5500원, 선착순 50명", "첫눈라떼|5,500원|선착순 50명"],
  ["선착순 20잔 밀크티 3000원", "밀크티|3,000원|선착순 20잔"],
  ["선착순 10팀 치킨 10% 할인", "치킨|선착순 10팀|10% 할인"],
  ["신메뉴 버터바 출시", "버터바|신메뉴"],
  ["신메뉴 치즈 토스트 4천원", "치즈 토스트|4,000원|신메뉴"],
  ["여름 한정 수박주스 4500원", "수박주스|4,500원|여름 한정"],
  ["겨울한정 붕어빵", "붕어빵|겨울한정"],
  ["봄 한정 딸기케이크 6000원", "딸기케이크|6,000원|봄 한정"],
  ["우리 매장 바다식당 홍보 포스터", "바다식당"],
  ["해뜰카페 홍보해줘", "해뜰카페"],
  ["한결분식 포장 가능", "한결분식|포장 가능"],
  ["산들김밥 배달 가능", "산들김밥|배달 가능"],
  ["떡볶이 4천원, 포장 및 배달 가능", "떡볶이|4,000원|포장 및 배달 가능"],
  ["물회 11000원, 배달 불가", "물회|11,000원|배달 불가"],
  ["사진 속 타코로 포스터 만들어줘", "타코", "photo"],
  ["첨부한 사진 속 샐러드 9900원", "샐러드|9,900원", "photo"],
  ["청귤 에이드 6000원, 로고도 넣어줘", "청귤 에이드|6,000원", "logo"],
  ["크림파스타 15000원, 사진과 로고 사용", "크림파스타|15,000원", "both"],
  ["타르트 4500원, 연보라 배경에 노랑 포인트", "타르트|4,500원"],
  ["도넛 2200원 빈티지하고 발랄하게", "도넛|2,200원"],
  ["샌드위치 7000원, 강렬하고 힙한 디자인", "샌드위치|7,000원"],
  ["버블티 4900원 로고 제외", "버블티|4,900원"],
  ["문구 빼고 짜장면 6500원", "짜장면|6,500원"],
  ["딸기주쓰 5200원 포스텨 만들어줘", "딸기주쓰|5,200원"],
  ["샌드위치 포스텨 부탁해", "샌드위치"],
  ["쿠키 3500원이야 이쁘게 부탁해", "쿠키|3,500원"],
  ["오늘만 도넛 1+1", "도넛|오늘만|1+1"],
  ["에그타르트 2 + 1", "에그타르트|2 + 1"],
  ["2+1 베이글 3200원", "베이글|3,200원|2+1"],
]

function fixture(hasPrice) {
  return {
    purpose: "promotion", idea: "folded silhouette", winner: 1,
    relationships: "echo", why: "distinctive",
    candidates: ["fold", "reflection", "shadow"].map(transformation => ({
      observation: "form", transformation, risk: "contrast", repair: "light",
    })),
    direction: "Develop a folded silhouette from the subject, using original Hangul lettering with crisp strokes. Keep the counters generous for legibility and let the graphic background follow the movement of each edge. Realistic photography should reveal the surface and interact with the shadows. Use contrast and rhythmic changes in scale to keep this campaign unmistakable even at a distance. " +
      (hasPrice ? "Connect the price with the title." : "Guide the viewer toward the title."),
  }
}

for (const [memo, expected, asset] of cases) test("17B-3 잠금 문구 · " + memo.replaceAll("\n", " / "), async () => {
  const values = { memo }
  if (asset === "photo" || asset === "both") values.photo = new File([await picture(24, 32)], "food.png")
  if (asset === "logo" || asset === "both") values.logo = new File([await picture(32, 32)], "logo.png")
  const input = await readInput(await orderRequest(values))
  const copy = expected.replaceAll("|", "\n")
  assert.equal(input.copy, copy)
  const hasPrice = copy.includes("원")
  const fal = fakeFal({ raw: fixture(hasPrice) })
  let payload
  await liveCampaign({
    ...input, config: { fal: "offline" }, usage: { llmCalls: 0 }, send: fal.send,
    onCopy: text => assert.equal(text, copy), deliver: request => { payload = request.body },
  })
  assert.equal(fal.calls.plan, 1)
  assert.equal(fal.calls.submit, 0)
  assert.ok(payload.prompt.endsWith("\n" + copy))
  if (!hasPrice) assert.match(payload.prompt, /No price/)
  if (memo.includes("세트")) assert.match(payload.prompt, /never per item/)
  if (memo.includes("평일")) assert.match(payload.prompt, /weekday, time limit/)
  if (memo.includes("로고 제외")) assert.match(payload.prompt, /Exclude: 로고/)
  if (asset) assert.equal(payload.image_urls.length, asset === "both" ? 2 : 1)
})

for (const memo of [
  "라떼 5,50원", "사과주스 3.5원", "콜라 1.0005천원", "음료 -200원",
  "주스 정상가 5000원 할인가 6500원", "커피랑 샌드위치 3500원",
  "선착순 10명", "3천원", "케이크 110% 할인", "주스 4000원 5천원",
]) test("17B-3 모호한 요청은 기획 전 확인 · " + memo, async () => {
  await assert.rejects(readInput(await orderRequest({ memo })), /한 줄씩/)
})
