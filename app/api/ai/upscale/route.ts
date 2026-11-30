// 사진 화질 올리기 API (B 담당)  POST /api/ai/upscale
// 보내는 값: { imageUrl: 우리 Blob 사진 주소 }
// 받는 값:   { url: 선명하고 커진 사진 주소, mock: 연습 모드인지, remaining: 오늘 남은 횟수 }
// 실패하면:  { error: 사장님께 보여줄 안내 문구 } + 상태 코드(400/401/429/500)
import { handleAiPhotoRequest } from "@/lib/ai/photoRoute"

export const maxDuration = 60

export async function POST(request: Request) {
  return handleAiPhotoRequest(request, "upscale")
}
