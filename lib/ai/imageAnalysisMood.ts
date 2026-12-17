import { isDesignMoodId, isDesignPaletteIndex, type DesignMoodId } from "../../templates/designMoodPalettes"

export const defaultMoodSelection = { mode: "auto" } as const
export const automaticMoodOptions = { auto: "자동 선택", "image-analysis": "이미지 분석" } as const

export type MoodRecommendation = { readonly moodId: DesignMoodId; readonly paletteIndex: number }
export type ImageAnalysisRequest = {
  /** Identity of the exact original product photo version being analyzed. */
  readonly productPhotoId: string
  readonly requestId: string
}

type AnalysisResult = {
  status: "ready"
  request: ImageAnalysisRequest
  recommendation: MoodRecommendation
}

export type MoodSelection =
  | typeof defaultMoodSelection
  | { mode: "manual"; recommendation: MoodRecommendation }
  | {
      mode: "image-analysis"
      analysis:
        | { status: "unavailable" }
        | { status: "pending" | "failed"; request: ImageAnalysisRequest }
        | AnalysisResult
    }

export function validateMoodRecommendation(value: unknown): MoodRecommendation {
  if (value === null || typeof value !== "object") throw new Error("Invalid mood recommendation.")
  const { moodId, paletteIndex } = value as Partial<MoodRecommendation>
  if (!isDesignMoodId(moodId) || !isDesignPaletteIndex(moodId, paletteIndex)) {
    throw new Error("Invalid mood recommendation.")
  }
  return { moodId, paletteIndex }
}

export function selectManualMood(recommendation: MoodRecommendation): MoodSelection {
  return { mode: "manual", recommendation: validateMoodRecommendation(recommendation) }
}

export function selectImageAnalysis(): MoodSelection {
  return { mode: "image-analysis", analysis: { status: "unavailable" } }
}

export function startImageAnalysis(
  selection: MoodSelection,
  productPhotoId: string | undefined,
  requestId: string,
): MoodSelection {
  if (selection.mode !== "image-analysis") return selection
  if (typeof productPhotoId !== "string" || !productPhotoId.trim()) {
    throw new Error("Image analysis requires an original product photo.")
  }
  if (typeof requestId !== "string" || !requestId.trim()) throw new Error("Image analysis requires a request ID.")
  return { mode: "image-analysis", analysis: { status: "pending", request: { productPhotoId, requestId } } }
}

export function finishImageAnalysis(
  selection: MoodSelection,
  request: ImageAnalysisRequest,
  outcome: { ok: true; recommendation: unknown } | { ok: false },
): MoodSelection {
  if (selection.mode !== "image-analysis" || selection.analysis.status !== "pending") return selection
  const active = selection.analysis.request
  if (active.productPhotoId !== request.productPhotoId || active.requestId !== request.requestId) return selection

  if (outcome.ok) {
    try {
      const recommendation = validateMoodRecommendation(outcome.recommendation)
      return { mode: "image-analysis", analysis: { status: "ready", request: active, recommendation } }
    } catch {
      // An invalid provider response is a failed analysis.
    }
  }
  return { mode: "image-analysis", analysis: { status: "failed", request: active } }
}

export function invalidateAnalysisOnPhotoChange(selection: MoodSelection, productPhotoId?: string): MoodSelection {
  if (selection.mode === "image-analysis" && selection.analysis.status !== "unavailable" &&
      selection.analysis.request.productPhotoId !== productPhotoId) {
    return selectImageAnalysis()
  }
  return selection
}

export function resolveImageAnalysisMood(selection?: MoodSelection, productPhotoId?: string): MoodRecommendation {
  if (typeof productPhotoId !== "string" || !productPhotoId.trim()) {
    throw new Error("Image analysis requires an original product photo.")
  }
  if (selection?.mode !== "image-analysis" || selection.analysis.status !== "ready" ||
      selection.analysis.request.productPhotoId !== productPhotoId) {
    throw new Error("Image analysis requires a completed result for the current product photo.")
  }
  return validateMoodRecommendation(selection.analysis.recommendation)
}
