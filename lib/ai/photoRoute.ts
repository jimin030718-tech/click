// Shared composition for the remove-bg (logo background removal) route handler.
import { put } from "@vercel/blob"
import { isDbConfigured } from "@/lib/db"
import { checkAiQuota, recordAiUsage } from "@/lib/db/aiUsage"
import { downloadFalResult } from "@/lib/ai/downloadFalResult"
import { isFalConfigured, runFalPhotoTool } from "@/lib/ai/fal"
import { createPhotoRequestHandler } from "@/lib/ai/photoRequestHandler"

export const handleAiPhotoRequest = createPhotoRequestHandler({
  checkAiQuota,
  isDbConfigured,
  isFalConfigured,
  runFalPhotoTool,
  downloadResult: downloadFalResult,
  async saveResult(feature, { bytes, contentType, extension }) {
    const blob = await put(`ai/${feature}.${extension}`, bytes, {
      access: "public",
      addRandomSuffix: true,
      contentType,
    })
    return blob.url
  },
  recordAiUsage,
  waitForPractice: () => new Promise((resolve) => setTimeout(resolve, 1000 + Math.random() * 1000)),
})
