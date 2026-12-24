// AI 포스터 생성 접수  POST /api/creative/jobs  (⚠️ 유료: 기획 1회 + 이미지 1회)
// 보내는 값(FormData): key(요청 번호), memo, copy, photo, logo, consent=yes
// 받는 값: { created, job }  — 그림을 기다리지 않고 작업 번호를 바로 돌려줍니다.
// 스위치, 출처, 로그인, 허용 계정, 횟수, 예산을 모두 통과해야 접수합니다.
import { creativeService, toResponse } from "@/lib/ai/creative/service"

// 기획(최대 60초)과 접수(최대 30초)까지만 기다립니다.
export const maxDuration = 120

export async function POST(request: Request) {
  return toResponse(await creativeService.create(request))
}
