// fal 호출 함수 (B 담당) — ⚠️ 서버 코드(app/api/)에서만 import 하세요.
// FAL_KEY 는 .env.local 에만 넣고, "use client" 파일에서는 절대 쓰지 않아요.
import { ApiError, createFalClient } from "@fal-ai/client"
import {
  AI_ENHANCE_MODEL, AI_GENERATE_MODEL, AI_PHOTO_MODELS, type AiGenerateAspectRatio, type AiPhotoFeature,
} from "@/lib/ai/config"

/** FAL_KEY 가 있는지 (없으면 연습 모드) */
export function isFalConfigured() {
  return Boolean(process.env.FAL_KEY)
}

/** fal 로 사진을 손질하고, fal 이 준 결과 이미지 주소를 돌려줘요. */
export async function runFalPhotoTool(feature: AiPhotoFeature, imageUrl: string): Promise<string> {
  const credentials = process.env.FAL_KEY
  if (!credentials) throw new Error("FAL_KEY 가 없어요.")

  const fal = createFalClient({ credentials })
  const { model, input } = AI_PHOTO_MODELS[feature]

  const result = await fal.subscribe(model, {
    input: { ...input, image_url: imageUrl },
  })

  const data = result.data as { image?: { url?: string } } | undefined
  const url = data?.image?.url
  if (!url) throw new Error(`fal 결과에 이미지가 없어요. (${model})`)
  return url
}

// 사진 만들기 결과: 완료 / 확실히 실패(돈 안 듦) / 알 수 없음(시간 초과 등 → 돈이 들었을 수 있음)
export type FalTextToImageResult =
  | { status: "complete"; providerRequestId: string; imageUrl: string; costUsd?: number }
  | { status: "failed"; charge: "not-billable"; providerRequestId?: string }
  | { status: "unknown"; providerRequestId?: string }

// 서버 함수는 60초 안에 끝나야 해서(app/api/ai/generate 의 maxDuration), 결과 받기·저장할 시간을 남기고 기다립니다.
const GENERATE_TIMEOUT_MS = 45_000

// "상업 사진처럼 보정"은 2K 라서 조금 더 기다립니다. (app/api/ai/enhance 의 maxDuration 90 안에서 결과 받기·저장 시간을 남김)
const ENHANCE_TIMEOUT_MS = 60_000

/** 글자 설명(prompt)으로 사진 1장을 만들고, fal 이 준 결과 주소를 돌려줘요. */
export async function runFalTextToImage(
  prompt: string,
  aspectRatio: AiGenerateAspectRatio,
): Promise<FalTextToImageResult> {
  const { model, input } = AI_GENERATE_MODEL
  return runFalImageModel(model, { ...input, prompt, aspect_ratio: aspectRatio }, GENERATE_TIMEOUT_MS)
}

/** 사장님 사진 1장(imageUrl)을 prompt 대로 고쳐서, fal 이 준 결과 주소를 돌려줘요. (상업 사진처럼 보정) */
export async function runFalImageEdit(
  prompt: string,
  imageUrl: string,
  aspectRatio: AiGenerateAspectRatio,
): Promise<FalTextToImageResult> {
  const { model, input } = AI_ENHANCE_MODEL
  return runFalImageModel(model, { ...input, prompt, image_urls: [imageUrl], aspect_ratio: aspectRatio }, ENHANCE_TIMEOUT_MS)
}

// nano-banana-3 두 모델(만들기·고치기)이 같이 쓰는 호출. 결과 모양이 같아요: { images: [{ url }], usage: { cost } }
async function runFalImageModel(
  model: string,
  falInput: Record<string, unknown>,
  timeout: number,
): Promise<FalTextToImageResult> {
  const credentials = process.env.FAL_KEY
  if (!credentials) throw new Error("FAL_KEY 가 없어요.")

  const fal = createFalClient({ credentials })
  let providerRequestId: string | undefined
  try {
    const result = await fal.subscribe(model, {
      input: falInput,
      timeout,
      onEnqueue: (requestId) => {
        providerRequestId = requestId
      },
    })
    const data = result.data as { images?: { url?: string }[]; usage?: { cost?: number } } | undefined
    const imageUrl = data?.images?.[0]?.url
    if (!imageUrl) return { status: "unknown", providerRequestId: result.requestId }
    return { status: "complete", providerRequestId: result.requestId, imageUrl, costUsd: data?.usage?.cost }
  } catch (error) {
    // 4xx (입력 오류·안전 기준 거절 등)는 만들기 전에 거절된 것이라 돈이 들지 않아요.
    if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408) {
      return { status: "failed", charge: "not-billable", providerRequestId }
    }
    return { status: "unknown", providerRequestId }
  }
}
