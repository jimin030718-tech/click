// 최종 템플릿 16개의 "사장님에게 보이는 이름"과 카테고리.
// 이름은 사진 칸의 수·모양·배치로 지었습니다. (디자이너 이름은 사장님 화면에 보이지 않게)
// 이름을 바꿀 때는 이 파일의 name 만 고치면 됩니다.
// - id 는 templates/final/catalog.ts 의 ID 와 같아야 합니다. (주소·찜 데이터에 쓰이므로 바꾸지 않기)
// - categoryId 는 templates/templateCategories.ts 의 카테고리 id 입니다. 아직 정해지지 않아서 null.

import type { TemplateCategoryId } from "@/templates/templateCategories"

export type FinalTemplateMeta = {
  name: string
  categoryId: TemplateCategoryId | null
}

export const finalTemplateMeta: Record<string, FinalTemplateMeta> = {
  "km-a-diagonal": { name: "대각선 사진형", categoryId: null },
  "km-a-centered": { name: "가운데 원형 사진", categoryId: null },
  "km-a-extended": { name: "원형 사진 + 큰 장식", categoryId: null },
  "km-b-overlapping": { name: "사진 2장 겹치기", categoryId: null },
  "km-b-split": { name: "사진 2칸 나란히", categoryId: null },
  "km-b-detail": { name: "위쪽 큰 사진", categoryId: null },
  "km-c-main-detail": { name: "사진 + 반원 확대 사진", categoryId: null },
  "km-c-diagonal": { name: "대각선 사진 2장", categoryId: null },
  "km-c-stacked": { name: "위아래 사진형", categoryId: null },
  "hs-a-1": { name: "사진 3칸 지그재그", categoryId: null },
  "hs-a-2": { name: "대각선 반반 사진", categoryId: null },
  "hs-a-3": { name: "아래쪽 큰 사진", categoryId: null },
  "hs-b-1": { name: "위쪽 원형 사진", categoryId: null },
  "hs-b-2": { name: "사진 2장 계단식", categoryId: null },
  "hs-c-1": { name: "가운데 가로 사진", categoryId: null },
  "hs-c-2": { name: "사진 2칸 바둑판", categoryId: null },
}
