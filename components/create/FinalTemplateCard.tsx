"use client"

// 최종 템플릿 카드 (홈 "새 템플릿" 섹션, 찜 화면).
// 공용 TemplateCard 는 건드리지 않고, 같은 CSS 클래스(template-card, poster-button …)를 써서 같은 모양으로 만듭니다.
// 미리보기: 제작 흐름 첫 색(modern 첫 팔레트) + 예시 사진 + 예시 글자. "사진 넣기" 안내는 끕니다.

import type { FinalTemplateEntry } from "@/components/create/templateCatalog"
import { FinalPosterArtwork } from "@/components/editor/final/FinalPosterArtwork"
import { resolvePalette } from "@/components/editor/final/finalPosterStyle"
import { SHORT_SAMPLE_TEXT, samplePhotosFor } from "@/components/editor/final/finalSampleContent"
import { defaultTextStyle } from "@/lib/styles"

const CARD_PALETTE = resolvePalette("modern", 0)

export function FinalTemplateCard({
  entry,
  saved,
  onSelect,
  onToggleSaved,
}: {
  entry: FinalTemplateEntry
  saved: boolean
  onSelect: () => void
  onToggleSaved: () => void
}) {
  const { template, name, categoryLabel } = entry
  return (
    <article className="template-card">
      <button className="poster-button" aria-label={`${name} 템플릿 선택`} onClick={onSelect}>
        <FinalPosterArtwork
          template={template}
          palette={CARD_PALETTE}
          fontCombinationId={defaultTextStyle.font}
          textValues={SHORT_SAMPLE_TEXT}
          photoSrcs={samplePhotosFor(entry.order, template.imageSlots.length)}
        />
        <span className="card-action">
          <span>이 디자인 사용하기</span>
          <span aria-hidden="true">→</span>
        </span>
      </button>
      <div className="card-meta">
        <div>
          <strong>{name}</strong>
          <span>{categoryLabel ?? "새 템플릿"}</span>
        </div>
        <button
          aria-label={`${name} ${saved ? "저장 취소" : "저장"}`}
          className={`save-button ${saved ? "saved" : ""}`}
          onClick={onToggleSaved}
          aria-pressed={saved}
        >
          <span aria-hidden="true">{saved ? "♥" : "♡"}</span>
        </button>
      </div>
    </article>
  )
}
