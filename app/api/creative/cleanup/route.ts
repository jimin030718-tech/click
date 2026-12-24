// 보관 기간이 지난 AI 포스터 정리  GET /api/creative/cleanup  (무료)
// 운영에서만, Vercel Cron 이 하루 1번 부릅니다(vercel.json, 한국 시간 새벽 4시대).
// Vercel 이 CRON_SECRET 을 Authorization 헤더에 넣어 보냅니다. 값이 다르면 아무것도 하지 않습니다.
import { creativeService, toResponse } from "@/lib/ai/creative/service"

export const maxDuration = 60

export async function GET(request: Request) {
  return toResponse(await creativeService.cleanup(request))
}
