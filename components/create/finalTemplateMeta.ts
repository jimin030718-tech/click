// 최종 템플릿 16개의 "사장님에게 보이는 이름"과 카테고리.
// ⚠️ 지금 이름은 임시입니다(디자인팀 확정 전). 이름을 바꿀 때는 이 파일의 name 만 고치면 됩니다.
// - id 는 templates/final/catalog.ts 의 ID 와 같아야 합니다. (주소·찜 데이터에 쓰이므로 바꾸지 않기)
// - categoryId 는 templates/templateCategories.ts 의 카테고리 id 입니다. 아직 정해지지 않아서 null.

import type { TemplateCategoryId } from "@/templates/templateCategories"

export type FinalTemplateMeta = {
  name: string
  categoryId: TemplateCategoryId | null
}

export const finalTemplateMeta: Record<string, FinalTemplateMeta> = {
  "km-a-diagonal": { name: "A형_대각선", categoryId: null },
  "km-a-centered": { name: "A형_정중앙", categoryId: null },
  "km-a-extended": { name: "A형_화면 밖 확장형", categoryId: null },
  "km-b-overlapping": { name: "B형_겹친 사진 + 왼쪽 글형", categoryId: null },
  "km-b-split": { name: "B형_사진 2분할 + 세부 정보형", categoryId: null },
  "km-b-detail": { name: "B형_확대사진 + 오른쪽 글형", categoryId: null },
  "km-c-main-detail": { name: "C형_기본 사진 + 확대사진", categoryId: null },
  "km-c-diagonal": { name: "C형_대각 크롭 + 오른쪽 글", categoryId: null },
  "km-c-stacked": { name: "C형_위아래 사진 + 중앙 제목", categoryId: null },
  "hs-a-1": { name: "한솔 a-1", categoryId: null },
  "hs-a-2": { name: "한솔 a-2", categoryId: null },
  "hs-a-3": { name: "한솔 a-3", categoryId: null },
  "hs-b-1": { name: "한솔 b-1", categoryId: null },
  "hs-b-2": { name: "한솔 b-2", categoryId: null },
  "hs-c-1": { name: "한솔 c-1", categoryId: null },
  "hs-c-2": { name: "한솔 c-2", categoryId: null },
}
