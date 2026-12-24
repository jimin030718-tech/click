// 포스터 1개의 편집 자료  /api/creative/projects/포스터번호
// GET 나눈 조각, 마지막 편집 상태, 만들어 둔 글자    PUT 편집 상태 저장    DELETE 포스터 지우기 (모두 무료)
import { creativeService, toResponse } from "@/lib/ai/creative/service"

export const maxDuration = 60

type Context = { params: Promise<{ id: string }> }

export async function GET(request: Request, { params }: Context) {
  return toResponse(await creativeService.project(request, (await params).id))
}

export async function PUT(request: Request, { params }: Context) {
  return toResponse(await creativeService.save(request, (await params).id))
}

export async function DELETE(request: Request, { params }: Context) {
  return toResponse(await creativeService.remove(request, (await params).id))
}
