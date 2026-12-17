"use client"

// 최종 템플릿용 제작 미리보기 (useDesignFlow 의 preview 자리에 대신 끼웁니다).
// - 글자: 글자칸마다 입력한 값(finalTexts). 비어 있는 칸은 숨기고,
//         대표 글자칸(제목)만 2단계에서 예시 글자를 보여줍니다.
// - 사진: imageSlots 순서대로 올린 사진. 없으면 2·3단계는 예시 사진,
//         4단계(편집)는 "사진 넣기" 안내, 5단계(내보내기)는 빈 칸
// - 편집(4단계)에서 바꾼 사진 위치·확대, 로고 위치·크기는 5단계에서도 그대로 씁니다.
// - 로고: 로고 칸이 여러 개(hs-c-2)여도 같은 로고를 모든 칸에 넣습니다.
// - 색: 고른 무드·팔레트(designMoodPalettes) + 밝기, 글꼴: 고른 글꼴 조합

import type { DesignFlowState } from "@/components/create/useDesignFlow"
import type { FinalTemplateEntry } from "@/components/create/templateCatalog"
import { finalNodeTextValues, requiredTextNodeId } from "@/components/create/finalTextFields"
import { FinalPosterArtwork } from "@/components/editor/final/FinalPosterArtwork"
import { resolvePalette } from "@/components/editor/final/finalPosterStyle"
import { samplePhotosFor } from "@/components/editor/final/finalSampleContent"
import { adjustHexBrightness } from "@/lib/styles"

export function renderFinalFlowPreview(entry: FinalTemplateEntry, flow: DesignFlowState) {
  const { template } = entry
  const {
    finalTexts,
    step,
    mood,
    paletteIndex,
    brightness,
    photoPreviews,
    logoPreview,
    skipLogo,
    textStyles,
    finalTextStyles,
    selectedFinalText,
    setSelectedFinalText,
    setEditorTab,
    editFinalText,
    photoTransforms,
    finalLogoTransforms,
  } = flow
  const palette = resolvePalette(mood, paletteIndex)
  const samples = samplePhotosFor(entry.order, template.imageSlots.length)
  const editable = step === 4
  const photoSrcs = samples.map((sample, index) => photoPreviews[index] || (step <= 3 ? sample : ""))
  const requiredId = requiredTextNodeId(template)

  return (
    // .flow-poster: 예전 미리보기와 같은 틀 (내보내기 화면이 이 이름으로 포스터를 찾습니다)
    <div className="flow-poster">
      <FinalPosterArtwork
        template={template}
        palette={{ ...palette, background: adjustHexBrightness(palette.background, brightness) }}
        fontCombinationId={textStyles.title.font}
        textValues={{}}
        nodeTextValues={finalNodeTextValues(template, finalTexts, step === 2)}
        photoSrcs={photoSrcs}
        logoSrc={skipLogo ? "" : logoPreview}
        showEmptySlotHint={editable}
        photoTransforms={photoTransforms}
        logoTransforms={finalLogoTransforms}
        // 편집기(4단계): 글자칸 선택·이동·크기, 바로 고치기
        textOverrides={finalTextStyles}
        editable={editable}
        selectedTextId={selectedFinalText}
        onSelectText={(nodeId) => {
          setSelectedFinalText(nodeId)
          setEditorTab("text")
        }}
        // 역할이 하나인 칸만 들어옵니다 → 입력값 키 = 노드 id
        onTextInput={(nodeId, value) => editFinalText(nodeId, value, nodeId === requiredId)}
      />
    </div>
  )
}
