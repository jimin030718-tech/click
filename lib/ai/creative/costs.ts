// 화면에 보여 줄 예상 비용(USD)입니다. 보장된 상한이 아니며 실제 값은 fal 응답의 usage.cost로 기록합니다.
// 1K 편집: 공식 단가(출력 이미지 100만 토큰당 $35.294)와 문서 예시 1,120토큰에 추론 토큰 여유를 더한 값
// 2K 영역 수정: Phase 7 실제 사례 $0.0922와 Phase 9 2K 생성 평균 $0.1355 기준
export const editCosts = {
  // Phase 10A 실제 1회는 $0.0552였습니다.
  price: { label: "약 $0.04~0.08", low: 0.04, high: 0.08 },
  title: { label: "약 $0.04~0.08", low: 0.04, high: 0.08 },
  region: { label: "약 $0.09~0.15", low: 0.09, high: 0.15 },
} as const
