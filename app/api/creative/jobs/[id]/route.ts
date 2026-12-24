// AI 포스터 작업 1개의 상태  GET /api/creative/jobs/작업번호
// 주인이 아니면 없는 작업과 똑같이 404 입니다. 기능 스위치가 꺼져 있어도 404 입니다.
import { creativeService, toResponse } from "@/lib/ai/creative/service"

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return toResponse(await creativeService.job(request, (await params).id))
}
