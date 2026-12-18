// 예시 사진 만들기 API (B 담당)  POST /api/ai/generate
// 보내는 값: { templateId, imageSlotIndex, imageDescription, moodId, paletteIndex, extraKeyword?, subjectKind? }
// 받는 값:   { url: 만든 사진 주소, mock: 연습 모드인지, remaining: 오늘 남은 횟수 }
// 실패하면:  { error: 사장님께 보여줄 안내 문구, remaining? } + 상태 코드(400/401/403/429/500/503)
import { handleAiGenerateRequest } from "@/lib/ai/generateRoute"

// Vercel Hobby(Fluid Compute) 최대 300초 안. fal 은 45초까지만 기다립니다(lib/ai/fal.ts).
export const maxDuration = 60

export async function POST(request: Request) {
  return handleAiGenerateRequest(request)
}
