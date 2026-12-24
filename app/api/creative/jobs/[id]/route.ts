// AI 포스터 작업 1개의 상태  GET /api/creative/jobs/작업번호
// 그림이 완성됐으면 이때 받아서 저장하고 비용을 정산합니다. 여러 번 물어도 비용은 들지 않습니다.
// 주인이 아니면 없는 작업과 똑같이 404 입니다. 기능 스위치가 꺼져 있어도 404 입니다.
import { creativeService, toResponse } from "@/lib/ai/creative/service"

// 마무리를 다른 요청이 이어받는 시간(3분)보다 짧아야 합니다.
export const maxDuration = 150

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return toResponse(await creativeService.job(request, (await params).id))
}
