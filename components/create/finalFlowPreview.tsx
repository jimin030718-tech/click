"use client"

// 최종 템플릿용 제작 미리보기 (useDesignFlow 의 preview 자리에 대신 끼웁니다).
// 지금(②-1)은 "새 템플릿이 예시 내용으로 보이기"까지만 합니다.
// - 글자: 입력한 값 → 없으면 2단계에서만 예시 글자 (예전 미리보기와 같은 규칙)
// - 사진: 올린 사진 → 없으면 예시 사진 (예전 미리보기처럼 기본 사진을 보여줌)
// - 색: 고른 무드·팔레트(designMoodPalettes) + 밝기, 글꼴: 고른 글꼴 조합
// 입력칸·사진 칸을 템플릿에 정확히 맞추는 일은 ②-2 에서 합니다.

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { FinalTemplateEntry } from "@/components/create/templateCatalog"
import { FinalPosterArtwork } from "@/components/editor/final/FinalPosterArtwork"
import { resolvePalette, type FinalTextValues } from "@/components/editor/final/finalPosterStyle"
import { SHORT_SAMPLE_TEXT, samplePhotosFor } from "@/components/editor/final/finalSampleContent"
import { adjustHexBrightness } from "@/lib/styles"

export function renderFinalFlowPreview(entry: FinalTemplateEntry, flow: DesignFlowState) {
  const { template } = entry
  const { form, step, mood, paletteIndex, brightness, photoPreviews, logoPreview, skipLogo, textStyles } = flow
  const palette = resolvePalette(mood, paletteIndex)
  const showSamples = step === 2

  const fields = ["title", "subtitle", "price", "period", "flavor", "info"] as const
  const textValues: FinalTextValues = Object.fromEntries(
    fields.map((field) => [field, form[field].trim() || (showSamples ? SHORT_SAMPLE_TEXT[field] : "")]),
  )
  const samples = samplePhotosFor(entry.order, template.imageSlots.length)
  const photoSrcs = samples.map((sample, index) => photoPreviews[index] || sample)

  return (
    // .flow-poster: 예전 미리보기와 같은 틀 (내보내기 화면이 이 이름으로 포스터를 찾습니다)
    <div className="flow-poster">
      <FinalPosterArtwork
        template={template}
        palette={{ ...palette, background: adjustHexBrightness(palette.background, brightness) }}
        fontCombinationId={textStyles.title.font}
        textValues={textValues}
        photoSrcs={photoSrcs}
        logoSrc={skipLogo ? "" : logoPreview}
      />
    </div>
  )
}
