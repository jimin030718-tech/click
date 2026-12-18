import type { AiQuota } from "../db/aiUsage"
import { AiRequestError, isTrustedAiOrigin, readAiJson } from "./aiRequest"
import type { AiPhotoFeature } from "./config"
import { FalResultDownloadError, type downloadFalResult } from "./downloadFalResult"

const FAIL_MESSAGE = "사진 손질에 실패했어요. 잠시 후 다시 시도해 주세요."
const MAX_IMAGE_URL_LENGTH = 2048
const PHOTO_BODY_MAX_BYTES = 16 * 1024

type PhotoResult = Awaited<ReturnType<typeof downloadFalResult>>

type PhotoRequestServices = {
  checkAiQuota: (feature: AiPhotoFeature) => Promise<AiQuota>
  isDbConfigured: () => boolean
  isFalConfigured: () => boolean
  runFalPhotoTool: (feature: AiPhotoFeature, imageUrl: string) => Promise<string>
  downloadResult: typeof downloadFalResult
  saveResult: (feature: AiPhotoFeature, result: PhotoResult) => Promise<string>
  recordAiUsage: (userId: string, feature: AiPhotoFeature) => Promise<void>
  waitForPractice: () => Promise<void>
}

// 우리가 Blob 에 올리는 폴더: 사진(photos/)·로고(logos/)는 /api/upload, AI 결과(ai/)는 AI 서버가 저장
const OUR_BLOB_FOLDERS = ["/photos/", "/logos/", "/ai/"]

/** Legacy URL check. Project store and object ownership require C's asset records. */
export function isPublicBlobUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_IMAGE_URL_LENGTH || /[\s\\]/.test(value)) return false
  const url = URL.parse(value)
  return Boolean(url && url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash &&
    url.hostname.endsWith(".public.blob.vercel-storage.com") &&
    OUR_BLOB_FOLDERS.some((folder) => url.pathname.startsWith(folder)) && !url.pathname.includes(".."))
}

export function createPhotoRequestHandler(
  services: PhotoRequestServices,
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  return async function handleAiPhotoRequest(request: Request, feature: AiPhotoFeature) {
    if (!isTrustedAiOrigin(request, env)) {
      return Response.json({ error: "허용되지 않은 요청 출처예요." }, { status: 403 })
    }

    let body: Record<string, unknown>
    try {
      body = await readAiJson(request, PHOTO_BODY_MAX_BYTES)
    } catch (error) {
      if (error instanceof AiRequestError) return Response.json({ error: error.message }, { status: error.status })
      return Response.json({ error: FAIL_MESSAGE }, { status: 500 })
    }
    if (Object.keys(body).some((key) => key !== "imageUrl")) {
      return Response.json({ error: "지원하지 않는 요청 항목이 있어요." }, { status: 400 })
    }
    const { imageUrl } = body
    if (!isPublicBlobUrl(imageUrl)) {
      return Response.json({ error: "사진을 먼저 올려 주세요. 올린 사진만 손질할 수 있어요." }, { status: 400 })
    }

    let quota: AiQuota
    try {
      quota = await services.checkAiQuota(feature)
    } catch {
      console.error("AI photo request unavailable", { feature, stage: "quota_check" })
      return Response.json({ error: FAIL_MESSAGE }, { status: 503 })
    }
    if (!quota.ok) return Response.json({ error: quota.message }, { status: quota.status })

    if (!services.isFalConfigured()) {
      await services.waitForPractice()
      return Response.json({ url: imageUrl, mock: true, remaining: quota.remaining })
    }
    if (!services.isDbConfigured()) {
      console.error("AI photo request unavailable", { feature, stage: "quota_configuration" })
      return Response.json({ error: FAIL_MESSAGE }, { status: 503 })
    }

    let stage = "provider"
    try {
      const falUrl = await services.runFalPhotoTool(feature, imageUrl)
      stage = "download"
      const result = await services.downloadResult(falUrl)
      stage = "storage"
      const url = await services.saveResult(feature, result)
      stage = "usage_record"
      await services.recordAiUsage(quota.userId, feature)
      return Response.json({ url, mock: false, remaining: quota.remaining - 1 })
    } catch (error) {
      const code = error instanceof FalResultDownloadError ? error.code : "FAILED"
      console.error("AI photo request failed", { feature, stage, code })
      return Response.json({ error: FAIL_MESSAGE }, { status: 500 })
    }
  }
}
