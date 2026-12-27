// AI 포스터 생성 접수  POST /api/creative/jobs  (⚠️ 유료: 기획 1회 + 이미지 1회)
// 보내는 값(FormData): key(요청 번호), memo, copy, photo, logo, consent=yes
// 분리와 글자 수정은 JSON 으로 보냅니다(⚠️ 유료: 이미지 1회).
//   { kind: "split", parentId, consent }
//   { kind: "text", key, parentId, part, value, scene, fit, agreed, ghostConfirmed, consent }
//   { kind: "change", key, parentId, edited, request, consent }  말로 고치기(⚠️ 유료: 자리 정하기 1회 + 이미지 1회)
// 받는 값: { created, job }  — 그림을 기다리지 않고 작업 번호를 바로 돌려줍니다.
// 스위치, 출처, 로그인, 허용 계정, 횟수, 예산을 모두 통과해야 접수합니다.
import { creativeService, toResponse } from "@/lib/ai/creative/service"

// 기획(최대 60초)과 접수(최대 60초), 그 앞의 무료 준비까지만 기다립니다.
export const maxDuration = 180

export async function POST(request: Request) {
  const json = request.headers.get("content-type")?.startsWith("application/json")
  return toResponse(await (json ? creativeService.edit(request) : creativeService.create(request)))
}
