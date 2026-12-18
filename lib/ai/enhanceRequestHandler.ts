// "상업 사진처럼 보정" API 처리 (B 담당) — ⚠️ 서버 코드에서만 import 하세요.
//
// 순서: 출처 확인 → 요청 읽기 → 사진 주소·칸 확인 → 로그인·오늘 남은 횟수(checkAiQuota("enhance")) →
//       제영님 생성 계약(generateImage: 요청 검사 → 프롬프트 조립 → 예약 → fal → 결과 저장 → 정산)
//
// - 카페·식당(subjectKind "food")은 경민님 보정 원문(purpose "reference-food"),
//   그 밖의 가게는 현진님 원문(purpose "reference-product")으로 프롬프트를 만듭니다.
// - 예약 = 방금 확인한 남은 횟수, 정산 = 성공(또는 결과를 알 수 없을 때)만 기록. (사진 만들기와 같은 방식, DB 구조 그대로)
// - 로그에는 금액(usage.cost)과 단계만 남깁니다. 프롬프트 원문·사진 주소는 남기지 않아요.
// - FAL_KEY 가 없으면 연습 모드: 돈을 쓰지 않고 원래 사진 주소를 그대로 돌려주고, 횟수도 차감하지 않아요.
import { createHash, randomUUID } from "node:crypto"
import type { AiQuota } from "../db/aiUsage"
import { AiRequestError, isTrustedAiOrigin, readAiJson } from "./aiRequest"
import type { AiGenerateAspectRatio } from "./config"
import { FalResultDownloadError, type downloadFalResult } from "./downloadFalResult"
import type { FalTextToImageResult } from "./fal"
import { generateImage, type ImageGenerationResponse, type ImageGenerationServices } from "./imageGeneration"
import { isPublicBlobUrl } from "./photoRequestHandler"
import { slotAspectRatio } from "./slotAspectRatio"

const FAIL_MESSAGE = "사진 보정에 실패했어요. 잠시 후 다시 시도해 주세요."
const BODY_MAX_BYTES = 8 * 1024
// 화면에서 보내도 되는 값
const CLIENT_FIELDS = new Set(["imageUrl", "templateId", "imageSlotIndex", "moodId", "paletteIndex", "subjectKind"])
// generateImage 가 사장님 사진을 찾을 때 쓰는 이름 (사진 주소 자체는 아래 resolveOwnedImage 가 서버에서 넘겨요)
const SOURCE_ASSET_ID = "uploaded-photo"

// 진짜 상품 보호: 제영님 프롬프트(buildImagePrompt) 뒤에 한 번 더 덧붙이는 문장
// (사진 만들기와 달리 "라벨 금지"가 아니라 "원래 라벨은 그대로"예요)
export const ENHANCE_CONSTRAINTS =
  "Do not add any new text, letters, numbers, signage, logos, or watermarks. " +
  "Keep the subject's existing labels and printed marks exactly as they are, and keep its ingredients, quantity, shape, and colors unchanged. " +
  "Do not add new ingredients, toppings, garnish, or decorations."

type DownloadedResult = Awaited<ReturnType<typeof downloadFalResult>>

export type EnhanceRequestServices = {
  checkAiQuota: (feature: "enhance") => Promise<AiQuota>
  isDbConfigured: () => boolean
  isFalConfigured: () => boolean
  runFalImageEdit: (prompt: string, imageUrl: string, aspectRatio: AiGenerateAspectRatio) => Promise<FalTextToImageResult>
  downloadResult: typeof downloadFalResult
  /** 결과를 우리 Blob(ai/ 폴더)에 저장하고 주소를 돌려줘요. */
  saveResult: (result: DownloadedResult) => Promise<{ pathname: string; url: string }>
  recordAiUsage: (userId: string, feature: "enhance", detail?: string) => Promise<void>
  waitForPractice: () => Promise<void>
}

// generateImage 결과 → 화면에 돌려줄 값
function toHttpResponse(result: ImageGenerationResponse, mock: boolean) {
  if (result.status === "succeeded") {
    return Response.json({ url: result.url, mock, remaining: result.remaining })
  }
  const remaining = "remaining" in result ? result.remaining : undefined
  if (result.status === "failed") {
    switch (result.errorCode) {
      case "UNAUTHORIZED":
        return Response.json({ error: "로그인이 필요해요." }, { status: 401 })
      case "INVALID_REQUEST":
        return Response.json({ error: "보정할 사진 정보를 확인하지 못했어요." }, { status: 400 })
      case "LIMIT_REACHED":
        return Response.json({ error: "오늘 보정할 수 있는 횟수를 모두 썼어요. 내일 다시 이용해 주세요.", remaining }, { status: 429 })
      case "UNAVAILABLE":
        return Response.json({ error: FAIL_MESSAGE, remaining }, { status: 503 })
      default:
        return Response.json({ error: FAIL_MESSAGE, remaining }, { status: 500 })
    }
  }
  return Response.json({ error: FAIL_MESSAGE, remaining }, { status: 500 })
}

export function createEnhanceRequestHandler(
  services: EnhanceRequestServices,
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  return async function handleAiEnhanceRequest(request: Request) {
    if (!isTrustedAiOrigin(request, env)) {
      return Response.json({ error: "허용되지 않은 요청 출처예요." }, { status: 403 })
    }

    let body: Record<string, unknown>
    try {
      body = await readAiJson(request, BODY_MAX_BYTES)
    } catch (error) {
      if (error instanceof AiRequestError) return Response.json({ error: error.message }, { status: error.status })
      return Response.json({ error: FAIL_MESSAGE }, { status: 500 })
    }
    if (Object.keys(body).some((key) => !CLIENT_FIELDS.has(key))) {
      return Response.json({ error: "지원하지 않는 요청 항목이 있어요." }, { status: 400 })
    }
    const { imageUrl, subjectKind, ...rest } = body
    if (!isPublicBlobUrl(imageUrl)) {
      return Response.json({ error: "사진을 먼저 올려 주세요. 올린 사진만 보정할 수 있어요." }, { status: 400 })
    }
    if (subjectKind !== undefined && subjectKind !== "food" && subjectKind !== "product") {
      return Response.json({ error: "보정할 사진 정보를 확인하지 못했어요." }, { status: 400 })
    }
    const templateId = typeof rest.templateId === "string" ? rest.templateId : ""
    const slotIndex = typeof rest.imageSlotIndex === "number" ? rest.imageSlotIndex : 0
    const aspectRatio = slotAspectRatio(templateId, slotIndex)
    if (!aspectRatio) return Response.json({ error: "사진 칸을 찾을 수 없어요." }, { status: 400 })

    // 로그인 + 오늘 남은 횟수 (userId 는 요청 내용이 아니라 로그인 정보에서만 가져옵니다)
    let quota: AiQuota
    try {
      quota = await services.checkAiQuota("enhance")
    } catch {
      console.error("AI enhance unavailable", { stage: "quota_check" })
      return Response.json({ error: FAIL_MESSAGE }, { status: 503 })
    }
    if (!quota.ok) return Response.json({ error: quota.message }, { status: quota.status })

    const practice = !services.isFalConfigured()
    if (!practice && !services.isDbConfigured()) {
      console.error("AI enhance unavailable", { stage: "quota_configuration" })
      return Response.json({ error: FAIL_MESSAGE }, { status: 503 })
    }
    const { userId, remaining } = quota

    const generationServices: ImageGenerationServices = {
      // 사장님이 올린 사진: 주소는 위에서 우리 Blob 폴더인지 확인했어요.
      resolveOwnedImage: async ({ assetId, role }) =>
        assetId === SOURCE_ASSET_ID && role === "product"
          ? {
              id: assetId,
              userId,
              role,
              versionId: createHash("sha256").update(imageUrl).digest("hex").slice(0, 32),
              url: imageUrl,
            }
          : null,
      resolveAnalysis: async () => null,
      usage: {
        async reserve() {
          if (remaining <= 0) return { status: "limit", remaining: 0 }
          return { status: "reserved", reservationId: randomUUID(), remaining }
        },
        async settle({ charge, response }) {
          // 연습 모드는 기록하지 않아요. 결과를 알 수 없을 때(시간 초과 등)도 돈이 들었을 수 있어서 기록합니다.
          if (practice || charge === "not-billable") return response
          await services.recordAiUsage(userId, "enhance", templateId)
          return response.status === "succeeded" ? { ...response, remaining: Math.max(0, remaining - 1) } : response
        },
      },
      adapter: {
        async generate({ prompt, productImage }) {
          if (!productImage) return { status: "failed", charge: "not-billable" }
          if (practice) {
            await services.waitForPractice()
            return { status: "complete", providerRequestId: "practice", imageUrl: productImage.url }
          }
          const result = await services.runFalImageEdit(`${prompt}\n${ENHANCE_CONSTRAINTS}`, productImage.url, aspectRatio)
          // 금액·결과 상태만 남겨요. (프롬프트·사진 주소는 남기지 않음)
          console.info("AI enhance result", {
            status: result.status,
            costUsd: result.status === "complete" ? result.costUsd : undefined,
            aspectRatio,
          })
          if (result.status === "complete") {
            return { status: "complete", providerRequestId: result.providerRequestId, imageUrl: result.imageUrl }
          }
          return result
        },
      },
      async storeResult({ imageUrl: resultUrl }) {
        if (practice) return { assetId: "practice", url: resultUrl }
        try {
          const saved = await services.saveResult(await services.downloadResult(resultUrl))
          return { assetId: saved.pathname, url: saved.url }
        } catch (error) {
          const code = error instanceof FalResultDownloadError ? error.code : "FAILED"
          console.error("AI enhance failed", { stage: "storage", code })
          throw error
        }
      },
    }

    const result = await generateImage(
      { userId, requestId: randomUUID() },
      {
        ...rest,
        purpose: subjectKind === "food" ? "reference-food" : "reference-product",
        ...(subjectKind ? { subjectKind } : {}),
        productAssetId: SOURCE_ASSET_ID,
      },
      generationServices,
    )
    if (result.status === "failed" && result.errorCode !== "LIMIT_REACHED") {
      console.error("AI enhance failed", { stage: "generate", code: result.errorCode })
    }
    return toHttpResponse(result, practice)
  }
}
