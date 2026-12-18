// 사진을 상업 사진처럼 보정하는 API (B 담당)  POST /api/ai/enhance
// 보내는 값: { imageUrl: 우리 Blob 사진 주소, templateId, imageSlotIndex, moodId, paletteIndex, subjectKind: "food" | "product" }
// 받는 값:   { url: 보정한 사진 주소, mock: 연습 모드인지, remaining: 오늘 남은 횟수 }
// 실패하면:  { error: 사장님께 보여줄 안내 문구, remaining? } + 상태 코드(400/401/403/429/500/503)
import { handleAiEnhanceRequest } from "@/lib/ai/enhanceRoute"

// 2K 결과라 사진 만들기(60초)보다 길게 둡니다. fal 은 60초까지만 기다리고(lib/ai/fal.ts), 남은 시간에 결과를 받아 저장해요.
// (Vercel Hobby Fluid Compute 최대 300초 안)
export const maxDuration = 90

export async function POST(request: Request) {
  return handleAiEnhanceRequest(request)
}
