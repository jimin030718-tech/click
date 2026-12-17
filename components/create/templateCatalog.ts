// 예전 템플릿(lib/posters.ts, 20개)과 최종 템플릿(templates/final, 16개)을 한 번에 찾는 안내소.
// 주소(/create/{id}), 찜, 카드 목록이 모두 여기서 ID 를 확인합니다.
// 예전 템플릿은 하나도 바꾸지 않고, 최종 템플릿을 옆에 "추가"하는 방식입니다.

import { posters, type Poster } from "@/lib/posters"
import { finalPosterTemplates } from "@/templates/final/catalog"
import type { SemanticPosterTemplate } from "@/templates/final/parsePosterTemplate"
import { templateCategories } from "@/templates/templateCategories"
import { finalTemplateMeta, type FinalTemplateMeta } from "@/components/create/finalTemplateMeta"

export type LegacyTemplateEntry = { kind: "legacy"; id: string; poster: Poster }

export type FinalTemplateEntry = {
  kind: "final"
  id: string
  template: SemanticPosterTemplate
  /** 사장님에게 보이는 이름 (임시) */
  name: string
  categoryId: FinalTemplateMeta["categoryId"]
  /** 카테고리 이름. 아직 정해지지 않았으면 null */
  categoryLabel: string | null
  /** 목록에서 몇 번째인지 (예시 사진 고르기용) */
  order: number
  /**
   * useDesignFlow 에 넘기는 "대리 poster".
   * useDesignFlow 는 아직 예전 poster 모양만 알아서, 공용 파일을 고치지 않으려고 예전 모양의 값을 대신 넘깁니다.
   * (②-2 에서 입력칸·사진 칸을 템플릿에 맞출 때 정리합니다.)
   */
  standInPoster: Poster
}

export type TemplateEntry = LegacyTemplateEntry | FinalTemplateEntry

// 대리 poster 의 바탕: 할인/프로모션 질문(가격·기간 등)이 새 템플릿 글자칸과 가장 가깝습니다.
const standInBase = posters.find((poster) => poster.id === "promotion-top") ?? posters[0]

export const finalTemplateEntries: FinalTemplateEntry[] = finalPosterTemplates.map((template, order) => {
  const meta = finalTemplateMeta[template.id]
  const name = meta?.name ?? template.root.name
  const categoryId = meta?.categoryId ?? null
  return {
    kind: "final",
    id: template.id,
    template,
    name,
    categoryId,
    categoryLabel: templateCategories.find((category) => category.id === categoryId)?.label ?? null,
    order,
    standInPoster: {
      ...standInBase,
      id: template.id,
      label: name,
      layoutLabel: "새 템플릿",
      // 예전 흐름에서 사진 업로드 칸 수를 정하는 값 (bottom = 2칸, top = 1칸)
      layout: template.imageSlots.length >= 2 ? "bottom" : "top",
    },
  }
})

const finalById = new Map(finalTemplateEntries.map((entry) => [entry.id, entry]))

/** 주소·찜에 쓸 수 있는 모든 템플릿 ID (예전 20 + 최종 16) */
export const allTemplateIds: string[] = [...posters.map((poster) => poster.id), ...finalById.keys()]

export function getTemplateEntry(id: string): TemplateEntry | undefined {
  const poster = posters.find((item) => item.id === id)
  if (poster) return { kind: "legacy", id, poster }
  return finalById.get(id)
}
