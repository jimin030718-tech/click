// fal 호출 함수 (B 담당) — ⚠️ 서버 코드(app/api/)에서만 import 하세요.
// FAL_KEY 는 .env.local 에만 넣고, "use client" 파일에서는 절대 쓰지 않아요.
import { createFalClient } from "@fal-ai/client"
import { AI_PHOTO_MODELS, type AiPhotoFeature } from "@/lib/ai/config"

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
