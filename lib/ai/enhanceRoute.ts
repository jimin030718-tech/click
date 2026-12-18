// "상업 사진처럼 보정" API 조립 (B 담당) — 실제 DB·fal·Blob 을 연결합니다. ⚠️ 서버 코드(app/api/)에서만 import 하세요.
import { put } from "@vercel/blob"
import { isDbConfigured } from "@/lib/db"
import { checkAiQuota, recordAiUsage } from "@/lib/db/aiUsage"
import { downloadFalResult } from "@/lib/ai/downloadFalResult"
import { createEnhanceRequestHandler } from "@/lib/ai/enhanceRequestHandler"
import { isFalConfigured, runFalImageEdit } from "@/lib/ai/fal"

export const handleAiEnhanceRequest = createEnhanceRequestHandler({
  checkAiQuota,
  isDbConfigured,
  isFalConfigured,
  runFalImageEdit,
  downloadResult: downloadFalResult,
  async saveResult({ bytes, contentType, extension }) {
    const blob = await put(`ai/enhance.${extension}`, bytes, {
      access: "public",
      addRandomSuffix: true,
      contentType,
    })
    return { pathname: blob.pathname, url: blob.url }
  },
  recordAiUsage,
  waitForPractice: () => new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 1500)),
})
