// 예시 사진 만들기 API 조립 (B 담당) — ⚠️ 서버 코드(app/api/)에서만 import 하세요.
//
// 순서: 출처 확인 → 요청 읽기 → 로그인·오늘 남은 횟수(checkAiQuota) →
//       제영님 생성 계약(generateImage: 요청 검사 → 프롬프트 조립 → 예약 → fal → 결과 저장 → 정산)
//
// - ai_usage 표에는 "예약"이 없어서, 예약 = 방금 확인한 남은 횟수, 정산 = 성공(또는 결과를 알 수 없을 때)만 기록으로 대신합니다.
//   (DB 구조를 바꾸지 않기 위한 선택. 동시에 여러 장을 만들면 하루 한도를 1~2회 넘을 수 있어요)
// - 로그에는 금액(usage.cost)과 단계만 남깁니다. 프롬프트 원문·사진 주소는 남기지 않아요.
// - FAL_KEY 가 없으면 연습 모드: 돈을 쓰지 않고 회색 예시 그림을 돌려주고, 횟수도 차감하지 않아요.
import { randomUUID } from "node:crypto"
import { put } from "@vercel/blob"
import { isDbConfigured } from "@/lib/db"
import { checkAiQuota, recordAiUsage } from "@/lib/db/aiUsage"
import { AiRequestError, isTrustedAiOrigin, readAiJson } from "@/lib/ai/aiRequest"
import { downloadFalResult, FalResultDownloadError } from "@/lib/ai/downloadFalResult"
import { isFalConfigured, runFalTextToImage } from "@/lib/ai/fal"
import { generateImage, type ImageGenerationResponse, type ImageGenerationServices } from "@/lib/ai/imageGeneration"
import { slotAspectRatio } from "@/lib/ai/slotAspectRatio"

const FAIL_MESSAGE = "예시 사진을 만들지 못했어요. 잠시 후 다시 시도해 주세요."
const BODY_MAX_BYTES = 8 * 1024
// 화면에서 보내도 되는 값 (그 밖의 값은 generateImage 가 거절합니다)
const CLIENT_FIELDS = new Set(["templateId", "imageSlotIndex", "imageDescription", "moodId", "paletteIndex"])

// 제영님 프롬프트(buildImagePrompt)의 제약에 한 번 더 덧붙이는 문장
const EXTRA_CONSTRAINTS =
  "Absolutely no visible text, letters, numbers, signage, labels, logos, or watermarks anywhere in the image. " +
  "Show only the items the user described; do not add other ingredients, items, or garnish, and do not change or invent quantities."

// 연습 모드 회색 예시 그림 (비율에 맞춘 SVG). data: 주소라서 저장·로그가 필요 없어요.
function practiceImage(aspectRatio: string) {
  const [w, h] = aspectRatio.split(":").map(Number)
  const width = 800
  const height = Math.round((width * h) / w)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<rect width="100%" height="100%" fill="#c9c9c9"/>` +
    `<rect x="24" y="24" width="${width - 48}" height="${height - 48}" fill="none" stroke="#a5a5a5" stroke-width="4" stroke-dasharray="16 12"/>` +
    `<text x="50%" y="50%" fill="#6b6b6b" font-family="sans-serif" font-size="44" font-weight="700" text-anchor="middle" dominant-baseline="middle">AI 예시 사진 (연습)</text>` +
    `</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const waitForPractice = () => new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 1500))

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
        return Response.json({ error: "사진 설명을 다시 확인해 주세요." }, { status: 400 })
      case "LIMIT_REACHED":
        return Response.json({ error: "오늘 만들 수 있는 횟수를 모두 썼어요. 내일 다시 이용해 주세요.", remaining }, { status: 429 })
      case "UNAVAILABLE":
        return Response.json({ error: FAIL_MESSAGE, remaining }, { status: 503 })
      default:
        return Response.json({ error: FAIL_MESSAGE, remaining }, { status: 500 })
    }
  }
  // pending: 결과를 확인하지 못함 (정산 실패 등)
  return Response.json({ error: FAIL_MESSAGE, remaining }, { status: 500 })
}

export async function handleAiGenerateRequest(request: Request) {
  if (!isTrustedAiOrigin(request)) {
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
  const templateId = typeof body.templateId === "string" ? body.templateId : ""
  const slotIndex = typeof body.imageSlotIndex === "number" ? body.imageSlotIndex : 0
  const aspectRatio = slotAspectRatio(templateId, slotIndex)
  if (!aspectRatio) return Response.json({ error: "사진 칸을 찾을 수 없어요." }, { status: 400 })

  // 로그인 + 오늘 남은 횟수 (userId 는 요청 내용이 아니라 로그인 정보에서만 가져옵니다)
  let quota: Awaited<ReturnType<typeof checkAiQuota>>
  try {
    quota = await checkAiQuota("generate")
  } catch {
    console.error("AI generate unavailable", { stage: "quota_check" })
    return Response.json({ error: FAIL_MESSAGE }, { status: 503 })
  }
  if (!quota.ok) return Response.json({ error: quota.message }, { status: quota.status })

  const practice = !isFalConfigured()
  if (!practice && !isDbConfigured()) {
    console.error("AI generate unavailable", { stage: "quota_configuration" })
    return Response.json({ error: FAIL_MESSAGE }, { status: 503 })
  }
  const { userId, remaining } = quota

  const services: ImageGenerationServices = {
    // 직접 찍은 사진·분석 결과를 쓰지 않는 "설명으로 만들기"만 받으므로 찾을 일이 없어요.
    resolveOwnedImage: async () => null,
    resolveAnalysis: async () => null,
    usage: {
      async reserve() {
        if (remaining <= 0) return { status: "limit", remaining: 0 }
        return { status: "reserved", reservationId: randomUUID(), remaining }
      },
      async settle({ charge, response }) {
        // 연습 모드는 기록하지 않아요. 결과를 알 수 없을 때(시간 초과 등)도 돈이 들었을 수 있어서 기록합니다.
        if (practice || charge === "not-billable") return response
        await recordAiUsage(userId, "generate", templateId)
        return response.status === "succeeded" ? { ...response, remaining: Math.max(0, remaining - 1) } : response
      },
    },
    adapter: {
      async generate({ prompt }) {
        if (practice) {
          await waitForPractice()
          return { status: "complete", providerRequestId: "practice", imageUrl: practiceImage(aspectRatio) }
        }
        const result = await runFalTextToImage(`${prompt}\n${EXTRA_CONSTRAINTS}`, aspectRatio)
        // 금액·결과 상태만 남겨요. (프롬프트·사진 주소는 남기지 않음)
        console.info("AI generate result", {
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
    async storeResult({ imageUrl }) {
      if (practice) return { assetId: "practice", url: imageUrl }
      try {
        const { bytes, contentType, extension } = await downloadFalResult(imageUrl)
        const blob = await put(`ai/generate.${extension}`, bytes, {
          access: "public",
          addRandomSuffix: true,
          contentType,
        })
        return { assetId: blob.pathname, url: blob.url }
      } catch (error) {
        const code = error instanceof FalResultDownloadError ? error.code : "FAILED"
        console.error("AI generate failed", { stage: "storage", code })
        throw error
      }
    },
  }

  const result = await generateImage(
    { userId, requestId: randomUUID() },
    { ...body, purpose: "from-description" },
    services,
  )
  if (result.status === "failed" && result.errorCode !== "LIMIT_REACHED") {
    console.error("AI generate failed", { stage: "generate", code: result.errorCode })
  }
  return toHttpResponse(result, practice)
}
