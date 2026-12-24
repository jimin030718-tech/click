// AI 포스터를 지금 쓸 수 있는지, 오늘 남은 횟수, 진행 중인 작업  GET /api/creative/status
// 기능 스위치가 꺼져 있으면 404 입니다.
import { creativeService, toResponse } from "@/lib/ai/creative/service"

export async function GET(request: Request) {
  return toResponse(await creativeService.status(request))
}
