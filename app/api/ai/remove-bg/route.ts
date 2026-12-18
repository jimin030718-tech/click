// 로고 배경 지우기(누끼) API (B 담당)  POST /api/ai/remove-bg
// 보내는 값: { imageUrl: 우리 Blob 로고(또는 사진) 주소. photos/·logos/·ai/ 폴더만 }
// 받는 값:   { url: 배경이 투명한 PNG 주소, mock: 연습 모드인지, remaining: 오늘 남은 횟수 }
// 실패하면:  { error: 사장님께 보여줄 안내 문구 } + 상태 코드(400/401/429/500)
import { handleAiPhotoRequest } from "@/lib/ai/photoRoute"

export const maxDuration = 60

export async function POST(request: Request) {
  return handleAiPhotoRequest(request, "remove-bg")
}
