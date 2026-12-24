// AI 포스터 유료 작업의 예약액(USD). 호출 전에 이만큼을 하루 예산에서 먼저 떼어 둡니다.
// 실제 기록보다 넉넉한 추정치이며 fal이 보장하는 상한은 아닙니다. 끝나면 실제 비용으로 바꿉니다.
export const RESERVE_USD = {
  generate: 0.25, // 기획 + 2K 그림. 실제 기록 0.124~0.165
  split: 0.5, // 객체 분리. 실제 기록 0.368, 0.392
  text: 0.1, // 가격·상품명 다시 만들기. 실제 기록 0.055, 0.071
} as const

export type CreativeKind = keyof typeof RESERVE_USD
export const CREATIVE_KINDS = Object.keys(RESERVE_USD) as CreativeKind[]
