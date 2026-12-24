// 포스터 생성: 기획(Helium) → 검사 → fal 대기열 접수, 그리고 완료된 결과 마무리. ⚠️ 서버 코드에서만 import 하세요.
//
// 유료 호출은 submit 안에서만, 기획 1회와 이미지 1회입니다. 마무리는 몇 번을 다시 해도 비용이 들지 않습니다.
import sharp from "sharp"
import { downloadFalResult, FalResultDownloadError } from "@/lib/ai/downloadFalResult"
import { campaign } from "../campaign.mjs"
import { createFalQueue, FILE_SECONDS, QueueRejected } from "./falQueue"
import { editSteps } from "./edit"
import type { CreativeInput } from "./input"
import { ACTIVE_MS, CLAIM_MS, type Job, type Ledger } from "./ledger"
import { CreativeJobError, type Outcome, type Reason } from "./service"
import type { CreativeStorage } from "./storage"

export type Generator = ReturnType<typeof createGenerator>

// fal 이 결과 이미지를 지우는 시각. 그 뒤에는 다시 받아 볼 이유가 없습니다.
const RESULT_MS = FILE_SECONDS * 1000

const add = (a: number | null | undefined, b: number | null) =>
  typeof a === "number" && typeof b === "number" ? Number((a + b).toFixed(9)) : null

export function createGenerator({
  falKey,
  storage,
  send = fetch,
  download = async (url: string) => (await downloadFalResult(url, { maxBytes: 12_000_000, timeoutMs: 25_000 })).bytes,
  now = Date.now,
}: {
  falKey: string
  storage: CreativeStorage
  send?: typeof fetch
  download?: (url: string) => Promise<Buffer>
  now?: () => number
}) {
  const queue = createFalQueue(falKey, send)
  const edits = editSteps({ queue, storage })

  // 받은 그림을 검사하고 저장합니다. 쓸 수 없는 그림이면 이유를 돌려주고, 저장소 오류는 그대로 던집니다.
  async function storePoster(job: Job, [poster, ...others]: Buffer[]): Promise<Reason | undefined> {
    if (!poster || others.length) return "image"
    const width = poster.readUInt32BE(16)
    const height = poster.readUInt32BE(20)
    if (Math.abs(width / height - 0.75) > 0.025 || width * height > 6_000_000 || height < 1500) return "image"
    const preview = await sharp(poster).resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 86 }).toBuffer()
    // 저장 도중 멈춘 작업을 이어받으면 같은 그림을 다시 쓰므로 덮어써도 됩니다.
    await storage.save(job.project, "poster.png", poster, { replace: true })
    await storage.save(job.project, "preview.webp", preview, { replace: true })
  }

  return {
    submitSplit: edits.submitSplit,
    submitText: edits.submitText,

    submit: (input: CreativeInput) => async (job: Job) => {
      const usage = { llmCalls: 0, imageCalls: 0, layerCalls: 0 } as Parameters<typeof campaign>[0]["usage"]
      let copy = input.copy
      let providerId: string | undefined
      // 기획 비용: 부르지 않았거나 공급자가 거절했으면 0, 응답에 금액이 없으면 모름(null)
      const planUsd = () => {
        if (!usage.llmCalls) return 0
        if (typeof usage.falLlmCostUSD === "number") return usage.falLlmCostUSD
        return usage.http && usage.http >= 400 && usage.http !== 408 && usage.http !== 422 ? 0 : null
      }
      try {
        await campaign({
          config: { fal: falKey, keepRequests: false },
          memo: input.memo,
          copy,
          photo: input.photo,
          logo: input.logo,
          usage,
          send,
          stage: () => {},
          save: () => {}, // 진단 기록에는 메모와 기획 원문이 있어 배포에서는 남기지 않습니다.
          onCopy: (text) => {
            copy = text
          },
          async deliver(request) {
            // 저장소가 고장 났으면 더 비싼 이미지 호출 전에 멈춥니다.
            try {
              await storage.save(job.project, "project.json", JSON.stringify({ version: 1, copy, logo: Boolean(input.logo) }))
            } catch {
              throw new CreativeJobError(planUsd(), "storage")
            }
            try {
              providerId = await queue.submit(request)
            } catch (error) {
              if (error instanceof QueueRejected) throw new CreativeJobError(planUsd(), "provider")
              throw new CreativeJobError(null, "unclear")
            }
          },
        })
      } catch (error) {
        if (error instanceof CreativeJobError) throw error
        const text = error instanceof Error ? error.message : ""
        const planned = usage.falLlmCostUSD !== undefined
        throw new CreativeJobError(planUsd(), !planned ? "provider" : text.includes("직접 지정") ? "copy" : "plan")
      }
      if (!providerId) throw new CreativeJobError(null, "unclear")
      return { providerId, planUsd: planUsd() }
    },

    /**
     * 접수한 작업이 끝났는지 확인하고, 끝났으면 받아서 저장합니다. 새로 저장했으면 true
     * gone: 원본 포스터가 이미 지워짐. 저장하지 않고 비용만 정산합니다.
     */
    async advance(
      job: Job,
      ledger: Ledger,
      userId: string,
      finish: (outcome: Outcome) => Promise<boolean>,
      gone = false,
    ) {
      if (!job.providerId || (job.status !== "submitted" && job.status !== "finalizing")) return false
      if (job.status === "finalizing" && now() - (job.claimedAt ?? 0) * 1000 < CLAIM_MS) return false

      const state = await queue.state(job.providerId)
      if (state === "waiting") {
        if (now() - job.createdAt > ACTIVE_MS) await finish({ status: "unknown", reason: "late" })
        return false
      }
      if (!(await ledger.claim(userId, job.id))) return false

      const result = state === "missing" ? { state } : await queue.result(job.providerId)
      switch (result.state) {
        case "retry":
          return false // 3분 뒤 다시 확인
        case "missing":
          await finish({ status: "unknown", reason: "late" })
          return false
        case "rejected":
          await finish({ status: "failed", costUsd: null, reason: "rejected" })
          return false
        case "not-billed":
          await finish({ status: "failed", costUsd: job.planUsd ?? null, reason: "provider" })
          return false
      }
      const costUsd = add(job.planUsd, result.costUsd)
      const unusable: Reason = job.kind === "generate" ? "image" : job.kind
      const broken = (reason: Reason = unusable) => finish({ status: "failed", costUsd, reason }).then(() => false)
      if (gone) return broken("gone")
      if (!result.urls.length || result.urls.length > 6) return broken()

      let files: Buffer[]
      try {
        files = await Promise.all(result.urls.map(download))
      } catch (error) {
        const code = error instanceof FalResultDownloadError ? error.code : ""
        if (["INVALID_URL", "INVALID_IMAGE", "TOO_LARGE"].includes(code)) return broken()
        if (now() - job.createdAt > RESULT_MS) {
          await finish({ status: "failed", costUsd, reason: "late" })
          return false
        }
        throw error // 잠깐의 연결 문제: 3분 뒤 다시 받음
      }
      const store = { generate: storePoster, split: edits.storeLayers, text: edits.storeText }[job.kind]
      const problem = await store(job, files)
      return problem ? broken(problem) : finish({ status: "succeeded", costUsd })
    },
  }
}
