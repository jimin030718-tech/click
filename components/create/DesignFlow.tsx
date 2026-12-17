"use client"

import type { TemplateEntry } from "@/components/create/templateCatalog"
import { useDesignFlow } from "@/components/create/useDesignFlow"
import { renderFinalFlowPreview } from "@/components/create/finalFlowPreview"
import { renderInfoStep } from "@/components/create/InfoStep"
import { renderMoodStep } from "@/components/create/MoodStep"
import { renderEditorStep } from "@/components/editor/EditorStep"
import { renderExportStep } from "@/components/editor/ExportStep"

// 디자인 만들기 흐름: 2 정보 입력 → 3 분위기 → 4 편집 → 5 내보내기
// - 예전 템플릿: 지금까지와 똑같이 동작합니다.
// - 최종 템플릿: 상태(useDesignFlow)는 그대로 쓰고, 미리보기만 새 템플릿 그림으로 바꿔 끼웁니다.
export function DesignFlow({ entry, onBack }: { entry: TemplateEntry; onBack: () => void }) {
  const baseFlow = useDesignFlow(
    entry.kind === "final" ? entry.standInPoster : entry.poster,
    onBack,
    entry.kind === "final" ? entry : undefined,
  )
  const flow = entry.kind === "final"
    ? { ...baseFlow, preview: renderFinalFlowPreview(entry, baseFlow) }
    : baseFlow

  if (flow.step === 3) return renderMoodStep(flow)
  if (flow.step === 4) return renderEditorStep(flow)
  if (flow.step === 5) return renderExportStep(flow)
  return renderInfoStep(flow)
}
