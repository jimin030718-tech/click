// 최종 템플릿 카드·확인용 페이지·제작 미리보기에서 쓰는 예시 내용.
// 예시 사진은 디자인팀 사진이 오기 전까지 지금 있는 /assets/posters/*.jpg 로 임시 대체합니다.

import type { FinalTextValues } from "@/components/editor/final/finalPosterStyle"

export const SAMPLE_PHOTOS = ["promotion", "music", "bookstore", "community", "notice"].map(
  (name) => `/assets/posters/${name}.jpg`,
)

export const SAMPLE_LOGO = "/assets/click-logo.png"

/** 템플릿마다 다른 사진이 보이도록 순서를 조금씩 밀어서 고릅니다. */
export function samplePhotosFor(templateIndex: number, count: number) {
  return Array.from({ length: count }, (_, i) => SAMPLE_PHOTOS[(templateIndex + i) % SAMPLE_PHOTOS.length])
}

export const SHORT_SAMPLE_TEXT: FinalTextValues = {
  title: "수박 빙수",
  subtitle: "여름 한정 메뉴",
  price: "6,500원",
  period: "7.1 – 8.31",
  flavor: "수박 · 연유",
  info: "매일 11시 오픈",
}

export const LONG_SAMPLE_TEXT: FinalTextValues = {
  title: "시원하고 달콤한 여름 한정 생과일 수박 빙수",
  subtitle: "직접 갈아 만든 수박 얼음 위에 연유를 듬뿍 올렸어요",
  price: "6,500원 (2인 세트 12,000원)",
  period: "2026년 7월 1일 – 8월 31일",
  flavor: "수박 · 연유 · 팥 · 떡",
  info: "매일 오전 11시부터 밤 10시까지, 재료 소진 시 조기 마감",
}
