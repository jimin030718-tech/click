// 글자 수정 전 무료 검사  POST /api/creative/check
// 보내는 값(JSON): { parentId, part: "price" | "title", value, scene }
// 받는 값: { check } — 바뀔 글자, 글자를 숨긴 자리, 상자를 넓혔을 때의 미리보기
import { creativeService, toResponse } from "@/lib/ai/creative/service"

export const maxDuration = 60

export async function POST(request: Request) {
  return toResponse(await creativeService.check(request))
}
