// 사진 칸 비율에 가장 가까운, 사진 만들기 모델이 받는 비율을 고릅니다. (B 담당, 서버·화면 어디서나 써도 됨)
import { getFinalPosterTemplate } from "../../templates/final/catalog"
import { posters, type LayoutKind } from "../posters"
import { AI_GENERATE_ASPECT_RATIOS, type AiGenerateAspectRatio } from "./config"

// 예전 템플릿 사진 칸의 가로÷세로 (templates/imagePromptProfiles.ts 의 칸 설명과 같은 값)
const LEGACY_SLOT_RATIOS: Record<LayoutKind, number[]> = {
  top: [1.01],
  bottom: [0.49, 0.49],
  middle: [1.41, 1.41],
  image: [1],
}

const ratioValue = (ratio: AiGenerateAspectRatio) => {
  const [width, height] = ratio.split(":").map(Number)
  return width / height
}

/** 가로÷세로 값에 가장 가까운 지원 비율 (비율 차이는 log 로 재서, 세로·가로 쪽을 공평하게 봅니다) */
export function closestAspectRatio(widthOverHeight: number): AiGenerateAspectRatio {
  let best: AiGenerateAspectRatio = "1:1"
  let bestDistance = Infinity
  for (const ratio of AI_GENERATE_ASPECT_RATIOS) {
    const distance = Math.abs(Math.log(widthOverHeight / ratioValue(ratio)))
    if (distance < bestDistance) {
      best = ratio
      bestDistance = distance
    }
  }
  return best
}

/** 템플릿 id + 사진 칸 번호 → 만들 사진 비율. 모르는 템플릿·칸이면 undefined */
export function slotAspectRatio(templateId: string, slotIndex: number): AiGenerateAspectRatio | undefined {
  const final = getFinalPosterTemplate(templateId)
  if (final) {
    const slot = final.imageSlots[slotIndex]
    if (!slot) return
    // 제영님 구도 설명(describeImageComposition)과 같은 값(slot.aspectRatio)을 써서, 프롬프트 안의 비율이 서로 어긋나지 않게 합니다.
    const value = slot.aspectRatio || (slot.bounds.height ? slot.bounds.width / slot.bounds.height : 0)
    return value ? closestAspectRatio(value) : undefined
  }
  const legacy = posters.find(({ id }) => id === templateId)
  const value = legacy ? LEGACY_SLOT_RATIOS[legacy.layout]?.[slotIndex] : undefined
  return value ? closestAspectRatio(value) : undefined
}
