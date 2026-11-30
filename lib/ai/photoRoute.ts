// AI 사진 손질 API 공통 처리 (B 담당) — ⚠️ 서버 코드(app/api/)에서만 import 하세요.
// app/api/ai/remove-bg, app/api/ai/upscale 가 같은 순서로 동작해서 여기 한 곳에 모았어요.
//
// 순서 (lib/db/aiUsage.ts 맨 위 사용 예시와 같음)
// ① 로그인·남은 횟수 확인 → ② 사진 주소 확인(우리 Blob 만) → ③ fal 호출
// → ④ 결과를 우리 Blob ai/ 폴더에 다시 저장 → ⑤ 성공했을 때만 사용 기록 → ⑥ 결과 돌려주기
//
// 연습 모드: FAL_KEY 가 없으면 fal 을 부르지 않고 받은 사진을 그대로 돌려줘요. (횟수도 안 깎음)
import { put } from "@vercel/blob"
import { checkAiQuota, recordAiUsage } from "@/lib/db/aiUsage"
import { type AiPhotoFeature } from "@/lib/ai/config"
import { isFalConfigured, runFalPhotoTool } from "@/lib/ai/fal"

const FAIL_MESSAGE = "사진 손질에 실패했어요. 잠시 후 다시 시도해 주세요."

/** 우리 Vercel Blob 에 올라간 사진 주소인지 (남의 사진에 우리 크레딧이 쓰이지 않게) */
function isOurBlobUrl(value: unknown): value is string {
  if (typeof value !== "string") return false
  try {
    const url = new URL(value)
    return url.protocol === "https:" && url.hostname.endsWith(".public.blob.vercel-storage.com")
  } catch {
    return false
  }
}

export async function handleAiPhotoRequest(request: Request, feature: AiPhotoFeature) {
  // ① 로그인 + 오늘 남은 횟수
  const quota = await checkAiQuota(feature)
  if (!quota.ok) return Response.json({ error: quota.message }, { status: quota.status })

  // ② 사진 주소 확인
  let imageUrl: unknown
  try {
    imageUrl = ((await request.json()) as { imageUrl?: unknown })?.imageUrl
  } catch {
    imageUrl = undefined
  }
  if (!isOurBlobUrl(imageUrl)) {
    return Response.json(
      { error: "사진을 먼저 올려 주세요. 올린 사진만 손질할 수 있어요." },
      { status: 400 },
    )
  }

  // 연습 모드 (FAL_KEY 없음)
  if (!isFalConfigured()) {
    console.log("[AI 연습 모드] FAL_KEY 없음")
    await new Promise((resolve) => setTimeout(resolve, 1000 + Math.random() * 1000))
    return Response.json({ url: imageUrl, mock: true, remaining: quota.remaining })
  }

  try {
    // ③ fal 호출
    const falUrl = await runFalPhotoTool(feature, imageUrl)

    // ④ 결과를 우리 Blob 에 다시 저장 (내보내기 때 외부 이미지 CORS 문제 방지)
    const response = await fetch(falUrl)
    if (!response.ok) throw new Error(`fal 결과 이미지 받기 실패 (${response.status})`)
    const contentType = response.headers.get("content-type") ?? "image/png"
    const extension = contentType.includes("jpeg") ? "jpg" : contentType.includes("webp") ? "webp" : "png"
    const blob = await put(`ai/${feature}.${extension}`, await response.arrayBuffer(), {
      access: "public",
      addRandomSuffix: true,
      contentType,
    })

    // ⑤ 성공했을 때만 사용 기록
    await recordAiUsage(quota.userId, feature)

    // ⑥ 결과
    return Response.json({ url: blob.url, mock: false, remaining: quota.remaining - 1 })
  } catch (error) {
    console.error(`AI 사진 손질 실패 (${feature})`, error)
    return Response.json({ error: FAIL_MESSAGE }, { status: 500 })
  }
}
